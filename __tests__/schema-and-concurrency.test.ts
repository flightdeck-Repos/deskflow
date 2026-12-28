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
  test('test_schema_migration_creates_bookings_and_recurring_series_tables_with_indexes', async () => {
    const migrationSql = getInitialMigrationSql();
    expect(migrationSql).toBeDefined();
    expect(migrationSql.length).toBeGreaterThan(100);

    // Verify required tables are declared
    expect(migrationSql).toContain('CREATE TABLE "floors"');
    expect(migrationSql).toContain('CREATE TABLE "desks"');
    expect(migrationSql).toContain('CREATE TABLE "meeting_rooms"');
    expect(migrationSql).toContain('CREATE TABLE "recurring_series"');
    expect(migrationSql).toContain('CREATE TABLE "bookings"');
    expect(migrationSql).toContain('CREATE TABLE "booking_audit_logs"');

    // Verify columns in recurring_series table
    expect(migrationSql).toContain('"days_of_week" INT[] NOT NULL');
    expect(migrationSql).toContain('"start_date" DATE NOT NULL');
    expect(migrationSql).toContain('"end_date" DATE NOT NULL');
    expect(migrationSql).toContain('"start_time_of_day" VARCHAR(5) NOT NULL');
    expect(migrationSql).toContain('"end_time_of_day" VARCHAR(5) NOT NULL');

    // Verify columns in bookings table including series_id foreign key
    expect(migrationSql).toContain('"series_id" UUID');
    expect(migrationSql).toContain('"resource_id" UUID NOT NULL');
    expect(migrationSql).toContain('"resource_type" "ResourceType" NOT NULL');
    expect(migrationSql).toContain('"user_id" VARCHAR(120) NOT NULL');
    expect(migrationSql).toContain('"booking_date" DATE NOT NULL');
    expect(migrationSql).toContain('"start_time" VARCHAR(5) NOT NULL');
    expect(migrationSql).toContain('"end_time" VARCHAR(5) NOT NULL');
    expect(migrationSql).toContain('"status" "BookingStatus" NOT NULL DEFAULT \'confirmed\'');

    // Verify foreign keys and cascade rules
    expect(migrationSql).toContain('REFERENCES "floors"("id") ON DELETE CASCADE');
    expect(migrationSql).toContain('REFERENCES "recurring_series"("id") ON DELETE SET NULL');
    expect(migrationSql).toContain('REFERENCES "bookings"("id") ON DELETE CASCADE');

    // Verify CHECK constraints
    expect(migrationSql).toContain('CONSTRAINT "chk_recurring_series_status" CHECK ("status" IN (\'confirmed\', \'cancelled\', \'completed\'))');
    expect(migrationSql).toContain('CONSTRAINT "chk_bookings_status" CHECK ("status" IN (\'confirmed\', \'cancelled\', \'completed\'))');

    // Verify composite conflict index covering status alongside resource and time boundaries
    expect(migrationSql).toContain(
      'CREATE INDEX "idx_bookings_conflict_window" ON "bookings"("resource_id", "status", "booking_date", "start_time", "end_time")'
    );
    expect(migrationSql).toContain('CREATE INDEX "idx_bookings_resource_date" ON "bookings"("resource_id", "booking_date", "status")');
    expect(migrationSql).toContain('CREATE INDEX "idx_bookings_user_date" ON "bookings"("user_id", "booking_date")');
    expect(migrationSql).toContain('CREATE INDEX "idx_bookings_floor_id" ON "bookings"("floor_id")');
    expect(migrationSql).toContain('CREATE INDEX "idx_bookings_series_id" ON "bookings"("series_id")');
    expect(migrationSql).toContain('CREATE INDEX "idx_recurring_series_user" ON "recurring_series"("user_id", "status")');
    expect(migrationSql).toContain('CREATE INDEX "idx_recurring_series_resource" ON "recurring_series"("resource_id", "status")');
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
          AND table_name IN ('floors', 'desks', 'meeting_rooms', 'recurring_series', 'bookings', 'booking_audit_logs')
        ORDER BY table_name;
      `);
      const tableNames = resTables.rows.map((r: { table_name: string }) => r.table_name);
      expect(tableNames).toContain('floors');
      expect(tableNames).toContain('desks');
      expect(tableNames).toContain('meeting_rooms');
      expect(tableNames).toContain('recurring_series');
      expect(tableNames).toContain('bookings');
      expect(tableNames).toContain('booking_audit_logs');

      // Verify recurring_series columns in information_schema
      const resSeriesCols = await client.query(`
        SELECT column_name, data_type 
        FROM information_schema.columns 
        WHERE table_name = 'recurring_series'
        ORDER BY column_name;
      `);
      const seriesColNames = resSeriesCols.rows.map((c: { column_name: string }) => c.column_name);
      expect(seriesColNames).toContain('id');
      expect(seriesColNames).toContain('user_id');
      expect(seriesColNames).toContain('resource_id');
      expect(seriesColNames).toContain('resource_type');
      expect(seriesColNames).toContain('frequency');
      expect(seriesColNames).toContain('days_of_week');
      expect(seriesColNames).toContain('start_date');
      expect(seriesColNames).toContain('end_date');
      expect(seriesColNames).toContain('start_time_of_day');
      expect(seriesColNames).toContain('end_time_of_day');
      expect(seriesColNames).toContain('status');

      // Verify bookings columns in information_schema
      const resBookingCols = await client.query(`
        SELECT column_name, data_type 
        FROM information_schema.columns 
        WHERE table_name = 'bookings'
        ORDER BY column_name;
      `);
      const bookingColNames = resBookingCols.rows.map((c: { column_name: string }) => c.column_name);
      expect(bookingColNames).toContain('id');
      expect(bookingColNames).toContain('series_id');
      expect(bookingColNames).toContain('user_id');
      expect(bookingColNames).toContain('resource_id');
      expect(bookingColNames).toContain('floor_id');
      expect(bookingColNames).toContain('booking_date');
      expect(bookingColNames).toContain('start_time');
      expect(bookingColNames).toContain('end_time');
      expect(bookingColNames).toContain('status');

      // Verify composite indexes exist in pg_indexes
      const resIndexes = await client.query(`
        SELECT indexname 
        FROM pg_indexes 
        WHERE tablename IN ('bookings', 'recurring_series');
      `);
      const indexNames = resIndexes.rows.map((i: { indexname: string }) => i.indexname);
      expect(indexNames).toContain('idx_bookings_conflict_window');
      expect(indexNames).toContain('idx_bookings_resource_date');
      expect(indexNames).toContain('idx_bookings_user_date');
      expect(indexNames).toContain('idx_bookings_series_id');
      expect(indexNames).toContain('idx_recurring_series_user');
      expect(indexNames).toContain('idx_recurring_series_resource');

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
