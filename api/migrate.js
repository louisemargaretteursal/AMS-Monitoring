/**
 * api/migrate.js
 * -------------------------------------------------------------------------
 * Idempotent PostgreSQL migration for AMS (SSS Toledo).
 * Safe to run multiple times — uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
 *
 * Usage:
 *   node api/migrate.js          (standalone – reads DATABASE_URL from .env)
 *   require('./migrate').migrate(pool)  (called internally by initDb)
 * -------------------------------------------------------------------------
 */

'use strict';

const crypto = require('node:crypto');
require('dotenv').config();

const hashPassword = (password) =>
  crypto.createHash('sha256').update(String(password)).digest('hex');

/** Run SQL, silently ignore "already exists" errors. */
const tryAlter = async (pool, sql) => {
  try {
    await pool.query(sql);
  } catch (_e) {
    // column / constraint already exists — harmless
  }
};

const migrate = async (pool) => {
  console.log('[migrate] Running schema migration…');

  // ── users ─────────────────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
      email            TEXT        NOT NULL UNIQUE,
      username         TEXT        NOT NULL UNIQUE,
      full_name        TEXT,
      password_hash    TEXT        NOT NULL,
      role             TEXT        NOT NULL,
      avatar_url       TEXT,
      assigned_places  TEXT,
      is_active        BOOLEAN     NOT NULL DEFAULT true,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await tryAlter(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT');
  await tryAlter(pool, 'ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_places TEXT');

  // ── employers ─────────────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employers (
      id                          BIGSERIAL    PRIMARY KEY,
      assigned_view               TEXT         NOT NULL,
      employer_number             TEXT         NOT NULL,
      employer_name               TEXT         NOT NULL,
      payer_type                  TEXT         DEFAULT 'Interim Payer',
      address                     TEXT,
      address_line1               TEXT,
      address_country             TEXT,
      address_state               TEXT,
      address_city                TEXT,
      address_barangay            TEXT,
      address_postal_code         TEXT,
      principal                   NUMERIC(12,2) NOT NULL DEFAULT 0,
      penalty                     NUMERIC(12,2) NOT NULL DEFAULT 0,
      interest                    NUMERIC(12,2) NOT NULL DEFAULT 0,
      total_amount                NUMERIC(12,2) NOT NULL DEFAULT 0,
      billing_date                DATE,
      person_received             TEXT,
      coverage_date               DATE,
      soa_date                    DATE,
      employee_count              INTEGER,
      payment_principal           NUMERIC(12,2),
      payment_interest            NUMERIC(12,2),
      payment_penalty             NUMERIC(12,2),
      payment_total               NUMERIC(12,2),
      soa2_date                   DATE,
      soa2_person_received        TEXT,
      soa2_principal              NUMERIC(12,2) DEFAULT 0,
      soa2_penalty                NUMERIC(12,2) DEFAULT 0,
      soa2_interest               NUMERIC(12,2) DEFAULT 0,
      soa2_total                  NUMERIC(12,2) DEFAULT 0,
      soa3_date                   DATE,
      soa3_person_received        TEXT,
      soa3_principal              NUMERIC(12,2) DEFAULT 0,
      soa3_penalty                NUMERIC(12,2) DEFAULT 0,
      soa3_interest               NUMERIC(12,2) DEFAULT 0,
      soa3_total                  NUMERIC(12,2) DEFAULT 0,
      billing_person_received     TEXT,
      demand_person_received      TEXT,
      legal_referral_date         DATE,
      demand_letter_date          DATE,
      demand_letter_received_date DATE,
      handling_lawyer             TEXT,
      docket_number               TEXT,
      case_date                   DATE,
      status                      TEXT         NOT NULL,
      forwarded_stage             TEXT,
      forwarded_date              DATE,
      created_at                  TIMESTAMPTZ  NOT NULL DEFAULT now()
    )
  `);

  // Extra columns that may be missing on older schema versions
  const extraEmployerCols = [
    "ALTER TABLE employers ADD COLUMN IF NOT EXISTS payer_type TEXT DEFAULT 'Interim Payer'",
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS forwarded_stage TEXT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS forwarded_date DATE',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa2_person_received TEXT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa3_person_received TEXT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS billing_person_received TEXT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS demand_person_received TEXT',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa2_principal NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa2_penalty NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa2_interest NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa2_total NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa3_principal NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa3_penalty NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa3_interest NUMERIC(12,2) DEFAULT 0',
    'ALTER TABLE employers ADD COLUMN IF NOT EXISTS soa3_total NUMERIC(12,2) DEFAULT 0',
  ];
  for (const sql of extraEmployerCols) await tryAlter(pool, sql);

  // Normalise legacy status / payer_type values
  await tryAlter(pool, `
    UPDATE employers
    SET status = '1st SOA Served'
    WHERE status IN ('Not Yet Registered','Registered','Unsettled','Pending','')
  `);
  await tryAlter(pool, `
    UPDATE employers
    SET payer_type = 'Non-Paying'
    WHERE payer_type IN ('Special Payer','SP')
  `);

  // ── calendar_events ───────────────────────────────────────────────────
  await pool.query(`
    CREATE TABLE IF NOT EXISTS calendar_events (
      id          BIGSERIAL    PRIMARY KEY,
      title       TEXT         NOT NULL,
      event_date  DATE         NOT NULL,
      start_time  TIME,
      end_time    TIME,
      description TEXT,
      created_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
    )
  `);
  await tryAlter(pool, 'ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()');

  console.log('[migrate] Schema up to date.');

  // ── Seed default users (only if table is empty) ───────────────────────
  const { rows: [{ count }] } = await pool.query('SELECT COUNT(*) AS count FROM users');
  if (Number(count) === 0) {
    console.log('[migrate] Seeding default user accounts…');
    const seedUsers = [
      { email: 'admin@sss.gov.ph',      username: 'admin',      full_name: 'Branch Administrator',           password: 'admin123',      role: 'Admin' },
      { email: 'superadmin@sss.gov.ph', username: 'superadmin', full_name: 'System Super Administrator',     password: 'superadmin123', role: 'Super Admin' },
      { email: 'ao1@sss.gov.ph',        username: 'ao1',        full_name: 'Account Officer 1 (Toledo)',     password: 'ao1password',   role: 'Account Officer 1' },
      { email: 'ao2@sss.gov.ph',        username: 'ao2',        full_name: 'Account Officer 2 (Balamban)',   password: 'ao2password',   role: 'Account Officer 2' },
      { email: 'ao3@sss.gov.ph',        username: 'ao3',        full_name: 'Account Officer 3 (Pinamungajan)', password: 'ao3password', role: 'Account Officer 3' },
    ];
    for (const u of seedUsers) {
      await pool.query(
        `INSERT INTO users (email, username, full_name, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (username) DO NOTHING`,
        [u.email, u.username, u.full_name, hashPassword(u.password), u.role]
      );
    }
    console.log('[migrate] Default users seeded.');
  }

  // ── Seed sample employers (only if table is empty) ────────────────────
  const { rows: [{ count: empCount }] } = await pool.query('SELECT COUNT(*) AS count FROM employers');
  if (Number(empCount) === 0) {
    console.log('[migrate] Seeding sample employer records…');
    const sampleEmployers = [
      // ── AO1: Toledo City ──────────────────────────────────────────────
      {
        assigned_view: 'AO1', employer_number: '07-1849201-4',
        employer_name: 'Toledo Carmen Copper Mining & Industrial Corp.',
        payer_type: 'Interim Payer',
        address: 'Don Andres Soriano (Lutopan), Toledo City, Cebu',
        address_line1: 'DAS Mining Complex, Lutopan', address_country: 'Philippines',
        address_state: 'Cebu', address_city: 'Toledo City',
        address_barangay: 'Don Andres Soriano (Lutopan)', address_postal_code: '6038',
        principal: 150000, penalty: 15000, interest: 7500, total_amount: 172500,
        soa_date: '2026-08-20', person_received: 'Roberto G. Santos (HR Admin)',
        employee_count: 45, status: '1st SOA Served',
      },
      {
        assigned_view: 'AO1', employer_number: '07-2938471-0',
        employer_name: 'Western Cebu Supermart & Cold Storage Inc.',
        payer_type: 'Interim Payer',
        address: 'Poblacion, Toledo City, Cebu', address_line1: 'Corner Sikatuna & Rafols St.',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Poblacion', address_postal_code: '6038',
        principal: 85000, penalty: 8500, interest: 4250, total_amount: 97750,
        soa_date: '2026-07-20', person_received: 'Maria Elena Cruz (Store Manager)',
        soa2_principal: 92000, soa2_penalty: 11040, soa2_interest: 5520, soa2_total: 108560,
        soa2_date: '2026-08-15', soa2_person_received: 'Maria Elena Cruz (Store Manager)',
        employee_count: 24, status: '2nd SOA Served',
      },
      {
        assigned_view: 'AO1', employer_number: '07-3194820-5',
        employer_name: 'Toledo City Central Pharmacy & Diagnostic Center',
        payer_type: 'Interim Payer',
        address: 'Sangi, Toledo City, Cebu', address_line1: 'National Highway, Sangi',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Sangi', address_postal_code: '6038',
        principal: 48000, penalty: 4800, interest: 2400, total_amount: 55200,
        soa_date: '2026-08-10', person_received: 'Jennifer T. Tan (Pharmacist-in-Charge)',
        employee_count: 16, status: '1st SOA Served',
      },
      {
        assigned_view: 'AO1', employer_number: '07-4820193-8',
        employer_name: 'Luray Integrated Hardware & Construction Depot',
        payer_type: 'Interim Payer',
        address: 'Luray II, Toledo City, Cebu', address_line1: 'Luray Commercial Strip',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Luray II', address_postal_code: '6038',
        principal: 110000, penalty: 11000, interest: 5500, total_amount: 126500,
        soa_date: '2026-06-15', person_received: 'Danilo F. Ramos (Proprietor)',
        soa2_principal: 118000, soa2_penalty: 14160, soa2_interest: 7080, soa2_total: 139240,
        soa2_date: '2026-07-10', soa2_person_received: 'Danilo F. Ramos',
        soa3_principal: 125000, soa3_penalty: 17500, soa3_interest: 8750, soa3_total: 151250,
        soa3_date: '2026-08-05', soa3_person_received: 'Danilo F. Ramos',
        employee_count: 19, status: '3rd SOA Served',
      },
      {
        assigned_view: 'AO1', employer_number: '07-5920184-1',
        employer_name: 'Toledo Port Hauling & Trucking Services Inc.',
        payer_type: 'Interim Payer',
        address: 'Bato, Toledo City, Cebu', address_line1: 'Toledo Wharf Road, Bato',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Bato', address_postal_code: '6038',
        principal: 210000, penalty: 21000, interest: 10500, total_amount: 241500,
        soa_date: '2026-06-01', person_received: 'Elena Rodriguez (Operations Mgr)',
        soa2_principal: 222000, soa2_penalty: 26640, soa2_interest: 13320, soa2_total: 261960,
        soa2_date: '2026-06-20', soa2_person_received: 'Elena Rodriguez (Operations Mgr)',
        soa3_principal: 235000, soa3_penalty: 32900, soa3_interest: 16450, soa3_total: 284350,
        soa3_date: '2026-07-08', soa3_person_received: 'Elena Rodriguez (Operations Mgr)',
        billing_date: '2026-07-28', billing_person_received: 'Elena Rodriguez (Operations Mgr)',
        employee_count: 32, status: 'Referred to Legal',
        legal_referral_date: '2026-08-12', handling_lawyer: 'Atty. Vanessa M. Lim',
        docket_number: 'SSS-TOL-2026-052',
        demand_letter_date: '2026-08-15', demand_person_received: 'Elena Rodriguez',
      },
      {
        assigned_view: 'AO1', employer_number: '07-6019283-7',
        employer_name: 'Toledo Golden Crest Hotel & Function Center',
        payer_type: 'Interim Payer',
        address: 'Poblacion, Toledo City, Cebu', address_line1: 'Barba St., Poblacion',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Poblacion', address_postal_code: '6038',
        principal: 120000, penalty: 12000, interest: 6000, total_amount: 138000,
        soa_date: '2026-07-01', person_received: 'Carmela S. Lim (General Manager)',
        soa2_principal: 128000, soa2_penalty: 15360, soa2_interest: 7680, soa2_total: 151040,
        soa2_date: '2026-07-22', soa2_person_received: 'Carmela S. Lim (General Manager)',
        soa3_principal: 136000, soa3_penalty: 19040, soa3_interest: 9520, soa3_total: 164560,
        soa3_date: '2026-08-08', soa3_person_received: 'Carmela S. Lim (General Manager)',
        billing_date: '2026-08-18', billing_person_received: 'Carmela S. Lim (General Manager)',
        employee_count: 28, status: 'Settled',
        payment_principal: 136000, payment_penalty: 19040,
        payment_interest: 9520, payment_total: 164560,
      },
      {
        assigned_view: 'AO1', employer_number: '07-7182930-2',
        employer_name: 'St. John Academy of Toledo City Inc.',
        payer_type: 'Regular Payer',
        address: 'Poblacion, Toledo City, Cebu', address_line1: 'D. Macapagal Highway',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Poblacion', address_postal_code: '6038',
        principal: 0, penalty: 0, interest: 0, total_amount: 0,
        employee_count: 35, status: 'Settled', coverage_date: '2012-06-01',
        person_received: 'Sister Grace Perez (Principal)',
      },
      {
        assigned_view: 'AO1', employer_number: '07-8291034-9',
        employer_name: 'Toledo Ocean View Seafood Restaurant',
        payer_type: 'Non-Paying',
        address: 'Ibo, Toledo City, Cebu', address_line1: 'Ibo Coastal Road',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Toledo City', address_barangay: 'Ibo', address_postal_code: '6038',
        principal: 65000, penalty: 6500, interest: 3250, total_amount: 74750,
        soa_date: '2026-07-05', person_received: 'Eduardo M. Tan (Managing Partner)',
        soa2_principal: 68500, soa2_penalty: 8220, soa2_interest: 4110, soa2_total: 80830,
        soa2_date: '2026-07-23', soa2_person_received: 'Eduardo M. Tan (Managing Partner)',
        soa3_principal: 72000, soa3_penalty: 10080, soa3_interest: 5040, soa3_total: 87120,
        soa3_date: '2026-08-07', soa3_person_received: 'Eduardo M. Tan (Managing Partner)',
        billing_date: '2026-08-14', billing_person_received: 'Eduardo M. Tan (Managing Partner)',
        employee_count: 12, status: 'Settled',
        payment_principal: 72000, payment_penalty: 10080,
        payment_interest: 5040, payment_total: 87120,
      },
      // ── AO2: Balamban & Asturias ──────────────────────────────────────
      {
        assigned_view: 'AO2', employer_number: '07-9382014-6',
        employer_name: 'Balamban Coastal Shipyard & Heavy Fabrication Inc.',
        payer_type: 'Interim Payer',
        address: 'Buanoy, Balamban, Cebu', address_line1: 'Shipyard Highway, Buanoy',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Balamban', address_barangay: 'Buanoy', address_postal_code: '6041',
        principal: 320000, penalty: 32000, interest: 16000, total_amount: 368000,
        soa_date: '2026-07-15', person_received: 'Engr. Victor C. Navarro (VP Operations)',
        soa2_principal: 340000, soa2_penalty: 40800, soa2_interest: 20400, soa2_total: 401200,
        soa2_date: '2026-08-12', soa2_person_received: 'Engr. Victor C. Navarro',
        employee_count: 85, status: '2nd SOA Served',
      },
      {
        assigned_view: 'AO2', employer_number: '07-1029384-3',
        employer_name: 'Asturias Sugar Planters & Hauling Transport Coop.',
        payer_type: 'Interim Payer',
        address: 'Poblacion, Asturias, Cebu', address_line1: 'Cooperative Complex, Poblacion',
        address_country: 'Philippines', address_state: 'Cebu',
        address_city: 'Asturias', address_barangay: 'Poblacion', address_postal_code: '6042',
        principal: 165000, penalty: 16500, interest: 8250, total_amount: 189750,
        soa_date: '2026-08-15', person_received: 'Rogelio M. Diaz (Coop Secretary)',
        employee_count: 42, status: '1st SOA Served',
      },
    ];

    const cols = [
      'assigned_view','employer_number','employer_name','payer_type',
      'address','address_line1','address_country','address_state','address_city',
      'address_barangay','address_postal_code',
      'principal','penalty','interest','total_amount',
      'billing_date','person_received','coverage_date','soa_date','employee_count',
      'payment_principal','payment_interest','payment_penalty','payment_total',
      'soa2_date','soa2_person_received','soa2_principal','soa2_penalty','soa2_interest','soa2_total',
      'soa3_date','soa3_person_received','soa3_principal','soa3_penalty','soa3_interest','soa3_total',
      'billing_person_received','demand_person_received',
      'legal_referral_date','demand_letter_date','demand_letter_received_date',
      'handling_lawyer','docket_number','case_date','status','forwarded_stage','forwarded_date',
    ];

    for (const emp of sampleEmployers) {
      const vals = cols.map((c) => emp[c] ?? null);
      const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
      await pool.query(
        `INSERT INTO employers (${cols.join(', ')}) VALUES (${placeholders})`,
        vals
      );
    }
    console.log(`[migrate] Seeded ${sampleEmployers.length} sample employer records.`);
  }

  console.log('[migrate] Migration complete.');
};

// ── Standalone runner ─────────────────────────────────────────────────────
if (require.main === module) {
  const { Pool } = require('pg');
  const databaseUrl =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.PG_URL;

  if (!databaseUrl) {
    console.error('[migrate] ERROR: DATABASE_URL is not set. Add it to your .env file.');
    process.exit(1);
  }

  const isLocal =
    databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');

  const standalonePool = new Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  migrate(standalonePool)
    .then(() => {
      console.log('[migrate] Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[migrate] FAILED:', err.message);
      process.exit(1);
    });
}

module.exports = { migrate };

