-- ============================================================================
-- CRICKET AUCTION ARENA — PHASE 01 POSTGRESQL / SUPABASE FOUNDATION SCHEMA
-- ============================================================================
-- Implements: user_profiles, admin_roles, admin_permissions,
-- admin_role_permissions, admin_users, system_settings, audit_logs
-- Includes UUID primary keys, constraints, indexes, and Row Level Security.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. USER PROFILES (Player Accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 80),
  franchise_name TEXT CHECK (franchise_name IS NULL OR char_length(franchise_name) BETWEEN 2 AND 80),
  franchise_city TEXT CHECK (franchise_city IS NULL OR char_length(franchise_city) BETWEEN 2 AND 60),
  preferred_region TEXT NOT NULL DEFAULT 'Global',
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 400),
  career_level INTEGER NOT NULL DEFAULT 1 CHECK (career_level >= 1),
  career_xp INTEGER NOT NULL DEFAULT 0 CHECK (career_xp >= 0),
  reputation_points INTEGER NOT NULL DEFAULT 100 CHECK (reputation_points >= 0),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'pending')),
  notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles (email);
CREATE INDEX IF NOT EXISTS idx_user_profiles_status ON public.user_profiles (account_status);

-- ----------------------------------------------------------------------------
-- 2. ADMIN ROLES & PERMISSIONS (RBAC)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 3. SYSTEM SETTINGS
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. AUDIT LOGS (Immutable Administrative Trail)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 5. HELPER FUNCTIONS FOR ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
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
    JOIN public.admin_role_permissions arp ON arp.role_id = ar.id
    JOIN public.admin_permissions ap ON ap.id = arp.permission_id
    WHERE au.auth_user_id = auth.uid()
      AND au.is_active = TRUE
      AND ar.is_active = TRUE
      AND (ar.slug = 'super_admin' OR ap.code = perm_code)
  );
$$;

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- User Profiles: Players read/update only their own safe fields; Admins manage all.
CREATE POLICY "user_profiles_select_own_or_admin"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id OR public.has_admin_permission('users.read'));

CREATE POLICY "user_profiles_insert_self"
  ON public.user_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND career_level = 1
    AND career_xp = 0
    AND reputation_points = 100
    AND account_status = 'active'
  );

CREATE POLICY "user_profiles_update_own_safe"
  ON public.user_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND career_level = (SELECT career_level FROM public.user_profiles WHERE id = auth.uid())
    AND career_xp = (SELECT career_xp FROM public.user_profiles WHERE id = auth.uid())
    AND reputation_points = (SELECT reputation_points FROM public.user_profiles WHERE id = auth.uid())
    AND account_status = (SELECT account_status FROM public.user_profiles WHERE id = auth.uid())
  );

CREATE POLICY "user_profiles_admin_manage"
  ON public.user_profiles FOR UPDATE
  USING (public.has_admin_permission('users.manage'));

-- Admin RBAC tables: strictly admin-only
CREATE POLICY "admin_roles_read"
  ON public.admin_roles FOR SELECT
  USING (public.is_active_admin());

CREATE POLICY "admin_permissions_read"
  ON public.admin_permissions FOR SELECT
  USING (public.is_active_admin());

CREATE POLICY "admin_role_permissions_read"
  ON public.admin_role_permissions FOR SELECT
  USING (public.is_active_admin());

CREATE POLICY "admin_users_read"
  ON public.admin_users FOR SELECT
  USING (auth_user_id = auth.uid() OR public.has_admin_permission('roles.manage'));

CREATE POLICY "admin_users_super_admin_write"
  ON public.admin_users FOR ALL
  USING (public.has_admin_permission('roles.manage'))
  WITH CHECK (public.has_admin_permission('roles.manage'));

-- System Settings: public keys readable by all, full config admin-only
CREATE POLICY "system_settings_public_read"
  ON public.system_settings FOR SELECT
  USING (is_public = TRUE OR public.is_active_admin());

CREATE POLICY "system_settings_admin_write"
  ON public.system_settings FOR ALL
  USING (public.has_admin_permission('settings.manage'))
  WITH CHECK (public.has_admin_permission('settings.manage'));

-- Audit Logs: read by permitted admins, append-only inserts by active admins
CREATE POLICY "audit_logs_admin_read"
  ON public.audit_logs FOR SELECT
  USING (public.has_admin_permission('audit.read'));

CREATE POLICY "audit_logs_admin_insert"
  ON public.audit_logs FOR INSERT
  WITH CHECK (public.is_active_admin());

-- ----------------------------------------------------------------------------
-- 7. SEED ROLES & PERMISSIONS
-- ----------------------------------------------------------------------------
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
