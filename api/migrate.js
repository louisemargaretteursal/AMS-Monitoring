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

const seedSampleEmployers = async (supabase) => {
  const { count, error: countError } = await supabase
    .from('employers')
    .select('id', { count: 'exact', head: true });

  if (countError) {
    throw new Error(`Unable to check employers table: ${countError.message}`);
  }

  if (Number(count || 0) > 0) return;

  console.log('[migrate] Seeding sample employer records...');
  const sampleEmployers = [
    // AO1: Toledo City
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
    // AO2: Balamban & Asturias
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

  const { error: insertError } = await supabase
    .from('employers')
    .insert(sampleEmployers);

  if (insertError) {
    throw new Error(`Unable to seed sample employers: ${insertError.message}`);
  }
  console.log(`[migrate] Seeded ${sampleEmployers.length} sample employer records.`);
};

const migrate = async (supabase = getSupabase()) => {
  console.log('[migrate] Verifying Supabase tables...');
  await verifyTablesExist(supabase);
  await normalizeLegacyEmployerValues(supabase);
  await seedDefaultUsers(supabase);
  await seedSampleEmployers(supabase);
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

module.exports = { migrate };
