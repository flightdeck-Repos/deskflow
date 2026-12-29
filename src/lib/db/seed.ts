import { query } from './pool';
import { hashPassword } from '../auth/passwords';

export interface SeedResult {
  usersCount: number;
  floorsCount: number;
  desksCount: number;
  roomsCount: number;
}

/**
 * Reads demo passwords from server environment variables.
 * Enforces security rule: Demo passwords must be loaded strictly from server
 * environment settings and must never be committed to code or source files.
 */
export function getDemoCredentials(): { employeePassword: string; managerPassword: string } {
  const employeePassword = process.env.DEMO_EMPLOYEE_PASSWORD;
  const managerPassword = process.env.DEMO_MANAGER_PASSWORD;

  if (!employeePassword || !managerPassword) {
    throw new Error(
      'Missing required environment variables: DEMO_EMPLOYEE_PASSWORD and DEMO_MANAGER_PASSWORD must be set.'
    );
  }

  return { employeePassword, managerPassword };
}

/**
 * Executes idempotent database seeding for users, floors, desks, and meeting rooms.
 * Uses ON CONFLICT clauses to ensure repeated executions update or preserve
 * existing records without duplicate key constraint violations.
 */
export async function seedDatabase(): Promise<SeedResult> {
  const { employeePassword, managerPassword } = getDemoCredentials();

  // 1. Hash demo credentials
  const employeeHash = await hashPassword(employeePassword);
  const managerHash = await hashPassword(managerPassword);

  // 2. Upsert Demo Users (1 Employee, 1 Workplace Manager)
  const employeeSql = `
    INSERT INTO "users" ("email", "password_hash", "name", "role", "updated_at")
    VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
    ON CONFLICT ("email")
    DO UPDATE SET
      "password_hash" = EXCLUDED."password_hash",
      "name" = EXCLUDED."name",
      "role" = EXCLUDED."role",
      "updated_at" = CURRENT_TIMESTAMP
    RETURNING "id", "email", "role";
  `;
  await query(employeeSql, ['employee@deskflow.local', employeeHash, 'Demo Employee', 'employee']);

  const managerSql = `
    INSERT INTO "users" ("email", "password_hash", "name", "role", "updated_at")
    VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
    ON CONFLICT ("email")
    DO UPDATE SET
      "password_hash" = EXCLUDED."password_hash",
      "name" = EXCLUDED."name",
      "role" = EXCLUDED."role",
      "updated_at" = CURRENT_TIMESTAMP
    RETURNING "id", "email", "role";
  `;
  await query(managerSql, ['manager@deskflow.local', managerHash, 'Demo Workplace Manager', 'workplace_manager']);

  // 3. Upsert at least 2 Floors (Level 1 and Level 2)
  const floor1Sql = `
    INSERT INTO "floors" ("name", "level", "capacity", "building_name", "floor_number", "is_active")
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT ("level")
    DO UPDATE SET
      "name" = EXCLUDED."name",
      "capacity" = EXCLUDED."capacity",
      "building_name" = EXCLUDED."building_name",
      "floor_number" = EXCLUDED."floor_number",
      "is_active" = EXCLUDED."is_active"
    RETURNING "id";
  `;
  const floor1Res = await query(floor1Sql, ['Floor 1 - Collaboration Hub', 1, 30, 'HQ Tower', 1, true]);
  const floor1Id = floor1Res.rows[0].id;

  const floor2Sql = `
    INSERT INTO "floors" ("name", "level", "capacity", "building_name", "floor_number", "is_active")
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT ("level")
    DO UPDATE SET
      "name" = EXCLUDED."name",
      "capacity" = EXCLUDED."capacity",
      "building_name" = EXCLUDED."building_name",
      "floor_number" = EXCLUDED."floor_number",
      "is_active" = EXCLUDED."is_active"
    RETURNING "id";
  `;
  const floor2Res = await query(floor2Sql, ['Floor 2 - Focus Zone', 2, 25, 'HQ Tower', 2, true]);
  const floor2Id = floor2Res.rows[0].id;

  // 4. Upsert 10 Desks (5 on Floor 1, 5 on Floor 2)
  const desksToSeed = [
    // Floor 1 desks (D-101 to D-105)
    { floorId: floor1Id, code: 'D-101', zone: 'North Wing', status: 'AVAILABLE', x: 50.0, y: 100.0 },
    { floorId: floor1Id, code: 'D-102', zone: 'North Wing', status: 'AVAILABLE', x: 100.0, y: 100.0 },
    { floorId: floor1Id, code: 'D-103', zone: 'North Wing', status: 'AVAILABLE', x: 150.0, y: 100.0 },
    { floorId: floor1Id, code: 'D-104', zone: 'South Wing', status: 'AVAILABLE', x: 50.0, y: 200.0 },
    { floorId: floor1Id, code: 'D-105', zone: 'South Wing', status: 'AVAILABLE', x: 100.0, y: 200.0 },
    // Floor 2 desks (D-201 to D-205)
    { floorId: floor2Id, code: 'D-201', zone: 'East Pod', status: 'AVAILABLE', x: 60.0, y: 120.0 },
    { floorId: floor2Id, code: 'D-202', zone: 'East Pod', status: 'AVAILABLE', x: 120.0, y: 120.0 },
    { floorId: floor2Id, code: 'D-203', zone: 'East Pod', status: 'AVAILABLE', x: 180.0, y: 120.0 },
    { floorId: floor2Id, code: 'D-204', zone: 'West Pod', status: 'AVAILABLE', x: 60.0, y: 220.0 },
    { floorId: floor2Id, code: 'D-205', zone: 'West Pod', status: 'AVAILABLE', x: 120.0, y: 220.0 }
  ];

  for (const desk of desksToSeed) {
    const deskSql = `
      INSERT INTO "desks" ("floor_id", "code", "zone", "status", "x_pos", "y_pos", "width", "height", "is_active")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT ("code")
      DO UPDATE SET
        "floor_id" = EXCLUDED."floor_id",
        "zone" = EXCLUDED."zone",
        "status" = EXCLUDED."status",
        "x_pos" = EXCLUDED."x_pos",
        "y_pos" = EXCLUDED."y_pos",
        "width" = EXCLUDED."width",
        "height" = EXCLUDED."height",
        "is_active" = EXCLUDED."is_active";
    `;
    await query(deskSql, [desk.floorId, desk.code, desk.zone, desk.status, desk.x, desk.y, 40.0, 40.0, true]);
  }

  // 5. Upsert 2 Meeting Rooms (1 on Floor 1, 1 on Floor 2)
  const roomsToSeed = [
    { floorId: floor1Id, name: 'Room Apex', capacity: 8, roomType: 'CONFERENCE', x: 300.0, y: 100.0 },
    { floorId: floor2Id, name: 'Room Zenith', capacity: 4, roomType: 'HUDDLE', x: 320.0, y: 120.0 }
  ];

  for (const room of roomsToSeed) {
    const existingRoom = await query(
      `SELECT "id" FROM "rooms" WHERE "floor_id" = $1 AND "name" = $2 LIMIT 1;`,
      [room.floorId, room.name]
    );

    if (existingRoom.rows.length > 0) {
      await query(
        `UPDATE "rooms" SET "capacity" = $1, "room_type" = $2, "x_pos" = $3, "y_pos" = $4, "is_active" = true WHERE "id" = $5;`,
        [room.capacity, room.roomType, room.x, room.y, existingRoom.rows[0].id]
      );
    } else {
      await query(
        `INSERT INTO "rooms" ("floor_id", "name", "capacity", "room_type", "x_pos", "y_pos", "width", "height", "is_active")
         VALUES ($1, $2, $3, $4, $5, $6, 100.0, 100.0, true);`,
        [room.floorId, room.name, room.capacity, room.roomType, room.x, room.y]
      );
    }
  }

  return {
    usersCount: 2,
    floorsCount: 2,
    desksCount: desksToSeed.length,
    roomsCount: roomsToSeed.length
  };
}
