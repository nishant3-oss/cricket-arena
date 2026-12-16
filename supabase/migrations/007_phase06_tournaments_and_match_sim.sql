-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 06
-- TOURNAMENT ECOSYSTEM, VENUES, MATCH SIMULATION ENGINE & SCORECARDS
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
