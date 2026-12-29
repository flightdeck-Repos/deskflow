import { Client } from 'pg';
import { getInitialMigrationSql, getWaitlistMigrationSql } from '../src/lib/db/migration-sql';
import { WaitlistSettingsRepository } from '../src/repositories/waitlist-settings-repository';

describe('Waitlist Database Schema & Settings Repository Tests', () => {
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

  // Acceptance Criterion 1: Given the database migration runs, When inspecting the schema, Then waitlist_entries and waitlist_settings exist with required constraints and indexes.
  test('test_waitlist_schema_migration_creates_tables_and_indexes', async () => {
    const migrationSql = getWaitlistMigrationSql();
    expect(migrationSql).toBeDefined();
    expect(migrationSql.length).toBeGreaterThan(50);

    // Verify SQL statements declare required tables
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS "waitlist_entries"');
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS "waitlist_settings"');

    // Verify foreign keys and check constraints in SQL
    expect(migrationSql).toContain('CONSTRAINT "fk_waitlist_entries_desk" FOREIGN KEY ("desk_id") REFERENCES "desks"("id") ON DELETE CASCADE');
    expect(migrationSql).toContain('CONSTRAINT "chk_waitlist_entries_status" CHECK ("status" IN (\'waiting\', \'notified\', \'claimed\', \'expired\', \'cancelled\'))');
    expect(migrationSql).toContain('CONSTRAINT "chk_waitlist_hold_duration_range" CHECK ("hold_duration_minutes" >= 5 AND "hold_duration_minutes" <= 60)');

    // Verify indexes exist in SQL
    expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "idx_waitlist_desk_date_status" ON "waitlist_entries"("desk_id", "booking_date", "status", "created_at")');
    expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "idx_waitlist_user_status" ON "waitlist_entries"("user_id", "status")');
    expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "idx_waitlist_expiry" ON "waitlist_entries"("status", "hold_expires_at")');

    if (isPostgresConfigured) {
      // Apply initial migration and waitlist migration
      await client.query(getInitialMigrationSql());
      await client.query(migrationSql);

      // Verify tables in information_schema
      const resTables = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name IN ('waitlist_entries', 'waitlist_settings')
        ORDER BY table_name;
      `);
      const tableNames = resTables.rows.map((r: { table_name: string }) => r.table_name);
      expect(tableNames).toContain('waitlist_entries');
      expect(tableNames).toContain('waitlist_settings');

      // Verify columns in waitlist_entries
      const resEntryCols = await client.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'waitlist_entries';
      `);
      const entryCols = resEntryCols.rows.map((c: { column_name: string }) => c.column_name);
      expect(entryCols).toContain('id');
      expect(entryCols).toContain('desk_id');
      expect(entryCols).toContain('user_id');
      expect(entryCols).toContain('booking_date');
      expect(entryCols).toContain('status');
      expect(entryCols).toContain('notified_at');
      expect(entryCols).toContain('hold_expires_at');
      expect(entryCols).toContain('claimed_at');
      expect(entryCols).toContain('cancelled_at');
      expect(entryCols).toContain('cancelled_by');
      expect(entryCols).toContain('created_at');
      expect(entryCols).toContain('updated_at');

      // Verify columns in waitlist_settings
      const resSettingCols = await client.query(`
        SELECT column_name 
        FROM information_schema.columns 
        WHERE table_name = 'waitlist_settings';
      `);
      const settingCols = resSettingCols.rows.map((c: { column_name: string }) => c.column_name);
      expect(settingCols).toContain('id');
      expect(settingCols).toContain('hold_duration_minutes');
      expect(settingCols).toContain('updated_at');
      expect(settingCols).toContain('updated_by');

      // Verify composite indexes exist in pg_indexes
      const resIndexes = await client.query(`
        SELECT indexname 
        FROM pg_indexes 
        WHERE tablename = 'waitlist_entries';
      `);
      const indexNames = resIndexes.rows.map((i: { indexname: string }) => i.indexname);
      expect(indexNames).toContain('idx_waitlist_desk_date_status');
      expect(indexNames).toContain('idx_waitlist_user_status');
      expect(indexNames).toContain('idx_waitlist_expiry');
    }
  });

  // Acceptance Criterion 2: Given a waitlist_settings row, When hold_duration_minutes is set to 4 or 61, Then database check constraint rejects the insert.
  test('test_waitlist_settings_rejects_out_of_range_hold_duration', async () => {
    const migrationSql = getWaitlistMigrationSql();
    expect(migrationSql).toContain('"hold_duration_minutes" >= 5 AND "hold_duration_minutes" <= 60');

    // Also test repository rejection
    const mockDb = {
      waitlistSettings: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn()
      }
    };
    const repo = new WaitlistSettingsRepository(mockDb as any);

    await expect(repo.updateHoldDuration(4)).rejects.toThrow('Hold duration must be between 5 and 60 minutes');
    await expect(repo.updateHoldDuration(61)).rejects.toThrow('Hold duration must be between 5 and 60 minutes');

    if (isPostgresConfigured) {
      await client.query(getInitialMigrationSql());
      await client.query(migrationSql);

      // Verify inserting valid boundary values: 5 and 60 succeed
      await client.query(`
        INSERT INTO "waitlist_settings" ("hold_duration_minutes") VALUES (5);
      `);
      await client.query(`
        INSERT INTO "waitlist_settings" ("hold_duration_minutes") VALUES (60);
      `);

      // Verify inserting 4 fails check constraint
      let err4: Error | null = null;
      try {
        await client.query(`
          INSERT INTO "waitlist_settings" ("hold_duration_minutes") VALUES (4);
        `);
      } catch (err) {
        err4 = err as Error;
      }
      expect(err4).not.toBeNull();
      expect(err4?.message).toMatch(/violates check constraint|chk_waitlist_hold_duration_range/i);

      // Verify inserting 61 fails check constraint
      let err61: Error | null = null;
      try {
        await client.query(`
          INSERT INTO "waitlist_settings" ("hold_duration_minutes") VALUES (61);
        `);
      } catch (err) {
        err61 = err as Error;
      }
      expect(err61).not.toBeNull();
      expect(err61?.message).toMatch(/violates check constraint|chk_waitlist_hold_duration_range/i);
    }
  });
});
