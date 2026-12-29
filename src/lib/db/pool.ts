import { Pool, PoolConfig, QueryResult, QueryResultRow } from 'pg';

let poolInstance: Pool | null = null;

/**
 * Returns connection configuration for the pg.Pool.
 */
export function getPoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL;
  const isProduction = process.env.NODE_ENV === 'production';

  const config: PoolConfig = {
    connectionString,
    max: parseInt(process.env.PG_POOL_MAX || '10', 10),
    idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT_MS || '30000', 10),
    connectionTimeoutMillis: parseInt(process.env.PG_CONN_TIMEOUT_MS || '5000', 10)
  };

  if (isProduction && connectionString && !connectionString.includes('sslmode=disable')) {
    config.ssl = { rejectUnauthorized: false };
  }

  return config;
}

/**
 * Gets or initializes the shared PostgreSQL pool instance.
 */
export function getPool(): Pool {
  if (!poolInstance) {
    poolInstance = new Pool(getPoolConfig());
    poolInstance.on('error', (err) => {
      // Avoid unhandled crash; log error safely without credentials
      console.error('Unexpected error on idle PostgreSQL client pool', err.message);
    });
  }
  return poolInstance;
}

/**
 * Resilient query helper that acquires a connection from the pool,
 * executes parameterized SQL, and guarantees client release back to the pool.
 */
export async function query<R extends QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<R>> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    return await client.query<R>(text, params);
  } finally {
    client.release();
  }
}

/**
 * Closes the pool connection gracefully (used in tests or shutdown).
 */
export async function closePool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}

export default {
  getPool,
  query,
  closePool
};
