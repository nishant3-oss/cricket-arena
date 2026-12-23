-- ============================================================================
-- CRICKET AUCTION ARENA — COMPLETE SUPABASE SCHEMA (DATABASE + STORAGE + RLS)
-- ============================================================================
-- Covers: Phases 01–10 + Online-First Multiplayer + Multi-Currency/Purse Management
--         + Custom League Team Counts (2–20) + Franchise Rename/Add Events
--         + Bulk 36-Column CSV Player Import Pipeline + Supabase Storage
-- Safe to run on a fresh Supabase project and idempotent on re-runs.
-- Fixes FK mismatch from 009_phase09_systems.sql (public.profiles -> user_profiles).
--
-- BULK CSV IMPORT WORKFLOW (for files like indian_batters_database.csv):
--   1. Run this entire SQL file once in Supabase SQL Editor.
--   2. In Supabase Table Editor, open `public.player_csv_import_staging` ->
--      click Insert -> Import data from CSV -> upload your 36-column CSV.
--   3. Run:  SELECT * FROM public.ingest_player_csv_staging('draft');
--      (or pass 'published' to publish immediately, and optional batch UUID).
-- ============================================================================

-- ============================================================================
-- 0. EXTENSIONS & COMMON TRIGGER HELPERS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. PHASE 01 — IDENTITY, ADMIN RBAC, SYSTEM SETTINGS & AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
  franchise_name TEXT CHECK (franchise_name IS NULL OR char_length(franchise_name) BETWEEN 2 AND 80),
  franchise_city TEXT CHECK (franchise_city IS NULL OR char_length(franchise_city) BETWEEN 2 AND 60),
  preferred_region TEXT NOT NULL DEFAULT 'Global',
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 400),
  avatar_url TEXT,
  career_level INTEGER NOT NULL DEFAULT 1 CHECK (career_level >= 1),
  career_xp INTEGER NOT NULL DEFAULT 0 CHECK (career_xp >= 0),
  reputation_points INTEGER NOT NULL DEFAULT 100 CHECK (reputation_points >= 0),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'pending')),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_step INTEGER NOT NULL DEFAULT 1,
  saved_career_auction_id UUID NULL,
  franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  franchise_emblem_url TEXT,
  franchise_tagline TEXT NOT NULL DEFAULT '',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure Phase 04 & Storage columns exist if upgrading an older DB
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS saved_career_auction_id UUID NULL,
  ADD COLUMN IF NOT EXISTS franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  ADD COLUMN IF NOT EXISTS franchise_emblem_url TEXT,
  ADD COLUMN IF NOT EXISTS franchise_tagline TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles (email);
CREATE INDEX IF NOT EXISTS idx_user_profiles_status ON public.user_profiles (account_status);

-- Auto-create user_profiles row when a user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(COALESCE(NEW.email, 'owner'), '@', 1)
  );
  IF char_length(v_name) < 2 THEN
    v_name := v_name || '_owner';
  END IF;
  v_name := LEFT(v_name, 80);

  INSERT INTO public.user_profiles (id, email, display_name)
  VALUES (NEW.id, LOWER(NEW.email), v_name)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE TABLE IF NOT EXISTS public.admin_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug IN (
    'super_admin',
    'admin',
    'player_manager',
    'league_manager',
    'auction_manager',
    'tournament_manager',
    'analyst'
  )),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  hierarchy_level INTEGER NOT NULL CHECK (hierarchy_level BETWEEN 1 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.admin_permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 80),
  role_id UUID NOT NULL REFERENCES public.admin_roles(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_role_id ON public.admin_users (role_id);
CREATE INDEX IF NOT EXISTS idx_admin_users_email ON public.admin_users (email);

CREATE TABLE IF NOT EXISTS public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('general', 'security', 'game_defaults', 'maintenance')),
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  value_type TEXT NOT NULL CHECK (value_type IN ('boolean', 'number', 'string', 'json')),
  value_json JSONB NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_settings_category ON public.system_settings (category);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_admin_id);

-- RBAC Helper Functions for RLS
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    JOIN public.admin_roles ar ON ar.id = au.role_id
    WHERE au.auth_user_id = auth.uid()
      AND au.is_active = TRUE
      AND ar.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_permission(perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users au
    JOIN public.admin_roles ar ON ar.id = au.role_id
    LEFT JOIN public.admin_role_permissions arp ON arp.role_id = ar.id
    LEFT JOIN public.admin_permissions ap ON ap.id = arp.permission_id
    WHERE au.auth_user_id = auth.uid()
      AND au.is_active = TRUE
      AND ar.is_active = TRUE
      AND (ar.slug = 'super_admin' OR ap.code = perm_code)
  );
$$;

-- ============================================================================
-- 2. PHASE 02 — PLAYER DATABASE, ATTRIBUTES, DRAFTS, IMPORTS & PHOTOS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rating_weight_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_tag TEXT NOT NULL UNIQUE,
  role_weights JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 100),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
  photo_url TEXT,
  photo_storage_path TEXT,
  date_of_birth DATE NOT NULL,
  nationality TEXT NOT NULL,
  country_of_origin TEXT NOT NULL,
  primary_role TEXT NOT NULL CHECK (primary_role IN (
    'Batter',
    'Wicketkeeper Batter',
    'Batting All-rounder',
    'Bowling All-rounder',
    'Fast Bowler',
    'Spin Bowler'
  )),
  secondary_role TEXT,
  batting_hand TEXT NOT NULL CHECK (batting_hand IN ('Right-handed', 'Left-handed')),
  bowling_arm TEXT NOT NULL CHECK (bowling_arm IN ('Right-arm', 'Left-arm', 'None')),
  bowling_style TEXT NOT NULL DEFAULT 'None',
  description TEXT NOT NULL DEFAULT '',
  biography TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN (
    'draft', 'pending_review', 'approved', 'rejected', 'published', 'archived'
  )),
  is_demo_sample BOOLEAN NOT NULL DEFAULT FALSE,
  admin_notes TEXT NOT NULL DEFAULT '',
  rating_version TEXT NOT NULL DEFAULT 'v1.0',
  overall_rating INTEGER NOT NULL DEFAULT 0 CHECK (overall_rating BETWEEN 0 AND 100),
  batting_rating INTEGER NOT NULL DEFAULT 0 CHECK (batting_rating BETWEEN 0 AND 100),
  bowling_rating INTEGER NOT NULL DEFAULT 0 CHECK (bowling_rating BETWEEN 0 AND 100),
  fielding_rating INTEGER NOT NULL DEFAULT 0 CHECK (fielding_rating BETWEEN 0 AND 100),
  fitness_rating INTEGER NOT NULL DEFAULT 0 CHECK (fitness_rating BETWEEN 0 AND 100),
  created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_players_identity UNIQUE (full_name, date_of_birth, nationality)
);

CREATE INDEX IF NOT EXISTS idx_players_status_active ON public.players (publication_status, is_active);
CREATE INDEX IF NOT EXISTS idx_players_role ON public.players (primary_role);
CREATE INDEX IF NOT EXISTS idx_players_nationality ON public.players (nationality);
CREATE INDEX IF NOT EXISTS idx_players_overall_rating ON public.players (overall_rating DESC);
CREATE INDEX IF NOT EXISTS idx_players_display_name ON public.players (display_name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_players_identity_ci
  ON public.players (LOWER(full_name), date_of_birth, LOWER(nationality));

CREATE TABLE IF NOT EXISTS public.player_attributes (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  batting_skill INTEGER NOT NULL DEFAULT 50 CHECK (batting_skill BETWEEN 0 AND 100),
  power_hitting INTEGER NOT NULL DEFAULT 50 CHECK (power_hitting BETWEEN 0 AND 100),
  batting_consistency INTEGER NOT NULL DEFAULT 50 CHECK (batting_consistency BETWEEN 0 AND 100),
  timing INTEGER NOT NULL DEFAULT 50 CHECK (timing BETWEEN 0 AND 100),
  against_pace INTEGER NOT NULL DEFAULT 50 CHECK (against_pace BETWEEN 0 AND 100),
  against_spin INTEGER NOT NULL DEFAULT 50 CHECK (against_spin BETWEEN 0 AND 100),
  finishing_ability INTEGER NOT NULL DEFAULT 50 CHECK (finishing_ability BETWEEN 0 AND 100),
  running_between_wickets INTEGER NOT NULL DEFAULT 50 CHECK (running_between_wickets BETWEEN 0 AND 100),
  bowling_skill INTEGER NOT NULL DEFAULT 30 CHECK (bowling_skill BETWEEN 0 AND 100),
  pace_or_spin_quality INTEGER NOT NULL DEFAULT 30 CHECK (pace_or_spin_quality BETWEEN 0 AND 100),
  bowling_accuracy INTEGER NOT NULL DEFAULT 30 CHECK (bowling_accuracy BETWEEN 0 AND 100),
  swing INTEGER NOT NULL DEFAULT 25 CHECK (swing BETWEEN 0 AND 100),
  seam INTEGER NOT NULL DEFAULT 25 CHECK (seam BETWEEN 0 AND 100),
  variations INTEGER NOT NULL DEFAULT 30 CHECK (variations BETWEEN 0 AND 100),
  yorker_ability INTEGER NOT NULL DEFAULT 25 CHECK (yorker_ability BETWEEN 0 AND 100),
  death_bowling INTEGER NOT NULL DEFAULT 25 CHECK (death_bowling BETWEEN 0 AND 100),
  powerplay_bowling INTEGER NOT NULL DEFAULT 25 CHECK (powerplay_bowling BETWEEN 0 AND 100),
  economy_control INTEGER NOT NULL DEFAULT 30 CHECK (economy_control BETWEEN 0 AND 100),
  wicket_taking_ability INTEGER NOT NULL DEFAULT 30 CHECK (wicket_taking_ability BETWEEN 0 AND 100),
  fielding_skill INTEGER NOT NULL DEFAULT 55 CHECK (fielding_skill BETWEEN 0 AND 100),
  catching INTEGER NOT NULL DEFAULT 55 CHECK (catching BETWEEN 0 AND 100),
  ground_fielding INTEGER NOT NULL DEFAULT 55 CHECK (ground_fielding BETWEEN 0 AND 100),
  throwing_accuracy INTEGER NOT NULL DEFAULT 55 CHECK (throwing_accuracy BETWEEN 0 AND 100),
  wicketkeeping_skill INTEGER NOT NULL DEFAULT 15 CHECK (wicketkeeping_skill BETWEEN 0 AND 100),
  fitness INTEGER NOT NULL DEFAULT 65 CHECK (fitness BETWEEN 0 AND 100),
  stamina INTEGER NOT NULL DEFAULT 65 CHECK (stamina BETWEEN 0 AND 100),
  experience INTEGER NOT NULL DEFAULT 50 CHECK (experience BETWEEN 0 AND 100),
  pressure_handling INTEGER NOT NULL DEFAULT 55 CHECK (pressure_handling BETWEEN 0 AND 100),
  leadership INTEGER NOT NULL DEFAULT 45 CHECK (leadership BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.player_market_profiles (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  base_price_amount NUMERIC(16, 2) NOT NULL DEFAULT 200000 CHECK (base_price_amount >= 0 AND base_price_amount <= 50000000000),
  base_price_currency TEXT NOT NULL DEFAULT 'USD' CHECK (base_price_currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  estimated_market_value NUMERIC(16, 2) NOT NULL DEFAULT 350000 CHECK (estimated_market_value >= 0),
  reserve_price NUMERIC(16, 2),
  expected_auction_demand TEXT NOT NULL DEFAULT 'Moderate' CHECK (expected_auction_demand IN ('Low', 'Moderate', 'High', 'Marquee')),
  player_tier TEXT NOT NULL DEFAULT 'Standard' CHECK (player_tier IN ('Standard', 'Uncommon', 'Rare', 'Elite')),
  auction_available BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_formats TEXT[] NOT NULL DEFAULT ARRAY['T20'],
  overseas_classification TEXT NOT NULL DEFAULT 'Domestic' CHECK (overseas_classification IN ('Domestic', 'Overseas')),
  contract_eligibility_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.player_market_profiles
  ALTER COLUMN base_price_amount TYPE NUMERIC(16, 2),
  ALTER COLUMN estimated_market_value TYPE NUMERIC(16, 2),
  ALTER COLUMN reserve_price TYPE NUMERIC(16, 2);
ALTER TABLE public.player_market_profiles
  DROP CONSTRAINT IF EXISTS player_market_profiles_base_price_currency_check;
ALTER TABLE public.player_market_profiles
  ADD CONSTRAINT player_market_profiles_base_price_currency_check
  CHECK (base_price_currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR'));

CREATE TABLE IF NOT EXISTS public.player_form_profiles (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  current_form INTEGER NOT NULL DEFAULT 60 CHECK (current_form BETWEEN 0 AND 100),
  recent_performance INTEGER NOT NULL DEFAULT 60 CHECK (recent_performance BETWEEN 0 AND 100),
  potential INTEGER NOT NULL DEFAULT 70 CHECK (potential BETWEEN 0 AND 100),
  injury_risk TEXT NOT NULL DEFAULT 'Low' CHECK (injury_risk IN ('Low', 'Moderate', 'Elevated')),
  fitness_condition TEXT NOT NULL DEFAULT 'Match Fit' CHECK (fitness_condition IN ('Match Fit', 'Managed Workload', 'Recovering')),
  age_category TEXT NOT NULL DEFAULT 'Prime',
  experience_level TEXT NOT NULL DEFAULT 'Domestic Regular',
  development_trajectory TEXT NOT NULL DEFAULT 'Steady',
  career_matches INTEGER NOT NULL DEFAULT 0 CHECK (career_matches >= 0),
  career_runs INTEGER NOT NULL DEFAULT 0 CHECK (career_runs >= 0),
  career_wickets INTEGER NOT NULL DEFAULT 0 CHECK (career_wickets >= 0),
  career_strike_rate NUMERIC(6, 2) NOT NULL DEFAULT 0,
  career_economy NUMERIC(5, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.player_league_eligibility (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_note TEXT NOT NULL DEFAULT '',
  UNIQUE (player_id, league_code)
);

CREATE TABLE IF NOT EXISTS public.player_season_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  season_label TEXT NOT NULL,
  base_price_amount NUMERIC(14, 2) NOT NULL CHECK (base_price_amount >= 0),
  base_price_currency TEXT NOT NULL DEFAULT 'USD',
  auction_available BOOLEAN NOT NULL DEFAULT FALSE,
  overseas_for_league BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (player_id, league_code, season_label)
);

CREATE TABLE IF NOT EXISTS public.player_draft_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL UNIQUE,
  batch_name TEXT NOT NULL CHECK (char_length(batch_name) BETWEEN 2 AND 120),
  description TEXT NOT NULL DEFAULT '',
  associated_league TEXT NOT NULL DEFAULT 'Global',
  associated_season TEXT NOT NULL DEFAULT 'Season I',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved', 'published', 'archived')),
  created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.player_draft_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.player_draft_batches(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  draft_status TEXT NOT NULL DEFAULT 'draft' CHECK (draft_status IN (
    'draft', 'pending_review', 'approved', 'rejected', 'published', 'archived'
  )),
  rejection_reason TEXT NOT NULL DEFAULT '',
  admin_notes TEXT NOT NULL DEFAULT '',
  reviewed_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (batch_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_draft_entries_batch ON public.player_draft_entries (batch_id, draft_status);
CREATE INDEX IF NOT EXISTS idx_draft_entries_player ON public.player_draft_entries (player_id);

CREATE TABLE IF NOT EXISTS public.player_revision_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.player_draft_batches(id) ON DELETE SET NULL,
  actor_admin_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  summary TEXT NOT NULL,
  diff_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_revisions_player ON public.player_revision_history (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.player_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_admin_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  batch_id UUID REFERENCES public.player_draft_batches(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  storage_path TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0,
  created_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.player_import_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.player_import_jobs(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  player_name TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL,
  raw_row JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.player_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID REFERENCES public.players(id) ON DELETE CASCADE,
  storage_bucket TEXT NOT NULL DEFAULT 'player-photos',
  storage_path TEXT NOT NULL,
  public_url TEXT,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  uploaded_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2B. BULK 36-COLUMN CSV IMPORT STAGING TABLE, INGESTION FUNCTION & FLAT VIEW
-- Matches the exact 36-column format of indian_batters_database.csv and
-- CSV_TEMPLATE_HEADERS in src/lib/csvUtils.ts.
-- Upload the CSV straight into `public.player_csv_import_staging` via Supabase
-- Table Editor (Import data from CSV), then run:
--   SELECT * FROM public.ingest_player_csv_staging('draft');
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.player_csv_import_staging (
  -- Exact 36 CSV columns (stored as TEXT so raw CSV uploads never abort mid-file)
  full_name TEXT,
  display_name TEXT,
  date_of_birth TEXT,
  nationality TEXT,
  country_of_origin TEXT,
  primary_role TEXT,
  secondary_role TEXT,
  batting_hand TEXT,
  bowling_arm TEXT,
  bowling_style TEXT,
  base_price_amount TEXT,
  base_price_currency TEXT,
  player_tier TEXT,
  overseas_classification TEXT,
  potential TEXT,
  current_form TEXT,
  batting_skill TEXT,
  power_hitting TEXT,
  batting_consistency TEXT,
  timing TEXT,
  against_pace TEXT,
  against_spin TEXT,
  finishing_ability TEXT,
  bowling_skill TEXT,
  pace_or_spin_quality TEXT,
  bowling_accuracy TEXT,
  variations TEXT,
  economy_control TEXT,
  wicket_taking_ability TEXT,
  fielding_skill TEXT,
  catching TEXT,
  wicketkeeping_skill TEXT,
  fitness TEXT,
  stamina TEXT,
  experience TEXT,
  pressure_handling TEXT,
  -- Auto-defaulted staging tracking metadata (ignored safely during CSV import)
  staging_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_status TEXT NOT NULL DEFAULT 'pending' CHECK (import_status IN ('pending', 'imported', 'duplicate', 'error')),
  error_message TEXT,
  imported_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.player_draft_batches(id) ON DELETE SET NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

-- Upgrade pre-existing player_csv_import_staging tables safely without dropping uploaded rows
ALTER TABLE public.player_csv_import_staging
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth TEXT,
  ADD COLUMN IF NOT EXISTS nationality TEXT,
  ADD COLUMN IF NOT EXISTS country_of_origin TEXT,
  ADD COLUMN IF NOT EXISTS primary_role TEXT,
  ADD COLUMN IF NOT EXISTS secondary_role TEXT,
  ADD COLUMN IF NOT EXISTS batting_hand TEXT,
  ADD COLUMN IF NOT EXISTS bowling_arm TEXT,
  ADD COLUMN IF NOT EXISTS bowling_style TEXT,
  ADD COLUMN IF NOT EXISTS base_price_amount TEXT,
  ADD COLUMN IF NOT EXISTS base_price_currency TEXT,
  ADD COLUMN IF NOT EXISTS player_tier TEXT,
  ADD COLUMN IF NOT EXISTS overseas_classification TEXT,
  ADD COLUMN IF NOT EXISTS potential TEXT,
  ADD COLUMN IF NOT EXISTS current_form TEXT,
  ADD COLUMN IF NOT EXISTS batting_skill TEXT,
  ADD COLUMN IF NOT EXISTS power_hitting TEXT,
  ADD COLUMN IF NOT EXISTS batting_consistency TEXT,
  ADD COLUMN IF NOT EXISTS timing TEXT,
  ADD COLUMN IF NOT EXISTS against_pace TEXT,
  ADD COLUMN IF NOT EXISTS against_spin TEXT,
  ADD COLUMN IF NOT EXISTS finishing_ability TEXT,
  ADD COLUMN IF NOT EXISTS bowling_skill TEXT,
  ADD COLUMN IF NOT EXISTS pace_or_spin_quality TEXT,
  ADD COLUMN IF NOT EXISTS bowling_accuracy TEXT,
  ADD COLUMN IF NOT EXISTS variations TEXT,
  ADD COLUMN IF NOT EXISTS economy_control TEXT,
  ADD COLUMN IF NOT EXISTS wicket_taking_ability TEXT,
  ADD COLUMN IF NOT EXISTS fielding_skill TEXT,
  ADD COLUMN IF NOT EXISTS catching TEXT,
  ADD COLUMN IF NOT EXISTS wicketkeeping_skill TEXT,
  ADD COLUMN IF NOT EXISTS fitness TEXT,
  ADD COLUMN IF NOT EXISTS stamina TEXT,
  ADD COLUMN IF NOT EXISTS experience TEXT,
  ADD COLUMN IF NOT EXISTS pressure_handling TEXT,
  ADD COLUMN IF NOT EXISTS staging_id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS import_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS imported_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.player_draft_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

UPDATE public.player_csv_import_staging
SET staging_id = gen_random_uuid()
WHERE staging_id IS NULL;

UPDATE public.player_csv_import_staging
SET import_status = 'pending'
WHERE import_status IS NULL OR import_status NOT IN ('pending', 'imported', 'duplicate', 'error');

ALTER TABLE public.player_csv_import_staging
  DROP CONSTRAINT IF EXISTS player_csv_import_staging_import_status_check;
ALTER TABLE public.player_csv_import_staging
  ADD CONSTRAINT player_csv_import_staging_import_status_check
  CHECK (import_status IN ('pending', 'imported', 'duplicate', 'error'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_csv_staging_staging_id ON public.player_csv_import_staging (staging_id);
CREATE INDEX IF NOT EXISTS idx_csv_staging_status ON public.player_csv_import_staging (import_status, uploaded_at);

CREATE OR REPLACE FUNCTION public.ingest_player_csv_staging(
  p_default_status TEXT DEFAULT 'draft',
  p_batch_id UUID DEFAULT NULL,
  p_actor_email TEXT DEFAULT 'supabase-bulk-import@system.local'
)
RETURNS TABLE (
  total_processed INTEGER,
  inserted_count INTEGER,
  duplicate_count INTEGER,
  error_count INTEGER,
  job_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_status TEXT;
  v_job_id UUID := gen_random_uuid();
  v_total INTEGER := 0;
  v_inserted INTEGER := 0;
  v_duplicates INTEGER := 0;
  v_errors INTEGER := 0;
  v_next_seq INTEGER := 1000;
  v_player_id UUID;
  v_player_code TEXT;

  v_full_name TEXT;
  v_display_name TEXT;
  v_dob DATE;
  v_nationality TEXT;
  v_country_origin TEXT;
  v_role_raw TEXT;
  v_primary_role TEXT;
  v_secondary_role TEXT;
  v_bat_hand TEXT;
  v_bowl_style TEXT;
  v_bowl_arm TEXT;
  v_base_price NUMERIC(16, 2);
  v_currency TEXT;
  v_tier TEXT;
  v_overseas TEXT;
  v_tier_mult NUMERIC;
  v_demand TEXT;

  v_potential INTEGER;
  v_current_form INTEGER;
  v_batting_skill INTEGER;
  v_power_hitting INTEGER;
  v_batting_consistency INTEGER;
  v_timing INTEGER;
  v_against_pace INTEGER;
  v_against_spin INTEGER;
  v_finishing_ability INTEGER;
  v_running INTEGER := 66;
  v_bowling_skill INTEGER;
  v_pace_or_spin_quality INTEGER;
  v_bowling_accuracy INTEGER;
  v_swing INTEGER;
  v_seam INTEGER;
  v_variations INTEGER;
  v_yorker INTEGER;
  v_death_bowl INTEGER;
  v_pp_bowl INTEGER;
  v_economy_control INTEGER;
  v_wicket_taking INTEGER;
  v_fielding_skill INTEGER;
  v_catching INTEGER;
  v_ground_fielding INTEGER := 65;
  v_throwing INTEGER := 64;
  v_wk_skill INTEGER;
  v_fitness INTEGER;
  v_stamina INTEGER;
  v_experience INTEGER;
  v_pressure INTEGER;
  v_leadership INTEGER := 50;

  v_bat_rating INTEGER;
  v_bowl_rating INTEGER;
  v_field_rating INTEGER;
  v_fit_rating INTEGER;
  v_mental NUMERIC;
  v_fit_mental NUMERIC;
  v_overall_rating INTEGER;
  v_age INTEGER;
  v_age_cat TEXT;
  v_exp_level TEXT;
  v_err TEXT;
BEGIN
  -- Authorize SQL Editor owners (postgres/supabase_admin), service_role, or players.manage admins
  IF NOT (
    current_user IN ('postgres', 'supabase_admin')
    OR COALESCE(auth.role(), '') = 'service_role'
    OR public.has_admin_permission('players.manage')
  ) THEN
    RAISE EXCEPTION 'Administrator permission (players.manage) or service role required to ingest player CSV staging rows.';
  END IF;

  v_status := LOWER(COALESCE(NULLIF(TRIM(p_default_status), ''), 'draft'));
  IF v_status NOT IN ('draft', 'pending_review', 'approved', 'published') THEN
    v_status := 'draft';
  END IF;

  SELECT COALESCE(
    MAX(CASE WHEN player_code ~ '^CAA-[0-9]+$' THEN substring(player_code FROM '[0-9]+')::INTEGER ELSE 1000 END),
    1000
  )
  INTO v_next_seq
  FROM public.players;

  INSERT INTO public.player_import_jobs (
    id, actor_email, batch_id, file_name, status
  ) VALUES (
    v_job_id,
    COALESCE(NULLIF(TRIM(p_actor_email), ''), 'supabase-bulk-import@system.local'),
    p_batch_id,
    'player_csv_import_staging',
    'processing'
  );

  FOR v_row IN
    SELECT *
    FROM public.player_csv_import_staging
    WHERE import_status = 'pending'
    ORDER BY uploaded_at ASC, staging_id ASC
  LOOP
    v_total := v_total + 1;
    v_err := NULL;

    BEGIN
      v_full_name := TRIM(COALESCE(v_row.full_name, ''));
      IF char_length(v_full_name) < 2 THEN
        RAISE EXCEPTION 'Missing or invalid full_name (%)', v_full_name;
      END IF;
      v_full_name := LEFT(v_full_name, 100);

      v_display_name := LEFT(COALESCE(NULLIF(TRIM(COALESCE(v_row.display_name, '')), ''), v_full_name), 80);

      IF TRIM(COALESCE(v_row.date_of_birth::TEXT, '')) !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'date_of_birth must be YYYY-MM-DD (got "%")', COALESCE(v_row.date_of_birth::TEXT, '');
      END IF;
      v_dob := TRIM(v_row.date_of_birth::TEXT)::DATE;

      v_nationality := TRIM(COALESCE(v_row.nationality, ''));
      IF v_nationality = '' THEN
        RAISE EXCEPTION 'Missing nationality';
      END IF;
      v_country_origin := COALESCE(NULLIF(TRIM(COALESCE(v_row.country_of_origin, '')), ''), v_nationality);

      -- Deduplicate case-insensitively against existing master players
      SELECT id INTO v_player_id
      FROM public.players
      WHERE LOWER(full_name) = LOWER(v_full_name)
        AND date_of_birth = v_dob
        AND LOWER(nationality) = LOWER(v_nationality)
      LIMIT 1;

      IF v_player_id IS NOT NULL THEN
        UPDATE public.player_csv_import_staging
        SET import_status = 'duplicate',
            imported_player_id = v_player_id,
            error_message = 'Matches existing player in public.players',
            processed_at = NOW()
        WHERE staging_id = v_row.staging_id;
        v_duplicates := v_duplicates + 1;
        CONTINUE;
      END IF;

      -- Normalize primary_role (accepts hyphenated forms like Wicketkeeper-Batter / Batting All-Rounder)
      v_role_raw := LOWER(regexp_replace(REPLACE(TRIM(COALESCE(v_row.primary_role, '')), '-', ' '), '\s+', ' ', 'g'));
      v_primary_role := CASE v_role_raw
        WHEN 'batter' THEN 'Batter'
        WHEN 'wicketkeeper batter' THEN 'Wicketkeeper Batter'
        WHEN 'batting all rounder' THEN 'Batting All-rounder'
        WHEN 'bowling all rounder' THEN 'Bowling All-rounder'
        WHEN 'fast bowler' THEN 'Fast Bowler'
        WHEN 'spin bowler' THEN 'Spin Bowler'
        ELSE NULL
      END;
      IF v_primary_role IS NULL THEN
        RAISE EXCEPTION 'Invalid primary_role "%"', COALESCE(v_row.primary_role, '');
      END IF;

      v_secondary_role := NULLIF(TRIM(COALESCE(v_row.secondary_role, '')), '');

      v_bat_hand := CASE LOWER(TRIM(COALESCE(v_row.batting_hand, 'right-handed')))
        WHEN 'left-handed' THEN 'Left-handed'
        WHEN 'left' THEN 'Left-handed'
        WHEN 'right-handed' THEN 'Right-handed'
        WHEN 'right' THEN 'Right-handed'
        WHEN '' THEN 'Right-handed'
        ELSE NULL
      END;
      IF v_bat_hand IS NULL THEN
        RAISE EXCEPTION 'Invalid batting_hand "%"', v_row.batting_hand;
      END IF;

      v_bowl_style := COALESCE(NULLIF(TRIM(COALESCE(v_row.bowling_style, '')), ''), 'None');
      v_bowl_arm := CASE
        WHEN LOWER(TRIM(COALESCE(v_row.bowling_arm, ''))) = 'left-arm' THEN 'Left-arm'
        WHEN LOWER(TRIM(COALESCE(v_row.bowling_arm, ''))) = 'right-arm' THEN 'Right-arm'
        WHEN LOWER(TRIM(COALESCE(v_row.bowling_arm, ''))) = 'none' THEN 'None'
        WHEN TRIM(COALESCE(v_row.bowling_arm, '')) = '' AND LOWER(v_bowl_style) = 'none' THEN 'None'
        ELSE 'Right-arm'
      END;

      v_base_price := COALESCE(NULLIF(TRIM(COALESCE(v_row.base_price_amount::TEXT, '')), '')::NUMERIC(16, 2), 200000);
      IF v_base_price < 0 OR v_base_price > 50000000000 THEN
        RAISE EXCEPTION 'Invalid base_price_amount "%"', v_row.base_price_amount::TEXT;
      END IF;

      v_currency := UPPER(COALESCE(NULLIF(TRIM(COALESCE(v_row.base_price_currency, '')), ''), 'USD'));
      IF v_currency NOT IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR') THEN
        RAISE EXCEPTION 'Unsupported base_price_currency "%"', v_currency;
      END IF;

      v_tier := CASE LOWER(COALESCE(NULLIF(TRIM(COALESCE(v_row.player_tier, '')), ''), 'standard'))
        WHEN 'elite' THEN 'Elite'
        WHEN 'rare' THEN 'Rare'
        WHEN 'uncommon' THEN 'Uncommon'
        WHEN 'standard' THEN 'Standard'
        ELSE NULL
      END;
      IF v_tier IS NULL THEN
        RAISE EXCEPTION 'Invalid player_tier "%"', v_row.player_tier;
      END IF;

      v_tier_mult := CASE v_tier WHEN 'Elite' THEN 2.2 WHEN 'Rare' THEN 1.75 WHEN 'Uncommon' THEN 1.45 ELSE 1.25 END;
      v_demand := CASE v_tier WHEN 'Elite' THEN 'Marquee' WHEN 'Rare' THEN 'High' WHEN 'Uncommon' THEN 'Moderate' ELSE 'Low' END;

      v_overseas := CASE
        WHEN LOWER(TRIM(COALESCE(v_row.overseas_classification, 'domestic'))) = 'overseas' THEN 'Overseas'
        ELSE 'Domestic'
      END;

      -- Clamp integer stats to 0..100 safely (cast ::TEXT in case an older staging table used INTEGER/NUMERIC)
      v_potential := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.potential::TEXT, '')), '')::NUMERIC, 72))::INTEGER));
      v_current_form := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.current_form::TEXT, '')), '')::NUMERIC, 65))::INTEGER));
      v_batting_skill := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.batting_skill::TEXT, '')), '')::NUMERIC, 60))::INTEGER));
      v_power_hitting := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.power_hitting::TEXT, '')), '')::NUMERIC, 58))::INTEGER));
      v_batting_consistency := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.batting_consistency::TEXT, '')), '')::NUMERIC, 60))::INTEGER));
      v_timing := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.timing::TEXT, '')), '')::NUMERIC, 60))::INTEGER));
      v_against_pace := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.against_pace::TEXT, '')), '')::NUMERIC, 58))::INTEGER));
      v_against_spin := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.against_spin::TEXT, '')), '')::NUMERIC, 58))::INTEGER));
      v_finishing_ability := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.finishing_ability::TEXT, '')), '')::NUMERIC, 56))::INTEGER));
      v_bowling_skill := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.bowling_skill::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_pace_or_spin_quality := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.pace_or_spin_quality::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_bowling_accuracy := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.bowling_accuracy::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_variations := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.variations::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_economy_control := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.economy_control::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_wicket_taking := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.wicket_taking_ability::TEXT, '')), '')::NUMERIC, 45))::INTEGER));
      v_fielding_skill := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.fielding_skill::TEXT, '')), '')::NUMERIC, 64))::INTEGER));
      v_catching := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.catching::TEXT, '')), '')::NUMERIC, 64))::INTEGER));
      v_wk_skill := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.wicketkeeping_skill::TEXT, '')), '')::NUMERIC, 15))::INTEGER));
      v_fitness := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.fitness::TEXT, '')), '')::NUMERIC, 70))::INTEGER));
      v_stamina := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.stamina::TEXT, '')), '')::NUMERIC, 70))::INTEGER));
      v_experience := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.experience::TEXT, '')), '')::NUMERIC, 55))::INTEGER));
      v_pressure := LEAST(100, GREATEST(0, ROUND(COALESCE(NULLIF(TRIM(COALESCE(v_row.pressure_handling::TEXT, '')), '')::NUMERIC, 60))::INTEGER));

      -- Role defaults for attributes not present in 36-column CSV
      v_swing := CASE WHEN v_primary_role IN ('Fast Bowler', 'Bowling All-rounder') THEN 64 ELSE 18 END;
      v_seam := CASE WHEN v_primary_role IN ('Fast Bowler', 'Bowling All-rounder') THEN 65 ELSE 18 END;
      v_yorker := CASE WHEN v_primary_role IN ('Fast Bowler', 'Bowling All-rounder') THEN 64 ELSE 22 END;
      v_death_bowl := CASE WHEN v_primary_role IN ('Fast Bowler', 'Bowling All-rounder') THEN 64 WHEN v_primary_role = 'Spin Bowler' THEN 58 ELSE 20 END;
      v_pp_bowl := CASE WHEN v_primary_role IN ('Fast Bowler', 'Bowling All-rounder') THEN 66 WHEN v_primary_role = 'Spin Bowler' THEN 56 ELSE 20 END;

      -- Exact sub-ratings matching src/lib/ratingsEngine.ts
      v_bat_rating := LEAST(100, GREATEST(0, ROUND(
        v_batting_skill * 0.24 + v_batting_consistency * 0.17 + v_timing * 0.16 +
        v_power_hitting * 0.14 + v_against_pace * 0.11 + v_against_spin * 0.10 +
        v_finishing_ability * 0.05 + v_running * 0.03
      )::INTEGER));

      IF v_primary_role = 'Spin Bowler' THEN
        v_bowl_rating := LEAST(100, GREATEST(0, ROUND(
          v_bowling_skill * 0.24 + v_pace_or_spin_quality * 0.18 + v_bowling_accuracy * 0.18 +
          v_variations * 0.16 + v_wicket_taking * 0.12 + v_economy_control * 0.12
        )::INTEGER));
      ELSE
        v_bowl_rating := LEAST(100, GREATEST(0, ROUND(
          v_bowling_skill * 0.22 + v_pace_or_spin_quality * 0.16 + v_bowling_accuracy * 0.16 +
          v_wicket_taking * 0.13 + v_economy_control * 0.11 + v_swing * 0.06 +
          v_seam * 0.06 + v_yorker * 0.05 + v_death_bowl * 0.03 + v_pp_bowl * 0.02
        )::INTEGER));
      END IF;

      v_field_rating := LEAST(100, GREATEST(0, ROUND(
        v_fielding_skill * 0.34 + v_catching * 0.28 + v_ground_fielding * 0.22 + v_throwing * 0.16
      )::INTEGER));

      v_fit_rating := LEAST(100, GREATEST(0, ROUND(v_fitness * 0.55 + v_stamina * 0.45)::INTEGER));
      v_mental := v_pressure * 0.45 + v_experience * 0.35 + v_leadership * 0.20;
      v_fit_mental := v_fit_rating * 0.55 + v_mental * 0.45;

      v_overall_rating := LEAST(100, GREATEST(0, ROUND(CASE v_primary_role
        WHEN 'Batter' THEN v_bat_rating * 0.78 + v_bowl_rating * 0.04 + v_field_rating * 0.09 + v_fit_mental * 0.09
        WHEN 'Wicketkeeper Batter' THEN v_bat_rating * 0.62 + v_field_rating * 0.06 + v_wk_skill * 0.24 + v_fit_mental * 0.08
        WHEN 'Batting All-rounder' THEN v_bat_rating * 0.54 + v_bowl_rating * 0.30 + v_field_rating * 0.08 + v_fit_mental * 0.08
        WHEN 'Bowling All-rounder' THEN v_bat_rating * 0.32 + v_bowl_rating * 0.52 + v_field_rating * 0.08 + v_fit_mental * 0.08
        WHEN 'Fast Bowler' THEN v_bat_rating * 0.07 + v_bowl_rating * 0.77 + v_field_rating * 0.07 + v_fit_mental * 0.09
        ELSE v_bat_rating * 0.08 + v_bowl_rating * 0.76 + v_field_rating * 0.07 + v_fit_mental * 0.09
      END)::INTEGER));

      v_age := GREATEST(0, DATE_PART('year', AGE(CURRENT_DATE, v_dob))::INTEGER);
      v_age_cat := CASE
        WHEN v_age <= 21 THEN 'Emerging Prospect'
        WHEN v_age <= 25 THEN 'Developing'
        WHEN v_age <= 31 THEN 'Prime'
        WHEN v_age <= 35 THEN 'Veteran'
        ELSE 'Senior Campaigner'
      END;
      v_exp_level := CASE
        WHEN v_experience >= 80 THEN 'International Veteran'
        WHEN v_experience >= 60 THEN 'Franchise Regular'
        ELSE 'Emerging Prospect'
      END;

      v_next_seq := v_next_seq + 1;
      v_player_code := 'CAA-' || v_next_seq::TEXT;
      v_player_id := gen_random_uuid();

      INSERT INTO public.players (
        id, player_code, full_name, display_name, date_of_birth, nationality, country_of_origin,
        primary_role, secondary_role, batting_hand, bowling_arm, bowling_style,
        is_active, publication_status, rating_version,
        overall_rating, batting_rating, bowling_rating, fielding_rating, fitness_rating,
        published_at
      ) VALUES (
        v_player_id, v_player_code, v_full_name, v_display_name, v_dob, v_nationality, v_country_origin,
        v_primary_role, v_secondary_role, v_bat_hand, v_bowl_arm, v_bowl_style,
        TRUE, v_status, 'v1.0',
        v_overall_rating, v_bat_rating, v_bowl_rating, v_field_rating, v_fit_rating,
        CASE WHEN v_status = 'published' THEN NOW() ELSE NULL END
      );

      INSERT INTO public.player_attributes (
        player_id, batting_skill, power_hitting, batting_consistency, timing,
        against_pace, against_spin, finishing_ability, running_between_wickets,
        bowling_skill, pace_or_spin_quality, bowling_accuracy, swing, seam,
        variations, yorker_ability, death_bowling, powerplay_bowling,
        economy_control, wicket_taking_ability, fielding_skill, catching,
        ground_fielding, throwing_accuracy, wicketkeeping_skill,
        fitness, stamina, experience, pressure_handling, leadership
      ) VALUES (
        v_player_id, v_batting_skill, v_power_hitting, v_batting_consistency, v_timing,
        v_against_pace, v_against_spin, v_finishing_ability, v_running,
        v_bowling_skill, v_pace_or_spin_quality, v_bowling_accuracy, v_swing, v_seam,
        v_variations, v_yorker, v_death_bowl, v_pp_bowl,
        v_economy_control, v_wicket_taking, v_fielding_skill, v_catching,
        v_ground_fielding, v_throwing, v_wk_skill,
        v_fitness, v_stamina, v_experience, v_pressure, v_leadership
      );

      INSERT INTO public.player_market_profiles (
        player_id, base_price_amount, base_price_currency, estimated_market_value,
        expected_auction_demand, player_tier, auction_available, overseas_classification
      ) VALUES (
        v_player_id, v_base_price, v_currency, ROUND(v_base_price * v_tier_mult, 2),
        v_demand, v_tier, (v_status = 'published'), v_overseas
      );

      INSERT INTO public.player_form_profiles (
        player_id, current_form, recent_performance, potential,
        age_category, experience_level
      ) VALUES (
        v_player_id, v_current_form, v_current_form, v_potential,
        v_age_cat, v_exp_level
      );

      IF COALESCE(p_batch_id, v_row.batch_id) IS NOT NULL THEN
        INSERT INTO public.player_draft_entries (batch_id, player_id, draft_status)
        VALUES (COALESCE(p_batch_id, v_row.batch_id), v_player_id, v_status)
        ON CONFLICT (batch_id, player_id) DO NOTHING;
      END IF;

      UPDATE public.player_csv_import_staging
      SET import_status = 'imported',
          imported_player_id = v_player_id,
          error_message = NULL,
          processed_at = NOW()
      WHERE staging_id = v_row.staging_id;

      v_inserted := v_inserted + 1;

    EXCEPTION WHEN OTHERS THEN
      v_err := SQLERRM;
      UPDATE public.player_csv_import_staging
      SET import_status = 'error',
          error_message = v_err,
          processed_at = NOW()
      WHERE staging_id = v_row.staging_id;

      INSERT INTO public.player_import_errors (
        job_id, row_number, player_name, error_message, raw_row
      ) VALUES (
        v_job_id, v_total, COALESCE(v_row.full_name, ''), v_err, to_jsonb(v_row)
      );
      v_errors := v_errors + 1;
    END;
  END LOOP;

  UPDATE public.player_import_jobs
  SET total_rows = v_total,
      created_count = v_inserted,
      duplicate_count = v_duplicates,
      error_count = v_errors,
      status = CASE WHEN v_errors > 0 AND v_inserted = 0 THEN 'failed' ELSE 'completed' END
  WHERE id = v_job_id;

  RETURN QUERY SELECT v_total, v_inserted, v_duplicates, v_errors, v_job_id;
END;
$$;

-- Flat read-only view exposing the normalized player tables in the exact 36-column CSV layout
CREATE OR REPLACE VIEW public.player_flat_catalog
WITH (security_invoker = true) AS
SELECT
  p.player_code,
  p.full_name,
  p.display_name,
  p.date_of_birth,
  p.nationality,
  p.country_of_origin,
  p.primary_role,
  p.secondary_role,
  p.batting_hand,
  p.bowling_arm,
  p.bowling_style,
  m.base_price_amount,
  m.base_price_currency,
  m.player_tier,
  m.overseas_classification,
  f.potential,
  f.current_form,
  a.batting_skill,
  a.power_hitting,
  a.batting_consistency,
  a.timing,
  a.against_pace,
  a.against_spin,
  a.finishing_ability,
  a.bowling_skill,
  a.pace_or_spin_quality,
  a.bowling_accuracy,
  a.variations,
  a.economy_control,
  a.wicket_taking_ability,
  a.fielding_skill,
  a.catching,
  a.wicketkeeping_skill,
  a.fitness,
  a.stamina,
  a.experience,
  a.pressure_handling,
  p.overall_rating,
  p.batting_rating,
  p.bowling_rating,
  p.fielding_rating,
  p.fitness_rating,
  p.publication_status,
  p.is_active,
  p.id AS player_id
FROM public.players p
LEFT JOIN public.player_attributes a ON a.player_id = p.id
LEFT JOIN public.player_market_profiles m ON m.player_id = p.id
LEFT JOIN public.player_form_profiles f ON f.player_id = p.id;

-- ============================================================================
-- 3. ONLINE-FIRST OFFICIAL LEAGUES & COMPETITIVE RANKING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.official_league_seasons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  country_or_region TEXT NOT NULL,
  cricket_format TEXT NOT NULL CHECK (cricket_format IN ('T20', 'T10', 'ODI', 'Test')),
  tier_label TEXT NOT NULL,
  accent_hex TEXT NOT NULL DEFAULT '#1E40AF',
  season_code TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'Online Season 01',
  status TEXT NOT NULL DEFAULT 'registration_open' CHECK (
    status IN ('registration_open', 'active', 'playoffs', 'scheduled', 'unavailable')
  ),
  is_ranked BOOLEAN NOT NULL DEFAULT TRUE,
  requires_online BOOLEAN NOT NULL DEFAULT TRUE,
  min_human_owners INTEGER NOT NULL DEFAULT 2 CHECK (min_human_owners >= 1),
  max_franchises INTEGER NOT NULL DEFAULT 10 CHECK (max_franchises BETWEEN 2 AND 20),
  registration_opens_at TIMESTAMPTZ,
  registration_closes_at TIMESTAMPTZ,
  season_starts_at TIMESTAMPTZ,
  purse_amount BIGINT NOT NULL CHECK (purse_amount BETWEEN 500000 AND 50000000000),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  min_squad_size INTEGER NOT NULL DEFAULT 15,
  max_squad_size INTEGER NOT NULL DEFAULT 22,
  max_overseas INTEGER NOT NULL DEFAULT 6,
  active_auction_room_id UUID,
  active_tournament_id UUID,
  unavailable_reason TEXT,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.official_league_seasons
  DROP CONSTRAINT IF EXISTS official_league_seasons_max_franchises_check,
  DROP CONSTRAINT IF EXISTS official_league_seasons_currency_check,
  DROP CONSTRAINT IF EXISTS official_league_seasons_purse_amount_check;
ALTER TABLE public.official_league_seasons
  ADD CONSTRAINT official_league_seasons_max_franchises_check CHECK (max_franchises BETWEEN 2 AND 20),
  ADD CONSTRAINT official_league_seasons_currency_check CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  ADD CONSTRAINT official_league_seasons_purse_amount_check CHECK (purse_amount BETWEEN 500000 AND 50000000000);

CREATE TABLE IF NOT EXISTS public.official_league_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  league_season_id TEXT NOT NULL REFERENCES public.official_league_seasons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  franchise_name TEXT NOT NULL,
  franchise_city TEXT NOT NULL DEFAULT '',
  franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (league_season_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_official_league_reg_user ON public.official_league_registrations (user_id);

CREATE TABLE IF NOT EXISTS public.competitive_rank_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  season_code TEXT NOT NULL DEFAULT 'ONLINE-S01',
  season_number INTEGER NOT NULL DEFAULT 1,
  ranked_rating INTEGER NOT NULL DEFAULT 1000 CHECK (ranked_rating >= 0),
  peak_rating INTEGER NOT NULL DEFAULT 1000 CHECK (peak_rating >= 0),
  rank_tier TEXT NOT NULL DEFAULT 'Silver' CHECK (
    rank_tier IN ('Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'Legend')
  ),
  division TEXT NOT NULL DEFAULT 'III' CHECK (division IN ('I', 'II', 'III')),
  ranked_wins INTEGER NOT NULL DEFAULT 0 CHECK (ranked_wins >= 0),
  ranked_losses INTEGER NOT NULL DEFAULT 0 CHECK (ranked_losses >= 0),
  ranked_ties INTEGER NOT NULL DEFAULT 0 CHECK (ranked_ties >= 0),
  ranked_auctions_completed INTEGER NOT NULL DEFAULT 0 CHECK (ranked_auctions_completed >= 0),
  ranked_tournaments_played INTEGER NOT NULL DEFAULT 0 CHECK (ranked_tournaments_played >= 0),
  ranked_championships INTEGER NOT NULL DEFAULT 0 CHECK (ranked_championships >= 0),
  win_streak INTEGER NOT NULL DEFAULT 0,
  best_win_streak INTEGER NOT NULL DEFAULT 0,
  rating_delta_last_match INTEGER NOT NULL DEFAULT 0,
  recent_form JSONB NOT NULL DEFAULT '[]'::jsonb,
  seasonal_rewards_unlocked JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_competitive_rank_rating ON public.competitive_rank_profiles (ranked_rating DESC);

CREATE TABLE IF NOT EXISTS public.seasonal_rank_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  season_code TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  final_rating INTEGER NOT NULL,
  peak_rating INTEGER NOT NULL,
  final_tier TEXT NOT NULL CHECK (
    final_tier IN ('Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Grandmaster', 'Legend')
  ),
  ranked_matches_played INTEGER NOT NULL DEFAULT 0,
  ranked_wins INTEGER NOT NULL DEFAULT 0,
  ranked_losses INTEGER NOT NULL DEFAULT 0,
  ranked_auctions_completed INTEGER NOT NULL DEFAULT 0,
  championships_won INTEGER NOT NULL DEFAULT 0,
  leaderboard_peak_rank INTEGER,
  reward_title TEXT,
  ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, season_code)
);

-- ============================================================================
-- 4. PHASE 03 — AUCTION ENGINE, MULTIPLAYER & CHALLENGE ARENA
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.auction_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  auction_format TEXT NOT NULL CHECK (auction_format IN ('mini', 'mega', 'custom')),
  league_code TEXT NOT NULL,
  season_label TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  starting_purse BIGINT NOT NULL CHECK (starting_purse BETWEEN 500000 AND 50000000000),
  min_reserve_per_empty_slot BIGINT NOT NULL DEFAULT 200000 CHECK (min_reserve_per_empty_slot >= 0),
  franchise_count INTEGER NOT NULL DEFAULT 6 CHECK (franchise_count BETWEEN 2 AND 20),
  pacing_preset TEXT NOT NULL DEFAULT 'Standard' CHECK (pacing_preset IN ('Quick', 'Standard', 'Extended', 'Custom')),
  min_squad_size INTEGER NOT NULL CHECK (min_squad_size >= 11),
  max_squad_size INTEGER NOT NULL CHECK (max_squad_size >= min_squad_size),
  max_overseas INTEGER NOT NULL DEFAULT 8,
  bid_timer_seconds INTEGER NOT NULL DEFAULT 15 CHECK (bid_timer_seconds BETWEEN 5 AND 90),
  anti_sniping_seconds INTEGER NOT NULL DEFAULT 4,
  allow_unsold_reentry BOOLEAN NOT NULL DEFAULT TRUE,
  allow_accelerated_round BOOLEAN NOT NULL DEFAULT TRUE,
  min_role_requirements JSONB NOT NULL DEFAULT '{}'::jsonb,
  bid_increment_tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.auction_configs
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS min_reserve_per_empty_slot BIGINT NOT NULL DEFAULT 200000,
  ADD COLUMN IF NOT EXISTS franchise_count INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS pacing_preset TEXT NOT NULL DEFAULT 'Standard';

CREATE TABLE IF NOT EXISTS public.challenge_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_theme TEXT NOT NULL DEFAULT 'navy-gold',
  difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Normal', 'Hard', 'Expert')),
  auction_format TEXT NOT NULL CHECK (auction_format IN ('mini', 'mega', 'custom')),
  league_code TEXT NOT NULL DEFAULT 'BBL',
  starting_purse BIGINT NOT NULL,
  min_squad_size INTEGER NOT NULL,
  max_squad_size INTEGER NOT NULL,
  max_overseas INTEGER NOT NULL,
  franchise_count INTEGER NOT NULL DEFAULT 6,
  bid_timer_seconds INTEGER NOT NULL DEFAULT 12,
  ai_difficulty TEXT NOT NULL CHECK (ai_difficulty IN ('Easy', 'Normal', 'Hard', 'Expert')),
  player_pool_rule TEXT NOT NULL DEFAULT 'all',
  tier_restrictions JSONB NOT NULL DEFAULT '[]'::jsonb,
  role_requirements JSONB NOT NULL DEFAULT '{}'::jsonb,
  objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_xp INTEGER NOT NULL DEFAULT 250,
  reward_reputation INTEGER NOT NULL DEFAULT 100,
  reward_title TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_replayable BOOLEAN NOT NULL DEFAULT TRUE,
  available_from TIMESTAMPTZ,
  available_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auction_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT 'Auction Room',
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'multiplayer', 'challenge')),
  competition_mode TEXT NOT NULL DEFAULT 'online_casual' CHECK (
    competition_mode IN ('online_ranked', 'online_casual', 'offline_practice')
  ),
  online_league_season_id TEXT REFERENCES public.official_league_seasons(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private', 'friends')),
  status TEXT NOT NULL DEFAULT 'lobby' CHECK (status IN ('lobby', 'in_progress', 'paused', 'completed', 'cancelled')),
  host_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  challenge_id UUID REFERENCES public.challenge_definitions(id) ON DELETE SET NULL,
  config_snapshot JSONB NOT NULL,
  ai_difficulty TEXT NOT NULL DEFAULT 'Normal',
  speed_preset TEXT NOT NULL DEFAULT 'Normal',
  pacing_preset TEXT NOT NULL DEFAULT 'Standard',
  current_lot_index INTEGER NOT NULL DEFAULT 0,
  current_round INTEGER NOT NULL DEFAULT 1,
  phase TEXT NOT NULL DEFAULT 'lobby',
  timeline_stage TEXT,
  auctioneer_call TEXT,
  lot_deadline_at TIMESTAMPTZ,
  lot_target_deadline_at TIMESTAMPTZ,
  stage_deadline_at TIMESTAMPTZ,
  response_deadline_at TIMESTAMPTZ,
  max_human_players INTEGER NOT NULL DEFAULT 1 CHECK (max_human_players BETWEEN 1 AND 20),
  franchise_count INTEGER NOT NULL DEFAULT 6 CHECK (franchise_count BETWEEN 2 AND 20),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  starting_purse BIGINT CHECK (starting_purse IS NULL OR (starting_purse BETWEEN 500000 AND 50000000000)),
  allow_ai_backfill BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade existing auction_rooms if created by older migrations
ALTER TABLE public.auction_rooms
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT 'Auction Room',
  ADD COLUMN IF NOT EXISTS competition_mode TEXT NOT NULL DEFAULT 'online_casual',
  ADD COLUMN IF NOT EXISTS online_league_season_id TEXT,
  ADD COLUMN IF NOT EXISTS pacing_preset TEXT NOT NULL DEFAULT 'Standard',
  ADD COLUMN IF NOT EXISTS timeline_stage TEXT,
  ADD COLUMN IF NOT EXISTS auctioneer_call TEXT,
  ADD COLUMN IF NOT EXISTS lot_target_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stage_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS response_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS franchise_count INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS starting_purse BIGINT;

ALTER TABLE public.auction_rooms
  DROP CONSTRAINT IF EXISTS auction_rooms_franchise_count_check,
  DROP CONSTRAINT IF EXISTS auction_rooms_currency_check,
  DROP CONSTRAINT IF EXISTS auction_rooms_max_human_players_check,
  DROP CONSTRAINT IF EXISTS auction_rooms_starting_purse_check;
ALTER TABLE public.auction_rooms
  ADD CONSTRAINT auction_rooms_franchise_count_check CHECK (franchise_count BETWEEN 2 AND 20),
  ADD CONSTRAINT auction_rooms_currency_check CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  ADD CONSTRAINT auction_rooms_max_human_players_check CHECK (max_human_players BETWEEN 1 AND 20),
  ADD CONSTRAINT auction_rooms_starting_purse_check CHECK (starting_purse IS NULL OR (starting_purse BETWEEN 500000 AND 50000000000));

CREATE INDEX IF NOT EXISTS idx_auction_rooms_code ON public.auction_rooms (room_code);
CREATE INDEX IF NOT EXISTS idx_auction_rooms_status ON public.auction_rooms (status, visibility);
CREATE INDEX IF NOT EXISTS idx_auction_rooms_league ON public.auction_rooms (online_league_season_id);

CREATE TABLE IF NOT EXISTS public.auction_franchises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  franchise_code TEXT NOT NULL,
  franchise_name TEXT NOT NULL CHECK (char_length(franchise_name) BETWEEN 2 AND 60),
  city TEXT NOT NULL DEFAULT '' CHECK (char_length(city) <= 60),
  accent_hex TEXT NOT NULL DEFAULT '#1E40AF',
  controller_type TEXT NOT NULL CHECK (controller_type IN ('human_solo', 'human_multiplayer', 'ai')),
  owner_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ai_persona_id TEXT,
  initial_purse BIGINT NOT NULL CHECK (initial_purse BETWEEN 0 AND 50000000000),
  remaining_purse BIGINT NOT NULL CHECK (remaining_purse >= 0),
  total_spent BIGINT NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  squad_count INTEGER NOT NULL DEFAULT 0,
  overseas_count INTEGER NOT NULL DEFAULT 0,
  role_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, franchise_code)
);

ALTER TABLE public.auction_franchises
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.auction_room_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  franchise_id UUID REFERENCES public.auction_franchises(id) ON DELETE SET NULL,
  state TEXT NOT NULL DEFAULT 'joined',
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.auction_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE RESTRICT,
  lot_order INTEGER NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  is_accelerated BOOLEAN NOT NULL DEFAULT FALSE,
  base_price BIGINT NOT NULL,
  current_bid BIGINT NOT NULL DEFAULT 0,
  highest_franchise_id UUID REFERENCES public.auction_franchises(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'active', 'final_call', 'sold', 'unsold')),
  sold_price BIGINT,
  sold_to_franchise_id UUID REFERENCES public.auction_franchises(id) ON DELETE SET NULL,
  passed_franchise_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_auction_lots_order ON public.auction_lots (auction_id, lot_order);

CREATE TABLE IF NOT EXISTS public.auction_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  franchise_id UUID NOT NULL REFERENCES public.auction_franchises(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  controller_type TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  is_auto_bid BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_bids_lot ON public.auction_bids (lot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.auction_shortlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, user_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.auction_auto_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES public.auction_lots(id) ON DELETE CASCADE,
  franchise_id UUID NOT NULL REFERENCES public.auction_franchises(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  max_amount BIGINT NOT NULL CHECK (max_amount > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, lot_id, franchise_id)
);

CREATE TABLE IF NOT EXISTS public.challenge_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES public.challenge_definitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (
    status IN ('not_started', 'in_progress', 'completed', 'failed', 'expired', 'reward_claimed')
  ),
  objective_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_xp_granted INTEGER NOT NULL DEFAULT 0,
  reward_reputation_granted INTEGER NOT NULL DEFAULT 0,
  reward_claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES public.auction_rooms(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'ROOM_CREATED',
    'AUCTION_STARTED',
    'LOT_INTRODUCED',
    'BID_PLACED',
    'FINAL_CALL',
    'PLAYER_SOLD',
    'PLAYER_UNSOLD',
    'ACCELERATED_ROUND',
    'AUCTION_PAUSED',
    'AUCTION_RESUMED',
    'AUCTION_COMPLETED',
    'PARTICIPANT_JOINED',
    'PARTICIPANT_LEFT',
    'PARTICIPANT_RECONNECTED',
    'ADMIN_ECONOMY_UPDATED',
    'FRANCHISE_UPDATED'
  )),
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.auction_events
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.auction_events
  DROP CONSTRAINT IF EXISTS auction_events_event_type_check;
ALTER TABLE public.auction_events
  ADD CONSTRAINT auction_events_event_type_check CHECK (event_type IN (
    'ROOM_CREATED',
    'AUCTION_STARTED',
    'LOT_INTRODUCED',
    'BID_PLACED',
    'FINAL_CALL',
    'PLAYER_SOLD',
    'PLAYER_UNSOLD',
    'ACCELERATED_ROUND',
    'AUCTION_PAUSED',
    'AUCTION_RESUMED',
    'AUCTION_COMPLETED',
    'PARTICIPANT_JOINED',
    'PARTICIPANT_LEFT',
    'PARTICIPANT_RECONNECTED',
    'ADMIN_ECONOMY_UPDATED',
    'FRANCHISE_UPDATED'
  ));

CREATE INDEX IF NOT EXISTS idx_auction_events_room ON public.auction_events (auction_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.saved_solo_draft_configs (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  config_json JSONB NOT NULL,
  custom_currency TEXT CHECK (custom_currency IS NULL OR custom_currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  custom_starting_purse BIGINT CHECK (custom_starting_purse IS NULL OR (custom_starting_purse BETWEEN 500000 AND 50000000000)),
  custom_franchise_count INTEGER CHECK (custom_franchise_count IS NULL OR (custom_franchise_count BETWEEN 2 AND 20)),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.saved_solo_draft_configs
  ADD COLUMN IF NOT EXISTS custom_currency TEXT,
  ADD COLUMN IF NOT EXISTS custom_starting_purse BIGINT,
  ADD COLUMN IF NOT EXISTS custom_franchise_count INTEGER;

-- ============================================================================
-- 5. PHASE 04 — AI FRANCHISE INTELLIGENCE, GAME HUB & NOTIFICATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_personas (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  archetype TEXT NOT NULL,
  description TEXT NOT NULL,
  risk_tolerance NUMERIC(5,3) NOT NULL DEFAULT 0.500,
  bidding_aggression NUMERIC(5,3) NOT NULL DEFAULT 0.500,
  budget_discipline NUMERIC(5,3) NOT NULL DEFAULT 0.500,
  bidding_war_propensity NUMERIC(5,3) NOT NULL DEFAULT 0.400,
  overpay_limit_pct NUMERIC(6,2) NOT NULL DEFAULT 12.00,
  short_term_vs_long_term NUMERIC(5,3) NOT NULL DEFAULT 0.500,
  preferred_age_min INTEGER NOT NULL DEFAULT 21,
  preferred_age_max INTEGER NOT NULL DEFAULT 33,
  preferred_tiers JSONB NOT NULL DEFAULT '["Elite","Rare","Uncommon","Standard"]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_personality_weights (
  persona_id TEXT PRIMARY KEY REFERENCES public.ai_personas(id) ON DELETE CASCADE,
  batter_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  wicketkeeper_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  batting_allrounder_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  bowling_allrounder_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  fast_bowler_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  spin_bowler_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  overseas_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  potential_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  form_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  experience_weight NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_franchise_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NULL,
  franchise_id TEXT NOT NULL,
  franchise_name TEXT NOT NULL,
  persona_id TEXT NOT NULL REFERENCES public.ai_personas(id),
  difficulty TEXT NOT NULL DEFAULT 'Normal',
  target_squad_size INTEGER NOT NULL DEFAULT 6,
  pursue_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  failed_bid_count INTEGER NOT NULL DEFAULT 0,
  heavy_early_spend BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_valuation_configs (
  id TEXT PRIMARY KEY DEFAULT 'global',
  overall_rating_weight NUMERIC(5,3) NOT NULL DEFAULT 0.340,
  role_rating_weight NUMERIC(5,3) NOT NULL DEFAULT 0.240,
  potential_weight NUMERIC(5,3) NOT NULL DEFAULT 0.140,
  form_weight NUMERIC(5,3) NOT NULL DEFAULT 0.120,
  experience_fitness_weight NUMERIC(5,3) NOT NULL DEFAULT 0.160,
  scarcity_multiplier NUMERIC(5,3) NOT NULL DEFAULT 1.180,
  squad_need_boost NUMERIC(5,3) NOT NULL DEFAULT 1.240,
  competition_inflation_factor NUMERIC(5,3) NOT NULL DEFAULT 1.080,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_strategy_configs (
  difficulty TEXT PRIMARY KEY,
  valuation_accuracy NUMERIC(5,3) NOT NULL DEFAULT 0.850,
  valuation_noise_pct NUMERIC(5,3) NOT NULL DEFAULT 0.080,
  max_purse_share_single_player NUMERIC(5,3) NOT NULL DEFAULT 0.450,
  reserve_safety_multiplier NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  adaptation_speed NUMERIC(5,3) NOT NULL DEFAULT 0.650,
  late_phase_bargain_hunter BOOLEAN NOT NULL DEFAULT TRUE,
  pivot_after_outbid_count INTEGER NOT NULL DEFAULT 3,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_decision_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id TEXT NOT NULL,
  lot_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  franchise_id TEXT NOT NULL,
  franchise_name TEXT NOT NULL,
  persona_id TEXT NOT NULL,
  persona_name TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  auction_phase TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('BID', 'PASS', 'WITHDRAW', 'PIVOT', 'WAIT')),
  bid_amount NUMERIC(14,2) NULL,
  estimated_valuation NUMERIC(14,2) NOT NULL,
  max_allowed_bid NUMERIC(14,2) NOT NULL,
  need_score NUMERIC(5,2) NOT NULL,
  reason_code TEXT NOT NULL,
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_decision_logs_auction ON public.ai_decision_logs (auction_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ai_auction_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id TEXT NOT NULL,
  franchise_id TEXT NOT NULL,
  franchise_name TEXT NOT NULL,
  persona_id TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  players_targeted INTEGER NOT NULL DEFAULT 0,
  bids_placed INTEGER NOT NULL DEFAULT 0,
  bids_won INTEGER NOT NULL DEFAULT 0,
  failed_pursuits INTEGER NOT NULL DEFAULT 0,
  total_spent NUMERIC(14,2) NOT NULL DEFAULT 0,
  initial_purse NUMERIC(14,2) NOT NULL DEFAULT 0,
  purse_utilization_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  avg_purchase_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  role_balance_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_performance_metrics (
  persona_id TEXT PRIMARY KEY REFERENCES public.ai_personas(id) ON DELETE CASCADE,
  auctions_participated INTEGER NOT NULL DEFAULT 0,
  total_bids_placed INTEGER NOT NULL DEFAULT 0,
  lots_won INTEGER NOT NULL DEFAULT 0,
  avg_purchase_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  avg_purse_utilization_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  avg_role_balance_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.game_home_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  hero_headline TEXT NOT NULL DEFAULT 'OWN THE TEAM. CONTROL THE AUCTION. CLAIM THE TROPHY.',
  hero_subheadline TEXT NOT NULL DEFAULT 'Compete in live online auctions, manage your franchise, and climb global ranked leagues.',
  announcement_title TEXT NOT NULL DEFAULT 'Online Competitive Season Live',
  announcement_body TEXT NOT NULL DEFAULT 'Official leagues, ranked matchmaking, friends presence, and competitive leaderboards are now open.',
  promo_banner_text TEXT NOT NULL DEFAULT 'New Online Season: Register your franchise in an Official League.',
  promo_banner_cta_label TEXT NOT NULL DEFAULT 'Enter Challenge Arena',
  promo_banner_cta_route TEXT NOT NULL DEFAULT '/challenges',
  featured_modes JSONB NOT NULL DEFAULT '["solo","multiplayer","challenge","quick","custom"]'::jsonb,
  visible_lobby_modes JSONB NOT NULL DEFAULT '["career","auction","tournament","multiplayer","challenge","custom","franchise","records"]'::jsonb,
  featured_player_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  hero_backdrop_url TEXT,
  featured_challenge_id TEXT NULL,
  visible_league_codes JSONB NOT NULL DEFAULT '["IPL","WPL","PSL","BBL","SA20","CPL","ILT20","THE_HUNDRED","BPL","LPL","MLC"]'::jsonb,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.game_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL CHECK (
    event_type IN ('daily_challenge', 'weekly_challenge', 'featured_challenge', 'limited_event', 'multiplayer_spotlight')
  ),
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  description TEXT NOT NULL,
  reward_summary TEXT NOT NULL,
  target_route TEXT NOT NULL DEFAULT '/challenges',
  challenge_id TEXT NULL,
  starts_at TIMESTAMPTZ NULL,
  ends_at TIMESTAMPTZ NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  priority INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.game_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN ('auction_invite', 'challenge_completed', 'reward_claimed', 'league_unlocked', 'event', 'system')
  ),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_route TEXT NULL,
  action_label TEXT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_notifications_user ON public.game_notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.game_notification_reads (
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  notification_id UUID NOT NULL REFERENCES public.game_notifications(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, notification_id)
);

-- ============================================================================
-- 6. PHASE 05 — FRANCHISE HQ, SQUADS, LINEUPS, STRATEGY & AUCTION PACING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.squad_rule_configs (
  league_code TEXT PRIMARY KEY,
  league_name TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'Season I',
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  starting_purse NUMERIC(16,2) NOT NULL DEFAULT 4500000,
  min_reserve_per_slot NUMERIC(16,2) NOT NULL DEFAULT 150000,
  min_squad_size INTEGER NOT NULL DEFAULT 11,
  max_squad_size INTEGER NOT NULL DEFAULT 22,
  max_overseas INTEGER NOT NULL DEFAULT 4,
  playing_xi_size INTEGER NOT NULL DEFAULT 11,
  min_wicketkeepers INTEGER NOT NULL DEFAULT 1,
  min_bowlers INTEGER NOT NULL DEFAULT 3,
  max_substitutes INTEGER NOT NULL DEFAULT 4,
  allow_impact_player BOOLEAN NOT NULL DEFAULT TRUE,
  allow_player_release BOOLEAN NOT NULL DEFAULT TRUE,
  release_refund_pct NUMERIC(5,2) NOT NULL DEFAULT 80.00,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.franchise_squads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL REFERENCES public.squad_rule_configs(league_code),
  season_label TEXT NOT NULL DEFAULT 'Season I',
  franchise_name TEXT NOT NULL,
  franchise_city TEXT NULL,
  franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  starting_purse NUMERIC(16,2) NOT NULL DEFAULT 4500000,
  remaining_purse NUMERIC(16,2) NOT NULL DEFAULT 4500000,
  total_spent NUMERIC(16,2) NOT NULL DEFAULT 0,
  refunded_amount NUMERIC(16,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, league_code, season_label)
);

CREATE TABLE IF NOT EXISTS public.franchise_player_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  squad_id UUID NOT NULL REFERENCES public.franchise_squads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  league_code TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'Season I',
  auction_id TEXT NOT NULL,
  auction_title TEXT NOT NULL,
  purchase_price NUMERIC(16,2) NOT NULL CHECK (purchase_price >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released')),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ NULL,
  release_reason TEXT NULL,
  refund_amount NUMERIC(16,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_franchise_assignments_user_status
  ON public.franchise_player_assignments (user_id, status, acquired_at DESC);

CREATE TABLE IF NOT EXISTS public.franchise_financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  squad_id UUID NULL REFERENCES public.franchise_squads(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('acquisition', 'release_refund', 'purse_allocation', 'retention_adjustment')
  ),
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount NUMERIC(16,2) NOT NULL CHECK (amount >= 0),
  balance_after NUMERIC(16,2) NOT NULL CHECK (balance_after >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  player_id TEXT NULL,
  player_name TEXT NULL,
  player_role TEXT NULL,
  auction_id TEXT NULL,
  auction_title TEXT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_franchise_tx_user_created
  ON public.franchise_financial_transactions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.franchise_player_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.franchise_player_assignments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  player_role TEXT NOT NULL,
  league_code TEXT NOT NULL,
  purchase_price NUMERIC(16,2) NOT NULL,
  refund_amount NUMERIC(16,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR')),
  reason TEXT NOT NULL,
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.franchise_playing_xis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  squad_id UUID NULL REFERENCES public.franchise_squads(id) ON DELETE SET NULL,
  league_code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  substitute_assignment_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  impact_assignment_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.franchise_lineup_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lineup_id UUID NOT NULL REFERENCES public.franchise_playing_xis(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.franchise_player_assignments(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  batting_order INTEGER NOT NULL CHECK (batting_order >= 1 AND batting_order <= 11),
  is_captain BOOLEAN NOT NULL DEFAULT FALSE,
  is_vice_captain BOOLEAN NOT NULL DEFAULT FALSE,
  is_wicketkeeper BOOLEAN NOT NULL DEFAULT FALSE,
  is_bowling_option BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (lineup_id, batting_order),
  UNIQUE (lineup_id, assignment_id)
);

CREATE TABLE IF NOT EXISTS public.franchise_strategies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  batting_approach TEXT NOT NULL DEFAULT 'Balanced' CHECK (batting_approach IN ('Aggressive', 'Balanced', 'Conservative')),
  bowling_approach TEXT NOT NULL DEFAULT 'Balanced' CHECK (bowling_approach IN ('Pace-focused', 'Spin-focused', 'Balanced')),
  team_philosophy TEXT NOT NULL DEFAULT 'Balanced' CHECK (team_philosophy IN ('Youth development', 'Experienced', 'Balanced', 'Star-driven')),
  powerplay_note TEXT NOT NULL DEFAULT '',
  death_overs_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, league_code)
);

CREATE TABLE IF NOT EXISTS public.franchise_chemistry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  overall_score INTEGER NOT NULL CHECK (overall_score >= 0 AND overall_score <= 100),
  rating_modifier NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  factors JSONB NOT NULL DEFAULT '[]'::jsonb,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, league_code)
);

CREATE TABLE IF NOT EXISTS public.auction_pacing_configs (
  preset TEXT PRIMARY KEY CHECK (preset IN ('Quick', 'Standard', 'Extended', 'Custom')),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  target_lot_seconds INTEGER NOT NULL CHECK (target_lot_seconds >= 30 AND target_lot_seconds <= 1800),
  stage_durations JSONB NOT NULL,
  bid_response_seconds INTEGER NOT NULL CHECK (bid_response_seconds >= 6 AND bid_response_seconds <= 120),
  final_call_response_seconds INTEGER NOT NULL CHECK (final_call_response_seconds >= 3 AND final_call_response_seconds <= 45),
  anti_sniping_seconds INTEGER NOT NULL CHECK (anti_sniping_seconds >= 2 AND anti_sniping_seconds <= 30),
  allow_early_conclusion BOOLEAN NOT NULL DEFAULT TRUE,
  accelerated_factor NUMERIC(4,2) NOT NULL DEFAULT 0.60,
  ai_delay_scale NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  ai_thinking_by_difficulty JSONB NOT NULL,
  auctioneer_calls_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sound_effects_enabled_by_default BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auction_lot_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  lot_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  pacing_preset TEXT NOT NULL,
  target_lot_seconds INTEGER NOT NULL,
  actual_duration_ms INTEGER NOT NULL,
  bid_count INTEGER NOT NULL DEFAULT 0,
  ai_withdrawals_count INTEGER NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL CHECK (outcome IN ('sold', 'unsold')),
  base_price NUMERIC(14,2) NOT NULL,
  final_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_lot_timings_preset
  ON public.auction_lot_timings (pacing_preset, created_at DESC);

CREATE TABLE IF NOT EXISTS public.auction_decision_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id TEXT NOT NULL,
  lot_id TEXT NOT NULL,
  franchise_id TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  pacing_preset TEXT NOT NULL,
  timeline_stage TEXT NOT NULL,
  decision_action TEXT NOT NULL,
  thinking_delay_ms INTEGER NOT NULL,
  response_elapsed_ms INTEGER NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auction_stage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id TEXT NOT NULL,
  lot_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  auctioneer_call TEXT NOT NULL,
  entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. PHASE 06 — TOURNAMENTS, VENUES, MATCH SIMULATION & SCORECARDS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.venues_pitches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  pitch_type TEXT NOT NULL CHECK (pitch_type IN ('Batting Paradise', 'Green Seam', 'Turning Track', 'Balanced Deck')),
  default_weather TEXT NOT NULL CHECK (default_weather IN ('Clear Skies', 'Overcast & Swing', 'Humid Evening', 'Dry Heat')),
  pace_assist NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  spin_assist NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  batting_ease NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  boundary_factor NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  dew_likelihood NUMERIC(4,2) NOT NULL DEFAULT 0.25,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.simulation_configs (
  id TEXT PRIMARY KEY DEFAULT 'global',
  run_rate_scale NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  wicket_frequency_scale NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  pace_pitch_bias NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  spin_pitch_bias NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  weather_swing_factor NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  dew_chase_factor NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  chemistry_impact_weight NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  format_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  commentary_templates JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'Season I',
  league_code TEXT NOT NULL,
  league_name TEXT NOT NULL,
  cricket_format TEXT NOT NULL CHECK (cricket_format IN ('T20', 'T10', 'ODI', 'Test')),
  tournament_format TEXT NOT NULL CHECK (tournament_format IN (
    'round_robin', 'double_round_robin', 'group_stage', 'playoffs', 'semi_final_final', 'league_playoffs', 'custom'
  )),
  competition_mode TEXT NOT NULL DEFAULT 'online_casual' CHECK (
    competition_mode IN ('online_ranked', 'online_casual', 'offline_practice')
  ),
  online_league_season_id TEXT REFERENCES public.official_league_seasons(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'league_stage', 'playoffs', 'completed', 'archived')),
  points_win INTEGER NOT NULL DEFAULT 2,
  points_tie INTEGER NOT NULL DEFAULT 1,
  points_nr INTEGER NOT NULL DEFAULT 1,
  points_loss INTEGER NOT NULL DEFAULT 0,
  tie_breaker_order JSONB NOT NULL DEFAULT '["nrr","head_to_head","wins"]'::jsonb,
  qualification_slots INTEGER NOT NULL DEFAULT 4,
  created_by_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  champion_team_id TEXT,
  champion_team_name TEXT,
  player_of_tournament_id TEXT,
  player_of_tournament_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS competition_mode TEXT NOT NULL DEFAULT 'online_casual',
  ADD COLUMN IF NOT EXISTS online_league_season_id TEXT;

CREATE TABLE IF NOT EXISTS public.tournament_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_key TEXT NOT NULL,
  franchise_name TEXT NOT NULL,
  city TEXT NOT NULL,
  accent_hex TEXT NOT NULL DEFAULT '#1E40AF',
  controller_type TEXT NOT NULL CHECK (controller_type IN ('human', 'ai')),
  owner_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ai_persona_id TEXT,
  group_name TEXT NOT NULL DEFAULT 'Group A',
  chemistry_modifier NUMERIC(4,2) NOT NULL DEFAULT 0.00,
  batting_approach TEXT NOT NULL DEFAULT 'Balanced',
  bowling_approach TEXT NOT NULL DEFAULT 'Balanced',
  roster_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  playing_xi_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (tournament_id, team_key)
);

CREATE TABLE IF NOT EXISTS public.tournament_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  stage_order INTEGER NOT NULL,
  stage_code TEXT NOT NULL,
  stage_name TEXT NOT NULL,
  stage_type TEXT NOT NULL CHECK (stage_type IN ('league', 'group', 'qualifier', 'eliminator', 'semi_final', 'final')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed'))
);

CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  stage_code TEXT NOT NULL,
  stage_label TEXT NOT NULL,
  match_number INTEGER NOT NULL,
  cricket_format TEXT NOT NULL CHECK (cricket_format IN ('T20', 'T10', 'ODI', 'Test')),
  home_team_key TEXT NOT NULL,
  away_team_key TEXT NOT NULL,
  venue_id UUID REFERENCES public.venues_pitches(id) ON DELETE SET NULL,
  pitch_type TEXT NOT NULL,
  weather_condition TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'toss', 'in_progress', 'completed')),
  presentation_mode TEXT NOT NULL DEFAULT 'over_by_over' CHECK (presentation_mode IN ('instant', 'over_by_over', 'ball_by_ball')),
  deterministic_seed INTEGER NOT NULL,
  toss_winner_key TEXT,
  toss_decision TEXT CHECK (toss_decision IN ('bat', 'bowl')),
  winner_team_key TEXT,
  is_tie BOOLEAN NOT NULL DEFAULT FALSE,
  is_draw BOOLEAN NOT NULL DEFAULT FALSE,
  super_over_played BOOLEAN NOT NULL DEFAULT FALSE,
  super_over_summary TEXT,
  result_summary TEXT,
  player_of_match_id TEXT,
  player_of_match_name TEXT,
  revealed_innings_index INTEGER NOT NULL DEFAULT 0,
  revealed_over_index INTEGER NOT NULL DEFAULT 0,
  revealed_ball_index INTEGER NOT NULL DEFAULT 0,
  is_result_locked BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.match_innings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  batting_team_key TEXT NOT NULL,
  bowling_team_key TEXT NOT NULL,
  total_runs INTEGER NOT NULL DEFAULT 0,
  wickets_lost INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  extras_total INTEGER NOT NULL DEFAULT 0,
  target_runs INTEGER,
  declared BOOLEAN NOT NULL DEFAULT FALSE,
  all_out BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (match_id, innings_number)
);

CREATE TABLE IF NOT EXISTS public.match_overs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  bowler_id TEXT NOT NULL,
  bowler_name TEXT NOT NULL,
  runs_conceded INTEGER NOT NULL DEFAULT 0,
  wickets_taken INTEGER NOT NULL DEFAULT 0,
  summary_balls JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (match_id, innings_number, over_number)
);

CREATE TABLE IF NOT EXISTS public.match_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  sequence_index INTEGER NOT NULL,
  over_number INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  striker_id TEXT NOT NULL,
  non_striker_id TEXT NOT NULL,
  bowler_id TEXT NOT NULL,
  runs_batter INTEGER NOT NULL DEFAULT 0,
  runs_extras INTEGER NOT NULL DEFAULT 0,
  extra_type TEXT CHECK (extra_type IN ('none', 'wide', 'no_ball', 'bye', 'leg_bye')),
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  dismissal_type TEXT,
  dismissed_player_id TEXT,
  commentary TEXT NOT NULL,
  cumulative_runs INTEGER NOT NULL,
  cumulative_wickets INTEGER NOT NULL,
  UNIQUE (match_id, innings_number, sequence_index)
);

CREATE TABLE IF NOT EXISTS public.match_scorecard_batting (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  batting_order INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  balls INTEGER NOT NULL DEFAULT 0,
  fours INTEGER NOT NULL DEFAULT 0,
  sixes INTEGER NOT NULL DEFAULT 0,
  dismissal_text TEXT NOT NULL DEFAULT 'not out',
  is_out BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.match_scorecard_bowling (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  maidens INTEGER NOT NULL DEFAULT 0,
  runs_conceded INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  wides INTEGER NOT NULL DEFAULT 0,
  no_balls INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.tournament_standings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  team_key TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT 'Group A',
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  ties_or_nr INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  runs_for INTEGER NOT NULL DEFAULT 0,
  balls_faced INTEGER NOT NULL DEFAULT 0,
  runs_against INTEGER NOT NULL DEFAULT 0,
  balls_bowled INTEGER NOT NULL DEFAULT 0,
  net_run_rate NUMERIC(6,3) NOT NULL DEFAULT 0.000,
  recent_form JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (tournament_id, team_key)
);

CREATE TABLE IF NOT EXISTS public.tournament_player_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  team_key TEXT NOT NULL,
  team_name TEXT NOT NULL,
  matches INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  balls_faced INTEGER NOT NULL DEFAULT 0,
  highest_score INTEGER NOT NULL DEFAULT 0,
  fifties INTEGER NOT NULL DEFAULT 0,
  hundreds INTEGER NOT NULL DEFAULT 0,
  fours INTEGER NOT NULL DEFAULT 0,
  sixes INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  balls_bowled INTEGER NOT NULL DEFAULT 0,
  runs_conceded INTEGER NOT NULL DEFAULT 0,
  best_bowling_wickets INTEGER NOT NULL DEFAULT 0,
  best_bowling_runs INTEGER NOT NULL DEFAULT 999,
  mvp_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  UNIQUE (tournament_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.tournament_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  reward_key TEXT NOT NULL,
  xp_granted INTEGER NOT NULL DEFAULT 0,
  reputation_granted INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, reward_key)
);

CREATE INDEX IF NOT EXISTS idx_matches_tournament_stage ON public.matches (tournament_id, stage_code, match_number);
CREATE INDEX IF NOT EXISTS idx_standings_tournament_pts ON public.tournament_standings (tournament_id, points DESC, net_run_rate DESC);
CREATE INDEX IF NOT EXISTS idx_player_stats_tournament ON public.tournament_player_stats (tournament_id, runs DESC, wickets DESC);

-- ============================================================================
-- 8. PHASE 08 — MULTI-SEASON CAREER MODE, PLAYER LIFECYCLE & LEGACY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.career_configs (
  id TEXT PRIMARY KEY DEFAULT 'global',
  config_json JSONB NOT NULL,
  updated_by_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.career_saves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  career_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'completed')),
  franchise_name TEXT NOT NULL,
  franchise_city TEXT NOT NULL,
  franchise_short_code TEXT NOT NULL,
  franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  franchise_accent_hex TEXT NOT NULL DEFAULT '#1E40AF',
  team_philosophy TEXT NOT NULL DEFAULT 'Balanced',
  batting_approach TEXT NOT NULL DEFAULT 'Balanced',
  bowling_approach TEXT NOT NULL DEFAULT 'Balanced',
  league_code TEXT NOT NULL DEFAULT 'BBL',
  current_season_number INTEGER NOT NULL DEFAULT 1,
  current_stage TEXT NOT NULL DEFAULT 'season_announcement',
  franchise_level TEXT NOT NULL DEFAULT 'Emerging Franchise',
  reputation_score INTEGER NOT NULL DEFAULT 100,
  career_xp INTEGER NOT NULL DEFAULT 0,
  current_purse BIGINT NOT NULL DEFAULT 4500000,
  starting_purse BIGINT NOT NULL DEFAULT 4500000,
  currency TEXT NOT NULL DEFAULT 'USD',
  active_auction_id TEXT,
  active_tournament_id TEXT,
  unlocked_league_codes TEXT[] NOT NULL DEFAULT ARRAY['BBL', 'IPL']::TEXT[],
  state_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_career_saves_user ON public.career_saves (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.career_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  league_code TEXT NOT NULL,
  current_stage TEXT NOT NULL,
  auction_id TEXT,
  tournament_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  summary_json JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (career_id, season_number)
);

CREATE TABLE IF NOT EXISTS public.career_season_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  stage_code TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.career_retention_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  franchise_key TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('retained', 'released', 'expired', 'retired')),
  retention_cost BIGINT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, season_number, franchise_key, player_id)
);

CREATE TABLE IF NOT EXISTS public.career_player_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  effective_age INTEGER NOT NULL,
  attribute_deltas JSONB NOT NULL DEFAULT '{}'::JSONB,
  form_modifier INTEGER NOT NULL DEFAULT 0,
  experience_added INTEGER NOT NULL DEFAULT 0,
  seasons_played INTEGER NOT NULL DEFAULT 0,
  career_matches INTEGER NOT NULL DEFAULT 0,
  career_runs INTEGER NOT NULL DEFAULT 0,
  career_wickets INTEGER NOT NULL DEFAULT 0,
  is_retired BOOLEAN NOT NULL DEFAULT FALSE,
  retired_season INTEGER,
  retirement_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.career_player_development_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  phase_label TEXT NOT NULL,
  overall_before INTEGER NOT NULL,
  overall_after INTEGER NOT NULL,
  deltas_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.career_player_retirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  age_at_retirement INTEGER NOT NULL,
  reason TEXT NOT NULL,
  tribute_summary TEXT NOT NULL,
  final_stats_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  retired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.career_trophy_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  tournament_id TEXT NOT NULL,
  tournament_name TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  league_code TEXT NOT NULL,
  cricket_format TEXT NOT NULL,
  captain_name TEXT NOT NULL,
  final_opponent TEXT NOT NULL,
  result_summary TEXT NOT NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, tournament_id)
);

CREATE TABLE IF NOT EXISTS public.career_reputation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  reputation_after INTEGER NOT NULL,
  level_after TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.career_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  horizon TEXT NOT NULL CHECK (horizon IN ('short_term', 'seasonal', 'long_term')),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  target_value INTEGER NOT NULL,
  current_value INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  reward_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  reward_xp INTEGER NOT NULL DEFAULT 0,
  reward_reputation INTEGER NOT NULL DEFAULT 0,
  UNIQUE (career_id, season_number, code)
);

CREATE TABLE IF NOT EXISTS public.career_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  reward_key TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, reward_key)
);

CREATE TABLE IF NOT EXISTS public.career_league_unlocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES public.career_saves(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  unlocked_season INTEGER NOT NULL,
  unlock_reason TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (career_id, league_code)
);

CREATE TABLE IF NOT EXISTS public.career_youth_intakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL,
  season_tag TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  approval_status TEXT NOT NULL DEFAULT 'pending_review',
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 9. PHASE 09 — FACILITIES, SCOUTING, TRAINING, MEDICAL, CONTRACTS & SETTINGS
-- (All FKs properly reference public.user_profiles(id))
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.franchise_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  facility_key TEXT NOT NULL CHECK (facility_key IN ('training', 'scouting', 'medical', 'youth_academy', 'analytics')),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 5),
  total_invested BIGINT NOT NULL DEFAULT 0,
  last_upgraded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, facility_key)
);

CREATE TABLE IF NOT EXISTS public.scouting_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  scouting_tier INTEGER NOT NULL DEFAULT 1 CHECK (scouting_tier >= 1 AND scouting_tier <= 5),
  accuracy_pct INTEGER NOT NULL DEFAULT 55 CHECK (accuracy_pct >= 20 AND accuracy_pct <= 100),
  shortlisted BOOLEAN NOT NULL DEFAULT FALSE,
  watchlisted BOOLEAN NOT NULL DEFAULT FALSE,
  target_max_bid BIGINT,
  scout_notes TEXT DEFAULT '',
  scouted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.training_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  focus_key TEXT NOT NULL,
  intensity TEXT NOT NULL CHECK (intensity IN ('Light', 'Standard', 'Intense')),
  facility_level INTEGER NOT NULL DEFAULT 1,
  cost_amount BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  succeeded BOOLEAN NOT NULL DEFAULT TRUE,
  fatigue_delta INTEGER NOT NULL DEFAULT 0,
  fitness_delta INTEGER NOT NULL DEFAULT 0,
  deltas JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.player_medical_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  fitness_score INTEGER NOT NULL DEFAULT 88 CHECK (fitness_score >= 0 AND fitness_score <= 100),
  fatigue_score INTEGER NOT NULL DEFAULT 14 CHECK (fatigue_score >= 0 AND fatigue_score <= 100),
  injury_status TEXT NOT NULL DEFAULT 'Fit' CHECK (injury_status IN ('Fit', 'Minor Knock', 'Strained', 'Injured', 'Rehab')),
  injury_name TEXT,
  severity TEXT CHECK (severity IN ('Minor', 'Moderate', 'Severe')),
  recovery_matches_remaining INTEGER NOT NULL DEFAULT 0,
  recovery_total_matches INTEGER NOT NULL DEFAULT 0,
  eligible_for_xi BOOLEAN NOT NULL DEFAULT TRUE,
  eligible_for_training BOOLEAN NOT NULL DEFAULT TRUE,
  match_performance_modifier NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  last_event_note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, player_id)
);

CREATE TABLE IF NOT EXISTS public.player_contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  league_code TEXT NOT NULL DEFAULT 'BBL',
  auction_purchase_price BIGINT NOT NULL DEFAULT 0,
  annual_salary BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  total_seasons INTEGER NOT NULL DEFAULT 3,
  seasons_remaining INTEGER NOT NULL DEFAULT 3,
  retention_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  renewal_cost BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Expiring', 'Renewed', 'Released', 'Expired')),
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, assignment_id)
);

CREATE TABLE IF NOT EXISTS public.user_game_settings (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  music_volume INTEGER NOT NULL DEFAULT 35 CHECK (music_volume >= 0 AND music_volume <= 100),
  sfx_volume INTEGER NOT NULL DEFAULT 75 CHECK (sfx_volume >= 0 AND sfx_volume <= 100),
  sound_muted BOOLEAN NOT NULL DEFAULT FALSE,
  commentary_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  animation_level TEXT NOT NULL DEFAULT 'full' CHECK (animation_level IN ('full', 'reduced', 'minimal')),
  reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
  interface_scale TEXT NOT NULL DEFAULT 'standard' CHECK (interface_scale IN ('compact', 'standard', 'comfortable')),
  high_contrast_hud BOOLEAN NOT NULL DEFAULT FALSE,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'en-GB', 'en-AU', 'hi-LATN')),
  notify_auction_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  notify_match_results BOOLEAN NOT NULL DEFAULT TRUE,
  notify_medical_reports BOOLEAN NOT NULL DEFAULT TRUE,
  notify_contract_expiry BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.game_pause_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('auction', 'match', 'tournament', 'career')),
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  route TEXT NOT NULL,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  paused_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, mode, entity_id)
);

CREATE TABLE IF NOT EXISTS public.admin_gameplay_systems_config (
  id TEXT PRIMARY KEY DEFAULT 'global',
  config JSONB NOT NULL,
  notification_templates JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 10. SOCIAL, PRESENCE, FRIENDS, INVITES, MATCHMAKING & MODERATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.owner_presence (
  user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'online' CHECK (
    status IN ('online', 'in_lobby', 'in_auction', 'in_match', 'in_career', 'offline')
  ),
  activity_label TEXT NOT NULL DEFAULT 'In Lobby',
  room_id TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.friend_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_user_id <> recipient_user_id),
  UNIQUE (requester_user_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_friend_relations_users ON public.friend_relations (requester_user_id, recipient_user_id, status);

CREATE TABLE IF NOT EXISTS public.multiplayer_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('auction_room', 'online_league', 'tournament')),
  sender_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL,
  target_code TEXT,
  target_title TEXT NOT NULL,
  league_code TEXT NOT NULL DEFAULT 'IPL',
  competition_mode TEXT NOT NULL DEFAULT 'online_casual' CHECK (
    competition_mode IN ('online_ranked', 'online_casual', 'offline_practice')
  ),
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_multiplayer_invites_recipient ON public.multiplayer_invites (recipient_user_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.matchmaking_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  queue_type TEXT NOT NULL CHECK (queue_type IN ('ranked_auction', 'casual_auction', 'ranked_league')),
  league_code TEXT NOT NULL,
  auction_format TEXT NOT NULL CHECK (auction_format IN ('mini', 'mega', 'custom')),
  ranked_rating INTEGER NOT NULL DEFAULT 1000,
  status TEXT NOT NULL DEFAULT 'searching' CHECK (status IN ('searching', 'matched', 'cancelled')),
  matched_room_id TEXT,
  matched_room_code TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_matchmaking_tickets_search ON public.matchmaking_tickets (status, queue_type, league_code);

CREATE TABLE IF NOT EXISTS public.player_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN ('collusion', 'harassment', 'match_manipulation', 'impersonation', 'bug_abuse')
  ),
  context_type TEXT NOT NULL CHECK (context_type IN ('auction', 'tournament', 'lobby', 'profile')),
  context_id TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'dismissed')),
  admin_resolution_note TEXT,
  reviewed_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_reports_status ON public.player_reports (status, created_at DESC);

-- ============================================================================
-- 11. AUTOMATIC updated_at TRIGGERS
-- ============================================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'admin_users', 'system_settings', 'rating_weight_configs',
    'players', 'player_attributes', 'player_market_profiles', 'player_form_profiles',
    'player_season_profiles', 'player_draft_batches', 'player_draft_entries',
    'official_league_seasons', 'competitive_rank_profiles', 'auction_configs',
    'challenge_definitions', 'auction_rooms', 'auction_franchises', 'auction_lots', 'challenge_attempts',
    'ai_personas', 'ai_personality_weights', 'ai_franchise_profiles',
    'ai_valuation_configs', 'ai_strategy_configs', 'ai_performance_metrics',
    'game_home_config', 'game_events', 'squad_rule_configs', 'franchise_squads',
    'franchise_playing_xis', 'franchise_strategies', 'auction_pacing_configs',
    'venues_pitches', 'simulation_configs', 'tournaments', 'matches',
    'career_configs', 'career_saves', 'career_player_states',
    'franchise_facilities', 'scouting_assignments', 'player_medical_states',
    'player_contracts', 'user_game_settings', 'admin_gameplay_systems_config',
    'friend_relations', 'matchmaking_tickets', 'player_reports'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- 12. ROW LEVEL SECURITY (RLS) POLICIES FOR ALL TABLES
-- ============================================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'admin_roles', 'admin_permissions', 'admin_role_permissions',
    'admin_users', 'system_settings', 'audit_logs', 'rating_weight_configs',
    'players', 'player_attributes', 'player_market_profiles', 'player_form_profiles',
    'player_league_eligibility', 'player_season_profiles', 'player_draft_batches',
    'player_draft_entries', 'player_revision_history', 'player_import_jobs',
    'player_import_errors', 'player_photos', 'player_csv_import_staging', 'official_league_seasons',
    'official_league_registrations', 'competitive_rank_profiles', 'seasonal_rank_history',
    'auction_configs', 'challenge_definitions', 'auction_rooms', 'auction_franchises',
    'auction_room_participants', 'auction_lots', 'auction_bids', 'auction_events', 'auction_shortlists',
    'auction_auto_bids', 'challenge_attempts', 'saved_solo_draft_configs',
    'ai_personas', 'ai_personality_weights', 'ai_franchise_profiles',
    'ai_valuation_configs', 'ai_strategy_configs', 'ai_decision_logs',
    'ai_auction_history', 'ai_performance_metrics', 'game_home_config',
    'game_events', 'game_notifications', 'game_notification_reads',
    'squad_rule_configs', 'franchise_squads', 'franchise_player_assignments',
    'franchise_financial_transactions', 'franchise_player_releases',
    'franchise_playing_xis', 'franchise_lineup_players', 'franchise_strategies',
    'franchise_chemistry', 'auction_pacing_configs', 'auction_lot_timings',
    'auction_decision_timings', 'auction_stage_events', 'venues_pitches',
    'simulation_configs', 'tournaments', 'tournament_teams', 'tournament_stages',
    'matches', 'match_innings', 'match_overs', 'match_deliveries',
    'match_scorecard_batting', 'match_scorecard_bowling', 'tournament_standings',
    'tournament_player_stats', 'tournament_reward_claims', 'career_configs',
    'career_saves', 'career_seasons', 'career_season_events',
    'career_retention_decisions', 'career_player_states',
    'career_player_development_logs', 'career_player_retirements',
    'career_trophy_records', 'career_reputation_logs', 'career_objectives',
    'career_rewards', 'career_league_unlocks', 'career_youth_intakes',
    'franchise_facilities', 'scouting_assignments', 'training_logs',
    'player_medical_states', 'player_contracts', 'user_game_settings',
    'game_pause_states', 'admin_gameplay_systems_config', 'owner_presence',
    'friend_relations', 'multiplayer_invites', 'matchmaking_tickets', 'player_reports'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END;
$$;

-- --- User Profiles & Admin RBAC ---
DROP POLICY IF EXISTS "user_profiles_select_own_or_admin" ON public.user_profiles;
CREATE POLICY "user_profiles_select_own_or_admin" ON public.user_profiles
  FOR SELECT USING (auth.uid() = id OR public.has_admin_permission('users.read'));

DROP POLICY IF EXISTS "user_profiles_insert_self" ON public.user_profiles;
CREATE POLICY "user_profiles_insert_self" ON public.user_profiles
  FOR INSERT WITH CHECK (
    auth.uid() = id AND career_level = 1 AND career_xp = 0
    AND reputation_points = 100 AND account_status = 'active'
  );

DROP POLICY IF EXISTS "user_profiles_update_own_safe" ON public.user_profiles;
CREATE POLICY "user_profiles_update_own_safe" ON public.user_profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND career_level = (SELECT career_level FROM public.user_profiles WHERE id = auth.uid())
    AND career_xp = (SELECT career_xp FROM public.user_profiles WHERE id = auth.uid())
    AND reputation_points = (SELECT reputation_points FROM public.user_profiles WHERE id = auth.uid())
    AND account_status = (SELECT account_status FROM public.user_profiles WHERE id = auth.uid())
  );

DROP POLICY IF EXISTS "user_profiles_admin_manage" ON public.user_profiles;
CREATE POLICY "user_profiles_admin_manage" ON public.user_profiles
  FOR ALL USING (public.has_admin_permission('users.manage'))
  WITH CHECK (public.has_admin_permission('users.manage'));

DROP POLICY IF EXISTS "admin_roles_read" ON public.admin_roles;
CREATE POLICY "admin_roles_read" ON public.admin_roles FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_permissions_read" ON public.admin_permissions;
CREATE POLICY "admin_permissions_read" ON public.admin_permissions FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_role_permissions_read" ON public.admin_role_permissions;
CREATE POLICY "admin_role_permissions_read" ON public.admin_role_permissions FOR SELECT USING (public.is_active_admin());

DROP POLICY IF EXISTS "admin_users_read" ON public.admin_users;
CREATE POLICY "admin_users_read" ON public.admin_users
  FOR SELECT USING (auth_user_id = auth.uid() OR public.has_admin_permission('roles.manage'));

DROP POLICY IF EXISTS "admin_users_super_admin_write" ON public.admin_users;
CREATE POLICY "admin_users_super_admin_write" ON public.admin_users
  FOR ALL USING (public.has_admin_permission('roles.manage'))
  WITH CHECK (public.has_admin_permission('roles.manage'));

DROP POLICY IF EXISTS "system_settings_public_read" ON public.system_settings;
CREATE POLICY "system_settings_public_read" ON public.system_settings
  FOR SELECT USING (is_public = TRUE OR public.is_active_admin());

DROP POLICY IF EXISTS "system_settings_admin_write" ON public.system_settings;
CREATE POLICY "system_settings_admin_write" ON public.system_settings
  FOR ALL USING (public.has_admin_permission('settings.manage'))
  WITH CHECK (public.has_admin_permission('settings.manage'));

DROP POLICY IF EXISTS "audit_logs_admin_read" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_read" ON public.audit_logs
  FOR SELECT USING (public.has_admin_permission('audit.read'));

DROP POLICY IF EXISTS "audit_logs_admin_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_insert" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_active_admin());

-- --- Players & Drafts ---
DROP POLICY IF EXISTS "players_select_published_only" ON public.players;
CREATE POLICY "players_select_published_only" ON public.players
  FOR SELECT USING (
    (publication_status = 'published' AND is_active = TRUE)
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

DROP POLICY IF EXISTS "players_admin_write" ON public.players;
CREATE POLICY "players_admin_write" ON public.players
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_attributes_select_published" ON public.player_attributes;
CREATE POLICY "player_attributes_select_published" ON public.player_attributes
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE)
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

DROP POLICY IF EXISTS "player_attributes_admin_write" ON public.player_attributes;
CREATE POLICY "player_attributes_admin_write" ON public.player_attributes
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_market_select_published" ON public.player_market_profiles;
CREATE POLICY "player_market_select_published" ON public.player_market_profiles
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE)
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

DROP POLICY IF EXISTS "player_market_admin_write" ON public.player_market_profiles;
CREATE POLICY "player_market_admin_write" ON public.player_market_profiles
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_form_select_published" ON public.player_form_profiles;
CREATE POLICY "player_form_select_published" ON public.player_form_profiles
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE)
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

DROP POLICY IF EXISTS "player_form_admin_write" ON public.player_form_profiles;
CREATE POLICY "player_form_admin_write" ON public.player_form_profiles
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_eligibility_select_published" ON public.player_league_eligibility;
CREATE POLICY "player_eligibility_select_published" ON public.player_league_eligibility
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE)
    OR public.has_admin_permission('players.manage')
  );

DROP POLICY IF EXISTS "player_eligibility_admin_write" ON public.player_league_eligibility;
CREATE POLICY "player_eligibility_admin_write" ON public.player_league_eligibility
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_season_select_published" ON public.player_season_profiles;
CREATE POLICY "player_season_select_published" ON public.player_season_profiles
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.players p WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE)
    OR public.has_admin_permission('players.manage')
  );

DROP POLICY IF EXISTS "player_season_admin_write" ON public.player_season_profiles;
CREATE POLICY "player_season_admin_write" ON public.player_season_profiles
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "draft_batches_admin_only" ON public.player_draft_batches;
CREATE POLICY "draft_batches_admin_only" ON public.player_draft_batches
  FOR ALL USING (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "draft_entries_admin_only" ON public.player_draft_entries;
CREATE POLICY "draft_entries_admin_only" ON public.player_draft_entries
  FOR ALL USING (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "revision_history_admin_only" ON public.player_revision_history;
CREATE POLICY "revision_history_admin_only" ON public.player_revision_history
  FOR ALL USING (public.has_admin_permission('players.manage') OR public.has_admin_permission('drafts.manage'))
  WITH CHECK (public.has_admin_permission('players.manage') OR public.has_admin_permission('drafts.manage'));

DROP POLICY IF EXISTS "import_jobs_admin_only" ON public.player_import_jobs;
CREATE POLICY "import_jobs_admin_only" ON public.player_import_jobs
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "import_errors_admin_only" ON public.player_import_errors;
CREATE POLICY "import_errors_admin_only" ON public.player_import_errors
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "csv_staging_admin_only" ON public.player_csv_import_staging;
CREATE POLICY "csv_staging_admin_only" ON public.player_csv_import_staging
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "player_photos_public_read" ON public.player_photos;
CREATE POLICY "player_photos_public_read" ON public.player_photos FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "player_photos_admin_write" ON public.player_photos;
CREATE POLICY "player_photos_admin_write" ON public.player_photos
  FOR ALL USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "rating_weights_admin_only" ON public.rating_weight_configs;
CREATE POLICY "rating_weights_admin_only" ON public.rating_weight_configs
  FOR ALL USING (public.has_admin_permission('players.manage') OR public.has_admin_permission('settings.manage'))
  WITH CHECK (public.has_admin_permission('settings.manage'));

-- --- Official Leagues & Competitive Rank ---
DROP POLICY IF EXISTS "official_leagues_read" ON public.official_league_seasons;
CREATE POLICY "official_leagues_read" ON public.official_league_seasons FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "official_leagues_admin_write" ON public.official_league_seasons;
CREATE POLICY "official_leagues_admin_write" ON public.official_league_seasons
  FOR ALL USING (public.has_admin_permission('leagues.manage'))
  WITH CHECK (public.has_admin_permission('leagues.manage'));

DROP POLICY IF EXISTS "official_league_reg_read" ON public.official_league_registrations;
CREATE POLICY "official_league_reg_read" ON public.official_league_registrations FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "official_league_reg_self_write" ON public.official_league_registrations;
CREATE POLICY "official_league_reg_self_write" ON public.official_league_registrations
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "rank_profiles_public_leaderboard" ON public.competitive_rank_profiles;
CREATE POLICY "rank_profiles_public_leaderboard" ON public.competitive_rank_profiles FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "rank_history_read_own_or_admin" ON public.seasonal_rank_history;
CREATE POLICY "rank_history_read_own_or_admin" ON public.seasonal_rank_history
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR public.has_admin_permission('analytics.read'));

-- --- Auctions & Challenges ---
DROP POLICY IF EXISTS "auction_configs_read" ON public.auction_configs;
CREATE POLICY "auction_configs_read" ON public.auction_configs FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_configs_admin_write" ON public.auction_configs;
CREATE POLICY "auction_configs_admin_write" ON public.auction_configs
  FOR ALL USING (public.has_admin_permission('auctions.manage'))
  WITH CHECK (public.has_admin_permission('auctions.manage'));

DROP POLICY IF EXISTS "challenges_view_active" ON public.challenge_definitions;
CREATE POLICY "challenges_view_active" ON public.challenge_definitions
  FOR SELECT USING (is_active = TRUE OR public.has_admin_permission('auctions.manage'));

DROP POLICY IF EXISTS "auction_rooms_view" ON public.auction_rooms;
CREATE POLICY "auction_rooms_view" ON public.auction_rooms
  FOR SELECT USING (
    visibility = 'public'
    OR host_user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.auction_room_participants p WHERE p.auction_id = auction_rooms.id AND p.user_id = auth.uid())
    OR public.has_admin_permission('auctions.manage')
  );

DROP POLICY IF EXISTS "auction_franchises_view" ON public.auction_franchises;
CREATE POLICY "auction_franchises_view" ON public.auction_franchises FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_participants_view" ON public.auction_room_participants;
CREATE POLICY "auction_participants_view" ON public.auction_room_participants FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_lots_view" ON public.auction_lots;
CREATE POLICY "auction_lots_view" ON public.auction_lots FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_bids_view" ON public.auction_bids;
CREATE POLICY "auction_bids_view" ON public.auction_bids FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_events_view" ON public.auction_events;
CREATE POLICY "auction_events_view" ON public.auction_events FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "auction_shortlists_own" ON public.auction_shortlists;
CREATE POLICY "auction_shortlists_own" ON public.auction_shortlists
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "auction_auto_bids_own" ON public.auction_auto_bids;
CREATE POLICY "auction_auto_bids_own" ON public.auction_auto_bids
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "challenge_attempts_own" ON public.challenge_attempts;
CREATE POLICY "challenge_attempts_own" ON public.challenge_attempts
  FOR SELECT USING (user_id = auth.uid() OR public.has_admin_permission('analytics.read'));

DROP POLICY IF EXISTS "saved_solo_draft_own" ON public.saved_solo_draft_configs;
CREATE POLICY "saved_solo_draft_own" ON public.saved_solo_draft_configs
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- --- Game Hub & Notifications ---
DROP POLICY IF EXISTS "game_home_config_read" ON public.game_home_config;
CREATE POLICY "game_home_config_read" ON public.game_home_config FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "game_events_read" ON public.game_events;
CREATE POLICY "game_events_read" ON public.game_events FOR SELECT TO authenticated USING (is_active = TRUE);

DROP POLICY IF EXISTS "game_notifications_own_select" ON public.game_notifications;
CREATE POLICY "game_notifications_own_select" ON public.game_notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR user_id IS NULL);

DROP POLICY IF EXISTS "game_notifications_own_update" ON public.game_notifications;
CREATE POLICY "game_notifications_own_update" ON public.game_notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "game_notification_reads_own" ON public.game_notification_reads;
CREATE POLICY "game_notification_reads_own" ON public.game_notification_reads
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- --- Franchise HQ ---
DROP POLICY IF EXISTS "squad_rules_read" ON public.squad_rule_configs;
CREATE POLICY "squad_rules_read" ON public.squad_rule_configs FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "owner_franchise_squads" ON public.franchise_squads;
CREATE POLICY "owner_franchise_squads" ON public.franchise_squads
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_assignments" ON public.franchise_player_assignments;
CREATE POLICY "owner_assignments" ON public.franchise_player_assignments
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_transactions_read" ON public.franchise_financial_transactions;
CREATE POLICY "owner_transactions_read" ON public.franchise_financial_transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_releases_read" ON public.franchise_player_releases;
CREATE POLICY "owner_releases_read" ON public.franchise_player_releases
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_playing_xis" ON public.franchise_playing_xis;
CREATE POLICY "owner_playing_xis" ON public.franchise_playing_xis
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_lineup_players" ON public.franchise_lineup_players;
CREATE POLICY "owner_lineup_players" ON public.franchise_lineup_players
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.franchise_playing_xis x WHERE x.id = lineup_id AND x.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.franchise_playing_xis x WHERE x.id = lineup_id AND x.user_id = auth.uid()));

DROP POLICY IF EXISTS "owner_strategies" ON public.franchise_strategies;
CREATE POLICY "owner_strategies" ON public.franchise_strategies
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_chemistry_read" ON public.franchise_chemistry;
CREATE POLICY "owner_chemistry_read" ON public.franchise_chemistry
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "pacing_configs_read" ON public.auction_pacing_configs;
CREATE POLICY "pacing_configs_read" ON public.auction_pacing_configs FOR SELECT TO authenticated USING (TRUE);

-- --- Tournaments, Venues & Matches ---
DROP POLICY IF EXISTS "venues_read" ON public.venues_pitches;
CREATE POLICY "venues_read" ON public.venues_pitches FOR SELECT USING (is_active = TRUE OR public.has_admin_permission('tournaments.manage'));

DROP POLICY IF EXISTS "tournaments_read" ON public.tournaments;
CREATE POLICY "tournaments_read" ON public.tournaments FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "tournament_teams_read" ON public.tournament_teams;
CREATE POLICY "tournament_teams_read" ON public.tournament_teams FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "tournament_stages_read" ON public.tournament_stages;
CREATE POLICY "tournament_stages_read" ON public.tournament_stages FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "matches_read" ON public.matches;
CREATE POLICY "matches_read" ON public.matches FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "match_innings_read" ON public.match_innings;
CREATE POLICY "match_innings_read" ON public.match_innings FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "match_overs_read" ON public.match_overs;
CREATE POLICY "match_overs_read" ON public.match_overs FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "match_deliveries_read" ON public.match_deliveries;
CREATE POLICY "match_deliveries_read" ON public.match_deliveries FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "match_batting_read" ON public.match_scorecard_batting;
CREATE POLICY "match_batting_read" ON public.match_scorecard_batting FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "match_bowling_read" ON public.match_scorecard_bowling;
CREATE POLICY "match_bowling_read" ON public.match_scorecard_bowling FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "tournament_standings_read" ON public.tournament_standings;
CREATE POLICY "tournament_standings_read" ON public.tournament_standings FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "tournament_player_stats_read" ON public.tournament_player_stats;
CREATE POLICY "tournament_player_stats_read" ON public.tournament_player_stats FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "tournament_reward_claims_own" ON public.tournament_reward_claims;
CREATE POLICY "tournament_reward_claims_own" ON public.tournament_reward_claims
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- --- Career Mode (owned by career_saves.user_id) ---
DROP POLICY IF EXISTS "career_saves_own" ON public.career_saves;
CREATE POLICY "career_saves_own" ON public.career_saves
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "career_seasons_own" ON public.career_seasons;
CREATE POLICY "career_seasons_own" ON public.career_seasons
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_season_events_own" ON public.career_season_events;
CREATE POLICY "career_season_events_own" ON public.career_season_events
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_retentions_own" ON public.career_retention_decisions;
CREATE POLICY "career_retentions_own" ON public.career_retention_decisions
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_player_states_own" ON public.career_player_states;
CREATE POLICY "career_player_states_own" ON public.career_player_states
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_dev_logs_own" ON public.career_player_development_logs;
CREATE POLICY "career_dev_logs_own" ON public.career_player_development_logs
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_retirements_own" ON public.career_player_retirements;
CREATE POLICY "career_retirements_own" ON public.career_player_retirements
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_trophies_own" ON public.career_trophy_records;
CREATE POLICY "career_trophies_own" ON public.career_trophy_records
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_rep_logs_own" ON public.career_reputation_logs;
CREATE POLICY "career_rep_logs_own" ON public.career_reputation_logs
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_objectives_own" ON public.career_objectives;
CREATE POLICY "career_objectives_own" ON public.career_objectives
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_rewards_own" ON public.career_rewards;
CREATE POLICY "career_rewards_own" ON public.career_rewards
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

DROP POLICY IF EXISTS "career_league_unlocks_own" ON public.career_league_unlocks;
CREATE POLICY "career_league_unlocks_own" ON public.career_league_unlocks
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.career_saves c WHERE c.id = career_id AND c.user_id = auth.uid()));

-- --- Phase 09 Gameplay Systems ---
DROP POLICY IF EXISTS "facilities_own" ON public.franchise_facilities;
CREATE POLICY "facilities_own" ON public.franchise_facilities
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "scouting_own" ON public.scouting_assignments;
CREATE POLICY "scouting_own" ON public.scouting_assignments
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "training_logs_own" ON public.training_logs;
CREATE POLICY "training_logs_own" ON public.training_logs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "medical_states_own" ON public.player_medical_states;
CREATE POLICY "medical_states_own" ON public.player_medical_states
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "contracts_own" ON public.player_contracts;
CREATE POLICY "contracts_own" ON public.player_contracts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "game_settings_own" ON public.user_game_settings;
CREATE POLICY "game_settings_own" ON public.user_game_settings
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "pause_states_own" ON public.game_pause_states;
CREATE POLICY "pause_states_own" ON public.game_pause_states
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- --- Social, Presence, Invites, Matchmaking & Reports ---
DROP POLICY IF EXISTS "presence_read_auth" ON public.owner_presence;
CREATE POLICY "presence_read_auth" ON public.owner_presence FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "presence_write_own" ON public.owner_presence;
CREATE POLICY "presence_write_own" ON public.owner_presence
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "friends_own" ON public.friend_relations;
CREATE POLICY "friends_own" ON public.friend_relations
  FOR ALL TO authenticated
  USING (auth.uid() = requester_user_id OR auth.uid() = recipient_user_id)
  WITH CHECK (auth.uid() = requester_user_id OR auth.uid() = recipient_user_id);

DROP POLICY IF EXISTS "invites_own" ON public.multiplayer_invites;
CREATE POLICY "invites_own" ON public.multiplayer_invites
  FOR ALL TO authenticated
  USING (auth.uid() = sender_user_id OR auth.uid() = recipient_user_id)
  WITH CHECK (auth.uid() = sender_user_id OR auth.uid() = recipient_user_id);

DROP POLICY IF EXISTS "matchmaking_own" ON public.matchmaking_tickets;
CREATE POLICY "matchmaking_own" ON public.matchmaking_tickets
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "reports_insert_own" ON public.player_reports;
CREATE POLICY "reports_insert_own" ON public.player_reports
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = reporter_user_id);

DROP POLICY IF EXISTS "reports_select_own_or_admin" ON public.player_reports;
CREATE POLICY "reports_select_own_or_admin" ON public.player_reports
  FOR SELECT TO authenticated
  USING (auth.uid() = reporter_user_id OR public.has_admin_permission('users.manage'));

DROP POLICY IF EXISTS "reports_admin_update" ON public.player_reports;
CREATE POLICY "reports_admin_update" ON public.player_reports
  FOR UPDATE TO authenticated
  USING (public.has_admin_permission('users.manage'))
  WITH CHECK (public.has_admin_permission('users.manage'));

-- --- Server/Service-Role Only Internal & Telemetry Tables ---
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_personas', 'ai_personality_weights', 'ai_franchise_profiles',
    'ai_valuation_configs', 'ai_strategy_configs', 'ai_decision_logs',
    'ai_auction_history', 'ai_performance_metrics', 'auction_lot_timings',
    'auction_decision_timings', 'auction_stage_events', 'simulation_configs',
    'career_configs', 'career_youth_intakes', 'admin_gameplay_systems_config'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_service_only" ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_service_only" ON public.%I FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);',
      t, t
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- 13. SUPABASE STORAGE BUCKETS & ACCESS POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('player-photos', 'player-photos', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('franchise-emblems', 'franchise-emblems', TRUE, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('user-avatars', 'user-avatars', TRUE, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('league-assets', 'league-assets', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('csv-imports', 'csv-imports', FALSE, 10485760, ARRAY['text/csv', 'text/plain', 'application/vnd.ms-excel'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read buckets
DROP POLICY IF EXISTS "player_photos_public_read_obj" ON storage.objects;
CREATE POLICY "player_photos_public_read_obj" ON storage.objects
  FOR SELECT USING (bucket_id = 'player-photos');

DROP POLICY IF EXISTS "player_photos_admin_write_obj" ON storage.objects;
CREATE POLICY "player_photos_admin_write_obj" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'player-photos' AND public.has_admin_permission('players.manage'))
  WITH CHECK (bucket_id = 'player-photos' AND public.has_admin_permission('players.manage'));

DROP POLICY IF EXISTS "league_assets_public_read_obj" ON storage.objects;
CREATE POLICY "league_assets_public_read_obj" ON storage.objects
  FOR SELECT USING (bucket_id = 'league-assets');

DROP POLICY IF EXISTS "league_assets_admin_write_obj" ON storage.objects;
CREATE POLICY "league_assets_admin_write_obj" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'league-assets' AND public.has_admin_permission('leagues.manage'))
  WITH CHECK (bucket_id = 'league-assets' AND public.has_admin_permission('leagues.manage'));

-- User-scoped folders: <user_id>/<filename>
DROP POLICY IF EXISTS "user_avatars_public_read_obj" ON storage.objects;
CREATE POLICY "user_avatars_public_read_obj" ON storage.objects
  FOR SELECT USING (bucket_id = 'user-avatars');

DROP POLICY IF EXISTS "user_avatars_owner_write_obj" ON storage.objects;
CREATE POLICY "user_avatars_owner_write_obj" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'user-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "franchise_emblems_public_read_obj" ON storage.objects;
CREATE POLICY "franchise_emblems_public_read_obj" ON storage.objects
  FOR SELECT USING (bucket_id = 'franchise-emblems');

DROP POLICY IF EXISTS "franchise_emblems_owner_write_obj" ON storage.objects;
CREATE POLICY "franchise_emblems_owner_write_obj" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'franchise-emblems' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'franchise-emblems' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Private CSV imports (admin only)
DROP POLICY IF EXISTS "csv_imports_admin_only_obj" ON storage.objects;
CREATE POLICY "csv_imports_admin_only_obj" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'csv-imports' AND public.has_admin_permission('players.manage'))
  WITH CHECK (bucket_id = 'csv-imports' AND public.has_admin_permission('players.manage'));

-- ============================================================================
-- 14. INITIAL SEED DATA (RBAC, DEFAULT CONFIGS & 11 OFFICIAL LEAGUES)
-- ============================================================================
INSERT INTO public.admin_roles (slug, name, description, hierarchy_level) VALUES
  ('super_admin', 'Super Admin', 'Complete platform authority including RBAC, security settings, and system governance.', 100),
  ('admin', 'Admin', 'Broad operational control across community, leagues, and platform configuration.', 80),
  ('player_manager', 'Player Manager', 'Manages the master cricket player database, ratings, and player draft approvals.', 60),
  ('league_manager', 'League Manager', 'Configures cricket leagues, season rules, purse caps, and unlock tiers.', 60),
  ('auction_manager', 'Auction Manager', 'Configures auction rooms, bid increments, timers, and monitors live auction logs.', 60),
  ('tournament_manager', 'Tournament Manager', 'Operates fixtures, points tables, playoffs, and match simulation parameters.', 60),
  ('analyst', 'Analyst', 'Read-only access to platform analytics, telemetry summaries, and audit reports.', 30)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.admin_permissions (code, category, label, description) VALUES
  ('dashboard.read', 'Overview', 'View Admin Dashboard', 'Access high-level platform metrics and activity summaries.'),
  ('analytics.read', 'Overview', 'View Analytics', 'Access retention, economy, and engagement reporting.'),
  ('players.manage', 'Game Management', 'Manage Player Database', 'Create, edit, archive, and publish cricket player records.'),
  ('drafts.manage', 'Game Management', 'Review Player Drafts', 'Approve, reject, or schedule draft player batches.'),
  ('leagues.manage', 'Game Management', 'Manage Leagues & Seasons', 'Configure league rules, purse limits, and season schedules.'),
  ('franchises.manage', 'Game Management', 'Manage Franchises', 'Configure franchise identities, budgets, and availability.'),
  ('auctions.manage', 'Game Management', 'Manage Auctions', 'Configure auction formats, timers, and pools.'),
  ('tournaments.manage', 'Game Management', 'Manage Tournaments', 'Configure fixtures, standings, and simulation rules.'),
  ('users.read', 'Community', 'View Users', 'Inspect registered player accounts and profile metadata.'),
  ('users.manage', 'Community', 'Manage Users', 'Suspend, reactivate, or moderate player accounts.'),
  ('announcements.manage', 'Community', 'Manage Announcements', 'Publish and schedule platform announcements.'),
  ('settings.manage', 'System', 'Manage System Settings', 'Update global platform, economy, and security defaults.'),
  ('audit.read', 'System', 'View Audit Logs', 'Inspect immutable administrative audit logs.'),
  ('roles.manage', 'System', 'Manage Admin Roles', 'Provision administrators and assign RBAC roles.')
ON CONFLICT (code) DO NOTHING;

-- Assign default role -> permission mappings
INSERT INTO public.admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.admin_roles r
JOIN public.admin_permissions p ON (
  r.slug = 'super_admin'
  OR (r.slug = 'admin' AND p.code <> 'roles.manage')
  OR (r.slug = 'player_manager' AND p.code IN ('dashboard.read', 'players.manage', 'drafts.manage'))
  OR (r.slug = 'league_manager' AND p.code IN ('dashboard.read', 'leagues.manage', 'franchises.manage'))
  OR (r.slug = 'auction_manager' AND p.code IN ('dashboard.read', 'auctions.manage', 'analytics.read'))
  OR (r.slug = 'tournament_manager' AND p.code IN ('dashboard.read', 'tournaments.manage', 'analytics.read'))
  OR (r.slug = 'analyst' AND p.code IN ('dashboard.read', 'analytics.read', 'audit.read'))
)
ON CONFLICT DO NOTHING;

-- Default singleton configs
INSERT INTO public.game_home_config (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.ai_valuation_configs (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.simulation_configs (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.career_configs (id, config_json) VALUES ('global', '{}'::jsonb) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.admin_gameplay_systems_config (id, config, notification_templates) VALUES ('global', '{}'::jsonb, '[]'::jsonb) ON CONFLICT (id) DO NOTHING;

-- 11 Official League Squad Rules
INSERT INTO public.squad_rule_configs (
  league_code, league_name, season_label, currency, starting_purse, min_reserve_per_slot,
  min_squad_size, max_squad_size, max_overseas
) VALUES
  ('IPL', 'Indian Premier League', 'Online Season 01', 'INR', 1200000000, 3000000, 18, 25, 8),
  ('WPL', 'Women''s Premier League', 'Online Season 01', 'USD', 6000000, 150000, 15, 18, 6),
  ('PSL', 'Pakistan Super League', 'Online Season 01', 'USD', 4500000, 150000, 16, 20, 6),
  ('BBL', 'Big Bash League', 'Online Season 01', 'AUD', 4500000, 150000, 16, 19, 3),
  ('SA20', 'SA20 Championship', 'Online Season 01', 'USD', 5200000, 150000, 17, 19, 7),
  ('CPL', 'Caribbean Premier League', 'Online Season 01', 'USD', 3800000, 120000, 15, 18, 5),
  ('ILT20', 'International League T20', 'Online Season 01', 'USD', 7500000, 175000, 16, 22, 9),
  ('THE_HUNDRED', 'The Hundred', 'Online Season 01', 'GBP', 4200000, 150000, 15, 16, 3),
  ('BPL', 'Bangladesh Premier League', 'Online Season 01', 'USD', 3600000, 120000, 15, 18, 4),
  ('LPL', 'Lanka Premier League', 'Online Season 01', 'USD', 3400000, 120000, 15, 20, 6),
  ('MLC', 'Major League Cricket', 'Online Season 01', 'USD', 5000000, 150000, 16, 19, 6)
ON CONFLICT (league_code) DO NOTHING;

-- Safely migrate legacy default IPL USD row -> INR ₹120 Cr without touching custom admin edits
UPDATE public.squad_rule_configs
SET currency = 'INR', starting_purse = 1200000000, min_reserve_per_slot = 3000000
WHERE league_code = 'IPL' AND currency = 'USD' AND starting_purse = 12000000;

-- 11 Official Online League Seasons
INSERT INTO public.official_league_seasons (
  id, code, name, short_name, country_or_region, cricket_format, tier_label, accent_hex,
  season_code, season_label, status, is_ranked, requires_online, min_human_owners, max_franchises,
  purse_amount, currency, min_squad_size, max_squad_size, max_overseas, unavailable_reason, description
) VALUES
  ('online-league-ipl-s1', 'IPL', 'Indian Premier League', 'IPL', 'India', 'T20', 'Tier 1 · Premier Global', '#1E40AF', 'IPL-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 10, 1200000000, 'INR', 18, 25, 8, NULL, 'Flagship international T20 auction circuit with deep marquee bidding wars and 8-overseas squad rules.'),
  ('online-league-wpl-s1', 'WPL', 'Women''s Premier League', 'WPL', 'India', 'T20', 'Tier 1 · Premier T20', '#B45309', 'WPL-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 5, 6000000, 'USD', 15, 18, 6, NULL, 'Tactical five-franchise sprint auction emphasizing all-round balance and high-leverage marquee slots.'),
  ('online-league-psl-s1', 'PSL', 'Pakistan Super League', 'PSL', 'Pakistan', 'T20', 'Tier 1 · Continental Pace', '#16A34A', 'PSL-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 6, 4500000, 'USD', 16, 20, 6, NULL, 'Express-pace focused T20 franchise circuit with tight draft caps and competitive death-bowling demand.'),
  ('online-league-bbl-s1', 'BBL', 'Big Bash League', 'BBL', 'Australia', 'T20', 'Tier 1 · Starter & Open Circuit', '#D4AF37', 'BBL-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 8, 4500000, 'AUD', 16, 19, 3, NULL, 'High-bounce Australian franchise circuit anchored by domestic depth and sharp three-overseas constraints.'),
  ('online-league-sa20-s1', 'SA20', 'SA20 Championship', 'SA20', 'South Africa', 'T20', 'Tier 1 · Continental', '#0B1B33', 'SA20-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 6, 5200000, 'USD', 17, 19, 7, NULL, 'Pace-friendly South African franchise series built around seamers, clean hitters, and bonus-point chases.'),
  ('online-league-cpl-s1', 'CPL', 'Caribbean Premier League', 'CPL', 'West Indies', 'T20', 'Tier 2 · Regional Circuit', '#92400E', 'CPL-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 6, 3800000, 'USD', 15, 18, 5, NULL, 'Boundary-heavy island cricket series rewarding spin variation, power hitting, and flexible finishers.'),
  ('online-league-ilt20-s1', 'ILT20', 'International League T20', 'ILT20', 'UAE', 'T20', 'Tier 1 · International', '#7C2D12', 'ILT20-S01', 'Online Season 01', 'active', TRUE, TRUE, 2, 6, 7500000, 'USD', 16, 22, 9, NULL, 'Global star-driven franchise league with expansive overseas quotas under desert floodlights.'),
  ('online-league-the_hundred-s1', 'THE_HUNDRED', 'The Hundred', '100', 'England', 'T10', 'Tier 1 · Precision Draft', '#1A2333', 'THE_HUNDRED-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 8, 4200000, 'GBP', 15, 16, 3, NULL, 'Relentless short-format precision series where every five-ball burst swings net run rate and playoff seeds.'),
  ('online-league-bpl-s1', 'BPL', 'Bangladesh Premier League', 'BPL', 'Bangladesh', 'T20', 'Tier 2 · Subcontinental', '#15803D', 'BPL-S01', 'Online Season 01', 'scheduled', TRUE, TRUE, 2, 7, 3600000, 'USD', 15, 18, 4, 'Season I registration opens next online competition window.', 'Spin-dominant subcontinental contest demanding left-right batting depth and tactical bowling match-ups.'),
  ('online-league-lpl-s1', 'LPL', 'Lanka Premier League', 'LPL', 'Sri Lanka', 'T20', 'Tier 2 · Island Circuit', '#1D4ED8', 'LPL-S01', 'Online Season 01', 'unavailable', TRUE, TRUE, 2, 5, 3400000, 'USD', 15, 20, 6, 'Off-season maintenance & rule calibration by league commissioners.', 'Tactical island tournament featuring gripping pitches, mystery spinners, and compact five-franchise play.'),
  ('online-league-mlc-s1', 'MLC', 'Major League Cricket', 'MLC', 'USA', 'T20', 'Tier 2 · North America', '#0F172A', 'MLC-S01', 'Online Season 01', 'registration_open', TRUE, TRUE, 2, 6, 5000000, 'USD', 16, 19, 6, NULL, 'Rapidly expanding North American T20 competition uniting international marquee picks with domestic talent.')
ON CONFLICT (code) DO NOTHING;

-- Safely migrate legacy default IPL USD/8-team row -> INR ₹120 Cr / 10 teams
UPDATE public.official_league_seasons
SET currency = 'INR', purse_amount = 1200000000, max_franchises = 10
WHERE code = 'IPL' AND currency = 'USD' AND purse_amount = 12000000 AND max_franchises = 8;

-- ============================================================================
-- DONE! Run `NOTIFY pgrst, 'reload schema';` if using PostgREST/Supabase API.
-- ============================================================================
NOTIFY pgrst, 'reload schema';
