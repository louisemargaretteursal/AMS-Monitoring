const { Pool } = require('pg');
const crypto = require('node:crypto');
require('dotenv').config();

const hashPassword = (password) => crypto.createHash('sha256').update(String(password)).digest('hex');

const databaseUrl =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.PG_URL;

if (!databaseUrl) {
  console.error(
    '\n[AMS] ERROR: No PostgreSQL connection string found.\n' +
    '  Set DATABASE_URL in your .env file.\n' +
    '  Example: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/sss_toledo\n'
  );
  process.exit(1);
}

const isLocalhost =
  databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: isLocalhost ? false : { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
  query_timeout: 15000,
});

pool.on('error', (err) => {
  console.error('[AMS] Unexpected PostgreSQL pool error:', err.message);
});

/** Always true — PostgreSQL-only build */
const getIsPg = () => true;

/**
 * Run a parameterised query against PostgreSQL.
 * Uses $1, $2, ... placeholder style (native pg).
 */
const executeQuery = async (text, params = []) => {
  const result = await pool.query(text, params);
  return {
    rows: result.rows || [],
    rowCount: result.rowCount || 0,
  };
};

/** Return the first row or null. */
const get = async (sql, params = []) => {
  const result = await executeQuery(sql, params);
  return result.rows[0] ?? null;
};

/** Return all rows as an array. */
const all = async (sql, params = []) => {
  const result = await executeQuery(sql, params);
  return result.rows;
};

/** Execute a mutating statement (INSERT / UPDATE / DELETE). */
const run = async (sql, params = []) => {
  return executeQuery(sql, params);
};

/**
 * Initialise the database: test connectivity then run the migration.
 * Called once at server start.
 */
const initDb = async () => {
  // Verify connectivity
  await pool.query('SELECT 1');
  console.log('[AMS] Connected to PostgreSQL successfully.');

  // Run the idempotent migration
  const { migrate } = require('./migrate');
  await migrate(pool);
};

module.exports = { pool, getIsPg, executeQuery, get, all, run, initDb, hashPassword };
