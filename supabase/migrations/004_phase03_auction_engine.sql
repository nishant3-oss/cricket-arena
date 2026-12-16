-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 03: AUCTION ENGINE, MULTIPLAYER & CHALLENGES
-- ============================================================================

create table if not exists public.auction_configs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  auction_format text not null check (auction_format in ('mini', 'mega', 'custom')),
  league_code text not null,
  season_label text not null,
  starting_purse bigint not null check (starting_purse > 0),
  min_squad_size integer not null check (min_squad_size >= 11),
  max_squad_size integer not null check (max_squad_size >= min_squad_size),
  max_overseas integer not null default 8,
  bid_timer_seconds integer not null default 15 check (bid_timer_seconds between 5 and 90),
  anti_sniping_seconds integer not null default 4,
  allow_unsold_reentry boolean not null default true,
  allow_accelerated_round boolean not null default true,
  min_role_requirements jsonb not null default '{}'::jsonb,
  bid_increment_tiers jsonb not null default '[]'::jsonb,
  created_by uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.challenge_definitions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null,
  cover_theme text not null default 'navy-gold',
  difficulty text not null check (difficulty in ('Easy', 'Normal', 'Hard', 'Expert')),
  auction_format text not null check (auction_format in ('mini', 'mega', 'custom')),
  league_code text not null default 'AUS',
  starting_purse bigint not null,
  min_squad_size integer not null,
  max_squad_size integer not null,
  max_overseas integer not null,
  franchise_count integer not null default 6,
  bid_timer_seconds integer not null default 12,
  ai_difficulty text not null check (ai_difficulty in ('Easy', 'Normal', 'Hard', 'Expert')),
  player_pool_rule text not null default 'all',
  tier_restrictions jsonb not null default '[]'::jsonb,
  role_requirements jsonb not null default '{}'::jsonb,
  objectives jsonb not null default '[]'::jsonb,
  reward_xp integer not null default 250,
  reward_reputation integer not null default 100,
  reward_title text not null default '',
  is_active boolean not null default true,
  is_replayable boolean not null default true,
  available_from timestamptz,
  available_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.auction_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  mode text not null check (mode in ('solo', 'multiplayer', 'challenge')),
  visibility text not null default 'private' check (visibility in ('public', 'private')),
  status text not null default 'lobby' check (status in ('lobby', 'in_progress', 'paused', 'completed', 'cancelled')),
  host_user_id uuid references public.user_profiles(id) on delete set null,
  challenge_id uuid references public.challenge_definitions(id) on delete set null,
  config_snapshot jsonb not null,
  ai_difficulty text not null default 'Normal',
  speed_preset text not null default 'Normal',
  current_lot_index integer not null default 0,
  current_round integer not null default 1,
  phase text not null default 'lobby',
  lot_deadline_at timestamptz,
  max_human_players integer not null default 1,
  allow_ai_backfill boolean not null default true,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_auction_rooms_code on public.auction_rooms (room_code);
create index if not exists idx_auction_rooms_status on public.auction_rooms (status, visibility);

create table if not exists public.auction_franchises (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  franchise_code text not null,
  franchise_name text not null,
  city text not null default '',
  accent_hex text not null default '#1E40AF',
  controller_type text not null check (controller_type in ('human_solo', 'human_multiplayer', 'ai')),
  owner_user_id uuid references public.user_profiles(id) on delete set null,
  initial_purse bigint not null,
  remaining_purse bigint not null check (remaining_purse >= 0),
  total_spent bigint not null default 0 check (total_spent >= 0),
  squad_count integer not null default 0,
  overseas_count integer not null default 0,
  role_counts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (auction_id, franchise_code)
);

create table if not exists public.auction_room_participants (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  display_name text not null,
  franchise_id uuid references public.auction_franchises(id) on delete set null,
  state text not null default 'joined',
  is_ready boolean not null default false,
  is_host boolean not null default false,
  last_seen_at timestamptz not null default now(),
  unique (auction_id, user_id)
);

create table if not exists public.auction_lots (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete restrict,
  lot_order integer not null,
  round_number integer not null default 1,
  base_price bigint not null,
  current_bid bigint not null default 0,
  highest_franchise_id uuid references public.auction_franchises(id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'active', 'final_call', 'sold', 'unsold')),
  sold_price bigint,
  sold_to_franchise_id uuid references public.auction_franchises(id) on delete set null,
  passed_franchise_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (auction_id, player_id)
);

create index if not exists idx_auction_lots_order on public.auction_lots (auction_id, lot_order);

create table if not exists public.auction_bids (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  lot_id uuid not null references public.auction_lots(id) on delete cascade,
  franchise_id uuid not null references public.auction_franchises(id) on delete cascade,
  user_id uuid references public.user_profiles(id) on delete set null,
  controller_type text not null,
  amount bigint not null check (amount > 0),
  is_auto_bid boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.auction_shortlists (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (auction_id, user_id, player_id)
);

create table if not exists public.auction_auto_bids (
  id uuid primary key default gen_random_uuid(),
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  lot_id uuid not null references public.auction_lots(id) on delete cascade,
  franchise_id uuid not null references public.auction_franchises(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  max_amount bigint not null check (max_amount > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (auction_id, lot_id, franchise_id)
);

create table if not exists public.challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenge_definitions(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  auction_id uuid not null references public.auction_rooms(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('not_started', 'in_progress', 'completed', 'failed', 'expired', 'reward_claimed')),
  objective_results jsonb not null default '[]'::jsonb,
  reward_claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.auction_configs enable row level security;
alter table public.challenge_definitions enable row level security;
alter table public.auction_rooms enable row level security;
alter table public.auction_franchises enable row level security;
alter table public.auction_room_participants enable row level security;
alter table public.auction_lots enable row level security;
alter table public.auction_bids enable row level security;
alter table public.auction_shortlists enable row level security;
alter table public.auction_auto_bids enable row level security;
alter table public.challenge_attempts enable row level security;

create policy "Players view active challenges" on public.challenge_definitions
  for select using (is_active = true);

create policy "Players view public or joined rooms" on public.auction_rooms
  for select using (
    visibility = 'public'
    or host_user_id = auth.uid()
    or exists (
      select 1 from public.auction_room_participants p
      where p.auction_id = auction_rooms.id and p.user_id = auth.uid()
    )
  );

create policy "Players manage own shortlist" on public.auction_shortlists
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Players view own challenge attempts" on public.challenge_attempts
  for select using (user_id = auth.uid());
