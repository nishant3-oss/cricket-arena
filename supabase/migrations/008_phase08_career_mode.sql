-- ============================================================================
-- PHASE 08 — CAREER MODE, MULTI-SEASON PROGRESSION, FRANCHISE LEGACY & RECORDS
-- Extends Phases 01–07 relational schema without duplicating existing entities.
-- ============================================================================

CREATE TABLE IF NOT EXISTS career_configs (
  id TEXT PRIMARY KEY DEFAULT 'global',
  config_json JSONB NOT NULL,
  updated_by_email TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_saves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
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
  league_code TEXT NOT NULL,
  current_season_number INTEGER NOT NULL DEFAULT 1,
  current_stage TEXT NOT NULL DEFAULT 'season_announcement',
  franchise_level TEXT NOT NULL DEFAULT 'Emerging Franchise',
  reputation_score INTEGER NOT NULL DEFAULT 100,
  career_xp INTEGER NOT NULL DEFAULT 0,
  current_purse BIGINT NOT NULL DEFAULT 12000000,
  starting_purse BIGINT NOT NULL DEFAULT 12000000,
  currency TEXT NOT NULL DEFAULT 'USD',
  active_auction_id TEXT,
  active_tournament_id TEXT,
  unlocked_league_codes TEXT[] NOT NULL DEFAULT ARRAY['AUS']::TEXT[],
  state_snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_career_saves_user ON career_saves(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS career_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  league_code TEXT NOT NULL,
  current_stage TEXT NOT NULL,
  auction_id TEXT,
  tournament_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  summary_json JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE(career_id, season_number)
);

CREATE TABLE IF NOT EXISTS career_season_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  stage_code TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_retention_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  franchise_key TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('retained', 'released', 'expired', 'retired')),
  retention_cost BIGINT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(career_id, season_number, franchise_key, player_id)
);

CREATE TABLE IF NOT EXISTS career_player_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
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
  UNIQUE(career_id, player_id)
);

CREATE TABLE IF NOT EXISTS career_player_development_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  phase_label TEXT NOT NULL,
  overall_before INTEGER NOT NULL,
  overall_after INTEGER NOT NULL,
  deltas_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_player_retirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  age_at_retirement INTEGER NOT NULL,
  reason TEXT NOT NULL,
  tribute_summary TEXT NOT NULL,
  final_stats_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  retired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(career_id, player_id)
);

CREATE TABLE IF NOT EXISTS career_trophy_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  tournament_id TEXT NOT NULL,
  tournament_name TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  league_code TEXT NOT NULL,
  cricket_format TEXT NOT NULL,
  captain_name TEXT NOT NULL,
  final_opponent TEXT NOT NULL,
  result_summary TEXT NOT NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(career_id, tournament_id)
);

CREATE TABLE IF NOT EXISTS career_reputation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  reputation_after INTEGER NOT NULL,
  level_after TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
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
  UNIQUE(career_id, season_number, code)
);

CREATE TABLE IF NOT EXISTS career_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  reward_key TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  season_number INTEGER NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(career_id, reward_key)
);

CREATE TABLE IF NOT EXISTS career_league_unlocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_id UUID NOT NULL REFERENCES career_saves(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL,
  unlocked_season INTEGER NOT NULL,
  unlock_reason TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(career_id, league_code)
);

CREATE TABLE IF NOT EXISTS career_youth_intakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code TEXT NOT NULL,
  season_tag TEXT NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  approval_status TEXT NOT NULL DEFAULT 'pending_review',
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
