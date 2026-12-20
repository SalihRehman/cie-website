/**
 * Database setup: creates the database if it does not exist, then runs
 * schema.sql (idempotent migration) and seed.sql (resets demo rows only).
 * Safe to re-run: users, brands, connections and real content are kept.
 *
 *   npm run db:setup        (from the repository root)
 *   npm run db:reset        DROPS ALL TABLES first (reset.sql), then sets up
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { buildConfig, pool } = require('../db');

const SCHEMA = path.join(__dirname, 'schema.sql');
const SEED = path.join(__dirname, 'seed.sql');
const RESET = path.join(__dirname, 'reset.sql');
const WANT_RESET = process.argv.includes('--reset');

/** Return the target database name and a config for the `postgres` maintenance DB. */
function adminTarget(config) {
  if (config.connectionString) {
    const url = new URL(config.connectionString);
    const database = decodeURIComponent(url.pathname.replace(/^\//, '')) || 'postgres';
    url.pathname = '/postgres';
    return { database, adminConfig: { connectionString: url.toString(), ssl: config.ssl } };
  }
  return { database: config.database, adminConfig: { ...config, database: 'postgres' } };
}

async function ensureDatabase(config) {
  const probe = new Client(config);
  try {
    await probe.connect();
    await probe.end();
    return false;
  } catch (err) {
    await probe.end().catch(() => {});
    if (err.code !== '3D000') throw err; // 3D000 = database does not exist

    const { database, adminConfig } = adminTarget(config);
    if (!/^[A-Za-z0-9_]+$/.test(database)) {
      throw new Error(`Refusing to create database with unsafe name "${database}".`);
    }

    console.log(`[setup] Database "${database}" not found, creating it...`);
    const admin = new Client(adminConfig);
    await admin.connect();
    try {
      // Identifier validated above; CREATE DATABASE cannot be parameterized.
      await admin.query(`CREATE DATABASE "${database}"`);
    } finally {
      await admin.end();
    }
    return true;
  }
}

async function main() {
  const config = buildConfig();
  await ensureDatabase(config);

  const client = new Client(config);
  await client.connect();
  try {
    if (WANT_RESET) {
      console.log('[setup] --reset: dropping all CIE tables ...');
      await client.query(fs.readFileSync(RESET, 'utf8'));
    }
    console.log('[setup] Applying schema.sql ...');
    await client.query(fs.readFileSync(SCHEMA, 'utf8'));

    console.log('[setup] Applying seed.sql ...');
    await client.query(fs.readFileSync(SEED, 'utf8'));

    const { rows } = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM source_items) AS source_items,
         (SELECT COUNT(*)::int FROM generated_contents) AS generated_contents,
         (SELECT COUNT(*)::int FROM pipeline_events) AS pipeline_events,
         (SELECT COUNT(*)::int FROM users) AS users,
         (SELECT COUNT(*)::int FROM brands) AS brands,
         (SELECT COUNT(*)::int FROM platform_connections) AS connections`
    );
    console.log('[setup] Done:', rows[0]);
  } finally {
    await client.end();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[setup] Failed:', err.message);
  if (err.code === 'ECONNREFUSED') {
    console.error('[setup] Could not reach PostgreSQL. Check that it is running and that DATABASE_URL in .env is correct.');
  } else if (err.code === '28P01') {
    console.error('[setup] Authentication failed. Check the user/password in DATABASE_URL.');
  }
  process.exit(1);
});
