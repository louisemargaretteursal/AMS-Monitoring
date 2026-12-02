-- =========================================================================
-- AMS (SSS Toledo Branch) - Supabase Database Schema
-- =========================================================================
-- Run this script once in your Supabase Dashboard -> SQL Editor -> New Query.
-- It is idempotent (safe to run multiple times).
-- After running this SQL, start the server (`npm start`) or run `npm run migrate`
-- to automatically seed the default users and sample employer records.
-- =========================================================================

-- 1. Users table (Staff accounts for RBAC and Org Chart)
CREATE TABLE IF NOT EXISTS public.users (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT        NOT NULL UNIQUE,
  username        TEXT        NOT NULL UNIQUE,
  full_name       TEXT,
  password_hash   TEXT        NOT NULL,
  role            TEXT        NOT NULL,
  avatar_url      TEXT,
  assigned_places TEXT,
  is_active       BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Employers table (Delinquency, SOA lifecycle, Legal referral, Settlement)
CREATE TABLE IF NOT EXISTS public.employers (
  id                          BIGSERIAL     PRIMARY KEY,
  assigned_view               TEXT          NOT NULL,
  employer_number             TEXT          NOT NULL,
  employer_name               TEXT          NOT NULL,
  payer_type                  TEXT          DEFAULT 'Interim Payer',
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
  status                      TEXT          NOT NULL,
  forwarded_stage             TEXT,
  forwarded_date              DATE,
  with_installment_plan       BOOLEAN       NOT NULL DEFAULT false,
  created_at                  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- For projects that already created the table before the installment tag existed
ALTER TABLE public.employers ADD COLUMN IF NOT EXISTS with_installment_plan BOOLEAN NOT NULL DEFAULT false;

-- 3. Calendar Events table (Operations reminders & schedules)
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id          BIGSERIAL   PRIMARY KEY,
  title       TEXT        NOT NULL,
  event_date  DATE        NOT NULL,
  start_time  TIME,
  end_time    TIME,
  description TEXT,
  created_by  UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helpful indexes for dashboard and AO filtering
CREATE INDEX IF NOT EXISTS idx_employers_assigned_view ON public.employers (assigned_view);
CREATE INDEX IF NOT EXISTS idx_employers_created_at ON public.employers (created_at);
CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON public.calendar_events (event_date, start_time);
CREATE INDEX IF NOT EXISTS idx_calendar_events_created_by ON public.calendar_events (created_by);

-- Security: Enable Row Level Security (RLS) so public anon requests are blocked.
-- The Express backend uses SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS safely on the server.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

-- Refresh the Supabase API schema cache so the new tables are visible immediately.
NOTIFY pgrst, 'reload schema';

