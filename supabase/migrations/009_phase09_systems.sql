-- ============================================================================
-- PHASE 09 — ADVANCED GAMEPLAY SYSTEMS, SETTINGS, PAUSE & GOVERNANCE
-- ============================================================================

-- 1. Franchise Facilities (Training, Scouting, Medical, Youth Academy, Analytics)
CREATE TABLE IF NOT EXISTS public.franchise_facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  facility_key text NOT NULL CHECK (facility_key IN ('training', 'scouting', 'medical', 'youth_academy', 'analytics')),
  level integer NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 5),
  total_invested bigint NOT NULL DEFAULT 0,
  last_upgraded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, facility_key)
);

-- 2. Scouting State, Shortlists, Watchlists & Revealed Accuracy Tiers
CREATE TABLE IF NOT EXISTS public.scouting_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  scouting_tier integer NOT NULL DEFAULT 1 CHECK (scouting_tier >= 1 AND scouting_tier <= 5),
  accuracy_pct integer NOT NULL DEFAULT 55 CHECK (accuracy_pct >= 20 AND accuracy_pct <= 100),
  shortlisted boolean NOT NULL DEFAULT false,
  watchlisted boolean NOT NULL DEFAULT false,
  target_max_bid bigint,
  scout_notes text DEFAULT '',
  scouted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, player_id)
);

-- 3. Player Training Logs & Progression History
CREATE TABLE IF NOT EXISTS public.training_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  player_name text NOT NULL,
  focus_key text NOT NULL,
  intensity text NOT NULL CHECK (intensity IN ('Light', 'Standard', 'Intense')),
  facility_level integer NOT NULL DEFAULT 1,
  cost_amount bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  succeeded boolean NOT NULL DEFAULT true,
  fatigue_delta integer NOT NULL DEFAULT 0,
  fitness_delta integer NOT NULL DEFAULT 0,
  deltas jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Player Fitness, Fatigue & Injuries
CREATE TABLE IF NOT EXISTS public.player_medical_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  fitness_score integer NOT NULL DEFAULT 88 CHECK (fitness_score >= 0 AND fitness_score <= 100),
  fatigue_score integer NOT NULL DEFAULT 14 CHECK (fatigue_score >= 0 AND fatigue_score <= 100),
  injury_status text NOT NULL DEFAULT 'Fit' CHECK (injury_status IN ('Fit', 'Minor Knock', 'Strained', 'Injured', 'Rehab')),
  injury_name text,
  severity text CHECK (severity IN ('Minor', 'Moderate', 'Severe')),
  recovery_matches_remaining integer NOT NULL DEFAULT 0,
  recovery_total_matches integer NOT NULL DEFAULT 0,
  eligible_for_xi boolean NOT NULL DEFAULT true,
  eligible_for_training boolean NOT NULL DEFAULT true,
  match_performance_modifier numeric(4,2) NOT NULL DEFAULT 1.00,
  last_event_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, player_id)
);

-- 5. Player Contracts & Agreements
CREATE TABLE IF NOT EXISTS public.player_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_id text NOT NULL,
  player_id text NOT NULL,
  player_name text NOT NULL,
  league_code text NOT NULL DEFAULT 'AUS',
  auction_purchase_price bigint NOT NULL DEFAULT 0,
  annual_salary bigint NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  total_seasons integer NOT NULL DEFAULT 3,
  seasons_remaining integer NOT NULL DEFAULT 3,
  retention_eligible boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Expiring', 'Renewed', 'Released', 'Expired')),
  signed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, assignment_id)
);

-- 6. User Game Settings (Audio, Commentary, Reduced Motion, Scale, Accessibility, Language)
CREATE TABLE IF NOT EXISTS public.user_game_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  music_volume integer NOT NULL DEFAULT 35 CHECK (music_volume >= 0 AND music_volume <= 100),
  sfx_volume integer NOT NULL DEFAULT 75 CHECK (sfx_volume >= 0 AND sfx_volume <= 100),
  sound_muted boolean NOT NULL DEFAULT false,
  commentary_enabled boolean NOT NULL DEFAULT true,
  animation_level text NOT NULL DEFAULT 'full' CHECK (animation_level IN ('full', 'reduced', 'minimal')),
  reduced_motion boolean NOT NULL DEFAULT false,
  interface_scale text NOT NULL DEFAULT 'standard' CHECK (interface_scale IN ('compact', 'standard', 'comfortable')),
  high_contrast_hud boolean NOT NULL DEFAULT false,
  language text NOT NULL DEFAULT 'en',
  notify_auction_alerts boolean NOT NULL DEFAULT true,
  notify_match_results boolean NOT NULL DEFAULT true,
  notify_medical_reports boolean NOT NULL DEFAULT true,
  notify_contract_expiry boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Single-Player Pause / Resume Snapshots
CREATE TABLE IF NOT EXISTS public.game_pause_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('auction', 'match', 'tournament', 'career')),
  entity_id text NOT NULL,
  title text NOT NULL,
  route text NOT NULL,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  paused_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, mode, entity_id)
);

-- 8. Admin Phase 09 Gameplay Governance Config & Notification Templates
CREATE TABLE IF NOT EXISTS public.admin_gameplay_systems_config (
  id text PRIMARY KEY DEFAULT 'global',
  config jsonb NOT NULL,
  notification_templates jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by_email text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
