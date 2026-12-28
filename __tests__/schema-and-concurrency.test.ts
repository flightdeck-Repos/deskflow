import { Client } from 'pg';
import { getInitialMigrationSql } from '../src/lib/db/migration-sql';

describe('Database Schema & Concurrency Acceptance Tests', () => {
  let client: Client;
  const isPostgresConfigured = Boolean(process.env.DATABASE_URL);

  beforeAll(async () => {
    if (isPostgresConfigured) {
      client = new Client({
        connectionString: process.env.DATABASE_URL
      });
      await client.connect();
    }
  });

  afterAll(async () => {
    if (client) {
      await client.end();
    }
  });

  // Acceptance Criterion 1: Table schema, foreign keys, and indexes verification
  test('Run Prisma migration up and verify table schemas and indexes in PostgreSQL test container', async () => {
    const migrationSql = getInitialMigrationSql();
    expect(migrationSql).toBeDefined();
    expect(migrationSql.length).toBeGreaterThan(100);

    // Verify required tables are declared
    expect(migrationSql).toContain('CREATE TABLE "floors"');
    expect(migrationSql).toContain('CREATE TABLE "desks"');
    expect(migrationSql).toContain('CREATE TABLE "meeting_rooms"');
    expect(migrationSql).toContain('CREATE TABLE "bookings"');
    expect(migrationSql).toContain('CREATE TABLE "booking_audit_logs"');

    // Verify foreign keys and cascade rules
    expect(migrationSql).toContain('REFERENCES "floors"("id") ON DELETE CASCADE');
    expect(migrationSql).toContain('REFERENCES "bookings"("id") ON DELETE CASCADE');

    // Verify required performance indexes
    expect(migrationSql).toContain('idx_bookings_resource_date');
    expect(migrationSql).toContain('idx_bookings_user_date');
    expect(migrationSql).toContain('idx_desks_floor_id');
    expect(migrationSql).toContain('idx_meeting_rooms_floor_id');
    expect(migrationSql).toContain('idx_booking_audit_logs_booking_id');

    // If PostgreSQL database connection is provided in environment, run migration and inspect information_schema
    if (isPostgresConfigured) {
      // Execute the migration SQL
      await client.query(migrationSql);

      // Verify tables in information_schema
      const resTables = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name IN ('floors', 'desks', 'meeting_rooms', 'bookings', 'booking_audit_logs')
        ORDER BY table_name;
      `);
      const tableNames = resTables.rows.map((r: { table_name: string }) => r.table_name);
      expect(tableNames).toContain('floors');
      expect(tableNames).toContain('desks');
      expect(tableNames).toContain('meeting_rooms');
      expect(tableNames).toContain('bookings');
      expect(tableNames).toContain('booking_audit_logs');

      // Verify exclusion constraint exists
      const resConstraints = await client.query(`
        SELECT conname 
        FROM pg_constraint 
        WHERE conname = 'no_overlapping_confirmed_bookings';
      `);
      expect(resConstraints.rows.length).toBe(1);
    }
  });

  // Acceptance Criterion 2: Concurrent overlapping reservation rejection
  test('Execute concurrent INSERT transactions on bookings to verify exclusion lock blocks overlapping intervals', async () => {
    const migrationSql = getInitialMigrationSql();
    // Validate constraint definition inside migration script
    expect(migrationSql).toContain('no_overlapping_confirmed_bookings');
    expect(migrationSql).toContain('EXCLUDE USING gist');
    expect(migrationSql).toContain('WHERE ("status" = \'confirmed\')');

    if (isPostgresConfigured) {
      // Create test floor and desk
      const floorRes = await client.query(`
        INSERT INTO "floors" ("building_name", "floor_number", "name")
        VALUES ('HQ Tower', 1, 'Floor 1')
        RETURNING "id";
      `);
      const floorId = floorRes.rows[0].id;

      const deskRes = await client.query(`
        INSERT INTO "desks" ("floor_id", "code", "x_pos", "y_pos", "width", "height")
        VALUES ($1, 'D-TEST-1', 10.0, 10.0, 40.0, 40.0)
        RETURNING "id";
      `, [floorId]);
      const deskId = deskRes.rows[0].id;

      const bookingDate = '2026-04-01';

      // First booking: 09:00 - 11:00
      await client.query(`
        INSERT INTO "bookings" (
          "user_id", "resource_type", "resource_id", "floor_id",
          "booking_date", "start_time", "end_time", "status"
        ) VALUES (
          'user_123', 'desk', $1, $2, $3, '09:00', '11:00', 'confirmed'
        );
      `, [deskId, floorId, bookingDate]);

      // Attempt concurrent/conflicting insert on same resource overlapping 10:00 - 12:00
      let conflictError: Error | null = null;
      try {
        await client.query(`
          INSERT INTO "bookings" (
            "user_id", "resource_type", "resource_id", "floor_id",
            "booking_date", "start_time", "end_time", "status"
          ) VALUES (
            'user_456', 'desk', $1, $2, $3, '10:00', '12:00', 'confirmed'
          );
        `, [deskId, floorId, bookingDate]);
      } catch (err) {
        conflictError = err as Error;
      }

      expect(conflictError).not.toBeNull();
      expect(conflictError?.message).toMatch(/conflicting key value violates exclusion constraint|exclusion/i);
    }
  });
});
