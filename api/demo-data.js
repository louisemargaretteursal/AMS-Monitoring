/**
 * api/demo-data.js
 * -------------------------------------------------------------------------
 * Demo / sample records for the SSS Toledo AMS so every part of the system
 * (all payer classifications, SOA stages, due & lapsed reminders, legal cases,
 * settled accounts, installment-plan tags, calendar events) can be shown.
 *
 * Dates are generated RELATIVE TO TODAY, so the 15-day compliance countdown,
 * "Due in 24h", "lapsed" badges and Reminders always look realistic.
 * -------------------------------------------------------------------------
 */

'use strict';

const pad = (n) => String(n).padStart(2, '0');
const toIsoDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Date string `days` days from today (negative = in the past). */
const dayOffset = (days) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
};

const timestampOffset = (days) => {
  const d = new Date();
  d.setHours(9, 30, 0, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString();
};

const round2 = (value) => Math.round(value * 100) / 100;

const TOWNS = {
  'Toledo City': { zip: '6038', barangays: ['Poblacion', 'Media Once', 'Luray II', 'Ibo', 'Bato', 'Sangi', 'Awihao', 'Cabitoonan'] },
  Balamban: { zip: '6041', barangays: ['Poblacion', 'Buanoy', 'Cabasiangan', 'Arpili'] },
  Asturias: { zip: '6042', barangays: ['Poblacion', 'Lunas', 'Agbanga'] },
  Pinamungajan: { zip: '6039', barangays: ['Poblacion', 'Anibong', 'Lamac'] },
  Aloguinsan: { zip: '6040', barangays: ['Poblacion', 'Olango', 'Bonbon'] },
  Tuburan: { zip: '6043', barangays: ['Poblacion', 'Amatugan', 'Kabangkalan'] },
};

const PAYER_LABEL = {
  RP: 'Regular Payer',
  IP: 'Interim Payer',
  NP: 'Non-Paying',
  NR: 'NR',
  REACT: 'REACTIVATED BY MAINTENANCE',
};

/** Amount factors per SOA stage (principal grows, penalty & interest rates step up). */
const STAGE_FACTORS = {
  1: { grow: 1.0, penalty: 0.1, interest: 0.05 },
  2: { grow: 1.07, penalty: 0.12, interest: 0.06 },
  3: { grow: 1.13, penalty: 0.14, interest: 0.07 },
};

const stageAmounts = (principal, stage) => {
  const f = STAGE_FACTORS[stage];
  const p = round2(principal * f.grow);
  const penalty = round2(p * f.penalty);
  const interest = round2(p * f.interest);
  return { principal: p, penalty, interest, total: round2(p + penalty + interest) };
};

/**
 * Spec fields:
 *  view      AO1 | AO2 | AO3
 *  town/brgy location          name        business name
 *  no        employer number   payer       RP | IP | NP | NR | REACT
 *  ees       number of employees
 *  principal base principal (1st SOA)
 *  stage     soa1 | soa2 | soa3 | legal | settled | rp
 *  upTo      (settled) last SOA stage reached before payment: 1 | 2 | 3
 *  age       days since the latest served date (drives due / lapsed badges)
 *  who       person who received the notices
 *  plan      true = tagged "With Installment Plan"
 *  paidPct   partial payment as a fraction of the latest total
 *  forwarded true = record already forwarded for the current stage
 *  lawyer / docket  (legal only)
 */
const SPECS = [
  // ───────────────────────────── AO1 · Toledo City ─────────────────────────────
  { view: 'AO1', town: 'Toledo City', brgy: 'Don Andres Soriano (Lutopan)', line: 'DAS Mining Complex, Lutopan', name: 'Toledo Carmen Copper Mining & Industrial Corp.', no: '07-1849201-4', payer: 'IP', ees: 45, principal: 150000, stage: 'soa1', age: 5, who: 'Roberto G. Santos (HR Admin)' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Poblacion', line: 'Corner Sikatuna & Rafols St.', name: 'Western Cebu Supermart & Cold Storage Inc.', no: '07-2938471-0', payer: 'IP', ees: 24, principal: 85000, stage: 'soa2', age: 18, who: 'Maria Elena Cruz (Store Manager)' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Sangi', line: 'National Highway, Sangi', name: 'Toledo City Central Pharmacy & Diagnostic Center', no: '07-3194820-5', payer: 'IP', ees: 16, principal: 48000, stage: 'soa1', age: 14, who: 'Jennifer T. Tan (Pharmacist-in-Charge)' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Luray II', line: 'Luray Commercial Strip', name: 'Luray Integrated Hardware & Construction Depot', no: '07-4820193-8', payer: 'IP', ees: 19, principal: 110000, stage: 'soa3', age: 9, who: 'Danilo F. Ramos (Proprietor)', plan: true, paidPct: 0.35 },
  { view: 'AO1', town: 'Toledo City', brgy: 'Bato', line: 'Toledo Wharf Road, Bato', name: 'Toledo Port Hauling & Trucking Services Inc.', no: '07-5920184-1', payer: 'NP', ees: 32, principal: 210000, stage: 'legal', age: 20, who: 'Elena Rodriguez (Operations Mgr)', lawyer: 'Atty. Vanessa M. Lim', docket: 'SSS-TOL-2026-052' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Poblacion', line: 'Barba St., Poblacion', name: 'Toledo Golden Crest Hotel & Function Center', no: '07-6019283-7', payer: 'IP', ees: 28, principal: 120000, stage: 'settled', upTo: 3, age: 40, who: 'Carmela S. Lim (General Manager)' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Poblacion', line: 'D. Macapagal Highway', name: 'St. John Academy of Toledo City Inc.', no: '07-7182930-2', payer: 'RP', ees: 35, stage: 'rp', who: 'Sister Grace Perez (Principal)', coverage: '2012-06-01' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Ibo', line: 'Ibo Coastal Road', name: 'Toledo Ocean View Seafood Restaurant', no: '07-8291034-9', payer: 'NP', ees: 12, principal: 65000, stage: 'soa2', age: 22, who: 'Eduardo M. Tan (Managing Partner)', forwarded: true },
  { view: 'AO1', town: 'Toledo City', brgy: 'Media Once', line: 'Magsaysay St., Media Once', name: 'Toledo Fresh Bakeshop & Pastries', no: '07-9102837-3', payer: 'NR', ees: 8, principal: 22000, stage: 'soa1', age: 3, who: 'Lorna V. Abella (Owner)' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Cabitoonan', line: 'Cabitoonan Port Area', name: 'Western Cebu Marine & Ship Services', no: '07-1120394-6', payer: 'REACT', ees: 21, principal: 98000, stage: 'soa2', age: 6, who: 'Capt. Ramon P. Villareal', plan: true, paidPct: 0.2 },
  { view: 'AO1', town: 'Toledo City', brgy: 'Poblacion', line: 'Sikatuna St., Poblacion', name: 'Sunrise Learning Center Toledo', no: '07-2231049-1', payer: 'RP', ees: 14, stage: 'rp', who: 'Teresita L. Go (Directress)', coverage: '2016-03-01' },
  { view: 'AO1', town: 'Toledo City', brgy: 'Awihao', line: 'Awihao Quarry Road', name: 'Awihao Quarry & Aggregates Corp.', no: '07-3340158-8', payer: 'NP', ees: 37, principal: 175000, stage: 'soa3', age: 25, who: 'Engr. Ricardo B. Salas' },

  // ─────────────────────────── AO2 · Balamban & Asturias ───────────────────────────
  { view: 'AO2', town: 'Balamban', brgy: 'Buanoy', line: 'Shipyard Highway, Buanoy', name: 'Balamban Coastal Shipyard & Heavy Fabrication Inc.', no: '07-9382014-6', payer: 'IP', ees: 85, principal: 320000, stage: 'soa2', age: 11, who: 'Engr. Victor C. Navarro (VP Operations)', plan: true, paidPct: 0.3 },
  { view: 'AO2', town: 'Asturias', brgy: 'Poblacion', line: 'Cooperative Complex, Poblacion', name: 'Asturias Sugar Planters & Hauling Transport Coop.', no: '07-1029384-3', payer: 'IP', ees: 42, principal: 165000, stage: 'soa1', age: 16, who: 'Rogelio M. Diaz (Coop Secretary)' },
  { view: 'AO2', town: 'Balamban', brgy: 'Cabasiangan', line: 'Cabasiangan Industrial Lot 4', name: 'Cabasiangan Garments & Apparel Manufacturing', no: '07-2048391-5', payer: 'IP', ees: 120, principal: 275000, stage: 'soa3', age: 4, who: 'Grace A. Pepito (HR Manager)' },
  { view: 'AO2', town: 'Balamban', brgy: 'Poblacion', line: 'Provincial Road, Poblacion', name: 'Balamban Steel Works & Fabrication', no: '07-3049182-0', payer: 'NP', ees: 29, principal: 240000, stage: 'legal', age: 35, who: 'Mario T. Genove (Owner)', lawyer: 'Atty. Jose Ramon C. Uy', docket: 'SSS-BAL-2026-017' },
  { view: 'AO2', town: 'Balamban', brgy: 'Arpili', line: 'Arpili Farm Road', name: 'Arpili Poultry & Livestock Farms', no: '07-4059273-2', payer: 'IP', ees: 18, principal: 54000, stage: 'settled', upTo: 1, age: 12, who: 'Nelia D. Cabahug (Farm Manager)' },
  { view: 'AO2', town: 'Asturias', brgy: 'Lunas', line: 'Lunas Market Road', name: 'Lunas Agri-Trading & Supply', no: '07-5060364-9', payer: 'NR', ees: 6, principal: 18000, stage: 'soa1', age: 8, who: 'Benjie S. Ouano (Proprietor)' },
  { view: 'AO2', town: 'Balamban', brgy: 'Buanoy', line: 'Buanoy Export Zone', name: 'Balamban Ceramics & Export Corp.', no: '07-6071455-6', payer: 'REACT', ees: 52, principal: 132000, stage: 'soa1', age: 17, who: 'Lilian R. Tabotabo (Admin Officer)' },
  { view: 'AO2', town: 'Asturias', brgy: 'Poblacion', line: 'Municipal Hall Compound', name: 'Asturias Community Multi-Purpose Cooperative', no: '07-7082546-3', payer: 'RP', ees: 26, stage: 'rp', who: 'Fe C. Rosal (Manager)', coverage: '2014-09-01' },
  { view: 'AO2', town: 'Balamban', brgy: 'Poblacion', line: 'Rizal St., Poblacion', name: 'Balamban Public Market Eatery', no: '07-8093637-0', payer: 'NP', ees: 9, principal: 38000, stage: 'soa2', age: 30, who: 'Dolores M. Ybanez (Owner)' },
  { view: 'AO2', town: 'Asturias', brgy: 'Agbanga', line: 'Agbanga Beachfront', name: 'Agbanga Beach Resort & Spa', no: '07-9104728-7', payer: 'IP', ees: 33, principal: 145000, stage: 'soa2', age: 2, who: 'Patricia L. Mendoza (Resort Manager)', plan: true, paidPct: 0.1 },

  // ───────────────── AO3 · Pinamungajan, Aloguinsan & Tuburan ─────────────────
  { view: 'AO3', town: 'Pinamungajan', brgy: 'Poblacion', line: 'National Highway, Poblacion', name: 'Pinamungajan Cement Hauling & Logistics', no: '07-1115819-4', payer: 'IP', ees: 47, principal: 205000, stage: 'soa2', age: 19, who: 'Alfredo N. Camasura (Operations Head)' },
  { view: 'AO3', town: 'Aloguinsan', brgy: 'Poblacion', line: 'Coastal Road, Poblacion', name: 'Aloguinsan Marine Resort & Dive Center', no: '07-2126910-1', payer: 'IP', ees: 22, principal: 92000, stage: 'soa1', age: 7, who: 'Cherry Ann L. Dungog (Resort Manager)' },
  { view: 'AO3', town: 'Tuburan', brgy: 'Poblacion', line: 'Osmeña St., Poblacion', name: 'Tuburan Rural Savings & Development Bank', no: '07-3138001-8', payer: 'RP', ees: 31, stage: 'rp', who: 'Marites Q. Alcoseba (Branch Head)', coverage: '2010-01-01' },
  { view: 'AO3', town: 'Tuburan', brgy: 'Kabangkalan', line: 'Kabangkalan Fishing Port', name: 'Tuburan Fishing Cooperative', no: '07-4149192-5', payer: 'NP', ees: 40, principal: 118000, stage: 'soa3', age: 15, who: 'Ernesto B. Patalinghug (Chairman)' },
  { view: 'AO3', town: 'Pinamungajan', brgy: 'Anibong', line: 'Anibong Industrial Strip', name: 'Anibong Hollow Blocks & Concrete Products', no: '07-5150283-2', payer: 'IP', ees: 15, principal: 160000, stage: 'legal', age: 12, who: 'Ruben G. Cuizon (Owner)', lawyer: 'Atty. Maria Cristina P. Dy', docket: 'SSS-PIN-2026-009' },
  { view: 'AO3', town: 'Aloguinsan', brgy: 'Olango', line: 'Olango Landing Road', name: 'Olango Seaweed Traders', no: '07-6161374-9', payer: 'NR', ees: 7, principal: 16500, stage: 'soa1', age: 1, who: 'Jocelyn P. Rubio (Proprietor)' },
  { view: 'AO3', town: 'Tuburan', brgy: 'Amatugan', line: 'Amatugan Barangay Road', name: 'Kabangkalan General Trading', no: '07-7172465-6', payer: 'REACT', ees: 19, principal: 87000, stage: 'soa3', age: 13, who: 'Vicente H. Lapac (Manager)' },
  { view: 'AO3', town: 'Pinamungajan', brgy: 'Poblacion', line: 'Public Market Complex', name: 'Pinamungajan Public Market Vendors Association', no: '07-8183556-3', payer: 'IP', ees: 44, principal: 72000, stage: 'settled', upTo: 2, age: 28, who: 'Nenita C. Gimena (President)' },
  { view: 'AO3', town: 'Aloguinsan', brgy: 'Bonbon', line: 'Bonbon Beach Strip', name: 'Bonbon Beach Hotel & Restaurant', no: '07-9194647-0', payer: 'IP', ees: 27, principal: 130000, stage: 'soa1', age: 14, who: 'Annalyn T. Bacalso (General Manager)', forwarded: true },
  { view: 'AO3', town: 'Tuburan', brgy: 'Amatugan', line: 'Amatugan Agri Park', name: 'Amatugan Agri-Ventures Inc.', no: '07-1205738-7', payer: 'NP', ees: 23, principal: 99000, stage: 'soa2', age: 9, who: 'Hernan D. Villaluz (Owner)', plan: true, paidPct: 0.15 },
  { view: 'AO3', town: 'Pinamungajan', brgy: 'Lamac', line: 'Lamac Crossing', name: 'Lamac Family Bakery & Grocery', no: '07-2216829-4', payer: 'RP', ees: 11, stage: 'rp', who: 'Susana R. Tanudtanud (Owner)', coverage: '2018-07-01' },
];

const buildEmployer = (spec, index) => {
  const town = TOWNS[spec.town];
  const e = {
    assigned_view: spec.view,
    employer_number: spec.no,
    employer_name: spec.name,
    payer_type: PAYER_LABEL[spec.payer],
    address: [spec.line, spec.town, 'Cebu', 'Philippines'].join(', '),
    address_line1: spec.line,
    address_country: 'Philippines',
    address_state: 'Cebu',
    address_city: spec.town,
    address_barangay: spec.brgy,
    address_postal_code: town.zip,
    employee_count: spec.ees,
    principal: 0, penalty: 0, interest: 0, total_amount: 0,
    billing_date: null, person_received: null, coverage_date: spec.coverage || null, soa_date: null,
    payment_principal: null, payment_interest: null, payment_penalty: null, payment_total: null,
    soa2_date: null, soa2_person_received: null, soa2_principal: 0, soa2_penalty: 0, soa2_interest: 0, soa2_total: 0,
    soa3_date: null, soa3_person_received: null, soa3_principal: 0, soa3_penalty: 0, soa3_interest: 0, soa3_total: 0,
    billing_person_received: null, demand_person_received: null,
    legal_referral_date: null, demand_letter_date: null, demand_letter_received_date: null,
    handling_lawyer: null, docket_number: null, case_date: null,
    status: '1st SOA Served',
    forwarded_stage: null, forwarded_date: null,
    with_installment_plan: Boolean(spec.plan),
    // Spread encoding dates over the last ~5 months for the "encoding activity" chart
    created_at: timestampOffset(-(index * 4 + 2)),
  };

  // Regularly paying employers: no collectibles, always Settled
  if (spec.stage === 'rp') {
    e.status = 'Settled';
    e.person_received = spec.who;
    return e;
  }

  const finalStage = spec.stage === 'soa1' ? 1
    : spec.stage === 'soa2' ? 2
      : spec.stage === 'soa3' || spec.stage === 'legal' ? 3
        : spec.upTo;

  // Date chain: latest served date = today - age; earlier SOAs are spaced backward
  const latest = spec.age;
  const dates = { 1: null, 2: null, 3: null };
  if (spec.stage === 'legal') {
    dates[3] = -(latest + 30);
    dates[2] = -(latest + 50);
    dates[1] = -(latest + 70);
  } else {
    dates[finalStage] = -latest;
    if (finalStage >= 2) dates[finalStage - 1] = -(latest + 20);
    if (finalStage === 3) dates[1] = -(latest + 40);
  }

  const a1 = stageAmounts(spec.principal, 1);
  e.principal = a1.principal;
  e.penalty = a1.penalty;
  e.interest = a1.interest;
  e.total_amount = a1.total;
  e.soa_date = dayOffset(dates[1]);
  e.person_received = spec.who;

  if (finalStage >= 2) {
    const a2 = stageAmounts(spec.principal, 2);
    e.soa2_principal = a2.principal; e.soa2_penalty = a2.penalty; e.soa2_interest = a2.interest; e.soa2_total = a2.total;
    e.soa2_date = dayOffset(dates[2]);
    e.soa2_person_received = spec.who;
  }
  if (finalStage >= 3) {
    const a3 = stageAmounts(spec.principal, 3);
    e.soa3_principal = a3.principal; e.soa3_penalty = a3.penalty; e.soa3_interest = a3.interest; e.soa3_total = a3.total;
    e.soa3_date = dayOffset(dates[3]);
    e.soa3_person_received = spec.who;
  }

  const last = stageAmounts(spec.principal, finalStage);

  if (spec.stage === 'legal') {
    e.status = 'Referred to Legal';
    e.billing_date = dayOffset(-(latest + 14));
    e.billing_person_received = spec.who;
    e.demand_letter_date = dayOffset(-(latest + 6));
    e.demand_letter_received_date = dayOffset(-(latest + 4));
    e.demand_person_received = spec.who;
    e.legal_referral_date = dayOffset(-latest);
    e.handling_lawyer = spec.lawyer;
    e.docket_number = spec.docket;
    e.case_date = dayOffset(-Math.max(1, latest - 5));
  } else if (spec.stage === 'settled') {
    e.status = 'Settled';
    e.billing_date = dayOffset(-Math.max(1, latest - 3));
    e.billing_person_received = spec.who;
    e.payment_principal = last.principal;
    e.payment_penalty = last.penalty;
    e.payment_interest = last.interest;
    e.payment_total = last.total;
  } else {
    e.status = `${['1st', '2nd', '3rd'][finalStage - 1]} SOA Served`;
    if (spec.forwarded) {
      e.forwarded_stage = `${['1st', '2nd', '3rd'][finalStage - 1]} SOA Forwarded`;
      e.forwarded_date = dayOffset(-Math.max(1, latest - 10));
    }
  }

  // Partial payments (used by accounts tagged "With Installment Plan")
  if (spec.paidPct && spec.stage !== 'settled') {
    e.payment_principal = round2(last.principal * spec.paidPct);
    e.payment_penalty = round2(last.penalty * spec.paidPct);
    e.payment_interest = round2(last.interest * spec.paidPct);
    e.payment_total = round2(e.payment_principal + e.payment_penalty + e.payment_interest);
  }

  return e;
};

/** All demo employers (every payer classification, stage and status). */
const buildDemoEmployers = () => SPECS.map(buildEmployer);

/** Demo calendar events, keyed by username of the owner. */
const buildDemoCalendarEvents = () => ({
  admin: [
    { title: 'Monthly Branch Performance Review', date: dayOffset(3), start: '09:00', end: '11:00', description: 'Review AO1-AO3 collection targets (PHP 15,000,000 branch quota) and accomplishment rates.' },
    { title: 'Legal Department Coordination Meeting', date: dayOffset(7), start: '14:00', end: '15:30', description: 'Status of accounts referred to Legal and docketed cases.' },
    { title: 'Installment Plan Approval Review', date: dayOffset(10), start: '10:00', end: '11:00', description: 'Review employers tagged With Installment Plan.' },
    { title: 'Branch Compliance Audit (Past)', date: dayOffset(-6), start: null, end: null, description: 'Quarterly SOA and demand letter audit trail check.' },
  ],
  ao1: [
    { title: 'Serve 2nd SOA - Western Cebu Supermart', date: dayOffset(1), start: '09:30', end: '10:30', description: 'Hand-deliver 2nd SOA to the Store Manager and secure signed receipt.' },
    { title: 'Field Visit: Ibo & Bato Employers', date: dayOffset(4), start: '13:00', end: '16:00', description: 'Follow-up on Ocean View Seafood and Toledo Port Hauling.' },
    { title: 'Court Hearing - Toledo Port Hauling (SSS-TOL-2026-052)', date: dayOffset(12), start: '08:30', end: '10:00', description: 'Accompany handling lawyer Atty. Vanessa M. Lim.' },
  ],
  ao2: [
    { title: 'Installment Agreement Signing - Balamban Shipyard', date: dayOffset(2), start: '10:00', end: '11:00', description: 'Sign installment plan terms with VP Operations.' },
    { title: 'Serve 1st SOA - Asturias Sugar Planters', date: dayOffset(5), start: '09:00', end: '10:00', description: 'Coop Secretary to receive 1st SOA.' },
    { title: 'Hearing - Balamban Steel Works (SSS-BAL-2026-017)', date: dayOffset(14), start: '09:00', end: '11:00', description: 'Coordinate with Atty. Jose Ramon C. Uy.' },
  ],
  ao3: [
    { title: 'Demand Letter Follow-up - Anibong Hollow Blocks', date: dayOffset(2), start: '14:00', end: '15:00', description: 'Confirm receipt of demand letter before hearing.' },
    { title: 'Field Visit: Tuburan Fishing Cooperative', date: dayOffset(6), start: '08:00', end: '12:00', description: 'Serve billing notice and discuss payment options.' },
    { title: 'Payment Collection - Amatugan Agri-Ventures', date: dayOffset(9), start: null, end: null, description: 'Collect scheduled installment payment.' },
  ],
});

module.exports = { buildDemoEmployers, buildDemoCalendarEvents, dayOffset };
