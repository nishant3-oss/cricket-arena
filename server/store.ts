import crypto from 'node:crypto';
import type {
  AccountStatus,
  AdminDashboardSummary,
  AdminPermission,
  AdminRole,
  AdminRoleSlug,
  AdminUser,
  AuditLogEntry,
  AuditSeverity,
  SystemSetting,
  UserProfile,
} from '../src/types/domain.ts';
import { playerStore } from './playerStore.ts';
import { auctionEngine } from './auctionEngine.ts';
import { competitiveRankStore } from './competitiveRankStore.ts';
import {
  isSupabaseConfigured,
  resolveSupabaseJwtSecret,
  resolveSupabaseServiceKey,
} from './supabaseClient.ts';

let activeTournamentCountProvider: (() => number) | null = null;
export function registerActiveTournamentCountProvider(fn: () => number) {
  activeTournamentCountProvider = fn;
}

interface StoredPlayerRecord extends UserProfile {
  passwordHash: string;
}

interface StoredAdminRecord {
  id: string;
  email: string;
  fullName: string;
  roleSlug: AdminRoleSlug;
  passwordHash: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface PasswordResetTicket {
  token: string;
  email: string;
  expiresAt: number;
}

interface SessionRecord {
  sessionId: string;
  subjectId: string;
  subjectType: 'player' | 'admin';
  expiresAt: number;
}

export interface SignedSessionPayload {
  sid: string;
  sub: string;
  typ: 'player' | 'admin';
  exp: number;
  email: string;
  name: string;
  roleSlug?: AdminRoleSlug;
  franchiseName?: string | null;
  franchiseCity?: string | null;
  preferredRegion?: string;
  franchiseEmblem?: string;
  onboardingCompleted?: boolean;
  onboardingStep?: number;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const RESET_TTL_MS = 1000 * 60 * 20; // 20 minutes
const REHYDRATED_PASSWORD_MARKER = '!rehydrated';

// Ephemeral in-memory fallback signing key when no server-side secret env var is set
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret && sessionSecret.length >= 16) {
    return sessionSecret;
  }
  const supabaseServiceKey = resolveSupabaseServiceKey();
  if (supabaseServiceKey && supabaseServiceKey.length >= 16) {
    return crypto
      .createHmac('sha256', supabaseServiceKey)
      .update('caa-session-signing-v2')
      .digest('hex');
  }
  const supabaseJwtSecret = resolveSupabaseJwtSecret();
  if (supabaseJwtSecret && supabaseJwtSecret.length >= 16) {
    return crypto
      .createHmac('sha256', supabaseJwtSecret)
      .update('caa-session-signing-v2')
      .digest('hex');
  }
  const adminPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (adminPasscode && adminPasscode.length >= 8) {
    return crypto
      .createHmac('sha256', adminPasscode)
      .update('caa-session-signing-v2')
      .digest('hex');
  }
  return EPHEMERAL_SIGNING_SECRET;
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function safeCompareSecret(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signSessionToken(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(sessionId)
    .digest('hex');
  return `${sessionId}.${sig}`;
}

export function signSessionPayload(payload: SignedSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signedPart = `v2.${encoded}`;
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(signedPart)
    .digest('hex');
  return `${signedPart}.${sig}`;
}

export function verifySessionPayload(rawCookieValue: string): SignedSessionPayload | null {
  if (!rawCookieValue.startsWith('v2.')) return null;
  const parts = rawCookieValue.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const signedPart = `v2.${encoded}`;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(signedPart)
    .digest('hex');
  if (!safeCompareSecret(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SignedSessionPayload>;
    if (
      typeof parsed.sid !== 'string' ||
      !parsed.sid ||
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      (parsed.typ !== 'player' && parsed.typ !== 'admin') ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now() ||
      typeof parsed.email !== 'string' ||
      !parsed.email ||
      typeof parsed.name !== 'string'
    ) {
      return null;
    }
    return parsed as SignedSessionPayload;
  } catch {
    return null;
  }
}

export function verifySignedToken(rawCookieValue: string): string | null {
  if (rawCookieValue.startsWith('v2.')) return null;
  const dotIdx = rawCookieValue.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = rawCookieValue.slice(0, dotIdx);
  const sig = rawCookieValue.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(sessionId)
    .digest('hex');
  if (!safeCompareSecret(sig, expectedSig)) return null;
  return sessionId;
}

export function getPersistenceMode(): 'supabase' | 'development' {
  return isSupabaseConfigured() ? 'supabase' : 'development';
}

export function isEnvAdminPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

export function getConfiguredSuperAdminEmail(): string | null {
  const raw = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return raw && raw.includes('@') ? raw : null;
}

export function getConfiguredSuperAdminName(): string {
  const raw = process.env.SUPER_ADMIN_NAME?.trim();
  return raw && raw.length >= 2 ? raw.slice(0, 80) : 'Super Administrator';
}

export function isSuperAdminEmailLocked(): boolean {
  return getConfiguredSuperAdminEmail() !== null;
}

// ----------------------------------------------------------------------------
// ARCHITECTURAL RBAC CATALOG
// ----------------------------------------------------------------------------
const ADMIN_PERMISSIONS: AdminPermission[] = [
  { id: 'perm-dash', code: 'dashboard.read', category: 'Overview', label: 'View Admin Dashboard', description: 'Access platform KPIs and activity summaries.' },
  { id: 'perm-ana', code: 'analytics.read', category: 'Overview', label: 'View Analytics', description: 'Access cohort, economy, and engagement reporting.' },
  { id: 'perm-ply', code: 'players.manage', category: 'Game Management', label: 'Manage Player Database', description: 'Create, edit, archive, and publish cricket player records.' },
  { id: 'perm-drf', code: 'drafts.manage', category: 'Game Management', label: 'Review Player Drafts', description: 'Approve, reject, and schedule player draft batches.' },
  { id: 'perm-lg', code: 'leagues.manage', category: 'Game Management', label: 'Manage Leagues & Seasons', description: 'Configure league rules, purse caps, and unlock levels.' },
  { id: 'perm-fr', code: 'franchises.manage', category: 'Game Management', label: 'Manage Franchises', description: 'Configure franchise identities, budgets, and home cities.' },
  { id: 'perm-auc', code: 'auctions.manage', category: 'Game Management', label: 'Manage Auctions', description: 'Configure auction rooms, timers, and bid increments.' },
  { id: 'perm-trn', code: 'tournaments.manage', category: 'Game Management', label: 'Manage Tournaments', description: 'Configure fixtures, points tables, and simulation engine rules.' },
  { id: 'perm-usr-r', code: 'users.read', category: 'Community', label: 'View Users', description: 'Inspect registered franchise owner accounts.' },
  { id: 'perm-usr-m', code: 'users.manage', category: 'Community', label: 'Manage Users', description: 'Suspend or reactivate player accounts.' },
  { id: 'perm-ann', code: 'announcements.manage', category: 'Community', label: 'Manage Announcements', description: 'Publish platform-wide editorial notices.' },
  { id: 'perm-set', code: 'settings.manage', category: 'System', label: 'Manage System Settings', description: 'Modify platform configuration and game defaults.' },
  { id: 'perm-aud', code: 'audit.read', category: 'System', label: 'View Audit Logs', description: 'Review immutable administrative audit history.' },
  { id: 'perm-rol', code: 'roles.manage', category: 'System', label: 'Manage Admin Roles', description: 'Provision administrator accounts and RBAC assignments.' },
];

const ADMIN_ROLES: AdminRole[] = [
  {
    id: 'role-super-admin',
    slug: 'super_admin',
    name: 'Super Admin',
    description: 'Complete platform authority including RBAC provisioning, security settings, and full game operations.',
    hierarchyLevel: 100,
    isActive: true,
    permissions: ADMIN_PERMISSIONS.map((p) => p.code),
  },
  {
    id: 'role-admin',
    slug: 'admin',
    name: 'Admin',
    description: 'Assigned management permissions across community moderation, league setup, and platform configuration.',
    hierarchyLevel: 80,
    isActive: true,
    permissions: [
      'dashboard.read',
      'analytics.read',
      'players.manage',
      'drafts.manage',
      'leagues.manage',
      'franchises.manage',
      'users.read',
      'users.manage',
      'announcements.manage',
      'settings.manage',
      'audit.read',
    ],
  },
  {
    id: 'role-player-mgr',
    slug: 'player_manager',
    name: 'Player Manager',
    description: 'Owns the cricket player catalog, attribute balancing, and draft batch approvals.',
    hierarchyLevel: 60,
    isActive: true,
    permissions: ['dashboard.read', 'players.manage', 'drafts.manage'],
  },
  {
    id: 'role-league-mgr',
    slug: 'league_manager',
    name: 'League Manager',
    description: 'Configures league rulesets, purse limits, overseas caps, and seasonal structures.',
    hierarchyLevel: 60,
    isActive: true,
    permissions: ['dashboard.read', 'leagues.manage', 'franchises.manage'],
  },
  {
    id: 'role-auction-mgr',
    slug: 'auction_manager',
    name: 'Auction Manager',
    description: 'Configures auction rooms, bid increments, countdown timers, and monitors live auction logs.',
    hierarchyLevel: 60,
    isActive: true,
    permissions: ['dashboard.read', 'auctions.manage'],
  },
  {
    id: 'role-tournament-mgr',
    slug: 'tournament_manager',
    name: 'Tournament Manager',
    description: 'Manages fixtures, playoff formats, match simulation settings, and results verification.',
    hierarchyLevel: 60,
    isActive: true,
    permissions: ['dashboard.read', 'tournaments.manage'],
  },
  {
    id: 'role-analyst',
    slug: 'analyst',
    name: 'Analyst',
    description: 'Read-only access to platform telemetry, economy reports, and administrative audit logs.',
    hierarchyLevel: 30,
    isActive: true,
    permissions: ['dashboard.read', 'analytics.read', 'users.read', 'audit.read'],
  },
];

// ----------------------------------------------------------------------------
// IN-MEMORY DEVELOPMENT STORE (NO HARDCODED CREDENTIALS)
// ----------------------------------------------------------------------------
class ArenaDataStore {
  private players = new Map<string, StoredPlayerRecord>();
  private admins = new Map<string, StoredAdminRecord>();
  private sessions = new Map<string, SessionRecord>();
  private revokedSessionIds = new Map<string, number>();
  private resetTickets = new Map<string, PasswordResetTicket>();
  private settings = new Map<string, SystemSetting>();
  private auditLogs: AuditLogEntry[] = [];

  constructor() {
    this.seedDefaults();
  }

  private seedDefaults() {
    const now = new Date().toISOString();

    const defaultSettings: SystemSetting[] = [
      {
        id: 'set-1',
        key: 'platform.name',
        category: 'general',
        label: 'Platform Display Title',
        description: 'Official masthead name displayed across player and editorial views.',
        valueType: 'string',
        value: 'Cricket Auction Arena',
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        id: 'set-2',
        key: 'auth.registration_open',
        category: 'security',
        label: 'Open Player Registration',
        description: 'Allow new franchise owners to register accounts from the public landing page.',
        valueType: 'boolean',
        value: true,
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        id: 'set-3',
        key: 'platform.maintenance_mode',
        category: 'maintenance',
        label: 'Maintenance Lock',
        description: 'Temporarily pause player game access while administrative updates are applied.',
        valueType: 'boolean',
        value: false,
        isPublic: true,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        id: 'set-4',
        key: 'game.starter_reputation',
        category: 'game_defaults',
        label: 'Initial Owner Reputation',
        description: 'Starting reputation points awarded to newly registered franchise owners.',
        valueType: 'number',
        value: 100,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        id: 'set-5',
        key: 'game.default_auction_purse_cr',
        category: 'game_defaults',
        label: 'Default Franchise Purse (Cr)',
        description: 'Baseline auction purse budget prepared for Phase 03 standard league auctions.',
        valueType: 'number',
        value: 100,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        id: 'set-6',
        key: 'security.audit_retention_days',
        category: 'security',
        label: 'Audit Log Retention (Days)',
        description: 'Minimum retention window for immutable administrative action logs.',
        valueType: 'number',
        value: 365,
        isPublic: false,
        updatedByEmail: null,
        updatedAt: now,
      },
    ];

    for (const s of defaultSettings) {
      this.settings.set(s.key, s);
    }

    this.auditLogs.push({
      id: crypto.randomUUID(),
      actorAdminId: null,
      actorEmail: 'system@cricketauctionarena.internal',
      actorRole: 'System',
      action: 'PHASE01_FOUNDATION_INITIALIZED',
      targetType: 'system',
      targetId: 'phase-01',
      severity: 'info',
      summary: `Phase 01 application foundation initialized in ${getPersistenceMode()} persistence mode.`,
      metadata: {
        persistenceMode: getPersistenceMode(),
        rolesLoaded: ADMIN_ROLES.length,
        settingsLoaded: defaultSettings.length,
      },
      createdAt: now,
    });
  }

  // ---- Roles & Permissions ----
  getRoles(): AdminRole[] {
    return ADMIN_ROLES;
  }

  getPermissions(): AdminPermission[] {
    return ADMIN_PERMISSIONS;
  }

  getRoleBySlug(slug: AdminRoleSlug): AdminRole | undefined {
    return ADMIN_ROLES.find((r) => r.slug === slug);
  }

  // ---- Players ----
  private toPublicPlayer(record: StoredPlayerRecord): UserProfile {
    const { passwordHash: _omit, ...profile } = record;
    return {
      ...profile,
      competitiveProfile: competitiveRankStore.getSnapshot(record.id),
    };
  }

  searchPublicOwners(query?: string, excludeUserId?: string): Array<{
    userId: string;
    displayName: string;
    franchiseName: string;
    franchiseCity: string;
    franchiseEmblem: string;
    ownerLevel: number;
  }> {
    const q = (query ?? '').trim().toLowerCase();
    const out: Array<{
      userId: string;
      displayName: string;
      franchiseName: string;
      franchiseCity: string;
      franchiseEmblem: string;
      ownerLevel: number;
    }> = [];
    for (const p of this.players.values()) {
      if (p.accountStatus !== 'active') continue;
      if (excludeUserId && p.id === excludeUserId) continue;
      const franchiseName = p.franchiseName || `${p.displayName} XI`;
      if (q) {
        const hay = `${p.displayName} ${franchiseName} ${p.franchiseCity ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push({
        userId: p.id,
        displayName: p.displayName,
        franchiseName,
        franchiseCity: p.franchiseCity || p.preferredRegion || 'Global',
        franchiseEmblem: p.franchiseEmblem || 'crown',
        ownerLevel: p.careerLevel,
      });
    }
    return out.slice(0, 40);
  }

  findPlayerByEmail(email: string): StoredPlayerRecord | undefined {
    const normalized = email.trim().toLowerCase();
    for (const p of this.players.values()) {
      if (p.email.toLowerCase() === normalized) return p;
    }
    return undefined;
  }

  getPlayerById(id: string): UserProfile | null {
    const found = this.players.get(id);
    return found ? this.toPublicPlayer(found) : null;
  }

  createPlayer(input: {
    email: string;
    password: string;
    displayName: string;
    franchiseName?: string | null;
    franchiseCity?: string | null;
    preferredRegion?: string;
  }): UserProfile {
    const registrationOpen = Boolean(this.settings.get('auth.registration_open')?.value ?? true);
    if (!registrationOpen) {
      throw new Error('REGISTRATION_CLOSED');
    }

    const email = input.email.trim().toLowerCase();
    if (this.findPlayerByEmail(email)) {
      throw new Error('EMAIL_EXISTS');
    }

    const starterRepSetting = this.settings.get('game.starter_reputation')?.value;
    const starterRep = typeof starterRepSetting === 'number' ? starterRepSetting : 100;
    const now = new Date().toISOString();

    const record: StoredPlayerRecord = {
      id: crypto.randomUUID(),
      email,
      displayName: input.displayName.trim(),
      franchiseName: input.franchiseName?.trim() || null,
      franchiseCity: input.franchiseCity?.trim() || null,
      preferredRegion: input.preferredRegion?.trim() || 'Global',
      bio: '',
      careerLevel: 1,
      careerXp: 0,
      reputationPoints: starterRep,
      accountStatus: 'active',
      notificationsEnabled: true,
      onboardingCompleted: false,
      onboardingStep: 1,
      savedCareerAuctionId: null,
      franchiseEmblem: 'crown',
      franchiseTagline: '',
      passwordHash: hashPassword(input.password),
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
    };

    this.players.set(record.id, record);
    return this.toPublicPlayer(record);
  }

  authenticatePlayer(email: string, password: string): UserProfile | null {
    const record = this.findPlayerByEmail(email);
    if (!record) return null;
    if (!verifyPassword(password, record.passwordHash)) return null;
    if (record.accountStatus === 'suspended') {
      throw new Error('ACCOUNT_SUSPENDED');
    }
    record.lastLoginAt = new Date().toISOString();
    record.updatedAt = record.lastLoginAt;
    return this.toPublicPlayer(record);
  }

  updatePlayerProfile(
    userId: string,
    patch: {
      displayName?: string;
      franchiseName?: string | null;
      franchiseCity?: string | null;
      preferredRegion?: string;
      bio?: string;
      notificationsEnabled?: boolean;
      onboardingCompleted?: boolean;
      onboardingStep?: number;
      savedCareerAuctionId?: string | null;
      franchiseEmblem?: string;
      franchiseTagline?: string;
    },
  ): UserProfile | null {
    const record = this.players.get(userId);
    if (!record) return null;

    if (typeof patch.displayName === 'string') {
      record.displayName = patch.displayName.trim();
    }
    if (patch.franchiseName !== undefined) {
      record.franchiseName = patch.franchiseName ? patch.franchiseName.trim() : null;
    }
    if (patch.franchiseCity !== undefined) {
      record.franchiseCity = patch.franchiseCity ? patch.franchiseCity.trim() : null;
    }
    if (typeof patch.preferredRegion === 'string') {
      record.preferredRegion = patch.preferredRegion.trim();
    }
    if (typeof patch.bio === 'string') {
      record.bio = patch.bio.trim();
    }
    if (typeof patch.notificationsEnabled === 'boolean') {
      record.notificationsEnabled = patch.notificationsEnabled;
    }
    if (typeof patch.onboardingCompleted === 'boolean') {
      record.onboardingCompleted = patch.onboardingCompleted;
    }
    if (typeof patch.onboardingStep === 'number' && Number.isFinite(patch.onboardingStep)) {
      record.onboardingStep = Math.max(1, Math.min(5, Math.round(patch.onboardingStep)));
    }
    if (patch.savedCareerAuctionId !== undefined) {
      record.savedCareerAuctionId = patch.savedCareerAuctionId;
    }
    if (typeof patch.franchiseEmblem === 'string' && patch.franchiseEmblem.trim()) {
      record.franchiseEmblem = patch.franchiseEmblem.trim();
    }
    if (typeof patch.franchiseTagline === 'string') {
      record.franchiseTagline = patch.franchiseTagline.trim().slice(0, 120);
    }
    record.updatedAt = new Date().toISOString();
    return this.toPublicPlayer(record);
  }

  listPlayers(): UserProfile[] {
    return Array.from(this.players.values())
      .map((p) => this.toPublicPlayer(p))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  setPlayerStatus(userId: string, status: AccountStatus): UserProfile | null {
    const record = this.players.get(userId);
    if (!record) return null;
    record.accountStatus = status;
    record.updatedAt = new Date().toISOString();
    return this.toPublicPlayer(record);
  }

  grantPlayerChallengeReward(userId: string, xp: number, reputation: number): UserProfile | null {
    const record = this.players.get(userId);
    if (!record) return null;
    record.careerXp = Math.max(0, record.careerXp + Math.round(xp));
    record.reputationPoints = Math.max(0, record.reputationPoints + Math.round(reputation));
    record.careerLevel = Math.max(1, 1 + Math.floor(record.careerXp / 500));
    record.updatedAt = new Date().toISOString();
    return this.toPublicPlayer(record);
  }

  // ---- Password Reset ----
  createPasswordResetTicket(email: string): PasswordResetTicket | null {
    const player = this.findPlayerByEmail(email);
    if (!player) return null;
    const token = crypto.randomBytes(24).toString('hex');
    const ticket: PasswordResetTicket = {
      token,
      email: player.email,
      expiresAt: Date.now() + RESET_TTL_MS,
    };
    this.resetTickets.set(token, ticket);
    return ticket;
  }

  consumePasswordResetTicket(token: string, newPassword: string): boolean {
    const ticket = this.resetTickets.get(token);
    if (!ticket || ticket.expiresAt < Date.now()) {
      this.resetTickets.delete(token);
      return false;
    }
    const player = this.findPlayerByEmail(ticket.email);
    if (!player) return false;
    player.passwordHash = hashPassword(newPassword);
    player.updatedAt = new Date().toISOString();
    this.resetTickets.delete(token);
    return true;
  }

  // ---- Admins ----
  private toPublicAdmin(record: StoredAdminRecord): AdminUser {
    const role = this.getRoleBySlug(record.roleSlug) ?? ADMIN_ROLES[ADMIN_ROLES.length - 1];
    return {
      id: record.id,
      email: record.email,
      fullName: record.fullName,
      roleSlug: record.roleSlug,
      roleName: role.name,
      isActive: record.isActive,
      permissions: role.permissions,
      createdAt: record.createdAt,
      lastLoginAt: record.lastLoginAt,
    };
  }

  hasAnyAdmin(): boolean {
    return this.admins.size > 0;
  }

  findAdminByEmail(email: string): StoredAdminRecord | undefined {
    const normalized = email.trim().toLowerCase();
    for (const a of this.admins.values()) {
      if (a.email.toLowerCase() === normalized) return a;
    }
    return undefined;
  }

  getAdminById(id: string): AdminUser | null {
    const record = this.admins.get(id);
    if (!record) return null;
    return this.toPublicAdmin(record);
  }

  claimInitialSuperAdmin(input: { email: string; fullName: string; password: string }): AdminUser {
    if (this.hasAnyAdmin() || isEnvAdminPasscodeConfigured()) {
      throw new Error('SUPER_ADMIN_ALREADY_PROVISIONED');
    }
    const now = new Date().toISOString();
    const record: StoredAdminRecord = {
      id: crypto.randomUUID(),
      email: input.email.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      roleSlug: 'super_admin',
      passwordHash: hashPassword(input.password),
      isActive: true,
      createdAt: now,
      lastLoginAt: now,
    };
    this.admins.set(record.id, record);

    const adminUser = this.toPublicAdmin(record);
    this.recordAudit({
      actorAdminId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: adminUser.roleName,
      action: 'SUPER_ADMIN_CLAIMED',
      targetType: 'admin_user',
      targetId: adminUser.id,
      severity: 'critical',
      summary: `Initial Super Admin account claimed and provisioned for ${adminUser.email}.`,
      metadata: { roleSlug: 'super_admin' },
    });
    return adminUser;
  }

  provisionAdmin(
    actor: AdminUser,
    input: { email: string; fullName: string; password: string; roleSlug: AdminRoleSlug },
  ): AdminUser {
    const email = input.email.trim().toLowerCase();
    const lockedEmail = getConfiguredSuperAdminEmail();
    if (lockedEmail && email === lockedEmail) {
      throw new Error('ADMIN_EMAIL_LOCKED');
    }
    if (this.findAdminByEmail(email)) {
      throw new Error('ADMIN_EMAIL_EXISTS');
    }
    const now = new Date().toISOString();
    const record: StoredAdminRecord = {
      id: crypto.randomUUID(),
      email,
      fullName: input.fullName.trim(),
      roleSlug: input.roleSlug,
      passwordHash: hashPassword(input.password),
      isActive: true,
      createdAt: now,
      lastLoginAt: null,
    };
    this.admins.set(record.id, record);
    const created = this.toPublicAdmin(record);
    this.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'ADMIN_USER_PROVISIONED',
      targetType: 'admin_user',
      targetId: created.id,
      severity: 'warning',
      summary: `Provisioned ${created.roleName} access for ${created.email}.`,
      metadata: { assignedRole: created.roleSlug },
    });
    return created;
  }

  authenticateAdmin(email: string, password: string): AdminUser | null {
    const normalizedEmail = email.trim().toLowerCase();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const lockedEmail = getConfiguredSuperAdminEmail();
    const lockedName = getConfiguredSuperAdminName();

    // If ADMIN_PASSCODE env secret is configured, verify strictly on the server.
    // When SUPER_ADMIN_EMAIL is also configured, lock passcode access strictly to that account.
    if (envPasscode && safeCompareSecret(password, envPasscode)) {
      if (lockedEmail && normalizedEmail !== lockedEmail) {
        return null;
      }
      let existing = this.findAdminByEmail(normalizedEmail);
      const now = new Date().toISOString();
      if (!existing) {
        existing = {
          id: crypto.randomUUID(),
          email: normalizedEmail,
          fullName: lockedName,
          roleSlug: 'super_admin',
          passwordHash: hashPassword(envPasscode),
          isActive: true,
          createdAt: now,
          lastLoginAt: now,
        };
        this.admins.set(existing.id, existing);
      } else {
        if (lockedEmail && normalizedEmail === lockedEmail) {
          existing.roleSlug = 'super_admin';
          existing.isActive = true;
          existing.fullName = lockedName;
        } else if (!existing.isActive) {
          throw new Error('ADMIN_DISABLED');
        }
        existing.lastLoginAt = now;
      }
      return this.toPublicAdmin(existing);
    }

    const record = this.findAdminByEmail(normalizedEmail);
    if (!record) return null;
    if (!record.isActive) {
      throw new Error('ADMIN_DISABLED');
    }
    if (!verifyPassword(password, record.passwordHash)) {
      return null;
    }
    record.lastLoginAt = new Date().toISOString();
    return this.toPublicAdmin(record);
  }

  listAdmins(): AdminUser[] {
    return Array.from(this.admins.values()).map((a) => this.toPublicAdmin(a));
  }

  // ---- Sessions ----
  private pruneRevokedSessions() {
    if (this.revokedSessionIds.size < 500) return;
    const now = Date.now();
    for (const [sid, exp] of this.revokedSessionIds.entries()) {
      if (exp <= now) {
        this.revokedSessionIds.delete(sid);
      }
    }
  }

  private isSessionRevoked(sessionId: string): boolean {
    const exp = this.revokedSessionIds.get(sessionId);
    if (exp === undefined) return false;
    if (exp <= Date.now()) {
      this.revokedSessionIds.delete(sessionId);
      return false;
    }
    return true;
  }

  createSession(subjectId: string, subjectType: 'player' | 'admin'): string {
    const sessionId = crypto.randomUUID();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.sessions.set(sessionId, {
      sessionId,
      subjectId,
      subjectType,
      expiresAt,
    });

    if (subjectType === 'player') {
      const player = this.players.get(subjectId);
      if (player) {
        return signSessionPayload({
          sid: sessionId,
          sub: player.id,
          typ: 'player',
          exp: expiresAt,
          email: player.email,
          name: player.displayName,
          franchiseName: player.franchiseName,
          franchiseCity: player.franchiseCity,
          preferredRegion: player.preferredRegion,
          franchiseEmblem: player.franchiseEmblem,
          onboardingCompleted: player.onboardingCompleted,
          onboardingStep: player.onboardingStep,
        });
      }
    } else {
      const admin = this.admins.get(subjectId);
      if (admin) {
        return signSessionPayload({
          sid: sessionId,
          sub: admin.id,
          typ: 'admin',
          exp: expiresAt,
          email: admin.email,
          name: admin.fullName,
          roleSlug: admin.roleSlug,
        });
      }
    }

    return signSessionToken(sessionId);
  }

  resolveSession(rawToken: string | undefined, expectedType: 'player' | 'admin'): string | null {
    if (!rawToken) return null;

    const payload = verifySessionPayload(rawToken);
    if (payload) {
      if (payload.typ !== expectedType) return null;
      if (this.isSessionRevoked(payload.sid)) return null;

      if (expectedType === 'player') {
        if (!this.players.has(payload.sub)) {
          const starterRepSetting = this.settings.get('game.starter_reputation')?.value;
          const starterRep = typeof starterRepSetting === 'number' ? starterRepSetting : 100;
          const now = new Date().toISOString();
          this.players.set(payload.sub, {
            id: payload.sub,
            email: payload.email.trim().toLowerCase(),
            displayName: payload.name.trim() || 'Franchise Owner',
            franchiseName: payload.franchiseName ?? null,
            franchiseCity: payload.franchiseCity ?? null,
            preferredRegion: payload.preferredRegion || 'Global',
            bio: '',
            careerLevel: 1,
            careerXp: 0,
            reputationPoints: starterRep,
            accountStatus: 'active',
            notificationsEnabled: true,
            onboardingCompleted: Boolean(payload.onboardingCompleted),
            onboardingStep:
              typeof payload.onboardingStep === 'number' && Number.isFinite(payload.onboardingStep)
                ? Math.max(1, Math.min(5, Math.round(payload.onboardingStep)))
                : 1,
            savedCareerAuctionId: null,
            franchiseEmblem: payload.franchiseEmblem || 'crown',
            franchiseTagline: '',
            passwordHash: REHYDRATED_PASSWORD_MARKER,
            createdAt: now,
            updatedAt: now,
            lastLoginAt: now,
          });
        }
        if (!this.sessions.has(payload.sid)) {
          this.sessions.set(payload.sid, {
            sessionId: payload.sid,
            subjectId: payload.sub,
            subjectType: 'player',
            expiresAt: payload.exp,
          });
        }
        return payload.sub;
      }

      // Admin session verification and cold-start rehydration
      const lockedEmail = getConfiguredSuperAdminEmail();
      const existingAdmin = this.admins.get(payload.sub);
      if (existingAdmin) {
        if (lockedEmail && existingAdmin.email.toLowerCase() === lockedEmail) {
          existingAdmin.roleSlug = 'super_admin';
          existingAdmin.isActive = true;
        } else if (!existingAdmin.isActive) {
          return null;
        }
      } else {
        const isLockedSuper = Boolean(lockedEmail && payload.email.trim().toLowerCase() === lockedEmail);
        const role = isLockedSuper
          ? this.getRoleBySlug('super_admin')
          : payload.roleSlug
            ? this.getRoleBySlug(payload.roleSlug)
            : undefined;
        if (!role) return null;
        const now = new Date().toISOString();
        this.admins.set(payload.sub, {
          id: payload.sub,
          email: payload.email.trim().toLowerCase(),
          fullName: payload.name.trim() || 'Administrator',
          roleSlug: role.slug,
          passwordHash: REHYDRATED_PASSWORD_MARKER,
          isActive: true,
          createdAt: now,
          lastLoginAt: now,
        });
      }
      if (!this.sessions.has(payload.sid)) {
        this.sessions.set(payload.sid, {
          sessionId: payload.sid,
          subjectId: payload.sub,
          subjectType: 'admin',
          expiresAt: payload.exp,
        });
      }
      return payload.sub;
    }

    // Legacy v1 token fallback
    const sessionId = verifySignedToken(rawToken);
    if (!sessionId || this.isSessionRevoked(sessionId)) return null;
    const record = this.sessions.get(sessionId);
    if (!record || record.subjectType !== expectedType) return null;
    if (record.expiresAt < Date.now()) {
      this.sessions.delete(sessionId);
      return null;
    }
    return record.subjectId;
  }

  revokeSession(rawToken: string | undefined) {
    if (!rawToken) return;
    this.pruneRevokedSessions();
    const payload = verifySessionPayload(rawToken);
    if (payload) {
      this.sessions.delete(payload.sid);
      this.revokedSessionIds.set(payload.sid, payload.exp);
      return;
    }
    const sessionId = verifySignedToken(rawToken);
    if (sessionId) {
      const existing = this.sessions.get(sessionId);
      this.sessions.delete(sessionId);
      this.revokedSessionIds.set(sessionId, existing?.expiresAt ?? Date.now() + SESSION_TTL_MS);
    }
  }

  // ---- Settings ----
  listSettings(): SystemSetting[] {
    return Array.from(this.settings.values());
  }

  getPublicSettings(): Record<string, boolean | number | string> {
    const result: Record<string, boolean | number | string> = {};
    for (const s of this.settings.values()) {
      if (s.isPublic) {
        result[s.key] = s.value;
      }
    }
    return result;
  }

  updateSetting(
    key: string,
    nextValue: boolean | number | string,
    actor: AdminUser,
  ): SystemSetting | null {
    const existing = this.settings.get(key);
    if (!existing) return null;

    if (existing.valueType === 'boolean' && typeof nextValue !== 'boolean') {
      throw new Error('INVALID_SETTING_TYPE');
    }
    if (existing.valueType === 'number' && (typeof nextValue !== 'number' || Number.isNaN(nextValue))) {
      throw new Error('INVALID_SETTING_TYPE');
    }
    if (existing.valueType === 'string' && typeof nextValue !== 'string') {
      throw new Error('INVALID_SETTING_TYPE');
    }

    const previousValue = existing.value;
    existing.value = nextValue;
    existing.updatedByEmail = actor.email;
    existing.updatedAt = new Date().toISOString();

    this.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'SYSTEM_SETTING_UPDATED',
      targetType: 'system_setting',
      targetId: key,
      severity: key.startsWith('security.') || key.includes('maintenance') ? 'warning' : 'info',
      summary: `Updated "${existing.label}" from ${String(previousValue)} to ${String(nextValue)}.`,
      metadata: {
        settingKey: key,
        previousValue: String(previousValue),
        newValue: String(nextValue),
      },
    });

    return existing;
  }

  // ---- Audit Logs ----
  recordAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
    const created: AuditLogEntry = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.unshift(created);
    if (this.auditLogs.length > 500) {
      this.auditLogs.length = 500;
    }
    return created;
  }

  listAuditLogs(filters?: { action?: string; severity?: AuditSeverity; search?: string }): AuditLogEntry[] {
    return this.auditLogs.filter((log) => {
      if (filters?.action && filters.action !== 'all' && log.action !== filters.action) return false;
      if (filters?.severity && log.severity !== filters.severity) return false;
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        const hay = `${log.actorEmail} ${log.action} ${log.summary} ${log.targetType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  // ---- Admin Dashboard Summary ----
  getAdminDashboardSummary(): AdminDashboardSummary {
    const allUsers = this.listPlayers();
    const activeUsers = allUsers.filter((p) => p.accountStatus === 'active');
    const maintenanceMode = Boolean(this.settings.get('platform.maintenance_mode')?.value ?? false);
    const registrationOpen = Boolean(this.settings.get('auth.registration_open')?.value ?? true);
    const playerCounts = playerStore.getSummaryCounts();
    const auctionMetrics = auctionEngine.getAuctionMetricsForAdmin();

    return {
      persistenceMode: getPersistenceMode(),
      metrics: {
        totalRegisteredUsers: allUsers.length,
        activeUsers: activeUsers.length,
        totalAdmins: this.admins.size,
        auditEventsCount: this.auditLogs.length,
        totalLeaguesPreview: 11,
        totalPlayers: playerCounts.total,
        publishedPlayers: playerCounts.published,
        draftPlayers: playerCounts.draft,
        pendingReviewPlayers: playerCounts.pendingReview,
        rejectedPlayers: playerCounts.rejected,
        archivedPlayers: playerCounts.archived,
        totalDraftBatches: playerCounts.totalDraftBatches,
        totalFranchisesPreview: activeUsers.length,
        activeSeasonsPreview: activeTournamentCountProvider ? activeTournamentCountProvider() : 0,
        upcomingAuctionsPreview: auctionMetrics.upcomingAuctions,
        activeAuctions: auctionMetrics.activeAuctions,
        completedAuctions: auctionMetrics.completedAuctions,
        totalChallenges: auctionMetrics.totalChallenges,
        ongoingTournamentsPreview: activeTournamentCountProvider ? activeTournamentCountProvider() : 0,
      },
      platformActivitySeries: [
        { label: 'Mon', registrations: Math.max(0, Math.floor(allUsers.length * 0.15)), sessions: Math.max(1, allUsers.length + this.admins.size) },
        { label: 'Tue', registrations: Math.max(0, Math.floor(allUsers.length * 0.2)), sessions: Math.max(1, allUsers.length + 2) },
        { label: 'Wed', registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(1, allUsers.length + 1) },
        { label: 'Thu', registrations: Math.max(0, Math.floor(allUsers.length * 0.25)), sessions: Math.max(2, allUsers.length + 3) },
        { label: 'Fri', registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(2, allUsers.length + 2) },
        { label: 'Sat', registrations: Math.max(0, Math.floor(allUsers.length * 0.1)), sessions: Math.max(2, allUsers.length + 4) },
        { label: 'Today', registrations: allUsers.length, sessions: Math.max(1, allUsers.length + this.admins.size) },
      ],
      recentAuditLogs: this.auditLogs.slice(0, 8),
      recentPlayers: playerStore.getRecentPlayersForDashboard(),
      recentDraftActivity: playerStore.getRecentDraftActivityForDashboard(),
      systemHealth: {
        authService: 'Operational',
        databaseEngine: getPersistenceMode() === 'supabase' ? 'Supabase PostgreSQL' : 'Development Store (In-Memory)',
        maintenanceMode,
        registrationOpen,
      },
    };
  }
}

export const arenaStore = new ArenaDataStore();
