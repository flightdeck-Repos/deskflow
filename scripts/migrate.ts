import { getPool, closePool, query } from '../src/lib/db/pool';
import { getCoreSchemaSql } from '../src/lib/db/migration-sql';

/**
 * Migration runner script executing database schema setup.
 */
export async function runMigration(): Promise<void> {
  try {
    const ddl = getCoreSchemaSql();
    await query(ddl);
    console.log('DeskFlow database schema migration applied successfully.');
  } catch (error) {
    console.error('Failed to apply database schema migration:', error);
    throw error;
  } finally {
    await closePool();
  }
}

if (require.main === module) {
  runMigration()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
