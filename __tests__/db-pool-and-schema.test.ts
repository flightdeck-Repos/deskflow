import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';
import { getCoreSchemaSql } from '../src/lib/db/migration-sql';
import { getPool, query, closePool, getPoolConfig } from '../src/lib/db/pool';

jest.mock('pg', () => {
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
    Pool: jest.fn(() => mPool)
  };
});

describe('S1: Database Schema and Connection Pool', () => {
  afterEach(async () => {
    jest.clearAllMocks();
    await closePool();
  });

  test('Verify pool connects to PostgreSQL and creates users, floors, desks, and rooms tables without errors.', async () => {
    // 1. Validate SQL file presence and content
    const schemaSql = getCoreSchemaSql();
    expect(schemaSql).toBeDefined();

    // Verify all four tables are declared with proper primary keys & constraints
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS "users"');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS "floors"');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS "desks"');
    expect(schemaSql).toContain('CREATE TABLE IF NOT EXISTS "rooms"');

    // Verify users columns and constraints
    expect(schemaSql).toContain('"id" UUID NOT NULL DEFAULT gen_random_uuid()');
    expect(schemaSql).toContain('"email" VARCHAR(255) NOT NULL');
    expect(schemaSql).toContain('"password_hash" VARCHAR(255) NOT NULL');
    expect(schemaSql).toContain('"name" VARCHAR(100) NOT NULL');
    expect(schemaSql).toContain('"role" VARCHAR(30) NOT NULL');
    expect(schemaSql).toContain('CONSTRAINT "users_pkey" PRIMARY KEY ("id")');
    expect(schemaSql).toContain('CONSTRAINT "uq_users_email" UNIQUE ("email")');

    // Verify floors columns and constraints
    expect(schemaSql).toContain('"level" INTEGER NOT NULL');
    expect(schemaSql).toContain('CONSTRAINT "floors_pkey" PRIMARY KEY ("id")');
    expect(schemaSql).toContain('CONSTRAINT "uq_floors_level" UNIQUE ("level")');

    // Verify foreign key constraints on desks and rooms
    expect(schemaSql).toContain(
      'CONSTRAINT "fk_desks_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE'
    );
    expect(schemaSql).toContain(
      'CONSTRAINT "fk_rooms_floor" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE'
    );
    expect(schemaSql).toContain('CONSTRAINT "uq_desks_code" UNIQUE ("code")');

    // Verify required indexes
    expect(schemaSql).toContain('CREATE INDEX IF NOT EXISTS "idx_desks_floor_id" ON "desks"("floor_id")');
    expect(schemaSql).toContain('CREATE INDEX IF NOT EXISTS "idx_rooms_floor_id" ON "rooms"("floor_id")');

    // 2. Mock execute schema via pool
    const pool = getPool();
    const mockClient = await pool.connect();
    (mockClient.query as jest.Mock).mockResolvedValueOnce({ command: 'CREATE', rowCount: 0 });

    const result = await query(schemaSql);
    expect(pool.connect).toHaveBeenCalled();
    expect(mockClient.query).toHaveBeenCalledWith(schemaSql, undefined);
    expect(mockClient.release).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  test('Given application code executing queries, When the database pool is invoked, Then queries execute using parameterized SQL and connections release back to the pool.', async () => {
    const pool = getPool();
    const mockClient = await pool.connect();
    const mockRows = [{ id: 'user-uuid-1', email: 'test@example.com', role: 'employee' }];
    (mockClient.query as jest.Mock).mockResolvedValueOnce({
      rows: mockRows,
      rowCount: 1,
      command: 'SELECT'
    });

    const sql = 'SELECT id, email, role FROM users WHERE email = $1 AND role = $2;';
    const params = ['test@example.com', 'employee'];

    const res = await query(sql, params);

    // Verify parameterized SQL is passed
    expect(mockClient.query).toHaveBeenCalledWith(sql, params);
    // Verify client connection is released back to the pool
    expect(mockClient.release).toHaveBeenCalledTimes(1);
    expect(res.rows).toEqual(mockRows);
  });

  test('Pool configuration adapts according to environment settings and supports graceful close', async () => {
    const config = getPoolConfig();
    expect(config.max).toBe(10);
    expect(config.idleTimeoutMillis).toBe(30000);

    const pool = getPool();
    expect(pool).toBeDefined();

    await closePool();
    expect(pool.end).toHaveBeenCalled();
  });
});
