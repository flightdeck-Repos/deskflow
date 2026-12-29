import * as fs from 'fs';
import * as path from 'path';

/**
 * Loads the initial DeskFlow migration SQL string.
 */
export function getInitialMigrationSql(): string {
  const migrationPath = path.join(
    __dirname,
    '../../../prisma/migrations/20260330000000_init_deskflow_schema/migration.sql'
  );
  return fs.readFileSync(migrationPath, 'utf-8');
}

/**
 * Loads the waitlist schema migration SQL string.
 */
export function getWaitlistMigrationSql(): string {
  const migrationPath = path.join(
    __dirname,
    '../../../prisma/migrations/20260401000000_create_waitlist_schema/migration.sql'
  );
  return fs.readFileSync(migrationPath, 'utf-8');
}

/**
 * Loads the core DeskFlow users, floors, desks, and rooms schema SQL string.
 */
export function getCoreSchemaSql(): string {
  const schemaPath = path.join(__dirname, 'schema.sql');
  return fs.readFileSync(schemaPath, 'utf-8');
}
