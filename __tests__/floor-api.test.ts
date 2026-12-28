import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../src/app';
import { FloorService, UserDirectory } from '../src/services/floor-service';

const TEST_SECRET = 'test_deskflow_jwt_secret_key_32bytes_long!';

function createTestSignedJwt(payload: Record<string, any>): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TEST_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

describe('Floor Layout & Availability API Endpoints with PII Masking', () => {
  const floorId = 'a0000000-0000-0000-0000-000000000001';
  const deskId = 'b0000000-0000-0000-0000-000000000001';
  const freeDeskId = 'b0000000-0000-0000-0000-000000000002';
  const roomId = 'c0000000-0000-0000-0000-000000000001';

  // Mock Prisma client
  const mockPrisma: any = {
    floor: {
      findMany: jest.fn(),
      findUnique: jest.fn()
    },
    booking: {
      findMany: jest.fn()
    }
  };

  const mockUserDirectory: UserDirectory = {
    async getUserPublicName(userId: string): Promise<string> {
      if (userId === 'usr_colleague_99') {
        return 'Colleague Name';
      }
      return 'Colleague';
    }
  };

  const floorService = new FloorService(mockPrisma, mockUserDirectory);
  const app = createApp(floorService);

  let employeeToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    employeeToken = createTestSignedJwt({
      sub: 'usr_emp_1',
      name: 'Test Employee',
      email: 'employee@example.com',
      role: 'employee',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // Acceptance Criterion 1: Unit tests to write first
  test('Supertest GET /api/v1/floors/:id/availability returns 200 with masked booker details.', async () => {
    mockPrisma.floor.findUnique.mockResolvedValue({
      id: floorId,
      name: 'Floor 1',
      building_name: 'HQ Tower',
      floor_number: 1,
      is_active: true,
      desks: [
        { id: deskId, code: 'D-101', x_pos: 10, y_pos: 20, width: 40, height: 40, is_active: true },
        { id: freeDeskId, code: 'D-102', x_pos: 60, y_pos: 20, width: 40, height: 40, is_active: true }
      ],
      meeting_rooms: [
        { id: roomId, name: 'Meeting Room Alpha', capacity: 6, x_pos: 200, y_pos: 100, width: 120, height: 80, is_active: true }
      ]
    });

    // Colleague booking deskId with private PII in DB
    mockPrisma.booking.findMany.mockResolvedValue([
      {
        id: 'book_111',
        user_id: 'usr_colleague_99',
        resource_type: 'desk',
        resource_id: deskId,
        floor_id: floorId,
        booking_date: new Date('2026-04-10T00:00:00.000Z'),
        start_time: '09:00',
        end_time: '17:00',
        status: 'confirmed'
      }
    ]);

    const res = await request(app)
      .get(`/api/v1/floors/${floorId}/availability?date=2026-04-10&start_time=09:00&end_time=17:00`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.floor_id).toBe(floorId);
    expect(res.body.date).toBe('2026-04-10');
    expect(res.body.start_time).toBe('09:00');
    expect(res.body.end_time).toBe('17:00');
    expect(Array.isArray(res.body.spaces)).toBe(true);

    const bookedDesk = res.body.spaces.find((s: any) => s.resource_id === deskId);
    expect(bookedDesk).toBeDefined();
    expect(bookedDesk.status).toBe('booked');
    expect(bookedDesk.booker_display_name).toBe('Colleague Name');

    // Peer privacy verification: Ensure email, phone, employee ID, and user_id are NOT exposed
    expect(bookedDesk.email).toBeUndefined();
    expect(bookedDesk.phone).toBeUndefined();
    expect(bookedDesk.user_id).toBeUndefined();
    expect(bookedDesk.employee_id).toBeUndefined();

    const responseString = JSON.stringify(res.body);
    expect(responseString).not.toContain('email');
    expect(responseString).not.toContain('phone');
    expect(responseString).not.toContain('usr_colleague_99');

    const availableDesk = res.body.spaces.find((s: any) => s.resource_id === freeDeskId);
    expect(availableDesk).toBeDefined();
    expect(availableDesk.status).toBe('available');
    expect(availableDesk.booker_display_name).toBeNull();
  });

  // Acceptance Criterion 2: Unit tests to write first
  test('Supertest unauthenticated request returns 401 Unauthorized.', async () => {
    // Request without Authorization header
    const resWithoutHeader = await request(app)
      .get(`/api/v1/floors/${floorId}/availability?date=2026-04-10&start_time=09:00&end_time=17:00`);
    expect(resWithoutHeader.status).toBe(401);
    expect(resWithoutHeader.body.error).toMatch(/Unauthorized/i);

    // Request with invalid token
    const resInvalidToken = await request(app)
      .get(`/api/v1/floors/${floorId}/availability?date=2026-04-10&start_time=09:00&end_time=17:00`)
      .set('Authorization', 'Bearer invalid_garbage_token');
    expect(resInvalidToken.status).toBe(401);

    // Unauthenticated request to /floors list
    const resFloorsNoAuth = await request(app).get('/api/v1/floors');
    expect(resFloorsNoAuth.status).toBe(401);

    // Unauthenticated request to /floors/:id/layout
    const resLayoutNoAuth = await request(app).get(`/api/v1/floors/${floorId}/layout`);
    expect(resLayoutNoAuth.status).toBe(401);
  });

  test('GET /api/v1/floors returns list of active floors with counts', async () => {
    mockPrisma.floor.findMany.mockResolvedValue([
      {
        id: floorId,
        building_name: 'HQ Tower',
        floor_number: 1,
        name: 'Floor 1',
        _count: {
          desks: 25,
          meeting_rooms: 3
        }
      }
    ]);

    const res = await request(app)
      .get('/api/v1/floors')
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: floorId,
        name: 'Floor 1',
        floor_number: 1,
        building_name: 'HQ Tower',
        desk_count: 25,
        room_count: 3
      }
    ]);
  });

  test('GET /api/v1/floors/:id/layout returns vector coordinates and geometries', async () => {
    mockPrisma.floor.findUnique.mockResolvedValue({
      id: floorId,
      name: 'Floor 1',
      building_name: 'HQ Tower',
      floor_number: 1,
      is_active: true,
      desks: [
        { id: deskId, code: 'D-101', x_pos: '120.00', y_pos: '150.00', width: '40.00', height: '40.00', is_active: true }
      ],
      meeting_rooms: [
        { id: roomId, name: 'Conference A', capacity: 8, x_pos: '300.00', y_pos: '200.00', width: '160.00', height: '120.00', is_active: true }
      ]
    });

    const res = await request(app)
      .get(`/api/v1/floors/${floorId}/layout`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.floor_id).toBe(floorId);
    expect(res.body.dimensions).toEqual({ width: 1200, height: 800 });
    expect(res.body.desks).toHaveLength(1);
    expect(res.body.desks[0]).toEqual({
      id: deskId,
      code: 'D-101',
      x: 120,
      y: 150,
      width: 40,
      height: 40
    });
    expect(res.body.rooms).toHaveLength(1);
    expect(res.body.rooms[0]).toEqual({
      id: roomId,
      name: 'Conference A',
      capacity: 8,
      x: 300,
      y: 200,
      width: 160,
      height: 120
    });
  });

  test('GET /api/v1/floors/:id/availability returns 400 when missing date/time parameters', async () => {
    const res = await request(app)
      .get(`/api/v1/floors/${floorId}/availability`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Missing or invalid date/time format');
  });

  test('GET /api/v1/floors/:id/layout returns 404 when floor does not exist', async () => {
    mockPrisma.floor.findUnique.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/floors/${floorId}/layout`)
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(res.status).toBe(404);
  });
});
