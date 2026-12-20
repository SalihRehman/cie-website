/**
 * PostgreSQL connection pool (node-postgres).
 *
 * Environment is loaded from the repository root `.env` first, then from
 * `server/.env` (values already set are never overwritten).
 */
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '.env') });

const { Pool } = require('pg');

/** Build a pg config object from DATABASE_URL or discrete PG* variables. */
function buildConfig() {
  const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined;

  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, ssl };
  }

  return {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT) || 5432,
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'cie_demo',
    ssl,
  };
}

const pool = new Pool({
  ...buildConfig(),
  max: Number(process.env.PG_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// An idle client erroring (e.g. the DB restarted) must not crash the process.
pool.on('error', (err) => {
  console.error('[db] Unexpected idle client error:', err.message);
});

/** Run a single parameterized query. */
function query(text, params) {
  return pool.query(text, params);
}

/**
 * Run `fn(client)` inside a transaction. Commits on success, rolls back on
 * any thrown error and always releases the client back to the pool.
 */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[db] Rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction, buildConfig };
