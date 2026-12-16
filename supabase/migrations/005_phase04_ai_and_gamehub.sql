-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 04 MIGRATION
-- Advanced AI Franchise Intelligence, Game Hub, Onboarding & Notifications
-- ============================================================================

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS saved_career_auction_id UUID NULL,
  ADD COLUMN IF NOT EXISTS franchise_emblem TEXT NOT NULL DEFAULT 'crown',
  ADD COLUMN IF NOT EXISTS franchise_tagline TEXT NOT NULL DEFAULT '';

-- ----------------------------------------------------------------------------
-- 1. AI PERSONAS & PERSONALITY CONFIGURATION
-- ----------------------------------------------------------------------------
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
  short_term_vs_long_term NUMERIC(5,3) NOT NULL DEFAULT 0.500, -- 0 = youth/long-term, 1 = prime/win-now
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
  action TEXT NOT NULL CHECK (action IN ('BID', 'PASS', 'WITHDRAW', 'PIVOT')),
  bid_amount NUMERIC(14,2) NULL,
  estimated_valuation NUMERIC(14,2) NOT NULL,
  max_allowed_bid NUMERIC(14,2) NOT NULL,
  need_score NUMERIC(5,2) NOT NULL,
  reason_code TEXT NOT NULL,
  explanation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_decision_logs_auction ON public.ai_decision_logs(auction_id, created_at DESC);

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

-- ----------------------------------------------------------------------------
-- 2. GAME HUB CONFIGURATION, EVENTS & PERSISTENT NOTIFICATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.game_home_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  hero_headline TEXT NOT NULL DEFAULT 'YOUR FRANCHISE. YOUR LEGACY.',
  hero_subheadline TEXT NOT NULL DEFAULT 'Build your squad. Outsmart your rivals. Win the championship.',
  announcement_title TEXT NOT NULL DEFAULT 'Phase 04 Franchise HQ Live',
  announcement_body TEXT NOT NULL DEFAULT 'Compete against five distinct AI franchise personalities across Solo, Multiplayer, and Challenge Arena modes.',
  promo_banner_text TEXT NOT NULL DEFAULT 'New Season Circuit: Complete Weekly Challenges to unlock international leagues.',
  promo_banner_cta_label TEXT NOT NULL DEFAULT 'Enter Challenge Arena',
  promo_banner_cta_route TEXT NOT NULL DEFAULT '/challenges',
  featured_modes JSONB NOT NULL DEFAULT '["solo","multiplayer","challenge","quick","custom"]'::jsonb,
  featured_challenge_id TEXT NULL DEFAULT 'chal-06',
  visible_league_codes JSONB NOT NULL DEFAULT '["AUS","WI","ZAF","PAK","ENG","IND"]'::jsonb,
  updated_by_email TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.game_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL CHECK (event_type IN ('daily_challenge', 'weekly_challenge', 'featured_challenge', 'limited_event', 'multiplayer_spotlight')),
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
  category TEXT NOT NULL CHECK (category IN ('auction_invite', 'challenge_completed', 'reward_claimed', 'league_unlocked', 'event', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_route TEXT NULL,
  action_label TEXT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_game_notifications_user ON public.game_notifications(user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. RLS POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.ai_personas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_personality_weights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_franchise_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_valuation_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_strategy_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_decision_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_auction_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_performance_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_home_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_notifications ENABLE ROW LEVEL SECURITY;

-- Players can read active game hub configuration & events
CREATE POLICY "game_home_config_read_auth" ON public.game_home_config
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "game_events_read_auth" ON public.game_events
  FOR SELECT TO authenticated USING (is_active = TRUE);

-- Players can read/mark their own notifications (or global notifications where user_id IS NULL)
CREATE POLICY "game_notifications_own_select" ON public.game_notifications
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR user_id IS NULL);

CREATE POLICY "game_notifications_own_update" ON public.game_notifications
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- AI internal configs & decision logs restricted from direct player queries (server/service role manages all)
CREATE POLICY "ai_personas_service_only" ON public.ai_personas
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY "ai_decision_logs_service_only" ON public.ai_decision_logs
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
