-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 02 POSTGRESQL / SUPABASE MIGRATION
-- ============================================================================
-- Extends Phase 01 foundation with normalized player identity, technical
-- attributes, role-weighted ratings, market profiles, season/league overrides,
-- draft batch workflows, revision history, CSV import jobs, and photo metadata.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RATING WEIGHT CONFIGURATIONS (Versioned Role Weighting)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rating_weight_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_tag TEXT NOT NULL UNIQUE,
  role_weights JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. PLAYERS (Core Identity & Publication State)
-- ----------------------------------------------------------------------------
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
    'draft',
    'pending_review',
    'approved',
    'rejected',
    'published',
    'archived'
  )),
  is_demo_sample BOOLEAN NOT NULL DEFAULT FALSE,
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

-- ----------------------------------------------------------------------------
-- 3. PLAYER TECHNICAL ATTRIBUTES (0-100 Normalized)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_attributes (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  -- Batting (8)
  batting_skill INTEGER NOT NULL DEFAULT 50 CHECK (batting_skill BETWEEN 0 AND 100),
  power_hitting INTEGER NOT NULL DEFAULT 50 CHECK (power_hitting BETWEEN 0 AND 100),
  batting_consistency INTEGER NOT NULL DEFAULT 50 CHECK (batting_consistency BETWEEN 0 AND 100),
  timing INTEGER NOT NULL DEFAULT 50 CHECK (timing BETWEEN 0 AND 100),
  against_pace INTEGER NOT NULL DEFAULT 50 CHECK (against_pace BETWEEN 0 AND 100),
  against_spin INTEGER NOT NULL DEFAULT 50 CHECK (against_spin BETWEEN 0 AND 100),
  finishing_ability INTEGER NOT NULL DEFAULT 50 CHECK (finishing_ability BETWEEN 0 AND 100),
  running_between_wickets INTEGER NOT NULL DEFAULT 50 CHECK (running_between_wickets BETWEEN 0 AND 100),
  -- Bowling (11)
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
  -- Fielding (5)
  fielding_skill INTEGER NOT NULL DEFAULT 55 CHECK (fielding_skill BETWEEN 0 AND 100),
  catching INTEGER NOT NULL DEFAULT 55 CHECK (catching BETWEEN 0 AND 100),
  ground_fielding INTEGER NOT NULL DEFAULT 55 CHECK (ground_fielding BETWEEN 0 AND 100),
  throwing_accuracy INTEGER NOT NULL DEFAULT 55 CHECK (throwing_accuracy BETWEEN 0 AND 100),
  wicketkeeping_skill INTEGER NOT NULL DEFAULT 15 CHECK (wicketkeeping_skill BETWEEN 0 AND 100),
  -- Physical & Mental (5)
  fitness INTEGER NOT NULL DEFAULT 65 CHECK (fitness BETWEEN 0 AND 100),
  stamina INTEGER NOT NULL DEFAULT 65 CHECK (stamina BETWEEN 0 AND 100),
  experience INTEGER NOT NULL DEFAULT 50 CHECK (experience BETWEEN 0 AND 100),
  pressure_handling INTEGER NOT NULL DEFAULT 55 CHECK (pressure_handling BETWEEN 0 AND 100),
  leadership INTEGER NOT NULL DEFAULT 45 CHECK (leadership BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. PLAYER MARKET & FORM PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.player_market_profiles (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  base_price_amount NUMERIC(14, 2) NOT NULL DEFAULT 200000 CHECK (base_price_amount >= 0),
  base_price_currency TEXT NOT NULL DEFAULT 'USD',
  estimated_market_value NUMERIC(14, 2) NOT NULL DEFAULT 350000 CHECK (estimated_market_value >= 0),
  reserve_price NUMERIC(14, 2),
  expected_auction_demand TEXT NOT NULL DEFAULT 'Moderate' CHECK (expected_auction_demand IN ('Low', 'Moderate', 'High', 'Marquee')),
  player_tier TEXT NOT NULL DEFAULT 'Standard' CHECK (player_tier IN ('Standard', 'Uncommon', 'Rare', 'Elite')),
  auction_available BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_formats TEXT[] NOT NULL DEFAULT ARRAY['T20'],
  overseas_classification TEXT NOT NULL DEFAULT 'Domestic' CHECK (overseas_classification IN ('Domestic', 'Overseas')),
  contract_eligibility_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

-- ----------------------------------------------------------------------------
-- 5. LEAGUE ELIGIBILITY & SEASON-SPECIFIC PRICING
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 6. DRAFT BATCHES & REVIEW WORKFLOW
-- ----------------------------------------------------------------------------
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
    'draft',
    'pending_review',
    'approved',
    'rejected',
    'published',
    'archived'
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

-- ----------------------------------------------------------------------------
-- 7. REVISION HISTORY, IMPORT JOBS & PHOTO METADATA
-- ----------------------------------------------------------------------------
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
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  uploaded_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.rating_weight_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_market_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_form_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_league_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_season_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_draft_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_draft_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_revision_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_import_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_photos ENABLE ROW LEVEL SECURITY;

-- Public/Player Discovery: ONLY published & active players are visible
CREATE POLICY "players_select_published_only"
  ON public.players FOR SELECT
  USING (
    (publication_status = 'published' AND is_active = TRUE)
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

CREATE POLICY "players_admin_write"
  ON public.players FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_attributes_select_published"
  ON public.player_attributes FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE
    )
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

CREATE POLICY "player_attributes_admin_write"
  ON public.player_attributes FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_market_select_published"
  ON public.player_market_profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE
    )
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

CREATE POLICY "player_market_admin_write"
  ON public.player_market_profiles FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_form_select_published"
  ON public.player_form_profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE
    )
    OR public.has_admin_permission('players.manage')
    OR public.has_admin_permission('drafts.manage')
  );

CREATE POLICY "player_form_admin_write"
  ON public.player_form_profiles FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_eligibility_select_published"
  ON public.player_league_eligibility FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE
    )
    OR public.has_admin_permission('players.manage')
  );

CREATE POLICY "player_eligibility_admin_write"
  ON public.player_league_eligibility FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_season_select_published"
  ON public.player_season_profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.id = player_id AND p.publication_status = 'published' AND p.is_active = TRUE
    )
    OR public.has_admin_permission('players.manage')
  );

CREATE POLICY "player_season_admin_write"
  ON public.player_season_profiles FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

-- Admin-Only Draft, Revision, Import, Photo & Rating Config Tables
CREATE POLICY "draft_batches_admin_only"
  ON public.player_draft_batches FOR ALL
  USING (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'));

CREATE POLICY "draft_entries_admin_only"
  ON public.player_draft_entries FOR ALL
  USING (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('drafts.manage') OR public.has_admin_permission('players.manage'));

CREATE POLICY "revision_history_admin_only"
  ON public.player_revision_history FOR ALL
  USING (public.has_admin_permission('players.manage') OR public.has_admin_permission('drafts.manage'))
  WITH CHECK (public.has_admin_permission('players.manage') OR public.has_admin_permission('drafts.manage'));

CREATE POLICY "import_jobs_admin_only"
  ON public.player_import_jobs FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "import_errors_admin_only"
  ON public.player_import_errors FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "player_photos_admin_write"
  ON public.player_photos FOR ALL
  USING (public.has_admin_permission('players.manage'))
  WITH CHECK (public.has_admin_permission('players.manage'));

CREATE POLICY "rating_weights_admin_only"
  ON public.rating_weight_configs FOR ALL
  USING (public.has_admin_permission('players.manage') OR public.has_admin_permission('settings.manage'))
  WITH CHECK (public.has_admin_permission('settings.manage'));
