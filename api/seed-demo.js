/**
 * api/seed-demo.js
 * -------------------------------------------------------------------------
 * Replaces ALL employer and calendar-event rows with fresh demo data
 * (dates are regenerated relative to today). User accounts are kept.
 *
 *   npm run seed:demo
 *
 * Requires the explicit --yes flag because it deletes existing employers.
 * -------------------------------------------------------------------------
 */

'use strict';

require('dotenv').config({ quiet: true });
const { resetDemoData } = require('./migrate');

if (!process.argv.includes('--yes')) {
  console.error('This will DELETE all employers and calendar events and replace them with demo data.');
  console.error('Run again with the --yes flag:  node api/seed-demo.js --yes   (or: npm run seed:demo)');
  process.exit(1);
}

resetDemoData()
  .then(() => {
    console.log('[seed-demo] Demo data loaded. Restart or refresh the app to see it.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[seed-demo] FAILED:', err.message);
    process.exit(1);
  });
