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
