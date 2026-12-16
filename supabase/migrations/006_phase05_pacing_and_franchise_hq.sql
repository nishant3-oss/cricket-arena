-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 05 MIGRATION
-- Franchise Headquarters, Squad Management, Playing XI, Strategy, Releases
-- & Realistic Auction Pacing + Timing Telemetry
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. LEAGUE-SPECIFIC SQUAD RULE CONFIGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.squad_rule_configs (
  league_code TEXT PRIMARY KEY,
  league_name TEXT NOT NULL,
  season_label TEXT NOT NULL DEFAULT 'Season I',
  currency TEXT NOT NULL DEFAULT 'USD',
  starting_purse NUMERIC(14,2) NOT NULL DEFAULT 4500000,
  min_reserve_per_slot NUMERIC(14,2) NOT NULL DEFAULT 150000,
  min_squad_size INTEGER NOT NULL DEFAULT 11,
  max_squad_size INTEGER NOT NULL DEFAULT 25,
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

-- ----------------------------------------------------------------------------
-- 2. FRANCHISE SQUADS, PLAYER ASSIGNMENTS & FINANCIAL LEDGER
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.franchise_squads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  league_code TEXT NOT NULL REFERENCES public.squad_rule_configs(league_code),
  season_label TEXT NOT NULL DEFAULT 'Season I',
  franchise_name TEXT NOT NULL,
  franchise_city TEXT NULL,
  franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  starting_purse NUMERIC(14,2) NOT NULL DEFAULT 4500000,
  remaining_purse NUMERIC(14,2) NOT NULL DEFAULT 4500000,
  total_spent NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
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
  purchase_price NUMERIC(14,2) NOT NULL CHECK (purchase_price >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released')),
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  released_at TIMESTAMPTZ NULL,
  release_reason TEXT NULL,
  refund_amount NUMERIC(14,2) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_franchise_assignments_user_status
  ON public.franchise_player_assignments(user_id, status, acquired_at DESC);

CREATE TABLE IF NOT EXISTS public.franchise_financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  squad_id UUID NULL REFERENCES public.franchise_squads(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('acquisition', 'release_refund', 'purse_allocation', 'retention_adjustment')
  ),
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  balance_after NUMERIC(14,2) NOT NULL CHECK (balance_after >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  player_id TEXT NULL,
  player_name TEXT NULL,
  player_role TEXT NULL,
  auction_id TEXT NULL,
  auction_title TEXT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_franchise_tx_user_created
  ON public.franchise_financial_transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.franchise_player_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.franchise_player_assignments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  player_role TEXT NOT NULL,
  league_code TEXT NOT NULL,
  purchase_price NUMERIC(14,2) NOT NULL,
  refund_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  reason TEXT NOT NULL,
  released_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. PLAYING XI, LINEUP SLOTS, TEAM STRATEGY & CHEMISTRY
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. AUCTION PACING CONFIGURATIONS & TIMING ANALYTICS
-- ----------------------------------------------------------------------------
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
  ON public.auction_lot_timings(pacing_preset, created_at DESC);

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

-- RLS Policies
ALTER TABLE public.squad_rule_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_squads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_player_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_player_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_playing_xis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_lineup_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.franchise_chemistry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_pacing_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_lot_timings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_decision_timings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_stage_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_squad_rules" ON public.squad_rule_configs;
CREATE POLICY "public_read_squad_rules"
  ON public.squad_rule_configs FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "owner_manage_franchise_squads" ON public.franchise_squads;
CREATE POLICY "owner_manage_franchise_squads"
  ON public.franchise_squads FOR ALL
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_manage_assignments" ON public.franchise_player_assignments;
CREATE POLICY "owner_manage_assignments"
  ON public.franchise_player_assignments FOR ALL
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_read_transactions" ON public.franchise_financial_transactions;
CREATE POLICY "owner_read_transactions"
  ON public.franchise_financial_transactions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_manage_playing_xis" ON public.franchise_playing_xis;
CREATE POLICY "owner_manage_playing_xis"
  ON public.franchise_playing_xis FOR ALL
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "owner_manage_strategies" ON public.franchise_strategies;
CREATE POLICY "owner_manage_strategies"
  ON public.franchise_strategies FOR ALL
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
