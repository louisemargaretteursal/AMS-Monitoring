const { createClient } = require('@supabase/supabase-js');
const crypto = require('node:crypto');
require('dotenv').config();

const hashPassword = (password) =>
  crypto.createHash('sha256').update(String(password)).digest('hex');

let supabaseClient = null;

/**
 * Resolve Supabase credentials from environment variables.
 * Prefers SUPABASE_SERVICE_ROLE_KEY on the backend so RLS does not block server queries.
 */
const getSupabaseConfig = () => {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  return { url, key };
};

/**
 * Return a singleton Supabase client, validating configuration on first use.
 */
const getSupabase = () => {
  if (supabaseClient) return supabaseClient;

  const { url, key } = getSupabaseConfig();
  if (!url || !key || url.includes('your-project-ref') || key.includes('your-service-role-key')) {
    throw new Error(
      'Missing or placeholder Supabase credentials. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your .env file.'
    );
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) {
    console.warn(
      '[AMS] WARNING: SUPABASE_SERVICE_ROLE_KEY is not set; falling back to SUPABASE_KEY/ANON_KEY. ' +
      'If Row Level Security (RLS) is enabled in Supabase, server queries may be blocked.'
    );
  }

  supabaseClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return supabaseClient;
};

/**
 * Initialise the Supabase database: verify connectivity, confirm schema exists,
 * and seed initial users/sample employers if empty.
 */
const initDb = async () => {
  const supabase = getSupabase();
  const { migrate } = require('./migrate');
  await migrate(supabase);
  console.log('[AMS] Connected to Supabase successfully.');
};

module.exports = { getSupabase, initDb, hashPassword };
