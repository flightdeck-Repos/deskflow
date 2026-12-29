import { seedDatabase, getDemoCredentials } from '../src/lib/db/seed';
import { hashPassword, verifyPassword } from '../src/lib/auth/passwords';
import { getPool, closePool } from '../src/lib/db/pool';

jest.mock('../src/lib/db/pool', () => {
  const mClient = {
    query: jest.fn(),
    release: jest.fn()
  };
  const mPool = {
    connect: jest.fn().mockResolvedValue(mClient),
    query: jest.fn(),
    on: jest.fn(),
    end: jest.fn().mockResolvedValue(undefined)
  };
  return {
    getPool: jest.fn(() => mPool),
    query: jest.fn(),
    closePool: jest.fn().mockResolvedValue(undefined)
  };
});

describe('S2: Database Seeding for Demo Accounts and Office Spaces', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(async () => {
    process.env = originalEnv;
    jest.clearAllMocks();
    await closePool();
  });

  test('Missing environment variables throws an error without running SQL', async () => {
    delete process.env.DEMO_EMPLOYEE_PASSWORD;
    delete process.env.DEMO_MANAGER_PASSWORD;

    expect(() => getDemoCredentials()).toThrow(
      'Missing required environment variables: DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD must be set.'
    );

    await expect(seedDatabase()).rejects.toThrow(
      'Missing required environment variables: DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD must be set.'
    );
  });

  test('Password hashing and verification work as expected with bcrypt', async () => {
    const rawPass = 'SecretEmployeePass123!';
    const hashed = await hashPassword(rawPass);

    expect(hashed).toBeDefined();
    expect(hashed).not.toBe(rawPass);
    expect(hashed.startsWith('$2')).toBe(true);

    const matches = await verifyPassword(rawPass, hashed);
    expect(matches).toBe(true);

    const wrongMatches = await verifyPassword('WrongPassword', hashed);
    expect(wrongMatches).toBe(false);
  });

  test('Verify seed script inserts exactly 2 demo users, 2 floors, 10 desks, and 2 rooms with correct foreign key relations.', async () => {
    process.env.DEMO_EMPLOYEE_PASSWORD = 'EmployeePassword!2026';
    process.env.DEMO_MANAGER_PASSWORD = 'ManagerPassword!2026';

    const { query: mockQuery } = jest.requireMock('../src/lib/db/pool');

    const floor1Id = '11111111-1111-1111-1111-111111111111';
    const floor2Id = '22222222-2222-2222-2222-222222222222';

    // Mock query implementations for sequential calls in seedDatabase
    mockQuery.mockImplementation(async (sql: string, params: any[]) => {
      // 1. Employee user insert
      if (sql.includes('INSERT INTO "users"') && params?.[3] === 'employee') {
        expect(params[0]).toBe('employee@deskflow.local');
        // Check that password hash is hashed with bcrypt and not plaintext
        expect(params[1]).not.toBe('EmployeePassword!2026');
        expect(params[1].startsWith('$2')).toBe(true);
        return { rows: [{ id: 'usr-emp-1', email: params[0], role: 'employee' }] };
      }

      // 2. Workplace manager insert
      if (sql.includes('INSERT INTO "users"') && params?.[3] === 'workplace_manager') {
        expect(params[0]).toBe('manager@deskflow.local');
        // Check that password hash is hashed with bcrypt and not plaintext
        expect(params[1]).not.toBe('ManagerPassword!2026');
        expect(params[1].startsWith('$2')).toBe(true);
        return { rows: [{ id: 'usr-mgr-1', email: params[0], role: 'workplace_manager' }] };
      }

      // 3. Floors
      if (sql.includes('INSERT INTO "floors"') && params?.[1] === 1) {
        return { rows: [{ id: floor1Id, level: 1 }] };
      }
      if (sql.includes('INSERT INTO "floors"') && params?.[1] === 2) {
        return { rows: [{ id: floor2Id, level: 2 }] };
      }

      // 4. Desks
      if (sql.includes('INSERT INTO "desks"')) {
        const floorId = params[0];
        const deskCode = params[1];
        // Confirm desk belongs to floor1 or floor2
        expect([floor1Id, floor2Id]).toContain(floorId);
        expect(typeof deskCode).toBe('string');
        return { rows: [{ id: `desk-${deskCode}`, floor_id: floorId, code: deskCode }] };
      }

      // 5. Rooms query check
      if (sql.includes('SELECT "id" FROM "rooms"')) {
        return { rows: [] }; // No existing rooms
      }
      if (sql.includes('INSERT INTO "rooms"')) {
        const floorId = params[0];
        const roomName = params[1];
        expect([floor1Id, floor2Id]).toContain(floorId);
        expect(['Room Apex', 'Room Zenith']).toContain(roomName);
        return { rows: [{ id: `room-${roomName}`, floor_id: floorId, name: roomName }] };
      }

      return { rows: [] };
    });

    const result = await seedDatabase();

    expect(result.usersCount).toBe(2);
    expect(result.floorsCount).toBe(2);
    expect(result.desksCount).toBe(10);
    expect(result.roomsCount).toBe(2);

    // Verify SQL calls
    // 2 users + 2 floors + 10 desks + 2 room checks + 2 room inserts = 18 queries
    expect(mockQuery).toHaveBeenCalledTimes(18);
  });

  test('Given the seed script runs multiple times, When inspecting the database, Then records are updated or preserved without duplicate key violations.', async () => {
    process.env.DEMO_EMPLOYEE_PASSWORD = 'EmployeePassword!2026';
    process.env.DEMO_MANAGER_PASSWORD = 'ManagerPassword!2026';

    const { query: mockQuery } = jest.requireMock('../src/lib/db/pool');

    const executedSqls: string[] = [];

    mockQuery.mockImplementation(async (sql: string, params: any[]) => {
      executedSqls.push(sql);

      if (sql.includes('INSERT INTO "floors"')) {
        return { rows: [{ id: 'mock-floor-uuid' }] };
      }

      if (sql.includes('SELECT "id" FROM "rooms"')) {
        // Simulate existing room to verify UPDATE branch
        return { rows: [{ id: 'existing-room-uuid' }] };
      }

      return { rows: [] };
    });

    // Run first time
    const run1 = await seedDatabase();
    expect(run1.usersCount).toBe(2);

    // Run second time (idempotency check)
    const run2 = await seedDatabase();
    expect(run2.usersCount).toBe(2);

    // Verify all inserts use ON CONFLICT clauses for idempotency
    const userInserts = executedSqls.filter((s) => s.includes('INSERT INTO "users"'));
    expect(userInserts.length).toBe(4); // 2 runs * 2 users
    userInserts.forEach((s) => {
      expect(s).toContain('ON CONFLICT ("email")');
      expect(s).toContain('DO UPDATE SET');
    });

    const floorInserts = executedSqls.filter((s) => s.includes('INSERT INTO "floors"'));
    expect(floorInserts.length).toBe(4); // 2 runs * 2 floors
    floorInserts.forEach((s) => {
      expect(s).toContain('ON CONFLICT ("level")');
      expect(s).toContain('DO UPDATE SET');
    });

    const deskInserts = executedSqls.filter((s) => s.includes('INSERT INTO "desks"'));
    expect(deskInserts.length).toBe(20); // 2 runs * 10 desks
    deskInserts.forEach((s) => {
      expect(s).toContain('ON CONFLICT ("code")');
      expect(s).toContain('DO UPDATE SET');
    });

    // Verify room updates occurred on second run without throwing duplicate key errors
    const roomUpdates = executedSqls.filter((s) => s.includes('UPDATE "rooms"'));
    expect(roomUpdates.length).toBeGreaterThanOrEqual(2);
  });
});
