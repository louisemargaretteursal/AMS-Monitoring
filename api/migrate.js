/**
 * api/migrate.js
 * -------------------------------------------------------------------------
 * Idempotent Supabase verification & seeding script for AMS (SSS Toledo).
 *
 * Note: Supabase REST API (@supabase/supabase-js) does not run DDL statements
 * like CREATE TABLE directly. Run `supabase/schema.sql` once in the
 * Supabase Dashboard -> SQL Editor, then run `npm run migrate` or `npm start`.
 *
 * Usage:
 *   node api/migrate.js                  (standalone)
 *   require('./migrate').migrate(client) (called internally by initDb)
 * -------------------------------------------------------------------------
 */

'use strict';

require('dotenv').config();
const { getSupabase, hashPassword } = require('./db');
const { buildDemoEmployers, buildDemoCalendarEvents } = require('./demo-data');

const REQUIRED_TABLES = ['users', 'employers', 'calendar_events'];

const isMissingTableError = (error) => {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
};

const verifyTablesExist = async (supabase) => {
  for (const table of REQUIRED_TABLES) {
    const { error } = await supabase.from(table).select('id').limit(1);
    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          `Supabase table "${table}" does not exist yet.\n` +
          '  Open your Supabase Dashboard -> SQL Editor -> New Query,\n' +
          '  paste the contents of supabase/schema.sql, and click Run.'
        );
      }
      throw new Error(`Supabase check failed on table "${table}": ${error.message}`);
    }
  }

  // The "With Installment Plan" tag needs this column (added in newer schema.sql)
  const { error: planColError } = await supabase.from('employers').select('with_installment_plan').limit(1);
  if (planColError) {
    throw new Error(
      'The employers table is missing the "with_installment_plan" column.\n' +
      '  Re-run supabase/schema.sql in the Supabase SQL Editor (it is safe to run again).'
    );
  }
};

const normalizeLegacyEmployerValues = async (supabase) => {
  // Normalise legacy statuses
  const legacyStatuses = ['Not Yet Registered', 'Registered', 'Unsettled', 'Pending', ''];
  const { error: statusError } = await supabase
    .from('employers')
    .update({ status: '1st SOA Served' })
    .in('status', legacyStatuses);
  if (statusError) {
    console.warn('[migrate] Warning normalizing legacy statuses:', statusError.message);
  }

  // Normalise legacy payer_type values
  const { error: payerError } = await supabase
    .from('employers')
    .update({ payer_type: 'Non-Paying' })
    .in('payer_type', ['Special Payer', 'SP']);
  if (payerError) {
    console.warn('[migrate] Warning normalizing legacy payer types:', payerError.message);
  }
};

const seedDefaultUsers = async (supabase) => {
  const { count, error: countError } = await supabase
    .from('users')
    .select('id', { count: 'exact', head: true });

  if (countError) {
    throw new Error(`Unable to check users table: ${countError.message}`);
  }

  if (Number(count || 0) > 0) return;

  console.log('[migrate] Seeding default user accounts...');
  const seedUsers = [
    { email: 'admin@sss.gov.ph',      username: 'admin',      full_name: 'Branch Administrator',             password: 'admin123',      role: 'Admin' },
    { email: 'superadmin@sss.gov.ph', username: 'superadmin', full_name: 'System Super Administrator',       password: 'superadmin123', role: 'Super Admin' },
    { email: 'ao1@sss.gov.ph',        username: 'ao1',        full_name: 'Account Officer 1 (Toledo)',       password: 'ao1password',   role: 'Account Officer 1' },
    { email: 'ao2@sss.gov.ph',        username: 'ao2',        full_name: 'Account Officer 2 (Balamban)',     password: 'ao2password',   role: 'Account Officer 2' },
    { email: 'ao3@sss.gov.ph',        username: 'ao3',        full_name: 'Account Officer 3 (Pinamungajan)', password: 'ao3password',   role: 'Account Officer 3' },
  ].map((u) => ({
    email: u.email,
    username: u.username,
    full_name: u.full_name,
    password_hash: hashPassword(u.password),
    role: u.role,
    is_active: true,
  }));

  const { error: insertError } = await supabase
    .from('users')
    .upsert(seedUsers, { onConflict: 'username', ignoreDuplicates: true });

  if (insertError) {
    throw new Error(`Unable to seed default users: ${insertError.message}`);
  }
  console.log('[migrate] Default users seeded.');
};

/** Insert demo employers (all rows share the same keys, so no NULL-vs-default surprises). */
const insertDemoEmployers = async (supabase) => {
  const employers = buildDemoEmployers();
  const { error } = await supabase.from('employers').insert(employers);
  if (error) throw new Error(`Unable to seed sample employers: ${error.message}`);
  console.log(`[migrate] Seeded ${employers.length} sample employer records.`);
};

/** Insert demo calendar events for the admin and each account officer. */
const insertDemoCalendarEvents = async (supabase) => {
  const { data: users, error: usersError } = await supabase.from('users').select('id, username');
  if (usersError) throw new Error(`Unable to read users for calendar seeding: ${usersError.message}`);

  const idByUsername = Object.fromEntries((users || []).map((u) => [String(u.username).toLowerCase(), u.id]));
  const eventsByUser = buildDemoCalendarEvents();
  const rows = [];

  for (const [username, events] of Object.entries(eventsByUser)) {
    const ownerId = idByUsername[username];
    if (!ownerId) continue;
    for (const ev of events) {
      rows.push({
        title: ev.title,
        event_date: ev.date,
        start_time: ev.start,
        end_time: ev.end,
        description: ev.description,
        created_by: ownerId,
      });
    }
  }

  if (!rows.length) return;
  const { error } = await supabase.from('calendar_events').insert(rows);
  if (error) throw new Error(`Unable to seed sample calendar events: ${error.message}`);
  console.log(`[migrate] Seeded ${rows.length} sample calendar events.`);
};

const seedSampleEmployers = async (supabase) => {
  const { count, error: countError } = await supabase
    .from('employers')
    .select('id', { count: 'exact', head: true });

  if (countError) {
    throw new Error(`Unable to check employers table: ${countError.message}`);
  }

  if (Number(count || 0) > 0) return;

  console.log('[migrate] Seeding sample employer records...');
  await insertDemoEmployers(supabase);
};

const seedSampleCalendarEvents = async (supabase) => {
  const { count, error: countError } = await supabase
    .from('calendar_events')
    .select('id', { count: 'exact', head: true });

  if (countError) {
    throw new Error(`Unable to check calendar_events table: ${countError.message}`);
  }

  if (Number(count || 0) > 0) return;
  await insertDemoCalendarEvents(supabase);
};

/**
 * Replace ALL employers and calendar events with fresh demo data.
 * Only used by `npm run seed:demo` (never runs automatically).
 */
const resetDemoData = async (supabase = getSupabase()) => {
  await verifyTablesExist(supabase);
  await seedDefaultUsers(supabase);

  const { error: calError } = await supabase.from('calendar_events').delete().gt('id', 0);
  if (calError) throw new Error(`Unable to clear calendar events: ${calError.message}`);
  const { error: empError } = await supabase.from('employers').delete().gt('id', 0);
  if (empError) throw new Error(`Unable to clear employers: ${empError.message}`);

  await insertDemoEmployers(supabase);
  await insertDemoCalendarEvents(supabase);
};

const migrate = async (supabase = getSupabase()) => {
  console.log('[migrate] Verifying Supabase tables...');
  await verifyTablesExist(supabase);
  await normalizeLegacyEmployerValues(supabase);
  await seedDefaultUsers(supabase);
  await seedSampleEmployers(supabase);
  await seedSampleCalendarEvents(supabase);
  console.log('[migrate] Supabase verification and seeding complete.');
};

// Standalone runner (`npm run migrate` / `node api/migrate.js`)
if (require.main === module) {
  migrate()
    .then(() => {
      console.log('[migrate] Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[migrate] FAILED:', err.message);
      process.exit(1);
    });
}

module.exports = { migrate, resetDemoData };
