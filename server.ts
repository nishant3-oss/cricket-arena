import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import {
  arenaStore,
  getPersistenceMode,
  isEnvAdminPasscodeConfigured,
  isSuperAdminEmailLocked,
} from './server/store.ts';
import { playerStore, type PlayerQueryFilters } from './server/playerStore.ts';
import { auctionEngine } from './server/auctionEngine.ts';
import { attachAuctionWebSocketServer, translateAuctionError } from './server/auctionWs.ts';
import { gameHubStore } from './server/gameHubStore.ts';
import { aiPersonalityService } from './server/ai/aiPersonalityService.ts';
import { aiPerformanceService } from './server/ai/aiPerformanceService.ts';
import { pacingStore } from './server/pacingStore.ts';
import { franchiseHqStore } from './server/franchiseHqStore.ts';
import { matchSimulationEngine } from './server/matchSimulationEngine.ts';
import { tournamentStore } from './server/tournamentStore.ts';
import { careerStore } from './server/careerStore.ts';
import { phase09Store } from './server/phase09Store.ts';
import { competitiveRankStore } from './server/competitiveRankStore.ts';
import { onlineLeagueStore } from './server/onlineLeagueStore.ts';
import { socialOnlineStore } from './server/socialOnlineStore.ts';
import { attachLobbyWebSocketServer } from './server/lobbyWs.ts';
import { generateSamplePlayerCsv } from './src/lib/csvUtils.ts';
import { isSupportedAuctionCurrency } from './src/lib/auctionRules.ts';
import { PLAYER_ROLES } from './src/lib/ratingsEngine.ts';
import type {
  AdminRoleSlug,
  AdminUser,
  AiDifficulty,
  AuctionPacingPreset,
  AuditSeverity,
  CompetitionMode,
  CricketFormat,
  FranchiseFacilityKey,
  GamePauseStateRecord,
  MatchPresentationMode,
  OnlineLeagueStatus,
  PlayerPublicationStatus,
  PlayerReportCategory,
  PlayerReportStatus,
  PlayerRole,
  RoleRatingWeights,
  RoomVisibility,
  TournamentFormat,
  TournamentTieBreaker,
  TrainingFocusKey,
  TrainingIntensity,
  UserProfile,
} from './src/types/domain.ts';

dotenv.config();

const PORT = 3000;
const PLAYER_COOKIE = 'caa_player_session';
const ADMIN_COOKIE = 'caa_admin_session';

interface AuthedPlayerRequest extends Request {
  player?: UserProfile;
}

interface AuthedAdminRequest extends Request {
  admin?: AdminUser;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function setSessionCookie(req: Request, res: Response, name: string, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response, name: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function verifyMutationCsrf(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const xrw = req.headers['x-requested-with'];
  const origin = req.headers.origin;
  const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  const host = rawHost.split(',')[0]?.trim() || '';

  if (xrw === 'XMLHttpRequest') {
    next();
    return;
  }

  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) {
        next();
        return;
      }
    } catch {
      // fall through to 403
    }
  }

  res.status(403).json({ error: 'Forbidden: Missing request verification header.' });
}

function requirePlayerAuth(req: AuthedPlayerRequest, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const playerId = arenaStore.resolveSession(cookies[PLAYER_COOKIE], 'player');
  if (!playerId) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const player = arenaStore.getPlayerById(playerId);
  if (!player) {
    clearSessionCookie(req, res, PLAYER_COOKIE);
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  if (player.accountStatus === 'suspended') {
    res.status(403).json({ error: 'Your account has been suspended by an administrator.' });
    return;
  }
  req.player = player;
  next();
}

function requireAdminAuth(req: AuthedAdminRequest, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], 'admin');
  if (!adminId) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  const admin = arenaStore.getAdminById(adminId);
  if (!admin || !admin.isActive) {
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.status(403).json({ error: 'Administrator access denied or revoked.' });
    return;
  }
  req.admin = admin;
  next();
}

function requireAdminPermission(permissionCode: string) {
  return (req: AuthedAdminRequest, res: Response, next: NextFunction) => {
    if (!req.admin) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (req.admin.roleSlug === 'super_admin' || req.admin.permissions.includes(permissionCode)) {
      next();
      return;
    }
    res.status(403).json({ error: `Insufficient permissions: requires ${permissionCode}.` });
  };
}

function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.length <= 160;
}

const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function createAuthRateLimiter(routeKey: string, maxRequests = 12, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (authRateBuckets.size > 2000) {
      for (const [k, entry] of authRateBuckets.entries()) {
        if (entry.resetAt <= now) authRateBuckets.delete(k);
      }
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${routeKey}:${clientIp}`;
    const existing = authRateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      authRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many authentication attempts. Please wait ${retryAfterSec}s before trying again.`,
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  // Allow up to 3.5MB specifically for base64 player photograph upload endpoint
  app.use('/api/admin/players/photo', express.json({ limit: '3500kb' }));
  app.use(express.json({ limit: '500kb' }));
  app.use('/api', verifyMutationCsrf);

  // --------------------------------------------------------------------------
  // HEALTH & PUBLIC PLATFORM INFO
  // --------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
      persistenceMode: getPersistenceMode(),
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/platform/status', (_req, res) => {
    res.json({
      persistenceMode: getPersistenceMode(),
      publicSettings: arenaStore.getPublicSettings(),
    });
  });

  // --------------------------------------------------------------------------
  // PLAYER AUTHENTICATION ROUTES
  // --------------------------------------------------------------------------
  app.get('/api/auth/session', (req, res) => {
    const cookies = parseCookies(req);
    const playerId = arenaStore.resolveSession(cookies[PLAYER_COOKIE], 'player');
    if (!playerId) {
      res.json({ authenticated: false, user: null, persistenceMode: getPersistenceMode() });
      return;
    }
    const player = arenaStore.getPlayerById(playerId);
    if (!player) {
      clearSessionCookie(req, res, PLAYER_COOKIE);
      res.json({ authenticated: false, user: null, persistenceMode: getPersistenceMode() });
      return;
    }
    res.json({ authenticated: true, user: player, persistenceMode: getPersistenceMode() });
  });

  app.post('/api/auth/register', createAuthRateLimiter('register', 12, 60_000), (req, res) => {
    const { email, password, displayName, franchiseName, franchiseCity, preferredRegion } = req.body ?? {};

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (typeof displayName !== 'string' || displayName.trim().length < 2 || displayName.trim().length > 80) {
      res.status(400).json({ error: 'Owner display name must be between 2 and 80 characters.' });
      return;
    }

    try {
      const user = arenaStore.createPlayer({
        email,
        password,
        displayName,
        franchiseName: typeof franchiseName === 'string' ? franchiseName : null,
        franchiseCity: typeof franchiseCity === 'string' ? franchiseCity : null,
        preferredRegion: typeof preferredRegion === 'string' ? preferredRegion : 'Global',
      });
      const token = arenaStore.createSession(user.id, 'player');
      setSessionCookie(req, res, PLAYER_COOKIE, token);
      res.status(201).json({ user, persistenceMode: getPersistenceMode() });
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      if (err instanceof Error && err.message === 'REGISTRATION_CLOSED') {
        res.status(403).json({ error: 'New player registration is currently paused by platform administration.' });
        return;
      }
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/auth/login', createAuthRateLimiter('player_login', 12, 60_000), (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    try {
      const user = arenaStore.authenticatePlayer(email, password);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      const token = arenaStore.createSession(user.id, 'player');
      setSessionCookie(req, res, PLAYER_COOKIE, token);
      res.json({ user, persistenceMode: getPersistenceMode() });
    } catch (err) {
      if (err instanceof Error && err.message === 'ACCOUNT_SUSPENDED') {
        res.status(403).json({ error: 'This account has been suspended. Contact support for assistance.' });
        return;
      }
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req);
    arenaStore.revokeSession(cookies[PLAYER_COOKIE]);
    clearSessionCookie(req, res, PLAYER_COOKIE);
    res.json({ ok: true });
  });

  app.post('/api/auth/reset-password', createAuthRateLimiter('reset_password', 8, 60_000), (req, res) => {
    const { email } = req.body ?? {};
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const ticket = arenaStore.createPasswordResetTicket(email);
    // Do not leak whether an arbitrary email exists in production, but in explicit
    // development mode expose the local preview recovery token when present.
    res.json({
      ok: true,
      message: 'If an account matches that email, a password reset code has been issued.',
      developmentResetToken: getPersistenceMode() === 'development' && ticket ? ticket.token : undefined,
    });
  });

  app.post('/api/auth/reset-password/confirm', (req, res) => {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== 'string' || token.length < 16) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    const ok = arenaStore.consumePasswordResetTicket(token, newPassword);
    if (!ok) {
      res.status(400).json({ error: 'Reset token is invalid or has expired.' });
      return;
    }
    res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
  });

  // --------------------------------------------------------------------------
  // PLAYER PROFILE ROUTES
  // --------------------------------------------------------------------------
  app.patch('/api/profile', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const {
      displayName,
      franchiseName,
      franchiseCity,
      preferredRegion,
      bio,
      notificationsEnabled,
      franchiseEmblem,
      franchiseTagline,
      onboardingCompleted,
      onboardingStep,
    } = req.body ?? {};

    if (displayName !== undefined && (typeof displayName !== 'string' || displayName.trim().length < 2 || displayName.trim().length > 80)) {
      res.status(400).json({ error: 'Display name must be 2–80 characters.' });
      return;
    }
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 400)) {
      res.status(400).json({ error: 'Bio must be 400 characters or fewer.' });
      return;
    }

    const updated = arenaStore.updatePlayerProfile(req.player!.id, {
      displayName,
      franchiseName,
      franchiseCity,
      preferredRegion,
      bio,
      notificationsEnabled,
      franchiseEmblem,
      franchiseTagline,
      onboardingCompleted,
      onboardingStep,
    });

    if (!updated) {
      res.status(404).json({ error: 'Player profile not found.' });
      return;
    }
    const refreshedToken = arenaStore.createSession(updated.id, 'player');
    setSessionCookie(req, res, PLAYER_COOKIE, refreshedToken);
    res.json({ user: updated });
  });

  // --------------------------------------------------------------------------
  // ADMIN AUTHENTICATION ROUTES (STRICTLY SEPARATE SESSION & CREDENTIALS)
  // --------------------------------------------------------------------------
  app.get('/api/admin/auth/status', (_req, res) => {
    const initialized = arenaStore.hasAnyAdmin();
    const envPasscodeConfigured = isEnvAdminPasscodeConfigured();
    const lockedEmailConfigured = isSuperAdminEmailLocked();
    res.json({
      initialized,
      requiresFirstRunClaim: !initialized && !envPasscodeConfigured,
      envPasscodeConfigured,
      lockedEmailConfigured,
      persistenceMode: getPersistenceMode(),
    });
  });

  app.post('/api/admin/auth/claim-super-admin', (req, res) => {
    if (arenaStore.hasAnyAdmin() || isEnvAdminPasscodeConfigured()) {
      res.status(409).json({ error: 'Initial Super Admin access has already been configured.' });
      return;
    }
    const { email, fullName, password } = req.body ?? {};
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid administrator email is required.' });
      return;
    }
    if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }

    try {
      const admin = arenaStore.claimInitialSuperAdmin({ email, fullName, password });
      const token = arenaStore.createSession(admin.id, 'admin');
      setSessionCookie(req, res, ADMIN_COOKIE, token);
      res.status(201).json({ admin });
    } catch {
      res.status(409).json({ error: 'Initial Super Admin access has already been claimed.' });
    }
  });

  app.post('/api/admin/auth/login', createAuthRateLimiter('admin_login', 10, 60_000), (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isValidEmail(email) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Administrator email and password are required.' });
      return;
    }

    try {
      const admin = arenaStore.authenticateAdmin(email, password);
      if (!admin) {
        arenaStore.recordAudit({
          actorAdminId: null,
          actorEmail: email.trim().toLowerCase(),
          actorRole: 'Unverified',
          action: 'ADMIN_LOGIN_FAILED',
          targetType: 'admin_session',
          targetId: null,
          severity: 'warning',
          summary: `Failed administrator sign-in attempt for ${email.trim().toLowerCase()}.`,
          metadata: {},
        });
        res.status(401).json({ error: 'Invalid administrator credentials or unprovisioned account.' });
        return;
      }

      const token = arenaStore.createSession(admin.id, 'admin');
      setSessionCookie(req, res, ADMIN_COOKIE, token);
      arenaStore.recordAudit({
        actorAdminId: admin.id,
        actorEmail: admin.email,
        actorRole: admin.roleName,
        action: 'ADMIN_LOGIN',
        targetType: 'admin_session',
        targetId: admin.id,
        severity: 'info',
        summary: `${admin.fullName} signed in to the Admin Control Center.`,
        metadata: { roleSlug: admin.roleSlug },
      });
      res.json({ admin });
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_DISABLED') {
        res.status(403).json({ error: 'Administrator account is inactive.' });
        return;
      }
      res.status(500).json({ error: 'Unable to verify administrator credentials.' });
    }
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const cookies = parseCookies(req);
    const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], 'admin');
    if (adminId) {
      const admin = arenaStore.getAdminById(adminId);
      if (admin) {
        arenaStore.recordAudit({
          actorAdminId: admin.id,
          actorEmail: admin.email,
          actorRole: admin.roleName,
          action: 'ADMIN_LOGOUT',
          targetType: 'admin_session',
          targetId: admin.id,
          severity: 'info',
          summary: `${admin.fullName} signed out of the Admin Control Center.`,
          metadata: {},
        });
      }
    }
    arenaStore.revokeSession(cookies[ADMIN_COOKIE]);
    clearSessionCookie(req, res, ADMIN_COOKIE);
    res.json({ ok: true });
  });

  app.get('/api/admin/auth/session', (req, res) => {
    const cookies = parseCookies(req);
    const adminId = arenaStore.resolveSession(cookies[ADMIN_COOKIE], 'admin');
    if (!adminId) {
      res.json({ authenticated: false, admin: null });
      return;
    }
    const admin = arenaStore.getAdminById(adminId);
    if (!admin || !admin.isActive) {
      clearSessionCookie(req, res, ADMIN_COOKIE);
      res.json({ authenticated: false, admin: null });
      return;
    }
    res.json({ authenticated: true, admin });
  });

  // --------------------------------------------------------------------------
  // PROTECTED ADMIN CONTROL CENTER ENDPOINTS
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/dashboard',
    requireAdminAuth,
    requireAdminPermission('dashboard.read'),
    (_req: AuthedAdminRequest, res) => {
      res.json(arenaStore.getAdminDashboardSummary());
    },
  );

  app.get(
    '/api/admin/users',
    requireAdminAuth,
    requireAdminPermission('users.read'),
    (req: AuthedAdminRequest, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const users = arenaStore.listPlayers().filter((u) => {
        if (!search) return true;
        return (
          u.displayName.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          (u.franchiseName ?? '').toLowerCase().includes(search)
        );
      });
      res.json({ users });
    },
  );

  app.patch(
    '/api/admin/users/:id/status',
    requireAdminAuth,
    requireAdminPermission('users.manage'),
    (req: AuthedAdminRequest, res) => {
      const { status } = req.body ?? {};
      if (status !== 'active' && status !== 'suspended') {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }
      const updated = arenaStore.setPlayerStatus(String(req.params.id), status);
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'USER_STATUS_UPDATED',
        targetType: 'user_profile',
        targetId: updated.id,
        severity: status === 'suspended' ? 'warning' : 'info',
        summary: `Changed account status for ${updated.email} to ${status}.`,
        metadata: { status },
      });
      res.json({ user: updated });
    },
  );

  app.get(
    '/api/admin/roles',
    requireAdminAuth,
    requireAdminPermission('dashboard.read'),
    (_req: AuthedAdminRequest, res) => {
      res.json({
        roles: arenaStore.getRoles(),
        permissions: arenaStore.getPermissions(),
        admins: arenaStore.listAdmins(),
      });
    },
  );

  app.post(
    '/api/admin/admins',
    requireAdminAuth,
    requireAdminPermission('roles.manage'),
    (req: AuthedAdminRequest, res) => {
      const { email, fullName, password, roleSlug } = req.body ?? {};
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Valid email address is required.' });
        return;
      }
      if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 80) {
        res.status(400).json({ error: 'Full name must be 2–80 characters.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const validRoles: AdminRoleSlug[] = [
        'super_admin',
        'admin',
        'player_manager',
        'league_manager',
        'auction_manager',
        'tournament_manager',
        'analyst',
      ];
      if (!validRoles.includes(roleSlug)) {
        res.status(400).json({ error: 'Invalid role selection.' });
        return;
      }
      try {
        const created = arenaStore.provisionAdmin(req.admin!, { email, fullName, password, roleSlug });
        res.status(201).json({ admin: created });
      } catch (err) {
        if (err instanceof Error && err.message === 'ADMIN_EMAIL_LOCKED') {
          res.status(403).json({ error: 'This email is reserved for the locked Super Admin profile.' });
          return;
        }
        if (err instanceof Error && err.message === 'ADMIN_EMAIL_EXISTS') {
          res.status(409).json({ error: 'An administrator with this email already exists.' });
          return;
        }
        res.status(500).json({ error: 'Failed to provision administrator.' });
      }
    },
  );

  app.get(
    '/api/admin/settings',
    requireAdminAuth,
    requireAdminPermission('dashboard.read'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ settings: arenaStore.listSettings() });
    },
  );

  app.patch(
    '/api/admin/settings',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const { key, value } = req.body ?? {};
      if (typeof key !== 'string' || value === undefined) {
        res.status(400).json({ error: 'Setting key and value are required.' });
        return;
      }
      try {
        const updated = arenaStore.updateSetting(key, value, req.admin!);
        if (!updated) {
          res.status(404).json({ error: 'Setting not found.' });
          return;
        }
        res.json({ setting: updated });
      } catch {
        res.status(400).json({ error: 'Invalid value type for this setting.' });
      }
    },
  );

  app.get(
    '/api/admin/audit-logs',
    requireAdminAuth,
    requireAdminPermission('audit.read'),
    (req: AuthedAdminRequest, res) => {
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      const severity = typeof req.query.severity === 'string' ? (req.query.severity as AuditSeverity) : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      res.json({ logs: arenaStore.listAuditLogs({ action, severity, search }) });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 02 — UPLOADED PLAYER PHOTO STATIC SERVING (PATH CONFINED)
  // --------------------------------------------------------------------------
  app.get('/api/uploads/player-photos/:filename', (req, res) => {
    const filePath = playerStore.resolvePhotoFile(String(req.params.filename));
    if (!filePath) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    res.sendFile(filePath);
  });

  // --------------------------------------------------------------------------
  // PHASE 02 — ADMIN PLAYER DATABASE ENDPOINTS
  // --------------------------------------------------------------------------
  app.post(
    '/api/admin/players/photo',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    (req: AuthedAdminRequest, res) => {
      const { imageDataUrl } = req.body ?? {};
      try {
        const result = playerStore.savePlayerPhoto(imageDataUrl);
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'PLAYER_PHOTO_UPLOADED',
          targetType: 'player_photo',
          targetId: result.photoUrl,
          severity: 'info',
          summary: `Uploaded player photograph (${Math.round(result.byteSize / 1024)} KB ${result.mimeType}).`,
          metadata: { mimeType: result.mimeType, byteSize: result.byteSize },
        });
        res.status(201).json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'UPLOAD_FAILED';
        const friendly =
          msg === 'IMAGE_SIZE_LIMIT'
            ? 'Photograph must be 2 MB or smaller.'
            : msg === 'UNSUPPORTED_IMAGE_FORMAT' || msg === 'INVALID_IMAGE_SIGNATURE'
              ? 'Upload a valid PNG, JPEG, or WebP photograph.'
              : 'Unable to store player photograph.';
        res.status(400).json({ error: friendly });
      }
    },
  );

  app.get(
    '/api/admin/players/import/template',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="cricket_auction_arena_player_template.csv"');
      res.send(generateSamplePlayerCsv());
    },
  );

  app.post(
    '/api/admin/players/import/preview',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const { csvText, columnMapping } = req.body ?? {};
      if (typeof csvText !== 'string' || csvText.trim().length === 0) {
        res.status(400).json({ error: 'CSV content is required.' });
        return;
      }
      const preview = playerStore.previewCsvImport(csvText, columnMapping);
      res.json(preview);
    },
  );

  app.post(
    '/api/admin/players/import/commit',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const { fileName, csvText, columnMapping, batchId } = req.body ?? {};
      if (typeof csvText !== 'string' || csvText.trim().length === 0) {
        res.status(400).json({ error: 'CSV content is required.' });
        return;
      }
      const wasEmpty = !playerStore.hasSupabaseRows();
      const result = playerStore.commitCsvImport(
        typeof fileName === 'string' && fileName.trim() ? fileName.trim() : 'players_import.csv',
        csvText,
        columnMapping,
        typeof batchId === 'string' && batchId ? batchId : null,
        req.admin!,
      );
      const playersToSync = wasEmpty
        ? playerStore.getAllPlayers()
        : playerStore.getPlayersByIds(result.createdIds);
      const persistence = await playerStore.syncPlayersToSupabase(playersToSync, result.job);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYERS_CSV_IMPORTED',
        targetType: 'player_import_job',
        targetId: result.job.id,
        severity: persistence.saved ? 'info' : 'warning',
        summary: `Published ${result.job.createdCount} live player(s) from ${result.job.fileName} (${result.job.duplicateCount} duplicates skipped, ${result.job.errorCount} errors). Persistence: ${persistence.mode}${persistence.saved ? ' (saved)' : ' (failed)'}.`,
        metadata: {
          createdCount: result.job.createdCount,
          duplicateCount: result.job.duplicateCount,
          errorCount: result.job.errorCount,
          persistenceMode: persistence.mode,
          persistenceSaved: persistence.saved,
        },
      });
      res.status(201).json({ ...result, persistence });
    },
  );

  app.get(
    '/api/admin/players/export',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const filters: PlayerQueryFilters = {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        role: typeof req.query.role === 'string' ? req.query.role : undefined,
        tier: typeof req.query.tier === 'string' ? req.query.tier : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      };
      const csv = playerStore.exportFilteredCsv(filters);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYERS_CSV_EXPORTED',
        targetType: 'player_export',
        targetId: null,
        severity: 'info',
        summary: `Exported filtered player catalog CSV.`,
        metadata: { statusFilter: filters.status ?? 'all', roleFilter: filters.role ?? 'all' },
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="cricket_auction_arena_players_export.csv"');
      res.send(csv);
    },
  );

  app.get(
    '/api/admin/players',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const result = playerStore.queryAdminPlayers({
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        role: typeof req.query.role === 'string' ? req.query.role : undefined,
        tier: typeof req.query.tier === 'string' ? req.query.tier : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
        maxRating: req.query.maxRating ? Number(req.query.maxRating) : undefined,
        sortBy: (typeof req.query.sortBy === 'string' ? req.query.sortBy : 'updatedAt') as PlayerQueryFilters['sortBy'],
        sortDir: req.query.sortDir === 'asc' ? 'asc' : 'desc',
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 12,
      });
      res.json(result);
    },
  );

  app.get(
    '/api/admin/players/:id',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const detail = playerStore.getPlayerDetail(String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      res.json(detail);
    },
  );

  app.post(
    '/api/admin/players',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const body = req.body ?? {};
      if (typeof body.fullName !== 'string' || body.fullName.trim().length < 2) {
        res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
        return;
      }
      if (typeof body.displayName !== 'string' || body.displayName.trim().length < 2) {
        res.status(400).json({ error: 'Display name is required (at least 2 characters).' });
        return;
      }
      if (typeof body.dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth)) {
        res.status(400).json({ error: 'Valid date of birth (YYYY-MM-DD) is required.' });
        return;
      }
      if (!PLAYER_ROLES.includes(body.primaryRole)) {
        res.status(400).json({ error: 'Valid primary playing role is required.' });
        return;
      }
      if (typeof body.nationality !== 'string' || !body.nationality.trim()) {
        res.status(400).json({ error: 'Nationality is required.' });
        return;
      }

      try {
        const wasEmpty = !playerStore.hasSupabaseRows();
        const created = playerStore.createPlayer(
          {
            ...body,
            countryOfOrigin: body.countryOfOrigin || body.nationality,
            battingHand: body.battingHand || 'Right-handed',
            bowlingArm: body.bowlingArm || 'Right-arm',
            bowlingStyle: body.bowlingStyle || 'None',
          },
          req.admin!,
        );
        const persistence = await playerStore.syncPlayersToSupabase(
          wasEmpty ? playerStore.getAllPlayers() : [created],
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'PLAYER_CREATED',
          targetType: 'player',
          targetId: created.id,
          severity: created.publicationStatus === 'published' ? 'warning' : 'info',
          summary: `Created player ${created.fullName} (${created.playerCode}) with status ${created.publicationStatus}.`,
          metadata: { playerCode: created.playerCode, status: created.publicationStatus, ovr: created.ratings.overallRating, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
        });
        res.status(201).json({ player: created, persistence });
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_PLAYER_IDENTITY') {
          res.status(409).json({ error: 'A player with this full name, date of birth, and nationality already exists.' });
          return;
        }
        res.status(500).json({ error: 'Failed to create player record.' });
      }
    },
  );

  app.patch(
    '/api/admin/players/:id',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      try {
        const updated = playerStore.updatePlayer(String(req.params.id), req.body ?? {}, req.admin!);
        if (!updated) {
          res.status(404).json({ error: 'Player record not found.' });
          return;
        }
        const persistence = await playerStore.syncPlayersToSupabase([updated]);
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'PLAYER_UPDATED',
          targetType: 'player',
          targetId: updated.id,
          severity: updated.publicationStatus === 'published' ? 'warning' : 'info',
          summary: `Updated player ${updated.fullName} (${updated.playerCode}) — status: ${updated.publicationStatus}, OVR: ${updated.ratings.overallRating}.`,
          metadata: { status: updated.publicationStatus, ovr: updated.ratings.overallRating, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
        });
        res.json({ player: updated, persistence });
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_PLAYER_IDENTITY') {
          res.status(409).json({ error: 'Another player with this name, date of birth, and nationality already exists.' });
          return;
        }
        res.status(500).json({ error: 'Failed to update player record.' });
      }
    },
  );

  app.post(
    '/api/admin/players/:id/duplicate',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const dup = playerStore.duplicatePlayer(String(req.params.id), req.admin!);
      if (!dup) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      const persistence = await playerStore.syncPlayersToSupabase([dup]);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYER_DUPLICATED',
        targetType: 'player',
        targetId: dup.id,
        severity: 'info',
        summary: `Duplicated player into live player ${dup.fullName} (${dup.playerCode}).`,
        metadata: { playerCode: dup.playerCode, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
      });
      res.status(201).json({ player: dup, persistence });
    },
  );

  app.post(
    '/api/admin/players/bulk-status',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const { playerIds, status } = req.body ?? {};
      const allowedStatuses: PlayerPublicationStatus[] = ['draft', 'pending_review', 'published', 'archived'];
      if (!Array.isArray(playerIds) || playerIds.length === 0 || !allowedStatuses.includes(status)) {
        res.status(400).json({ error: 'Provide selected player IDs and a valid target status.' });
        return;
      }
      const updatedCount = playerStore.bulkUpdateStatus(playerIds, status, req.admin!);
      const persistence = await playerStore.syncPlayersToSupabase(playerStore.getPlayersByIds(playerIds));
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYERS_BULK_STATUS_CHANGED',
        targetType: 'player',
        targetId: null,
        severity: status === 'published' || status === 'archived' ? 'warning' : 'info',
        summary: `Bulk transitioned ${updatedCount} player(s) to ${status}.`,
        metadata: { updatedCount, status, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
      });
      res.json({ updatedCount, persistence });
    },
  );

  app.post(
    '/api/admin/players/publish-all',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const { updatedIds, updatedCount } = playerStore.publishAllUnlisted(req.admin!);
      const persistence = await playerStore.syncPlayersToSupabase(
        updatedIds.length > 0 ? playerStore.getPlayersByIds(updatedIds) : [],
      );
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYERS_PUBLISHED_ALL',
        targetType: 'player',
        targetId: null,
        severity: 'warning',
        summary: `Published ${updatedCount} unlisted player(s) directly to the live auction pool.`,
        metadata: { updatedCount, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
      });
      res.json({ updatedCount, persistence });
    },
  );

  app.delete(
    '/api/admin/players/:id',
    requireAdminAuth,
    requireAdminPermission('roles.manage'),
    async (req: AuthedAdminRequest, res) => {
      await playerStore.ensureHydrated();
      const deleted = playerStore.deletePlayer(String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      const persistence = await playerStore.deletePlayerFromSupabase(deleted.id);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'PLAYER_DELETED',
        targetType: 'player',
        targetId: deleted.id,
        severity: 'critical',
        summary: `Permanently deleted player ${deleted.fullName} (${deleted.playerCode}).`,
        metadata: { playerCode: deleted.playerCode, persistenceMode: persistence.mode, persistenceSaved: persistence.saved },
      });
      res.json({ ok: true, persistence });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 02 — RATING WEIGHTS CONFIGURATION
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/rating-config',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ config: playerStore.getRatingConfig() });
    },
  );

  app.patch(
    '/api/admin/rating-config',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const { roleWeights } = req.body ?? {};
      if (!roleWeights || typeof roleWeights !== 'object') {
        res.status(400).json({ error: 'roleWeights object is required.' });
        return;
      }
      for (const role of PLAYER_ROLES) {
        const w = roleWeights[role] as RoleRatingWeights | undefined;
        if (!w || typeof w.batting !== 'number' || typeof w.bowling !== 'number') {
          res.status(400).json({ error: `Incomplete weights for role ${role}.` });
          return;
        }
      }
      const updated = playerStore.updateRatingConfig(
        roleWeights as Record<PlayerRole, RoleRatingWeights>,
        req.admin!,
      );
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'RATING_WEIGHTS_UPDATED',
        targetType: 'rating_weight_config',
        targetId: updated.versionTag,
        severity: 'warning',
        summary: `Updated role-weighted rating configuration to ${updated.versionTag} and recalculated player pool ratings.`,
        metadata: { versionTag: updated.versionTag },
      });
      res.json({ config: updated });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 02 — DRAFT BATCH MANAGEMENT ENDPOINTS
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/draft-batches',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ batches: playerStore.listDraftBatches() });
    },
  );

  app.get(
    '/api/admin/draft-batches/:id',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      const detail = playerStore.getDraftBatchDetail(String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: 'Draft batch not found.' });
        return;
      }
      res.json(detail);
    },
  );

  app.post(
    '/api/admin/draft-batches',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      const { batchName, description, associatedLeague, associatedSeason } = req.body ?? {};
      if (typeof batchName !== 'string' || batchName.trim().length < 2) {
        res.status(400).json({ error: 'Batch name must be at least 2 characters.' });
        return;
      }
      const batch = playerStore.createDraftBatch(
        { batchName, description, associatedLeague, associatedSeason },
        req.admin!,
      );
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'DRAFT_BATCH_CREATED',
        targetType: 'player_draft_batch',
        targetId: batch.id,
        severity: 'info',
        summary: `Created draft batch "${batch.batchName}" (${batch.batchCode}).`,
        metadata: { batchCode: batch.batchCode },
      });
      res.status(201).json({ batch });
    },
  );

  app.patch(
    '/api/admin/draft-batches/:id',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = playerStore.updateDraftBatch(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Draft batch not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'DRAFT_BATCH_UPDATED',
        targetType: 'player_draft_batch',
        targetId: updated.id,
        severity: 'info',
        summary: `Updated draft batch "${updated.batchName}" (${updated.status}).`,
        metadata: { status: updated.status },
      });
      res.json({ batch: updated });
    },
  );

  app.post(
    '/api/admin/draft-batches/:id/players',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      const { playerIds } = req.body ?? {};
      if (!Array.isArray(playerIds) || playerIds.length === 0) {
        res.status(400).json({ error: 'Select at least one player to add to this batch.' });
        return;
      }
      try {
        const addedCount = playerStore.addPlayersToBatch(String(req.params.id), playerIds, req.admin!);
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'DRAFT_BATCH_PLAYERS_ADDED',
          targetType: 'player_draft_batch',
          targetId: String(req.params.id),
          severity: 'info',
          summary: `Added ${addedCount} player(s) to draft batch.`,
          metadata: { addedCount },
        });
        res.json({ addedCount });
      } catch {
        res.status(404).json({ error: 'Draft batch not found.' });
      }
    },
  );

  app.post(
    '/api/admin/draft-batches/:id/entries/:entryId/review',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      const { decision, rejectionReason, adminNotes } = req.body ?? {};
      if (!['submit_review', 'approve', 'reject', 'resubmit'].includes(decision)) {
        res.status(400).json({ error: 'Invalid draft review decision.' });
        return;
      }
      try {
        const entry = playerStore.reviewDraftEntry(
          String(req.params.id),
          String(req.params.entryId),
          decision,
          { rejectionReason, adminNotes },
          req.admin!,
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: `DRAFT_ENTRY_${String(decision).toUpperCase()}`,
          targetType: 'player_draft_entry',
          targetId: entry.id,
          severity: decision === 'reject' ? 'warning' : 'info',
          summary: `Reviewed ${entry.player?.fullName ?? entry.playerId}: ${decision}.`,
          metadata: { draftStatus: entry.draftStatus },
        });
        res.json({ entry });
      } catch (err) {
        const code = err instanceof Error ? err.message : 'REVIEW_ERROR';
        if (code === 'REJECTION_REASON_REQUIRED') {
          res.status(400).json({ error: 'Please provide a clear rejection reason (at least 4 characters).' });
          return;
        }
        res.status(404).json({ error: 'Draft batch or entry not found.' });
      }
    },
  );

  app.post(
    '/api/admin/draft-batches/:id/publish-approved',
    requireAdminAuth,
    requireAdminPermission('drafts.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const result = playerStore.publishApprovedInBatch(String(req.params.id), req.admin!);
        if (result.publishedCount === 0) {
          res.status(400).json({ error: 'No approved players ready to publish in this batch.' });
          return;
        }
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'DRAFT_BATCH_PUBLISHED',
          targetType: 'player_draft_batch',
          targetId: result.batch.id,
          severity: 'warning',
          summary: `Published ${result.publishedCount} approved player(s) from batch "${result.batch.batchName}".`,
          metadata: { publishedCount: result.publishedCount },
        });
        res.json(result);
      } catch {
        res.status(404).json({ error: 'Draft batch not found.' });
      }
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 02 — MAIN GAME PLAYER DISCOVERY (PUBLISHED & ACTIVE ONLY)
  // --------------------------------------------------------------------------
  app.get('/api/players', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    await playerStore.ensureHydrated();
    const category =
      req.query.category === 'featured' ||
      req.query.category === 'top_rated' ||
      req.query.category === 'rising_prospects'
        ? req.query.category
        : 'all';

    const result = playerStore.queryPublicPlayers({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      role: typeof req.query.role === 'string' ? req.query.role : undefined,
      country: typeof req.query.country === 'string' ? req.query.country : undefined,
      tier: typeof req.query.tier === 'string' ? req.query.tier : undefined,
      category,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 12,
    });
    res.json(result);
  });

  app.get('/api/players/:id', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    await playerStore.ensureHydrated();
    const profile = playerStore.getPublicPlayerById(String(req.params.id));
    if (!profile) {
      res.status(404).json({ error: 'Player profile not found or not published.' });
      return;
    }
    res.json({ player: profile });
  });

  // --------------------------------------------------------------------------
  // PHASE 03 — AUCTION ENGINE, SOLO, MULTIPLAYER & CHALLENGES (PLAYER ROUTES)
  // --------------------------------------------------------------------------
  app.use('/api/auctions', async (_req, _res, next) => {
    await auctionEngine.ensureHydrated();
    next();
  });

  app.get('/api/auctions/my', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      auctions: auctionEngine.listUserAuctions(req.player!.id),
      savedSoloDraft: auctionEngine.getSavedSoloConfig(req.player!.id),
    });
  });

  app.post('/api/auctions/solo/draft', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const body = req.body ?? {};
    const draft = auctionEngine.saveSoloConfig(req.player!.id, {
      leagueCode: typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IND',
      seasonLabel: typeof body.seasonLabel === 'string' && body.seasonLabel ? body.seasonLabel : 'Season I',
      franchiseName:
        typeof body.franchiseName === 'string' && body.franchiseName
          ? body.franchiseName
          : req.player!.franchiseName || `${req.player!.displayName} XI`,
      franchiseCity:
        typeof body.franchiseCity === 'string' && body.franchiseCity
          ? body.franchiseCity
          : req.player!.franchiseCity || 'Home City',
      franchiseAccentHex:
        typeof body.franchiseAccentHex === 'string' && body.franchiseAccentHex ? body.franchiseAccentHex : '#1E40AF',
      auctionFormat: body.auctionFormat === 'mega' || body.auctionFormat === 'custom' ? body.auctionFormat : 'mini',
      playerPoolRule:
        body.playerPoolRule === 'elite_rare' || body.playerPoolRule === 'balanced' ? body.playerPoolRule : 'all',
      aiDifficulty:
        body.aiDifficulty === 'Easy' || body.aiDifficulty === 'Hard' || body.aiDifficulty === 'Expert'
          ? body.aiDifficulty
          : 'Normal',
      speedPreset: body.speedPreset === 'Fast' || body.speedPreset === 'Tactical' ? body.speedPreset : 'Normal',
      customCurrency: isSupportedAuctionCurrency(body.customCurrency) ? body.customCurrency.trim().toUpperCase() : undefined,
      customStartingPurse:
        typeof body.customStartingPurse === 'number' && Number.isFinite(body.customStartingPurse)
          ? body.customStartingPurse
          : undefined,
      customMaxSquad: typeof body.customMaxSquad === 'number' ? body.customMaxSquad : undefined,
      customMaxOverseas: typeof body.customMaxOverseas === 'number' ? body.customMaxOverseas : undefined,
    });
    res.json({ savedSoloDraft: draft });
  });

  app.get('/api/auction-pacing/presets', requirePlayerAuth, (_req: AuthedPlayerRequest, res) => {
    res.json({ presets: pacingStore.listConfigs() });
  });

  app.post('/api/auctions/solo', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const body = req.body ?? {};
    const validPacing =
      body.pacingPreset === 'Quick' ||
      body.pacingPreset === 'Standard' ||
      body.pacingPreset === 'Extended' ||
      body.pacingPreset === 'Custom'
        ? (body.pacingPreset as AuctionPacingPreset)
        : undefined;
    const validSpeed =
      body.speedPreset === 'Fast' || body.speedPreset === 'Normal' || body.speedPreset === 'Tactical'
        ? body.speedPreset
        : undefined;

    try {
      const room = auctionEngine.createSoloAuction(req.player!, {
        leagueCode: typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IND',
        seasonLabel: typeof body.seasonLabel === 'string' ? body.seasonLabel : 'Season I',
        franchiseName: typeof body.franchiseName === 'string' ? body.franchiseName : undefined,
        franchiseCity: typeof body.franchiseCity === 'string' ? body.franchiseCity : undefined,
        franchiseAccentHex: typeof body.franchiseAccentHex === 'string' ? body.franchiseAccentHex : undefined,
        auctionFormat: body.auctionFormat === 'mega' || body.auctionFormat === 'custom' ? body.auctionFormat : 'mini',
        playerPoolRule:
          body.playerPoolRule === 'elite_rare' || body.playerPoolRule === 'balanced' ? body.playerPoolRule : 'all',
        aiDifficulty:
          body.aiDifficulty === 'Easy' || body.aiDifficulty === 'Hard' || body.aiDifficulty === 'Expert'
            ? body.aiDifficulty
            : 'Normal',
        speedPreset: validSpeed,
        pacingPreset: validPacing ?? (!validSpeed ? 'Extended' : undefined),
        customPacing: typeof body.customPacing === 'object' && body.customPacing ? body.customPacing : undefined,
        customCurrency: isSupportedAuctionCurrency(body.customCurrency)
          ? body.customCurrency.trim().toUpperCase()
          : onlineLeagueStore.getLeague(
              typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IND',
            )?.currency,
        customStartingPurse:
          typeof body.customStartingPurse === 'number' && Number.isFinite(body.customStartingPurse)
            ? body.customStartingPurse
            : undefined,
        customMaxSquad: typeof body.customMaxSquad === 'number' ? body.customMaxSquad : undefined,
        customMaxOverseas: typeof body.customMaxOverseas === 'number' ? body.customMaxOverseas : undefined,
        customFranchiseCount:
          typeof body.customFranchiseCount === 'number' && Number.isFinite(body.customFranchiseCount)
            ? body.customFranchiseCount
            : onlineLeagueStore.getLeague(
                typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IND',
              )?.maxFranchises,
        customPlayerIds: Array.isArray(body.customPlayerIds) ? body.customPlayerIds : undefined,
        autoStart: body.autoStart !== false,
      });
      arenaStore.updatePlayerProfile(req.player!.id, {
        savedCareerAuctionId: room.summary.id,
      });
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.status(201).json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.get('/api/auctions/multiplayer/rooms', requirePlayerAuth, (_req: AuthedPlayerRequest, res) => {
    res.json({ rooms: auctionEngine.listPublicMultiplayerRooms() });
  });

  app.post('/api/auctions/multiplayer/rooms', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const body = req.body ?? {};
    const validPacing =
      body.pacingPreset === 'Quick' ||
      body.pacingPreset === 'Standard' ||
      body.pacingPreset === 'Extended' ||
      body.pacingPreset === 'Custom'
        ? (body.pacingPreset as AuctionPacingPreset)
        : undefined;
    const validSpeed =
      body.speedPreset === 'Fast' || body.speedPreset === 'Normal' || body.speedPreset === 'Tactical'
        ? body.speedPreset
        : undefined;

    try {
      const visibility: RoomVisibility =
        body.visibility === 'public'
          ? 'public'
          : body.visibility === 'friends'
            ? 'friends'
            : 'private';
      const competitionMode: CompetitionMode | undefined =
        body.competitionMode === 'online_ranked' || body.competitionMode === 'online_casual'
          ? body.competitionMode
          : undefined;

      const room = auctionEngine.createMultiplayerRoom(req.player!, {
        title: typeof body.title === 'string' ? body.title : undefined,
        leagueCode: typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IPL',
        seasonLabel: typeof body.seasonLabel === 'string' ? body.seasonLabel : 'Online Season 01',
        auctionFormat: body.auctionFormat === 'mega' || body.auctionFormat === 'custom' ? body.auctionFormat : 'mini',
        visibility,
        maxHumanPlayers: typeof body.maxHumanPlayers === 'number' ? body.maxHumanPlayers : 4,
        allowAiBackfill: body.allowAiBackfill === true,
        aiDifficulty:
          body.aiDifficulty === 'Easy' || body.aiDifficulty === 'Hard' || body.aiDifficulty === 'Expert'
            ? body.aiDifficulty
            : 'Normal',
        speedPreset: validSpeed,
        pacingPreset: validPacing ?? (!validSpeed ? 'Extended' : undefined),
        customPacing: typeof body.customPacing === 'object' && body.customPacing ? body.customPacing : undefined,
        playerPoolRule: typeof body.playerPoolRule === 'string' ? body.playerPoolRule : 'all',
        customCurrency: isSupportedAuctionCurrency(body.customCurrency)
          ? body.customCurrency.trim().toUpperCase()
          : onlineLeagueStore.getLeague(
              typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IPL',
            )?.currency,
        customStartingPurse:
          typeof body.customStartingPurse === 'number' && Number.isFinite(body.customStartingPurse)
            ? body.customStartingPurse
            : undefined,
        customMaxSquad: typeof body.customMaxSquad === 'number' ? body.customMaxSquad : undefined,
        customMaxOverseas: typeof body.customMaxOverseas === 'number' ? body.customMaxOverseas : undefined,
        customFranchiseCount:
          typeof body.customFranchiseCount === 'number' && Number.isFinite(body.customFranchiseCount)
            ? body.customFranchiseCount
            : onlineLeagueStore.getLeague(
                typeof body.leagueCode === 'string' && body.leagueCode ? body.leagueCode : 'IPL',
              )?.maxFranchises,
        competitionMode,
        onlineLeagueSeasonId: typeof body.onlineLeagueSeasonId === 'string' ? body.onlineLeagueSeasonId : null,
      });
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.status(201).json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/multiplayer/join', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { roomId, roomCode } = req.body ?? {};
    if (!roomId && !roomCode) {
      res.status(400).json({ error: 'Provide a room ID or room invite code.' });
      return;
    }
    try {
      await auctionEngine.ensureHydrated(true);
      const room = auctionEngine.joinMultiplayerRoom(req.player!, {
        roomId: typeof roomId === 'string' ? roomId : undefined,
        roomCode: typeof roomCode === 'string' ? roomCode : undefined,
      });
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const status = code === 'ROOM_NOT_FOUND' ? 404 : code === 'ROOM_FULL' || code === 'AUCTION_ALREADY_STARTED' ? 409 : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });

  app.get('/api/auctions/:id', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const id = String(req.params.id);
    let room = auctionEngine.getRoomStateForUser(id, req.player!.id);
    if (!room) {
      await auctionEngine.ensureHydrated(true);
      room = auctionEngine.getRoomStateForUser(id, req.player!.id);
    }
    if (!room) {
      res.status(404).json({ error: 'Auction room not found or access denied.' });
      return;
    }
    res.json({ room });
  });

  app.post('/api/auctions/:id/franchise', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { franchiseId } = req.body ?? {};
    if (typeof franchiseId !== 'string' || !franchiseId) {
      res.status(400).json({ error: 'franchiseId is required.' });
      return;
    }
    try {
      const room = auctionEngine.selectFranchiseSeat(String(req.params.id), req.player!.id, franchiseId);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'FRANCHISE_ALREADY_CLAIMED' ? 409 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/franchises', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.franchiseName !== 'string' || b.franchiseName.trim().length < 2) {
      res.status(400).json({ error: 'Team name must be between 2 and 40 characters.' });
      return;
    }
    try {
      const room = auctionEngine.addLobbyFranchise(String(req.params.id), req.player!.id, {
        franchiseName: b.franchiseName,
        city: typeof b.city === 'string' ? b.city : undefined,
        accentHex: typeof b.accentHex === 'string' ? b.accentHex : undefined,
      });
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.status(201).json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const status = code === 'FRANCHISE_NAME_TAKEN' || code === 'MAX_FRANCHISES_REACHED' ? 409 : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });

  app.patch('/api/auctions/:id/franchises/:franchiseId', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    try {
      const room = auctionEngine.renameLobbyFranchise(
        String(req.params.id),
        req.player!.id,
        String(req.params.franchiseId),
        {
          franchiseName: typeof b.franchiseName === 'string' ? b.franchiseName : undefined,
          city: typeof b.city === 'string' ? b.city : undefined,
          accentHex: typeof b.accentHex === 'string' ? b.accentHex : undefined,
        },
      );
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const status =
        code === 'FRANCHISE_RENAME_FORBIDDEN'
          ? 403
          : code === 'FRANCHISE_NAME_TAKEN'
            ? 409
            : code === 'FRANCHISE_NOT_FOUND'
              ? 404
              : 400;
      res.status(status).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/ready', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { ready } = req.body ?? {};
    try {
      const room = auctionEngine.setParticipantReady(String(req.params.id), req.player!.id, Boolean(ready));
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.patch('/api/auctions/:id/settings', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.updateLobbySettings(String(req.params.id), req.player!.id, req.body ?? {});
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'HOST_ONLY' ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/leave', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    auctionEngine.leaveMultiplayerRoom(String(req.params.id), req.player!.id);
    await auctionEngine.flushRoomToSupabase(String(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/auctions/:id/start', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.startAuction(String(req.params.id), req.player!.id);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'HOST_ONLY' ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/bid', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { amount } = req.body ?? {};
    try {
      const room = auctionEngine.placeHumanBid(
        String(req.params.id),
        req.player!.id,
        typeof amount === 'number' ? amount : undefined,
      );
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'BID_RATE_LIMITED' ? 429 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/pass', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.passCurrentLot(String(req.params.id), req.player!.id);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/auto-bid', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { lotId, maxAmount } = req.body ?? {};
    if (typeof lotId !== 'string' || !lotId) {
      res.status(400).json({ error: 'lotId is required.' });
      return;
    }
    try {
      const room = auctionEngine.configureAutoBid(
        String(req.params.id),
        req.player!.id,
        lotId,
        maxAmount === null || maxAmount === undefined ? null : Number(maxAmount),
      );
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/shortlist', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    const { playerId } = req.body ?? {};
    if (typeof playerId !== 'string' || !playerId) {
      res.status(400).json({ error: 'playerId is required.' });
      return;
    }
    try {
      const room = auctionEngine.toggleShortlist(String(req.params.id), req.player!.id, playerId);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/pause', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.pauseAuction(String(req.params.id), req.player!.id);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'HOST_ONLY' ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/resume', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.resumeAuction(String(req.params.id), req.player!.id);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      res.status(code === 'HOST_ONLY' ? 403 : 400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/auctions/:id/save', requirePlayerAuth, async (req: AuthedPlayerRequest, res) => {
    try {
      const room = auctionEngine.saveSoloState(String(req.params.id), req.player!.id);
      await auctionEngine.flushRoomToSupabase(room.summary.id);
      res.json({ room });
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  // ---- Challenges ----
  app.get('/api/challenges', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      challenges: auctionEngine.listChallenges(false),
      attempts: auctionEngine.listChallengeAttemptsForUser(req.player!.id),
    });
  });

  app.post('/api/challenges/:id/start', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const result = auctionEngine.startChallengeAuction(String(req.params.id), req.player!);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: translateAuctionError(err) });
    }
  });

  app.post('/api/challenges/attempts/:attemptId/claim', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const previousLevel = req.player!.careerLevel;
      const claimed = auctionEngine.claimChallengeReward(String(req.params.attemptId), req.player!.id);
      const updatedUser = arenaStore.grantPlayerChallengeReward(
        req.player!.id,
        claimed.xp,
        claimed.reputation,
      );
      gameHubStore.pushNotification({
        userId: req.player!.id,
        category: 'reward_claimed',
        title: 'Challenge Reward Credited',
        message: `+${claimed.xp} XP and +${claimed.reputation} Reputation added to your Owner Career.`,
        actionRoute: '/career',
        actionLabel: 'View Career',
      });
      if (updatedUser && updatedUser.careerLevel > previousLevel) {
        gameHubStore.pushNotification({
          userId: req.player!.id,
          category: 'league_unlocked',
          title: `Promoted to Career Level ${updatedUser.careerLevel}!`,
          message: 'Check the Global Leagues directory for newly unlocked franchise tiers.',
          actionRoute: '/leagues',
          actionLabel: 'Explore Leagues',
        });
      }
      res.json({
        attempt: claimed.attempt,
        xpGranted: claimed.xp,
        reputationGranted: claimed.reputation,
        user: updatedUser,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const friendly =
        code === 'AUCTION_NOT_COMPLETED'
          ? 'Complete the challenge auction before claiming rewards.'
          : code === 'OBJECTIVES_NOT_MET'
            ? 'Challenge objectives were not satisfied in this attempt.'
            : code === 'REWARD_ALREADY_CLAIMED'
              ? 'Reward for this attempt has already been claimed.'
              : translateAuctionError(err);
      res.status(400).json({ error: friendly });
    }
  });

  // --------------------------------------------------------------------------
  // PHASE 04 — MAIN GAME HUB, ONBOARDING, FRANCHISE HQ & NOTIFICATIONS
  // --------------------------------------------------------------------------
  app.get('/api/game/hub', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json(gameHubStore.getGameHubDashboardData(req.player!));
  });

  app.get('/api/game/franchise', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json(gameHubStore.getFranchiseHeadquartersData(req.player!));
  });

  app.post('/api/game/onboarding', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const updated = arenaStore.updatePlayerProfile(req.player!.id, {
      displayName: typeof b.displayName === 'string' && b.displayName.trim().length >= 2 ? b.displayName : undefined,
      franchiseName: typeof b.franchiseName === 'string' ? b.franchiseName : undefined,
      franchiseCity: typeof b.franchiseCity === 'string' ? b.franchiseCity : undefined,
      preferredRegion: typeof b.preferredRegion === 'string' ? b.preferredRegion : undefined,
      franchiseEmblem: typeof b.franchiseEmblem === 'string' ? b.franchiseEmblem : undefined,
      franchiseTagline: typeof b.franchiseTagline === 'string' ? b.franchiseTagline : undefined,
      onboardingStep: typeof b.onboardingStep === 'number' ? b.onboardingStep : undefined,
      onboardingCompleted: typeof b.onboardingCompleted === 'boolean' ? b.onboardingCompleted : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Player profile not found.' });
      return;
    }
    res.json({ user: updated });
  });

  app.post('/api/game/notifications/read-all', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    gameHubStore.markAllNotificationsRead(req.player!.id);
    res.json({ ok: true });
  });

  app.post('/api/game/notifications/:id/read', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const ok = gameHubStore.markNotificationRead(req.player!.id, String(req.params.id));
    if (!ok) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // --------------------------------------------------------------------------
  // PHASE 03 — ADMIN AUCTION & CHALLENGE CONTROLS
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/auctions',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ auctions: auctionEngine.listAllAuctionsForAdmin() });
    },
  );

  app.get(
    '/api/admin/auctions/:id',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const room = auctionEngine.getRoomStateForAdmin(String(req.params.id));
      if (!room) {
        res.status(404).json({ error: 'Auction room not found.' });
        return;
      }
      res.json({ room });
    },
  );

  app.post(
    '/api/admin/auctions/:id/pause',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const room = auctionEngine.pauseAuction(String(req.params.id), undefined, true);
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_AUCTION_PAUSED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'warning',
          summary: `Administrator paused live auction ${room.summary.roomCode} (${room.summary.title}).`,
          metadata: { roomCode: room.summary.roomCode },
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.post(
    '/api/admin/auctions/:id/resume',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const room = auctionEngine.resumeAuction(String(req.params.id), undefined, true);
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_AUCTION_RESUMED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'info',
          summary: `Administrator resumed auction ${room.summary.roomCode}.`,
          metadata: { roomCode: room.summary.roomCode },
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.post(
    '/api/admin/auctions/:id/complete',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const room = auctionEngine.forceCompleteAuctionByAdmin(String(req.params.id));
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_AUCTION_COMPLETED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'critical',
          summary: `Administrator finalized auction ${room.summary.roomCode} early.`,
          metadata: { roomCode: room.summary.roomCode },
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.patch(
    '/api/admin/auctions/:id/economy',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const b = req.body ?? {};
        if (b.currency !== undefined && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: 'Unsupported auction currency code.' });
          return;
        }
        const wantsPurseChange = b.startingPurse !== undefined || b.franchisePurseOverrides !== undefined;
        if (wantsPurseChange && req.admin!.roleSlug !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Super Admin can modify auction room or franchise purses.',
          });
          return;
        }
        if (
          b.startingPurse !== undefined &&
          (typeof b.startingPurse !== 'number' ||
            !Number.isFinite(b.startingPurse) ||
            b.startingPurse < 500000 ||
            b.startingPurse > 50000000000)
        ) {
          res.status(400).json({
            error: 'Starting purse must be between 500,000 and 50,000,000,000.',
          });
          return;
        }

        let validatedOverrides: Record<string, number> | undefined;
        if (b.franchisePurseOverrides !== undefined) {
          if (!b.franchisePurseOverrides || typeof b.franchisePurseOverrides !== 'object' || Array.isArray(b.franchisePurseOverrides)) {
            res.status(400).json({ error: 'Invalid franchisePurseOverrides payload.' });
            return;
          }
          validatedOverrides = {};
          for (const [franchiseId, amount] of Object.entries(b.franchisePurseOverrides as Record<string, unknown>)) {
            if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > 50000000000) {
              res.status(400).json({
                error: 'Each franchise purse override must be between 0 and 50,000,000,000.',
              });
              return;
            }
            validatedOverrides[franchiseId] = amount;
          }
        }

        const room = auctionEngine.adminUpdateRoomEconomy(String(req.params.id), {
          currency: typeof b.currency === 'string' ? b.currency.trim().toUpperCase() : undefined,
          startingPurse: typeof b.startingPurse === 'number' ? b.startingPurse : undefined,
          franchisePurseOverrides: validatedOverrides,
        });
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_ROOM_ECONOMY_UPDATED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'warning',
          summary: `Administrator updated economy for room ${room.summary.roomCode} (${room.rules.currency}).`,
          metadata: {
            roomCode: room.summary.roomCode,
            currency: room.rules.currency,
            startingPurse: room.rules.startingPurse,
            overrideCount: validatedOverrides ? Object.keys(validatedOverrides).length : 0,
          },
        });
        res.json({ room });
      } catch (err) {
        res.status(400).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.post(
    '/api/admin/auctions/:id/franchises',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      if (req.admin!.roleSlug !== 'super_admin') {
        res.status(403).json({ error: 'Only a Super Admin can add teams to an auction room.' });
        return;
      }
      const b = req.body ?? {};
      if (typeof b.franchiseName !== 'string' || b.franchiseName.trim().length < 2) {
        res.status(400).json({ error: 'Team name must be between 2 and 40 characters.' });
        return;
      }
      if (
        b.startingPurse !== undefined &&
        (typeof b.startingPurse !== 'number' ||
          !Number.isFinite(b.startingPurse) ||
          b.startingPurse < 500000 ||
          b.startingPurse > 50000000000)
      ) {
        res.status(400).json({ error: 'Starting purse must be between 500,000 and 50,000,000,000.' });
        return;
      }
      try {
        const room = auctionEngine.adminAddFranchise(String(req.params.id), {
          franchiseName: b.franchiseName,
          city: typeof b.city === 'string' ? b.city : undefined,
          accentHex: typeof b.accentHex === 'string' ? b.accentHex : undefined,
          startingPurse: typeof b.startingPurse === 'number' ? b.startingPurse : undefined,
        });
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_FRANCHISE_ADDED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'info',
          summary: `Super Admin added team "${b.franchiseName.trim()}" to room ${room.summary.roomCode}.`,
          metadata: { roomCode: room.summary.roomCode, teamCount: room.franchises.length },
        });
        res.status(201).json({ room });
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        const status = code === 'FRANCHISE_NAME_TAKEN' || code === 'MAX_FRANCHISES_REACHED' ? 409 : 400;
        res.status(status).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.patch(
    '/api/admin/auctions/:id/franchises/:franchiseId',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      if (req.admin!.roleSlug !== 'super_admin') {
        res.status(403).json({ error: 'Only a Super Admin can rename teams in an auction room.' });
        return;
      }
      const b = req.body ?? {};
      try {
        const room = auctionEngine.adminRenameFranchise(
          String(req.params.id),
          String(req.params.franchiseId),
          {
            franchiseName: typeof b.franchiseName === 'string' ? b.franchiseName : undefined,
            city: typeof b.city === 'string' ? b.city : undefined,
            accentHex: typeof b.accentHex === 'string' ? b.accentHex : undefined,
          },
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_FRANCHISE_RENAMED',
          targetType: 'auction_room',
          targetId: room.summary.id,
          severity: 'info',
          summary: `Super Admin updated team ${String(req.params.franchiseId)} in room ${room.summary.roomCode}.`,
          metadata: {
            roomCode: room.summary.roomCode,
            franchiseId: String(req.params.franchiseId),
            franchiseName: typeof b.franchiseName === 'string' ? b.franchiseName.trim() : undefined,
          },
        });
        res.json({ room });
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        const status = code === 'FRANCHISE_NAME_TAKEN' ? 409 : code === 'FRANCHISE_NOT_FOUND' ? 404 : 400;
        res.status(status).json({ error: translateAuctionError(err) });
      }
    },
  );

  app.get(
    '/api/admin/challenges',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ challenges: auctionEngine.listChallenges(true) });
    },
  );

  app.post(
    '/api/admin/challenges',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== 'string' || b.name.trim().length < 3) {
        res.status(400).json({ error: 'Challenge name must be at least 3 characters.' });
        return;
      }
      const created = auctionEngine.createChallengeByAdmin({
        name: b.name.trim(),
        description: typeof b.description === 'string' ? b.description.trim() : 'Custom admin-designed challenge.',
        coverTheme: b.coverTheme || 'navy-gold',
        difficulty: b.difficulty || 'Normal',
        auctionFormat: b.auctionFormat || 'custom',
        leagueCode: b.leagueCode || 'IND',
        leagueName: b.leagueName || 'Premier Heritage League',
        startingPurse: Number(b.startingPurse) || 4000000,
        currency: b.currency || 'USD',
        minSquadSize: Number(b.minSquadSize) || 2,
        maxSquadSize: Number(b.maxSquadSize) || 5,
        maxOverseas: Number(b.maxOverseas) || 3,
        franchiseCount: Number(b.franchiseCount) || 4,
        bidTimerSeconds: Number(b.bidTimerSeconds) || 14,
        aiDifficulty: b.aiDifficulty || b.difficulty || 'Normal',
        playerPoolRule: b.playerPoolRule || 'all',
        tierRestrictions: Array.isArray(b.tierRestrictions) ? b.tierRestrictions : [],
        minRoleRequirements: b.minRoleRequirements || {},
        objectives:
          Array.isArray(b.objectives) && b.objectives.length > 0
            ? b.objectives
            : [{ id: `obj-${Date.now()}`, label: 'Sign at least 2 players', type: 'min_squad_size', targetValue: 2 }],
        rewardXp: Number(b.rewardXp) || 350,
        rewardReputation: Number(b.rewardReputation) || 150,
        rewardTitle: typeof b.rewardTitle === 'string' && b.rewardTitle.trim() ? b.rewardTitle.trim() : 'Arena Challenger',
        isActive: b.isActive !== false,
        isReplayable: b.isReplayable !== false,
        availableFrom: b.availableFrom || null,
        availableUntil: b.availableUntil || null,
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_CHALLENGE_CREATED',
        targetType: 'challenge_definition',
        targetId: created.id,
        severity: 'info',
        summary: `Created challenge ${created.code}: "${created.name}".`,
        metadata: { code: created.code, difficulty: created.difficulty },
      });
      res.status(201).json({ challenge: created });
    },
  );

  app.patch(
    '/api/admin/challenges/:id',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = auctionEngine.updateChallengeByAdmin(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Challenge not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_CHALLENGE_UPDATED',
        targetType: 'challenge_definition',
        targetId: updated.id,
        severity: 'info',
        summary: `Updated challenge ${updated.code} (${updated.isActive ? 'active' : 'disabled'}).`,
        metadata: { code: updated.code, isActive: updated.isActive },
      });
      res.json({ challenge: updated });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 04 — ADMIN AI MANAGEMENT, GAME HUB CONFIG & ANALYTICS
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/ai-management',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const personaId = typeof req.query.personaId === 'string' ? req.query.personaId : undefined;
      const action = typeof req.query.action === 'string' ? req.query.action : undefined;
      res.json({
        personas: aiPersonalityService.listPersonas(true),
        difficultyConfigs: aiPersonalityService.listDifficultyConfigs(),
        valuationWeights: aiPersonalityService.getValuationWeights(),
        strategyConfig: aiPersonalityService.getStrategyConfig(),
        aiMetrics: aiPerformanceService.getPersonaPerformanceMetrics(),
        decisionLogs: aiPerformanceService.listDecisionLogs({ personaId, action, limit: 80 }),
        auctionHistories: aiPerformanceService.listAuctionHistories(40),
      });
    },
  );

  app.post(
    '/api/admin/ai-management/personas',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== 'string' || b.name.trim().length < 2) {
        res.status(400).json({ error: 'Persona name must be at least 2 characters.' });
        return;
      }
      const created = aiPersonalityService.createPersona({
        code: typeof b.code === 'string' && b.code.trim() ? b.code.trim().toUpperCase() : `CUSTOM_${Date.now()}`,
        name: b.name.trim(),
        archetype: typeof b.archetype === 'string' && b.archetype.trim() ? b.archetype.trim() : 'Custom Tactician',
        description: typeof b.description === 'string' ? b.description.trim() : 'Custom AI bidding personality.',
        riskTolerance: Number(b.riskTolerance ?? 0.55),
        biddingAggression: Number(b.biddingAggression ?? 0.55),
        budgetDiscipline: Number(b.budgetDiscipline ?? 0.65),
        biddingWarPropensity: Number(b.biddingWarPropensity ?? 0.45),
        overpayLimitPct: Number(b.overpayLimitPct ?? 12),
        shortTermVsLongTerm: Number(b.shortTermVsLongTerm ?? 0.5),
        preferredAgeMin: Number(b.preferredAgeMin ?? 21),
        preferredAgeMax: Number(b.preferredAgeMax ?? 33),
        preferredTiers: Array.isArray(b.preferredTiers) && b.preferredTiers.length > 0 ? b.preferredTiers : ['Elite', 'Rare'],
        roleWeights: b.roleWeights ?? {
          Batter: 1.05,
          'Wicketkeeper Batter': 1.05,
          'Batting All-rounder': 1.1,
          'Bowling All-rounder': 1.1,
          'Fast Bowler': 1.1,
          'Spin Bowler': 1.05,
        },
        overseasWeight: Number(b.overseasWeight ?? 1.05),
        potentialWeight: Number(b.potentialWeight ?? 1.0),
        formWeight: Number(b.formWeight ?? 1.05),
        experienceWeight: Number(b.experienceWeight ?? 1.0),
        isActive: b.isActive !== false,
      });

      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'AI_PERSONA_CREATED',
        targetType: 'ai_persona',
        targetId: created.id,
        severity: 'info',
        summary: `Created AI persona "${created.name}" (${created.archetype}).`,
        metadata: { code: created.code },
      });
      res.status(201).json({ persona: created });
    },
  );

  app.patch(
    '/api/admin/ai-management/personas/:id',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = aiPersonalityService.updatePersona(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'AI persona not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'AI_PERSONA_UPDATED',
        targetType: 'ai_persona',
        targetId: updated.id,
        severity: 'info',
        summary: `Updated AI persona "${updated.name}" (active: ${updated.isActive}).`,
        metadata: { aggression: updated.biddingAggression, discipline: updated.budgetDiscipline },
      });
      res.json({ persona: updated });
    },
  );

  app.patch(
    '/api/admin/ai-management/difficulty/:level',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const level = String(req.params.level) as AiDifficulty;
      if (!['Easy', 'Normal', 'Hard', 'Expert'].includes(level)) {
        res.status(400).json({ error: 'Invalid difficulty tier.' });
        return;
      }
      const updated = aiPersonalityService.updateDifficultyConfig(level, req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'AI_DIFFICULTY_UPDATED',
        targetType: 'ai_difficulty',
        targetId: level,
        severity: 'info',
        summary: `Updated ${level} AI difficulty tuning (accuracy ${updated.valuationAccuracy}).`,
        metadata: { accuracy: updated.valuationAccuracy, noise: updated.valuationNoisePct },
      });
      res.json({ difficultyConfig: updated });
    },
  );

  app.patch(
    '/api/admin/ai-management/valuation',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = aiPersonalityService.updateValuationWeights(req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'AI_VALUATION_WEIGHTS_UPDATED',
        targetType: 'ai_valuation_weights',
        targetId: 'global',
        severity: 'info',
        summary: 'Updated global AI player valuation weights and scarcity multipliers.',
        metadata: { scarcityMultiplier: updated.scarcityMultiplier, squadNeedBoost: updated.squadNeedBoost },
      });
      res.json({ valuationWeights: updated });
    },
  );

  app.patch(
    '/api/admin/ai-management/strategies',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = aiPersonalityService.updateStrategyConfig(req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'AI_STRATEGY_RULES_UPDATED',
        targetType: 'ai_strategy',
        targetId: 'global',
        severity: 'info',
        summary: 'Updated AI squad depth targets and phase adaptation thresholds.',
        metadata: { earlyPhasePurseCapPct: updated.earlyPhasePurseCapPct },
      });
      res.json({ strategyConfig: updated });
    },
  );

  app.get(
    '/api/admin/game-hub',
    requireAdminAuth,
    requireAdminPermission('announcements.manage'),
    (_req: AuthedAdminRequest, res) => {
      const { items: publishedPlayers } = playerStore.queryPublicPlayers({
        category: 'all',
        page: 1,
        pageSize: 60,
      });
      res.json({
        homeConfig: gameHubStore.getHomeConfig(),
        events: gameHubStore.listEvents(true),
        challenges: auctionEngine.listChallenges(true),
        availablePlayers: publishedPlayers.map((p) => ({
          id: p.id,
          fullName: p.fullName,
          nationality: p.nationality,
          primaryRole: p.primaryRole,
          overallRating: p.ratings.overallRating,
          tier: p.market.playerTier,
        })),
      });
    },
  );

  app.patch(
    '/api/admin/game-hub',
    requireAdminAuth,
    requireAdminPermission('announcements.manage'),
    (req: AuthedAdminRequest, res) => {
      const body = req.body ?? {};
      const validLobbyModes = new Set([
        'career',
        'auction',
        'tournament',
        'multiplayer',
        'challenge',
        'custom',
        'franchise',
        'records',
      ]);
      const sanitizedPatch = { ...body };
      if (Array.isArray(body.featuredPlayerIds)) {
        sanitizedPatch.featuredPlayerIds = body.featuredPlayerIds
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 6);
      }
      if (Array.isArray(body.visibleLobbyModes)) {
        const filtered = body.visibleLobbyModes.filter(
          (m: unknown): m is string => typeof m === 'string' && validLobbyModes.has(m),
        );
        if (filtered.length > 0) {
          sanitizedPatch.visibleLobbyModes = filtered;
        }
      }
      if (typeof body.heroBackdropUrl === 'string') {
        const trimmed = body.heroBackdropUrl.trim();
        sanitizedPatch.heroBackdropUrl = trimmed.startsWith('/src/assets/images/')
          ? trimmed
          : '/src/assets/images/hero_stadium_twilight_1797259581759.jpg';
      }
      const updated = gameHubStore.updateHomeConfig(sanitizedPatch, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_GAME_HUB_CONFIG_UPDATED',
        targetType: 'game_home_config',
        targetId: 'default',
        severity: 'info',
        summary: 'Updated Main Game Hub home hero, featured players, mode visibility, and promo layout.',
        metadata: {
          featuredChallengeId: updated.featuredChallengeId,
          featuredPlayersCount: updated.featuredPlayerIds?.length ?? 0,
        },
      });
      res.json({ homeConfig: updated });
    },
  );

  app.post(
    '/api/admin/game-hub/events',
    requireAdminAuth,
    requireAdminPermission('announcements.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      if (typeof b.title !== 'string' || b.title.trim().length < 3) {
        res.status(400).json({ error: 'Event title must be at least 3 characters.' });
        return;
      }
      const created = gameHubStore.createEvent({
        code: typeof b.code === 'string' && b.code.trim() ? b.code.trim().toUpperCase() : `EVT-${Date.now().toString().slice(-4)}`,
        eventType: b.eventType || 'limited_event',
        title: b.title.trim(),
        subtitle: typeof b.subtitle === 'string' ? b.subtitle.trim() : 'Arena Event',
        description: typeof b.description === 'string' ? b.description.trim() : '',
        rewardSummary: typeof b.rewardSummary === 'string' ? b.rewardSummary.trim() : 'Bonus Career XP',
        targetRoute: typeof b.targetRoute === 'string' && b.targetRoute.startsWith('/') ? b.targetRoute : '/challenges',
        challengeId: typeof b.challengeId === 'string' && b.challengeId ? b.challengeId : null,
        startsAt: b.startsAt || new Date().toISOString(),
        endsAt: b.endsAt || null,
        isActive: b.isActive !== false,
        priority: Number(b.priority ?? 5),
      });
      res.status(201).json({ event: created });
    },
  );

  app.patch(
    '/api/admin/game-hub/events/:id',
    requireAdminAuth,
    requireAdminPermission('announcements.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = gameHubStore.updateEvent(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }
      res.json({ event: updated });
    },
  );

  app.post(
    '/api/admin/game-hub/notifications/broadcast',
    requireAdminAuth,
    requireAdminPermission('announcements.manage'),
    (req: AuthedAdminRequest, res) => {
      const { title, message, category, actionRoute, actionLabel } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Notification title and message are required.' });
        return;
      }
      const created = gameHubStore.pushNotification({
        userId: null,
        category: category || 'event',
        title: title.trim(),
        message: message.trim(),
        actionRoute: typeof actionRoute === 'string' && actionRoute.startsWith('/') ? actionRoute : '/home',
        actionLabel: typeof actionLabel === 'string' && actionLabel.trim() ? actionLabel.trim() : 'Open Hub',
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_BROADCAST_NOTIFICATION',
        targetType: 'game_notification',
        targetId: created.id,
        severity: 'info',
        summary: `Broadcast clubhouse notification "${created.title}".`,
        metadata: { category: created.category },
      });
      res.status(201).json({ notification: created });
    },
  );

  app.get(
    '/api/admin/analytics',
    requireAdminAuth,
    requireAdminPermission('analytics.read'),
    (_req: AuthedAdminRequest, res) => {
      res.json(gameHubStore.getAdminAnalytics());
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 05 — FRANCHISE HEADQUARTERS, SQUAD MANAGEMENT, PLAYING XI & FINANCES
  // --------------------------------------------------------------------------
  app.get('/api/franchise/overview', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json(franchiseHqStore.getOverviewData(req.player!));
  });

  app.get('/api/franchise/squad', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : 'all';
    const nationalityFilter = typeof req.query.overseas === 'string' ? req.query.overseas : 'all';
    const tierFilter = typeof req.query.tier === 'string' ? req.query.tier : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'rating';

    let items = [...overview.activeAssignments];
    if (roleFilter !== 'all') {
      items = items.filter((a) => a.player.primaryRole === roleFilter);
    }
    if (nationalityFilter !== 'all') {
      items = items.filter((a) => a.player.market.overseasClassification === nationalityFilter);
    }
    if (tierFilter !== 'all') {
      items = items.filter((a) => a.player.market.playerTier === tierFilter);
    }
    if (search) {
      items = items.filter((a) =>
        `${a.player.fullName} ${a.player.nationality} ${a.player.primaryRole}`.toLowerCase().includes(search),
      );
    }

    items.sort((a, b) => {
      if (sortBy === 'price') return b.purchasePrice - a.purchasePrice;
      if (sortBy === 'age') return a.player.age - b.player.age;
      if (sortBy === 'form') return b.player.form.currentForm - a.player.form.currentForm;
      if (sortBy === 'role') return a.player.primaryRole.localeCompare(b.player.primaryRole);
      return b.player.ratings.overallRating - a.player.ratings.overallRating;
    });

    res.json({
      assignments: items,
      totalActiveCount: overview.activeAssignments.length,
      leagueRules: overview.leagueRules,
      balanceReport: overview.balanceReport,
      financialSummary: overview.financialSummary,
    });
  });

  app.get('/api/franchise/squad/:playerId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const target = franchiseHqStore.getAssignmentByPlayerOrId(req.player!.id, String(req.params.playerId));
    if (!target) {
      res.status(404).json({ error: 'Assigned franchise player not found.' });
      return;
    }
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      assignment: target,
      leagueRules: overview.leagueRules,
      inDefaultLineup: Boolean(
        overview.activeLineup?.slots.some((s) => s.assignmentId === target.id),
      ),
    });
  });

  app.get('/api/franchise/playing-xi', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      lineups: overview.lineups,
      activeLineup: overview.activeLineup,
      activeAssignments: overview.activeAssignments,
      leagueRules: overview.leagueRules,
      balanceReport: overview.balanceReport,
    });
  });

  app.post('/api/franchise/playing-xi', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.name !== 'string' || !Array.isArray(b.slots)) {
      res.status(400).json({ error: 'Lineup name and slots array are required.' });
      return;
    }
    try {
      const lineup = franchiseHqStore.savePlayingXI(req.player!.id, {
        id: typeof b.id === 'string' ? b.id : undefined,
        name: b.name,
        leagueCode: typeof b.leagueCode === 'string' && b.leagueCode ? b.leagueCode : 'AUS',
        isDefault: Boolean(b.isDefault),
        slots: b.slots,
        substituteAssignmentIds: Array.isArray(b.substituteAssignmentIds) ? b.substituteAssignmentIds : [],
        impactAssignmentId: typeof b.impactAssignmentId === 'string' && b.impactAssignmentId ? b.impactAssignmentId : null,
      });
      res.status(201).json({
        lineup,
        overview: franchiseHqStore.getOverviewData(req.player!),
      });
    } catch (err) {
      const errObj = err as Error & { validationErrors?: string[] };
      res.status(400).json({
        error: errObj.message || 'Playing XI validation failed.',
        validationErrors: errObj.validationErrors ?? [errObj.message],
      });
    }
  });

  app.get('/api/franchise/strategy', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      strategy: overview.strategy,
      chemistryReport: overview.chemistryReport,
      balanceReport: overview.balanceReport,
      leagueRules: overview.leagueRules,
    });
  });

  app.put('/api/franchise/strategy', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const validBatting = ['Aggressive', 'Balanced', 'Conservative'];
    const validBowling = ['Pace-focused', 'Spin-focused', 'Balanced'];
    const validPhilosophy = ['Youth development', 'Experienced', 'Balanced', 'Star-driven'];

    if (b.battingApproach && !validBatting.includes(b.battingApproach)) {
      res.status(400).json({ error: 'Invalid batting approach.' });
      return;
    }
    if (b.bowlingApproach && !validBowling.includes(b.bowlingApproach)) {
      res.status(400).json({ error: 'Invalid bowling approach.' });
      return;
    }
    if (b.teamPhilosophy && !validPhilosophy.includes(b.teamPhilosophy)) {
      res.status(400).json({ error: 'Invalid team philosophy.' });
      return;
    }

    const updated = franchiseHqStore.updateStrategy(req.player!.id, {
      leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : undefined,
      battingApproach: b.battingApproach,
      bowlingApproach: b.bowlingApproach,
      teamPhilosophy: b.teamPhilosophy,
      powerplayNote: typeof b.powerplayNote === 'string' ? b.powerplayNote : undefined,
      deathOversNote: typeof b.deathOversNote === 'string' ? b.deathOversNote : undefined,
    });
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      strategy: updated,
      chemistryReport: overview.chemistryReport,
    });
  });

  app.get('/api/franchise/finances', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      financialSummary: overview.financialSummary,
      transactions: overview.transactions,
      leagueRules: overview.leagueRules,
      activeAssignments: overview.activeAssignments,
    });
  });

  app.get('/api/franchise/transactions', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      transactions: overview.transactions,
      releasedHistory: overview.releasedHistory,
      activeAssignments: overview.activeAssignments,
      financialSummary: overview.financialSummary,
      leagueRules: overview.leagueRules,
    });
  });

  app.post('/api/franchise/release', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const { assignmentId, reason } = req.body ?? {};
    if (typeof assignmentId !== 'string' || !assignmentId) {
      res.status(400).json({ error: 'assignmentId is required.' });
      return;
    }
    try {
      const result = franchiseHqStore.releasePlayer(
        req.player!.id,
        assignmentId,
        typeof reason === 'string' ? reason : 'Squad optimization release',
      );
      gameHubStore.pushNotification({
        userId: req.player!.id,
        category: 'system',
        title: `Player Released: ${result.release.playerName}`,
        message: `${result.release.playerName} released from active roster with ${result.release.refundAmount.toLocaleString()} purse refund credited.`,
        actionRoute: '/franchise/transactions',
        actionLabel: 'View Ledger',
      });
      res.json({
        release: result.release,
        overview: franchiseHqStore.getOverviewData(req.player!),
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const msg =
        code === 'PLAYER_RELEASE_DISABLED'
          ? 'Player releases are currently disabled by league squad rules.'
          : code === 'ASSIGNMENT_NOT_FOUND'
            ? 'Active squad player not found.'
            : 'Unable to process player release.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/franchise/history', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      recentAuctions: overview.recentAuctions,
      allAssignments: franchiseHqStore.listAllAssignments(req.player!.id),
      releasedHistory: overview.releasedHistory,
      transactions: overview.transactions,
      seasonObjectives: overview.seasonObjectives,
    });
  });

  // --------------------------------------------------------------------------
  // PHASE 05 — ADMIN FRANCHISES, SQUAD RULES, PACING & PACING ANALYTICS
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/franchises',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({
        franchises: franchiseHqStore.listAdminFranchises(),
        squadRules: franchiseHqStore.listLeagueSquadRules(),
      });
    },
  );

  app.get(
    '/api/admin/franchises/:franchiseId',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (req: AuthedAdminRequest, res) => {
      const detail = franchiseHqStore.getAdminFranchiseDetail(String(req.params.franchiseId));
      if (!detail) {
        res.status(404).json({ error: 'Franchise not found.' });
        return;
      }
      res.json({ franchise: detail });
    },
  );

  app.post(
    '/api/admin/franchises/:franchiseId/adjust-purse',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (req: AuthedAdminRequest, res) => {
      const { deltaAmount, notes } = req.body ?? {};
      if (typeof deltaAmount !== 'number' || Number.isNaN(deltaAmount)) {
        res.status(400).json({ error: 'Numeric deltaAmount is required.' });
        return;
      }
      const userId = String(req.params.franchiseId);
      if (!arenaStore.getPlayerById(userId)) {
        res.status(404).json({ error: 'Franchise not found.' });
        return;
      }
      try {
        const purse = franchiseHqStore.adminAdjustFranchisePurse(
          userId,
          deltaAmount,
          typeof notes === 'string' ? notes : 'Admin purse adjustment',
        );
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_FRANCHISE_PURSE_ADJUSTED',
          targetType: 'franchise',
          targetId: userId,
          severity: 'warning',
          summary: `Adjusted franchise purse by ${deltaAmount} (${notes || 'Admin governance'}).`,
          metadata: { deltaAmount, balanceAfter: purse.remainingPurse },
        });
        res.json({ franchise: franchiseHqStore.getAdminFranchiseDetail(userId) });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error && err.message === 'NEGATIVE_PURSE_REJECTED'
              ? 'Adjustment rejected: remaining purse cannot become negative.'
              : 'Unable to adjust franchise purse.',
        });
      }
    },
  );

  app.get(
    '/api/admin/squad-management',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (_req: AuthedAdminRequest, res) => {
      const franchises = franchiseHqStore.listAdminFranchises();
      const detailedIssues = franchises
        .filter((f) => f.alertsCount > 0 || !f.lineupReady)
        .map((f) => {
          const detail = franchiseHqStore.getAdminFranchiseDetail(f.userId);
          return {
            ...f,
            alerts: detail?.balanceReport.alerts ?? [],
            lineupErrors: detail?.activeLineup?.validationErrors ?? ['No Playing XI submitted yet.'],
          };
        });
      res.json({ franchises, detailedIssues, squadRules: franchiseHqStore.listLeagueSquadRules() });
    },
  );

  app.get(
    '/api/admin/squad-rules',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ rules: franchiseHqStore.listLeagueSquadRules() });
    },
  );

  app.patch(
    '/api/admin/squad-rules/:leagueCode',
    requireAdminAuth,
    requireAdminPermission('franchises.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = franchiseHqStore.updateLeagueSquadRule(
        String(req.params.leagueCode).toUpperCase(),
        req.body ?? {},
        req.admin!.email,
      );
      if (!updated) {
        res.status(404).json({ error: 'League squad rule config not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_SQUAD_RULES_UPDATED',
        targetType: 'squad_rule_config',
        targetId: updated.leagueCode,
        severity: 'info',
        summary: `Updated squad & Playing XI rules for ${updated.leagueName} (min ${updated.minSquadSize}, max overseas ${updated.maxOverseas}).`,
        metadata: { leagueCode: updated.leagueCode, maxOverseas: updated.maxOverseas },
      });
      res.json({ rule: updated });
    },
  );

  app.get(
    '/api/admin/auction-pacing',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({
        configs: pacingStore.listConfigs(),
        analytics: pacingStore.getAnalytics(),
      });
    },
  );

  app.patch(
    '/api/admin/auction-pacing/:preset',
    requireAdminAuth,
    requireAdminPermission('auctions.manage'),
    (req: AuthedAdminRequest, res) => {
      const preset = String(req.params.preset) as AuctionPacingPreset;
      if (!['Quick', 'Standard', 'Extended', 'Custom'].includes(preset)) {
        res.status(400).json({ error: 'Invalid pacing preset.' });
        return;
      }
      const updated = pacingStore.updateConfig(preset, req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_AUCTION_PACING_UPDATED',
        targetType: 'auction_pacing_config',
        targetId: preset,
        severity: 'info',
        summary: `Updated ${preset} auction pacing (target ${updated.targetLotSeconds}s, bid response ${updated.bidResponseSeconds}s).`,
        metadata: {
          targetLotSeconds: updated.targetLotSeconds,
          bidResponseSeconds: updated.bidResponseSeconds,
        },
      });
      res.json({ config: updated });
    },
  );

  app.get(
    '/api/admin/pacing-analytics',
    requireAdminAuth,
    requireAdminPermission('analytics.read'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ analytics: pacingStore.getAnalytics() });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 06 — TOURNAMENTS, FIXTURES, MATCH SIMULATION & VENUES (PLAYER)
  // --------------------------------------------------------------------------
  app.get('/api/venues', requirePlayerAuth, (_req: AuthedPlayerRequest, res) => {
    res.json({ venues: matchSimulationEngine.listVenues(false) });
  });

  app.get('/api/tournaments', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      tournaments: tournamentStore.listTournamentsForUser(req.player!),
      venues: matchSimulationEngine.listVenues(false),
    });
  });

  app.post('/api/tournaments', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const validCricketFormats: CricketFormat[] = ['T20', 'T10', 'ODI', 'Test'];
    const validTournamentFormats: TournamentFormat[] = [
      'round_robin',
      'double_round_robin',
      'group_stage',
      'playoffs',
      'semi_final_final',
      'league_playoffs',
      'custom',
    ];
    const cricketFormat: CricketFormat = validCricketFormats.includes(b.cricketFormat)
      ? b.cricketFormat
      : 'T20';
    const tournamentFormat: TournamentFormat = validTournamentFormats.includes(b.tournamentFormat)
      ? b.tournamentFormat
      : 'league_playoffs';

    const name =
      typeof b.name === 'string' && b.name.trim().length >= 3
        ? b.name.trim()
        : `${req.player!.franchiseName || req.player!.displayName} ${cricketFormat} Cup`;

    const tournament = tournamentStore.createTournamentByUser(req.player!, {
      name,
      leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : 'AUS',
      cricketFormat,
      tournamentFormat,
      teamCount: typeof b.teamCount === 'number' ? b.teamCount : 4,
      qualificationSlots: typeof b.qualificationSlots === 'number' ? b.qualificationSlots : undefined,
      winPoints: typeof b.winPoints === 'number' ? b.winPoints : undefined,
      tiePoints: typeof b.tiePoints === 'number' ? b.tiePoints : undefined,
      tieBreakerOrder: Array.isArray(b.tieBreakerOrder)
        ? (b.tieBreakerOrder as TournamentTieBreaker[])
        : undefined,
    });

    res.status(201).json({ tournament });
  });

  app.get('/api/tournaments/:id', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const tournament = tournamentStore.getTournament(String(req.params.id), req.player!.id);
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      res.json({ tournament });
    } catch (err) {
      if (err instanceof Error && err.message === 'TOURNAMENT_FORBIDDEN') {
        res.status(403).json({ error: 'You do not have access to this private tournament.' });
        return;
      }
      res.status(400).json({ error: 'Unable to load tournament.' });
    }
  });

  app.post('/api/tournaments/:id/enroll', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const tournament = tournamentStore.enrollUserInTournament(String(req.params.id), req.player!);
      res.json({ tournament });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'TOURNAMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      if (code === 'TOURNAMENT_FORBIDDEN') {
        res.status(403).json({ error: 'You do not have permission to enroll in this tournament.' });
        return;
      }
      res.status(409).json({
        error: 'Cannot enroll after fixtures have started. Launch a new season tournament instead.',
      });
    }
  });

  app.post('/api/tournaments/:id/simulate-next', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const result = tournamentStore.simulateNextPendingMatch(String(req.params.id), req.player!);
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'TOURNAMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      if (code === 'TOURNAMENT_FORBIDDEN' || code === 'MATCH_FORBIDDEN') {
        res.status(403).json({ error: 'You do not have permission to control this tournament.' });
        return;
      }
      res.status(400).json({ error: 'No pending fixtures remain in this tournament.' });
    }
  });

  app.get('/api/matches/:matchId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const match = tournamentStore.getMatchCenterState(String(req.params.matchId), req.player!);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const tournament = tournamentStore.getTournament(match.tournamentId, req.player!.id);
      res.json({ match, tournament });
    } catch (err) {
      if (err instanceof Error && (err.message === 'MATCH_FORBIDDEN' || err.message === 'TOURNAMENT_FORBIDDEN')) {
        res.status(403).json({ error: 'You do not have access to this private match.' });
        return;
      }
      res.status(400).json({ error: 'Unable to load match center.' });
    }
  });

  app.post('/api/matches/:matchId/simulate', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const allowedActions = [
      'instant',
      'step_ball',
      'step_over',
      'step_innings',
      'set_mode',
      'set_tactics',
      'skip_to_end',
    ] as const;
    if (!allowedActions.includes(b.action)) {
      res.status(400).json({ error: 'Invalid simulation action.' });
      return;
    }
    try {
      const result = tournamentStore.runMatchAction(String(req.params.matchId), req.player!, {
        action: b.action,
        mode: b.mode as MatchPresentationMode | undefined,
        tactics: b.tactics,
      });
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'MATCH_NOT_FOUND') {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (code === 'MATCH_FORBIDDEN' || code === 'TOURNAMENT_FORBIDDEN') {
        res.status(403).json({ error: 'You do not have permission to control this match.' });
        return;
      }
      if (code === 'MATCH_ALREADY_LOCKED') {
        res.status(409).json({ error: 'Completed match results are locked and immutable.' });
        return;
      }
      if (code === 'TACTICS_ONLY_BETWEEN_OVERS') {
        res.status(400).json({
          error: 'Tactical overrides can only be applied before play starts or at the end of an over.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to advance match simulation.' });
    }
  });

  // --------------------------------------------------------------------------
  // PHASE 06 — ADMIN TOURNAMENT, VENUES & SIMULATION GOVERNANCE
  // --------------------------------------------------------------------------
  app.get(
    '/api/admin/tournaments',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ tournaments: tournamentStore.listTournamentsForAdmin() });
    },
  );

  app.post(
    '/api/admin/tournaments',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== 'string' || b.name.trim().length < 3) {
        res.status(400).json({ error: 'Tournament name must be at least 3 characters.' });
        return;
      }
      const created = tournamentStore.createTournamentByAdmin({
        name: b.name.trim(),
        seasonLabel: typeof b.seasonLabel === 'string' ? b.seasonLabel : 'Season I',
        leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : 'AUS',
        cricketFormat: (['T20', 'T10', 'ODI', 'Test'].includes(b.cricketFormat)
          ? b.cricketFormat
          : 'T20') as CricketFormat,
        tournamentFormat: (b.tournamentFormat || 'league_playoffs') as TournamentFormat,
        teamCount: typeof b.teamCount === 'number' ? b.teamCount : 4,
        qualificationSlots: typeof b.qualificationSlots === 'number' ? b.qualificationSlots : undefined,
        winPoints: typeof b.winPoints === 'number' ? b.winPoints : 2,
        tiePoints: typeof b.tiePoints === 'number' ? b.tiePoints : 1,
        tieBreakerOrder: Array.isArray(b.tieBreakerOrder) ? b.tieBreakerOrder : undefined,
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_TOURNAMENT_CREATED',
        targetType: 'tournament',
        targetId: created.id,
        severity: 'info',
        summary: `Created ${created.cricketFormat} tournament "${created.name}" (${created.code}).`,
        metadata: { format: created.cricketFormat, tournamentFormat: created.tournamentFormat },
      });
      res.status(201).json({ tournament: created });
    },
  );

  app.patch(
    '/api/admin/tournaments/:id',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = tournamentStore.updateTournamentByAdmin(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_TOURNAMENT_UPDATED',
        targetType: 'tournament',
        targetId: updated.id,
        severity: 'info',
        summary: `Updated tournament "${updated.name}" rules & standings config.`,
        metadata: { qualificationSlots: updated.qualificationSlots },
      });
      res.json({ tournament: updated });
    },
  );

  app.post(
    '/api/admin/tournaments/:id/generate-fixtures',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const updated = tournamentStore.regenerateFixturesByAdmin(String(req.params.id));
        arenaStore.recordAudit({
          actorAdminId: req.admin!.id,
          actorEmail: req.admin!.email,
          actorRole: req.admin!.roleName,
          action: 'ADMIN_TOURNAMENT_FIXTURES_REGENERATED',
          targetType: 'tournament',
          targetId: updated.id,
          severity: 'warning',
          summary: `Regenerated ${updated.matches.length} fixtures for "${updated.name}".`,
          metadata: { matchesCount: updated.matches.length },
        });
        res.json({ tournament: updated });
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (code === 'TOURNAMENT_NOT_FOUND') {
          res.status(404).json({ error: 'Tournament not found.' });
          return;
        }
        res.status(409).json({
          error: 'Cannot regenerate fixtures once matches have started or completed.',
        });
      }
    },
  );

  app.post(
    '/api/admin/tournaments/:id/archive',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      const archived = tournamentStore.archiveTournamentByAdmin(String(req.params.id));
      if (!archived) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_TOURNAMENT_ARCHIVED',
        targetType: 'tournament',
        targetId: archived.id,
        severity: 'warning',
        summary: `Archived tournament "${archived.name}".`,
        metadata: { code: archived.code },
      });
      res.json({ tournament: archived });
    },
  );

  app.get(
    '/api/admin/matches/:matchId',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      const match = tournamentStore.getAdminMatchAuditDetail(String(req.params.matchId));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      res.json({ match });
    },
  );

  app.patch(
    '/api/admin/matches/:matchId',
    requireAdminAuth,
    requireAdminPermission('tournaments.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        tournamentStore.assertMatchNotLockedForAdminEdit(String(req.params.matchId));
        res.json({ ok: true });
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        if (code === 'MATCH_NOT_FOUND') {
          res.status(404).json({ error: 'Match not found.' });
          return;
        }
        res.status(409).json({
          error: 'Completed match results are permanently locked and cannot be altered.',
        });
      }
    },
  );

  app.get(
    '/api/admin/venues',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ venues: matchSimulationEngine.listVenues(true) });
    },
  );

  app.post(
    '/api/admin/venues',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      if (typeof b.name !== 'string' || b.name.trim().length < 3) {
        res.status(400).json({ error: 'Venue name must be at least 3 characters.' });
        return;
      }
      const created = matchSimulationEngine.createVenue({
        code: typeof b.code === 'string' && b.code.trim() ? b.code.trim().toUpperCase().slice(0, 6) : 'STAD',
        name: b.name.trim(),
        city: typeof b.city === 'string' && b.city.trim() ? b.city.trim() : 'Cricket City',
        country: typeof b.country === 'string' && b.country.trim() ? b.country.trim() : 'Global',
        pitchType: b.pitchType || 'Balanced Deck',
        defaultWeather: b.defaultWeather || 'Clear Skies',
        paceAssist: Number(b.paceAssist ?? 1.0),
        spinAssist: Number(b.spinAssist ?? 1.0),
        battingEase: Number(b.battingEase ?? 1.0),
        boundaryFactor: Number(b.boundaryFactor ?? 1.0),
        dewLikelihood: Number(b.dewLikelihood ?? 0.3),
        isActive: b.isActive !== false,
      });
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_VENUE_CREATED',
        targetType: 'venue',
        targetId: created.id,
        severity: 'info',
        summary: `Added stadium venue "${created.name}" (${created.pitchType}).`,
        metadata: { code: created.code, pitchType: created.pitchType },
      });
      res.status(201).json({ venue: created });
    },
  );

  app.patch(
    '/api/admin/venues/:id',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = matchSimulationEngine.updateVenue(String(req.params.id), req.body ?? {});
      if (!updated) {
        res.status(404).json({ error: 'Venue not found.' });
        return;
      }
      res.json({ venue: updated });
    },
  );

  app.get(
    '/api/admin/simulation-config',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({
        config: matchSimulationEngine.getConfig(),
        venues: matchSimulationEngine.listVenues(true),
      });
    },
  );

  app.patch(
    '/api/admin/simulation-config',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = matchSimulationEngine.updateGlobalConfig(req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_SIMULATION_CONFIG_UPDATED',
        targetType: 'simulation_config',
        targetId: 'global',
        severity: 'info',
        summary: `Updated match simulation balance (RR ${updated.runRateScale}, Wicket ${updated.wicketFrequencyScale}).`,
        metadata: { runRateScale: updated.runRateScale, wicketFrequencyScale: updated.wicketFrequencyScale },
      });
      res.json({ config: updated });
    },
  );

  app.patch(
    '/api/admin/simulation-config/formats/:format',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const fmt = String(req.params.format) as CricketFormat;
      if (!['T20', 'T10', 'ODI', 'Test'].includes(fmt)) {
        res.status(400).json({ error: 'Invalid cricket format.' });
        return;
      }
      const updated = matchSimulationEngine.updateFormatRule(fmt, req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_FORMAT_RULE_UPDATED',
        targetType: 'format_simulation_rule',
        targetId: fmt,
        severity: 'info',
        summary: `Updated ${fmt} simulation rulebook (powerplay ${updated.powerplayOvers} ov).`,
        metadata: { format: fmt },
      });
      res.json({ rule: updated, config: matchSimulationEngine.getConfig() });
    },
  );

  app.patch(
    '/api/admin/simulation-config/commentary',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = matchSimulationEngine.updateCommentaryTemplates(req.body ?? {}, req.admin!.email);
      res.json({ commentaryTemplates: updated, config: matchSimulationEngine.getConfig() });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 08 — CAREER MODE, MULTI-SEASON PROGRESSION & ADMIN GOVERNANCE
  // --------------------------------------------------------------------------
  const sendCareerError = (res: Response, err: unknown) => {
    const code = err instanceof Error ? err.message : 'CAREER_ERROR';
    if (code === 'CAREER_NOT_FOUND') {
      res.status(404).json({ error: 'Career save slot not found.' });
      return;
    }
    if (code === 'CAREER_FORBIDDEN') {
      res.status(403).json({ error: 'You do not have access to this career save slot.' });
      return;
    }
    if (code === 'STARTING_LEAGUE_LOCKED' || code === 'TARGET_LEAGUE_LOCKED') {
      res.status(403).json({ error: 'That league circuit is locked until its career unlock requirement is met.' });
      return;
    }
    if (code === 'CAREER_ARCHIVED') {
      res.status(409).json({ error: 'Restore this archived career save before making progression changes.' });
      return;
    }
    if (code.startsWith('STAGE_BLOCKED:')) {
      res.status(400).json({ error: code.slice('STAGE_BLOCKED:'.length) });
      return;
    }
    if (code === 'RETENTION_CAP_EXCEEDED') {
      res.status(400).json({ error: 'Selected retentions exceed this league’s maximum retention limit.' });
      return;
    }
    if (code === 'INSUFFICIENT_PURSE_FOR_RETENTION') {
      res.status(400).json({ error: 'Retention fees exceed your available franchise purse.' });
      return;
    }
    if (code === 'NOT_READY_FOR_NEXT_SEASON') {
      res.status(400).json({ error: 'Complete the current season off-season before starting the next season.' });
      return;
    }
    if (code === 'NO_PUBLISHED_PLAYERS') {
      res.status(400).json({ error: 'No eligible published players remain in the auction pool.' });
      return;
    }
    res.status(400).json({ error: translateAuctionError(err) || 'Unable to process career operation.' });
  };

  app.get('/api/careers', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      careers: careerStore.listCareersForUser(req.player!.id),
      configSummary: {
        retentionRules: careerStore.getAdminConfig().retentionRules,
        leagueUnlockRules: careerStore.getAdminConfig().leagueUnlockRules,
        franchiseTiers: careerStore.getAdminConfig().franchiseTiers,
      },
    });
  });

  app.post('/api/careers', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const franchiseName = typeof b.franchiseName === 'string' ? b.franchiseName.trim() : '';
    const franchiseCity = typeof b.franchiseCity === 'string' ? b.franchiseCity.trim() : '';
    const careerName = typeof b.careerName === 'string' ? b.careerName.trim() : '';
    if (franchiseName.length < 2 || franchiseName.length > 60) {
      res.status(400).json({ error: 'Franchise name must be between 2 and 60 characters.' });
      return;
    }
    if (franchiseCity.length < 2 || franchiseCity.length > 50) {
      res.status(400).json({ error: 'Franchise home city must be between 2 and 50 characters.' });
      return;
    }
    try {
      const career = careerStore.createCareer(req.player!, {
        careerName: careerName || `${franchiseName} Career`,
        franchiseName,
        franchiseCity,
        shortCode: typeof b.shortCode === 'string' ? b.shortCode : undefined,
        emblem: typeof b.emblem === 'string' ? b.emblem : undefined,
        accentHex: typeof b.accentHex === 'string' ? b.accentHex : undefined,
        leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : 'AUS',
        philosophy: b.philosophy,
        battingApproach: b.battingApproach,
        bowlingApproach: b.bowlingApproach,
      });
      res.status(201).json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.get('/api/careers/:careerId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const career = careerStore.getCareer(req.player!.id, String(req.params.careerId));
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.patch('/api/careers/:careerId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const b = req.body ?? {};
      const career = careerStore.updateCareerMetadata(req.player!, String(req.params.careerId), {
        careerName: typeof b.careerName === 'string' ? b.careerName : undefined,
        status: b.status === 'active' || b.status === 'archived' ? b.status : undefined,
        franchiseIdentity:
          b.franchiseIdentity && typeof b.franchiseIdentity === 'object'
            ? b.franchiseIdentity
            : undefined,
      });
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.delete('/api/careers/:careerId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      careerStore.deleteCareer(req.player!.id, String(req.params.careerId));
      res.json({ ok: true });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/advance', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const career = careerStore.advanceStage(req.player!, String(req.params.careerId));
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/retentions', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (!Array.isArray(b.retainedPlayerIds)) {
      res.status(400).json({ error: 'retainedPlayerIds array is required.' });
      return;
    }
    try {
      const career = careerStore.saveRetentionDecisions(
        req.player!,
        String(req.params.careerId),
        b.retainedPlayerIds.filter((x: unknown): x is string => typeof x === 'string'),
      );
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/auction/launch', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    try {
      const result = careerStore.launchSeasonAuction(req.player!, String(req.params.careerId), {
        auctionFormat:
          b.auctionFormat === 'mega' || b.auctionFormat === 'mini' || b.auctionFormat === 'custom'
            ? b.auctionFormat
            : undefined,
        aiDifficulty:
          b.aiDifficulty === 'Easy' ||
          b.aiDifficulty === 'Normal' ||
          b.aiDifficulty === 'Hard' ||
          b.aiDifficulty === 'Expert'
            ? b.aiDifficulty
            : undefined,
        pacingPreset:
          b.pacingPreset === 'Quick' || b.pacingPreset === 'Standard' || b.pacingPreset === 'Extended'
            ? b.pacingPreset
            : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/auction/resolve', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const result = careerStore.resolveSeasonAuction(req.player!, String(req.params.careerId));
      res.json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/squad/playing-xi', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    try {
      const career = careerStore.saveCareerPlayingXI(req.player!, String(req.params.careerId), {
        playerIds: Array.isArray(b.playerIds) ? b.playerIds : undefined,
        captainPlayerId: typeof b.captainPlayerId === 'string' ? b.captainPlayerId : null,
        viceCaptainPlayerId: typeof b.viceCaptainPlayerId === 'string' ? b.viceCaptainPlayerId : null,
        autoPick: Boolean(b.autoPick),
      });
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/tournament/launch', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    try {
      const result = careerStore.launchSeasonTournament(req.player!, String(req.params.careerId), {
        cricketFormat:
          b.cricketFormat === 'T20' ||
          b.cricketFormat === 'T10' ||
          b.cricketFormat === 'ODI' ||
          b.cricketFormat === 'Test'
            ? b.cricketFormat
            : undefined,
        tournamentFormat:
          b.tournamentFormat === 'league_playoffs' ||
          b.tournamentFormat === 'round_robin' ||
          b.tournamentFormat === 'knockout' ||
          b.tournamentFormat === 'group_stage'
            ? b.tournamentFormat
            : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/tournament/simulate', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const scope =
      b.scope === 'next_match' || b.scope === 'league_stage' || b.scope === 'playoffs'
        ? b.scope
        : 'next_match';
    try {
      const result = careerStore.simulateSeasonTournament(req.player!, String(req.params.careerId), scope);
      res.json(result);
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  app.post('/api/careers/:careerId/next-season', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    try {
      const career = careerStore.startNextSeason(
        req.player!,
        String(req.params.careerId),
        typeof b.nextLeagueCode === 'string' ? b.nextLeagueCode : undefined,
      );
      res.json({ career });
    } catch (err) {
      sendCareerError(res, err);
    }
  });

  // ---- Admin Career Governance ----
  app.get(
    '/api/admin/career-config',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ config: careerStore.getAdminConfig() });
    },
  );

  app.put(
    '/api/admin/career-config',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = careerStore.updateAdminConfig(req.body ?? {}, req.admin!);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_CAREER_CONFIG_UPDATED',
        targetType: 'career_config',
        targetId: 'global',
        severity: 'info',
        summary: 'Updated Career Mode progression, lifecycle aging, retention, and league unlock rules.',
        metadata: {
          maxAnnualGain: updated.lifecycle.maxAnnualGain,
          maxAnnualDecline: updated.lifecycle.maxAnnualDecline,
        },
      });
      res.json({ config: updated });
    },
  );

  app.post(
    '/api/admin/career-config/youth-intake',
    requireAdminAuth,
    requireAdminPermission('players.manage'),
    (req: AuthedAdminRequest, res) => {
      const count = typeof req.body?.count === 'number' ? req.body.count : undefined;
      const result = careerStore.triggerYouthIntakeByAdmin(req.admin!, count);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_YOUTH_INTAKE_GENERATED',
        targetType: 'player_database',
        targetId: 'youth_intake',
        severity: 'info',
        summary: `Generated ${result.createdCount} youth intake prospects (${result.requireAdminApproval ? 'staged pending review' : 'published directly'}).`,
        metadata: { createdCount: result.createdCount, requireAdminApproval: result.requireAdminApproval },
      });
      res.status(201).json(result);
    },
  );

  app.get(
    '/api/admin/careers/inspector',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ careers: careerStore.listCareersForAdminInspector() });
    },
  );

  // --------------------------------------------------------------------------
  // PHASE 09 — SCOUTING, TRAINING, INJURIES, CONTRACTS, FACILITIES, ANALYTICS, SETTINGS & PAUSE
  // --------------------------------------------------------------------------
  const sendPhase09Error = (res: Response, err: unknown) => {
    const code = err instanceof Error ? err.message : 'PHASE09_ERROR';
    const map: Record<string, { status: number; msg: string }> = {
      INSUFFICIENT_PURSE: { status: 400, msg: 'Remaining franchise purse is insufficient for this operation.' },
      INSUFFICIENT_SCOUTING_POINTS: { status: 400, msg: 'No scouting points remaining this cycle. Refresh cycle or upgrade Scouting Network.' },
      SHORTLIST_FULL: { status: 400, msg: 'Scouting shortlist limit reached. Upgrade Scouting Network or remove an existing player.' },
      PLAYER_NOT_FOUND: { status: 404, msg: 'Player not found.' },
      PLAYER_NOT_IN_SQUAD: { status: 404, msg: 'Player is not active in your franchise squad.' },
      PLAYER_INJURED_NO_TRAINING: { status: 400, msg: 'Injured players cannot participate in active training until medically cleared.' },
      TRAINING_CYCLE_LIMIT: { status: 400, msg: 'Training drill limit reached for this cycle. Refresh cycle or upgrade Training Facility.' },
      INVALID_TRAINING_FOCUS: { status: 400, msg: 'Invalid training focus program.' },
      FACILITY_NOT_FOUND: { status: 404, msg: 'Facility department not found.' },
      FACILITY_MAX_LEVEL: { status: 400, msg: 'Facility is already at maximum level.' },
      FACILITIES_DISABLED: { status: 403, msg: 'Facility upgrades are currently disabled by administration.' },
      SCOUTING_DISABLED: { status: 403, msg: 'Scouting operations are currently disabled by administration.' },
      TRAINING_DISABLED: { status: 403, msg: 'Training center is currently disabled by administration.' },
      CONTRACT_NOT_FOUND: { status: 404, msg: 'Player contract not found.' },
      CONTRACT_INACTIVE: { status: 400, msg: 'Released or expired contracts cannot be renewed.' },
      CONTRACT_MAX_DURATION: { status: 400, msg: 'Contract duration cannot exceed the league maximum season cap.' },
      RENEWAL_DISABLED: { status: 403, msg: 'Mid-season contract renewals are disabled under current league rules.' },
    };
    const hit = map[code];
    if (hit) {
      res.status(hit.status).json({ error: hit.msg });
      return;
    }
    res.status(400).json({ error: 'Unable to complete franchise operation.' });
  };

  // Scouting
  app.get('/api/game/scouting', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      scouting: phase09Store.getScoutingOverview(req.player!.id),
      purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
    });
  });

  app.post('/api/game/scouting/scout', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== 'string' || !b.playerId) {
      res.status(400).json({ error: 'playerId is required.' });
      return;
    }
    const mode = b.mode === 'deep' ? 'deep' : 'standard';
    try {
      const result = phase09Store.scoutPlayer(req.player!, b.playerId, mode);
      res.json({
        ...result,
        purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  app.post('/api/game/scouting/refresh', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({ scouting: phase09Store.refreshScoutingCycle(req.player!) });
  });

  app.patch('/api/game/scouting/flags', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== 'string' || !b.playerId) {
      res.status(400).json({ error: 'playerId is required.' });
      return;
    }
    try {
      const scouting = phase09Store.updateScoutingFlags(req.player!.id, b.playerId, {
        shortlisted: typeof b.shortlisted === 'boolean' ? b.shortlisted : undefined,
        watchlisted: typeof b.watchlisted === 'boolean' ? b.watchlisted : undefined,
        targetMaxBid: b.targetMaxBid === null || typeof b.targetMaxBid === 'number' ? b.targetMaxBid : undefined,
        scoutNotes: typeof b.scoutNotes === 'string' ? b.scoutNotes : undefined,
      });
      res.json({ scouting });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  app.post('/api/game/scouting/compare', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const ids = Array.isArray(req.body?.playerIds)
      ? req.body.playerIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    res.json({ players: phase09Store.comparePlayers(req.player!.id, ids) });
  });

  // Franchise Facilities
  app.get('/api/franchise/facilities', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      facilities: phase09Store.listFacilities(req.player!.id),
      purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
    });
  });

  app.post('/api/franchise/facilities/:key/upgrade', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const key = String(req.params.key) as FranchiseFacilityKey;
    if (!['training', 'scouting', 'medical', 'youth_academy', 'analytics'].includes(key)) {
      res.status(400).json({ error: 'Invalid facility key.' });
      return;
    }
    try {
      const result = phase09Store.upgradeFacility(req.player!, key);
      res.json({
        ...result,
        purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  // Franchise Training & Medical
  app.get('/api/franchise/training', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const overview = franchiseHqStore.getOverviewData(req.player!);
    res.json({
      programs: phase09Store.listTrainingPrograms(),
      logs: phase09Store.listTrainingLogs(req.player!.id),
      medical: phase09Store.listMedicalStates(req.player!.id),
      facilities: phase09Store.listFacilities(req.player!.id),
      activeAssignments: overview.activeAssignments,
      purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
      config: phase09Store.getAdminConfig().training,
      injuryConfig: phase09Store.getAdminConfig().injuries,
    });
  });

  app.post('/api/franchise/training/run', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    if (typeof b.playerId !== 'string' || typeof b.focusKey !== 'string') {
      res.status(400).json({ error: 'playerId and focusKey are required.' });
      return;
    }
    const intensity: TrainingIntensity =
      b.intensity === 'Light' || b.intensity === 'Intense' ? b.intensity : 'Standard';
    try {
      const result = phase09Store.runTrainingSession(req.player!, {
        playerId: b.playerId,
        focusKey: b.focusKey as TrainingFocusKey,
        intensity,
      });
      res.json({
        ...result,
        logs: phase09Store.listTrainingLogs(req.player!.id),
        allMedical: phase09Store.listMedicalStates(req.player!.id),
        activeAssignments: franchiseHqStore.listActiveAssignments(req.player!.id),
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  app.post('/api/franchise/medical/rest', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const playerId = typeof req.body?.playerId === 'string' ? req.body.playerId : '';
    if (!playerId) {
      res.status(400).json({ error: 'playerId is required.' });
      return;
    }
    try {
      const medical = phase09Store.restPlayer(req.player!, playerId);
      res.json({
        medical,
        allMedical: phase09Store.listMedicalStates(req.player!.id),
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  app.post('/api/franchise/medical/rehab', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const playerId = typeof req.body?.playerId === 'string' ? req.body.playerId : '';
    if (!playerId) {
      res.status(400).json({ error: 'playerId is required.' });
      return;
    }
    try {
      const result = phase09Store.rehabPlayer(req.player!, playerId);
      res.json({
        ...result,
        allMedical: phase09Store.listMedicalStates(req.player!.id),
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  // Franchise Contracts
  app.get('/api/franchise/contracts', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const data = phase09Store.listContracts(req.player!.id);
    res.json({
      ...data,
      purse: franchiseHqStore.getPurseSnapshot(req.player!.id),
    });
  });

  app.post('/api/franchise/contracts/:contractId/renew', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const addSeasons = typeof req.body?.addSeasons === 'number' ? req.body.addSeasons : 1;
    try {
      const result = phase09Store.renewContract(req.player!, String(req.params.contractId), addSeasons);
      const data = phase09Store.listContracts(req.player!.id);
      res.json({
        ...result,
        ...data,
      });
    } catch (err) {
      sendPhase09Error(res, err);
    }
  });

  // Advanced Analytics
  app.get('/api/analytics/overview', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({ report: phase09Store.getAdvancedAnalyticsReport(req.player!) });
  });

  // Unified Game Settings
  app.get('/api/settings/game', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({ settings: phase09Store.getGameSettings(req.player!.id) });
  });

  app.put('/api/settings/game', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const settings = phase09Store.updateGameSettings(req.player!.id, req.body ?? {});
    res.json({ settings });
  });

  // Single-Player Pause / Resume State
  app.get('/api/game/pause', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({ pauseStates: phase09Store.listPauseStates(req.player!.id) });
  });

  app.post('/api/game/pause', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const validModes: Array<GamePauseStateRecord['mode']> = ['auction', 'match', 'tournament', 'career'];
    if (!validModes.includes(b.mode) || typeof b.entityId !== 'string' || typeof b.route !== 'string') {
      res.status(400).json({ error: 'Valid mode, entityId, and route are required.' });
      return;
    }
    const saved = phase09Store.savePauseState(req.player!.id, {
      mode: b.mode,
      entityId: b.entityId,
      title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : 'Paused Session',
      route: b.route,
      snapshot: b.snapshot && typeof b.snapshot === 'object' ? b.snapshot : {},
    });
    res.json({ pauseState: saved, pauseStates: phase09Store.listPauseStates(req.player!.id) });
  });

  app.delete('/api/game/pause/:mode/:entityId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    phase09Store.deletePauseState(req.player!.id, String(req.params.mode), String(req.params.entityId));
    res.json({ pauseStates: phase09Store.listPauseStates(req.player!.id) });
  });

  // Admin Gameplay Systems Governance (Scouting, Training, Injuries, Contracts, Facilities, Notifications, Settings)
  app.get(
    '/api/admin/gameplay-systems',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ config: phase09Store.getAdminConfig() });
    },
  );

  app.put(
    '/api/admin/gameplay-systems',
    requireAdminAuth,
    requireAdminPermission('settings.manage'),
    (req: AuthedAdminRequest, res) => {
      const updated = phase09Store.updateAdminConfig(req.body ?? {}, req.admin!.email);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'ADMIN_GAMEPLAY_SYSTEMS_UPDATED',
        targetType: 'gameplay_systems_config',
        targetId: 'global',
        severity: 'info',
        summary: 'Updated Phase 09 Scouting, Training, Injuries, Contracts, Facilities & Notification settings.',
        metadata: {
          scoutingBaseCost: updated.scouting.baseReportCost,
          trainingBaseCost: updated.training.baseDrillCost,
          injuryRiskPct: updated.injuries.baseMatchInjuryRiskPct,
        },
      });
      res.json({ config: updated });
    },
  );

  // --------------------------------------------------------------------------
  // ONLINE-FIRST MULTIPLAYER: COMPETITIVE RANK, OFFICIAL LEAGUES & SOCIAL
  // --------------------------------------------------------------------------
  const socialActionLimiter = createAuthRateLimiter('social_action', 30, 60_000);

  // Competitive Rank & Seasonal Leaderboards
  app.get('/api/competitive/rank', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    res.json({
      profile: competitiveRankStore.getSnapshot(req.player!.id),
      season: competitiveRankStore.getCurrentSeasonInfo(),
    });
  });

  app.get('/api/competitive/leaderboard', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const limit = Math.max(1, Math.min(200, Number(req.query.limit ?? 50)));
    const onlineIds = socialOnlineStore.getOnlineUserIds();
    const leaderboard = competitiveRankStore.getLeaderboard({
      users: arenaStore.listPlayers(),
      onlineUserIds: onlineIds,
      limit,
    });
    res.json({
      season: competitiveRankStore.getCurrentSeasonInfo(),
      entries: leaderboard,
      myRank: leaderboard.find((e) => e.userId === req.player!.id) ?? null,
    });
  });

  app.post(
    '/api/admin/competitive/season-reset',
    requireAdminAuth,
    requireAdminPermission('leagues.manage'),
    (req: AuthedAdminRequest, res) => {
      const nextSeasonLabel = typeof req.body?.nextSeasonLabel === 'string' ? req.body.nextSeasonLabel : undefined;
      const result = competitiveRankStore.startNewRankedSeason(nextSeasonLabel);
      arenaStore.recordAudit({
        actorAdminId: req.admin!.id,
        actorEmail: req.admin!.email,
        actorRole: req.admin!.roleName,
        action: 'RANKED_SEASON_RESET',
        targetType: 'competitive_season',
        targetId: result.newSeasonCode,
        severity: 'warning',
        summary: `Rotated ranked season from ${result.previousSeasonCode} to ${result.newSeasonCode} (${result.archivedProfilesCount} owner profiles archived; Career Legacy & Owner Levels preserved).`,
        metadata: {
          previousSeasonCode: result.previousSeasonCode,
          newSeasonCode: result.newSeasonCode,
        },
      });
      res.json(result);
    },
  );

  // Official Online Leagues (IPL, WPL, PSL, BBL, SA20, CPL, ILT20, THE_HUNDRED, BPL, LPL, MLC + Custom)
  app.get('/api/leagues/online', requirePlayerAuth, (_req: AuthedPlayerRequest, res) => {
    res.json({ leagues: onlineLeagueStore.listLeagues() });
  });

  app.post('/api/leagues/online/:code/register', requirePlayerAuth, socialActionLimiter, (req: AuthedPlayerRequest, res) => {
    try {
      const result = onlineLeagueStore.registerOwner(String(req.params.code), req.player!);
      res.json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const map: Record<string, { status: number; error: string }> = {
        LEAGUE_NOT_FOUND: { status: 404, error: 'Official online league not found.' },
        LEAGUE_SCHEDULED: {
          status: 409,
          error: 'This online league is scheduled for an upcoming registration window and is not yet open.',
        },
        LEAGUE_UNAVAILABLE: {
          status: 409,
          error: 'This online league is currently unavailable. Online leagues never substitute offline AI tournaments.',
        },
        LEAGUE_IN_PLAYOFFS: { status: 409, error: 'Registration is closed because this league is in playoffs.' },
        LEAGUE_CAPACITY_FULL: { status: 409, error: 'All franchise slots in this online league are filled.' },
      };
      const mapped = map[code] ?? { status: 400, error: code };
      res.status(mapped.status).json({ error: mapped.error, code });
    }
  });

  app.get(
    '/api/admin/leagues/online',
    requireAdminAuth,
    requireAdminPermission('leagues.manage'),
    (_req: AuthedAdminRequest, res) => {
      res.json({ leagues: onlineLeagueStore.listLeagues() });
    },
  );

  app.post(
    '/api/admin/leagues/online',
    requireAdminAuth,
    requireAdminPermission('leagues.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const b = req.body ?? {};
        if (!b.code || !b.name) {
          res.status(400).json({ error: 'League code and name are required.' });
          return;
        }
        if (b.currency !== undefined && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: 'Unsupported auction currency code.' });
          return;
        }
        if (
          b.purseAmount !== undefined &&
          (typeof b.purseAmount !== 'number' ||
            !Number.isFinite(b.purseAmount) ||
            b.purseAmount < 500000 ||
            b.purseAmount > 50000000000)
        ) {
          res.status(400).json({
            error: 'Purse amount must be between 500,000 and 50,000,000,000.',
          });
          return;
        }
        const created = onlineLeagueStore.adminCreateCustomLeague(
          {
            code: String(b.code),
            name: String(b.name),
            shortName: typeof b.shortName === 'string' ? b.shortName : undefined,
            countryOrRegion: typeof b.countryOrRegion === 'string' ? b.countryOrRegion : 'International',
            cricketFormat: b.cricketFormat === 'T10' ? 'T10' : 'T20',
            seasonLabel: typeof b.seasonLabel === 'string' ? b.seasonLabel : undefined,
            isRanked: b.isRanked !== false,
            currency: typeof b.currency === 'string' ? b.currency.trim().toUpperCase() : undefined,
            purseAmount: typeof b.purseAmount === 'number' ? b.purseAmount : undefined,
            minSquadSize: typeof b.minSquadSize === 'number' ? b.minSquadSize : undefined,
            maxSquadSize: typeof b.maxSquadSize === 'number' ? b.maxSquadSize : undefined,
            maxOverseas: typeof b.maxOverseas === 'number' ? b.maxOverseas : undefined,
            maxFranchises: typeof b.maxFranchises === 'number' ? b.maxFranchises : undefined,
            minHumanOwners: typeof b.minHumanOwners === 'number' ? b.minHumanOwners : undefined,
            description: typeof b.description === 'string' ? b.description : undefined,
          },
          req.admin!,
        );
        res.status(201).json({ league: created });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.status(400).json({
          error:
            msg === 'LEAGUE_CODE_INVALID_OR_EXISTS'
              ? 'League code is invalid or already exists.'
              : msg,
        });
      }
    },
  );

  app.patch(
    '/api/admin/leagues/online/:code',
    requireAdminAuth,
    requireAdminPermission('leagues.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const b = req.body ?? {};
        if (b.maxFranchises !== undefined && req.admin!.roleSlug !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Super Admin can change the number of competing teams in a league.',
          });
          return;
        }
        if (
          b.maxFranchises !== undefined &&
          (typeof b.maxFranchises !== 'number' ||
            !Number.isFinite(b.maxFranchises) ||
            b.maxFranchises < 2 ||
            b.maxFranchises > 20)
        ) {
          res.status(400).json({ error: 'Competing teams count must be a number between 2 and 20.' });
          return;
        }
        if (b.purseAmount !== undefined && req.admin!.roleSlug !== 'super_admin') {
          res.status(403).json({
            error: 'Only a Super Admin can change the league starting purse.',
          });
          return;
        }
        if (
          b.purseAmount !== undefined &&
          (typeof b.purseAmount !== 'number' ||
            !Number.isFinite(b.purseAmount) ||
            b.purseAmount < 500000 ||
            b.purseAmount > 50000000000)
        ) {
          res.status(400).json({
            error: 'Purse amount must be between 500,000 and 50,000,000,000.',
          });
          return;
        }
        if (b.currency !== undefined && !isSupportedAuctionCurrency(b.currency)) {
          res.status(400).json({ error: 'Unsupported auction currency code.' });
          return;
        }
        const validStatuses: OnlineLeagueStatus[] = [
          'registration_open',
          'active',
          'playoffs',
          'scheduled',
          'unavailable',
        ];
        const statusPatch = validStatuses.includes(b.status) ? (b.status as OnlineLeagueStatus) : undefined;
        const league = onlineLeagueStore.adminUpdateLeague(
          String(req.params.code),
          {
            name: typeof b.name === 'string' ? b.name : undefined,
            status: statusPatch,
            seasonLabel: typeof b.seasonLabel === 'string' ? b.seasonLabel : undefined,
            seasonCode: typeof b.seasonCode === 'string' ? b.seasonCode : undefined,
            isRanked: typeof b.isRanked === 'boolean' ? b.isRanked : undefined,
            minHumanOwners: typeof b.minHumanOwners === 'number' ? b.minHumanOwners : undefined,
            maxFranchises: typeof b.maxFranchises === 'number' ? b.maxFranchises : undefined,
            currency: typeof b.currency === 'string' ? b.currency.trim().toUpperCase() : undefined,
            purseAmount: typeof b.purseAmount === 'number' ? b.purseAmount : undefined,
            minSquadSize: typeof b.minSquadSize === 'number' ? b.minSquadSize : undefined,
            maxSquadSize: typeof b.maxSquadSize === 'number' ? b.maxSquadSize : undefined,
            maxOverseas: typeof b.maxOverseas === 'number' ? b.maxOverseas : undefined,
            unavailableReason:
              b.unavailableReason === null || typeof b.unavailableReason === 'string'
                ? b.unavailableReason
                : undefined,
            description: typeof b.description === 'string' ? b.description : undefined,
          },
          req.admin!,
        );
        res.json({ league });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'League not found.';
        if (msg === 'MAX_FRANCHISES_BELOW_REGISTERED') {
          res.status(400).json({
            error: 'Cannot set competing teams lower than the number of already registered owners.',
          });
          return;
        }
        res.status(404).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/admin/leagues/online/:code/launch-tournament',
    requireAdminAuth,
    requireAdminPermission('leagues.manage'),
    (req: AuthedAdminRequest, res) => {
      try {
        const league = onlineLeagueStore.launchOnlineLeagueTournament(String(req.params.code), req.admin!);
        res.json({ league });
      } catch (err) {
        const code = err instanceof Error ? err.message : String(err);
        const msg =
          code === 'MIN_HUMAN_OWNERS_NOT_MET'
            ? 'Not enough human franchise owners registered yet to launch this ranked league.'
            : code === 'NO_REGISTERED_OWNERS'
              ? 'No franchise owners have registered for this league yet.'
              : code;
        res.status(400).json({ error: msg });
      }
    },
  );

  // Social: Online Presence, Friends, Direct Invitations, Matchmaking Queue & Player Reporting
  app.get('/api/social/overview', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    socialOnlineStore.heartbeatUser(req.player!.id);
    const { friends, incomingRequests, outgoingRequests } = socialOnlineStore.listFriendsAndRequests(req.player!.id);
    const { incoming: incomingInvites, outgoing: outgoingInvites } = socialOnlineStore.listMyInvites(req.player!.id);
    const onlineOwners = socialOnlineStore.listOnlineOwners(req.player!.id);
    const matchmakingTicket = socialOnlineStore.getMyMatchmakingTicket(req.player!.id);

    res.json({
      summary: socialOnlineStore.getPresenceSummaryForUser(req.player!.id),
      onlineOwners,
      friends,
      incomingRequests,
      outgoingRequests,
      incomingInvites,
      outgoingInvites,
      matchmakingTicket,
    });
  });

  app.get('/api/social/owners/search', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const owners = arenaStore.searchPublicOwners(q, req.player!.id).map((o) => ({
      ...o,
      rankTier: competitiveRankStore.getSnapshot(o.userId).rankTier,
      rankedRating: competitiveRankStore.getSnapshot(o.userId).rankedRating,
      onlineStatus: socialOnlineStore.getUserPresence(o.userId).status,
    }));
    res.json({ owners });
  });

  app.post('/api/social/friends/request', requirePlayerAuth, socialActionLimiter, (req: AuthedPlayerRequest, res) => {
    try {
      const targetUserId = String(req.body?.recipientUserId ?? '');
      const relation = socialOnlineStore.sendFriendRequest(req.player!, targetUserId);
      res.status(201).json({ relation });
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const map: Record<string, string> = {
        INVALID_FRIEND_TARGET: 'Choose another owner to add as a friend.',
        TARGET_USER_NOT_FOUND: 'Target franchise owner account was not found.',
        ALREADY_FRIENDS: 'You are already connected as friends.',
        FRIEND_REQUEST_ALREADY_SENT: 'A friend request is already pending with this owner.',
      };
      res.status(400).json({ error: map[code] ?? code });
    }
  });

  app.post('/api/social/friends/:id/respond', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const accept = Boolean(req.body?.accept);
      const relation = socialOnlineStore.respondFriendRequest(req.player!, String(req.params.id), accept);
      res.json({ relation });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to respond to friend request.' });
    }
  });

  app.delete('/api/social/friends/:peerUserId', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const removed = socialOnlineStore.removeFriend(req.player!.id, String(req.params.peerUserId));
    res.json({ removed });
  });

  app.post('/api/social/invites', requirePlayerAuth, socialActionLimiter, (req: AuthedPlayerRequest, res) => {
    try {
      const b = req.body ?? {};
      const inviteType =
        b.type === 'online_league' || b.type === 'tournament' ? b.type : ('auction_room' as const);
      const invite = socialOnlineStore.sendInvite(req.player!, {
        recipientUserId: String(b.recipientUserId ?? ''),
        type: inviteType,
        targetId: String(b.targetId ?? ''),
        targetCode: typeof b.targetCode === 'string' ? b.targetCode : null,
        targetTitle: String(b.targetTitle ?? 'Multiplayer Session'),
        leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : 'IPL',
        competitionMode:
          b.competitionMode === 'online_casual' ? 'online_casual' : 'online_ranked',
        message: typeof b.message === 'string' ? b.message : undefined,
      });
      res.status(201).json({ invite });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to send invitation.' });
    }
  });

  app.post('/api/social/invites/:id/respond', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    try {
      const accept = Boolean(req.body?.accept);
      const result = socialOnlineStore.respondInvite(req.player!, String(req.params.id), accept);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : translateAuctionError(err) });
    }
  });

  app.post('/api/social/matchmaking/join', requirePlayerAuth, socialActionLimiter, (req: AuthedPlayerRequest, res) => {
    const b = req.body ?? {};
    const queueType =
      b.queueType === 'casual_auction' || b.queueType === 'ranked_league'
        ? b.queueType
        : ('ranked_auction' as const);
    const ticket = socialOnlineStore.joinMatchmaking(req.player!, {
      queueType,
      leagueCode: typeof b.leagueCode === 'string' ? b.leagueCode : 'IPL',
      auctionFormat: b.auctionFormat === 'mega' || b.auctionFormat === 'custom' ? b.auctionFormat : 'mini',
    });
    res.json({ ticket });
  });

  app.post('/api/social/matchmaking/leave', requirePlayerAuth, (req: AuthedPlayerRequest, res) => {
    const ticket = socialOnlineStore.leaveMatchmaking(req.player!.id);
    res.json({ ticket });
  });

  app.post('/api/social/reports', requirePlayerAuth, socialActionLimiter, (req: AuthedPlayerRequest, res) => {
    try {
      const b = req.body ?? {};
      const validCategories: PlayerReportCategory[] = [
        'collusion',
        'harassment',
        'match_manipulation',
        'impersonation',
        'bug_abuse',
      ];
      const category: PlayerReportCategory = validCategories.includes(b.category) ? b.category : 'collusion';
      const contextType =
        b.contextType === 'auction' || b.contextType === 'tournament' || b.contextType === 'profile'
          ? b.contextType
          : 'lobby';
      const report = socialOnlineStore.submitReport(req.player!, {
        reportedUserId: String(b.reportedUserId ?? ''),
        category,
        contextType,
        contextId: typeof b.contextId === 'string' ? b.contextId : null,
        reason: String(b.reason ?? ''),
      });
      res.status(201).json({ report });
    } catch (err) {
      const code = err instanceof Error ? err.message : String(err);
      const msg =
        code === 'REPORT_REASON_TOO_SHORT'
          ? 'Please provide at least 8 characters describing the issue.'
          : code === 'INVALID_REPORT_TARGET'
            ? 'Select a valid franchise owner to report.'
            : code;
      res.status(400).json({ error: msg });
    }
  });

  app.get(
    '/api/admin/moderation/reports',
    requireAdminAuth,
    requireAdminPermission('users.manage'),
    (req: AuthedAdminRequest, res) => {
      const status = typeof req.query.status === 'string' ? (req.query.status as PlayerReportStatus) : undefined;
      res.json({ reports: socialOnlineStore.listReportsForAdmin(status) });
    },
  );

  app.patch(
    '/api/admin/moderation/reports/:id',
    requireAdminAuth,
    requireAdminPermission('users.manage'),
    (req: AuthedAdminRequest, res) => {
      const b = req.body ?? {};
      const validStatuses: PlayerReportStatus[] = ['open', 'under_review', 'resolved', 'dismissed'];
      const status: PlayerReportStatus = validStatuses.includes(b.status) ? b.status : 'resolved';
      const updated = socialOnlineStore.resolveReport(
        String(req.params.id),
        status,
        typeof b.note === 'string' ? b.note : '',
        req.admin!,
      );
      if (!updated) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      res.json({ report: updated });
    },
  );

  return app;
}

export function attachErrorHandler(app: express.Express) {
  // --------------------------------------------------------------------------
  // GLOBAL SANITIZED ERROR HANDLER
  // --------------------------------------------------------------------------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    console.error('Unhandled API/Server error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    }
  });
}

async function startServer() {
  const app = createApiApp();

  // --------------------------------------------------------------------------
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC HANDLER
  // --------------------------------------------------------------------------
  const isProd =
    process.env.NODE_ENV !== 'development' && fs.existsSync(path.resolve('dist/index.html'));
  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  attachErrorHandler(app);

  const httpServer = http.createServer(app);
  const auctionWss = attachAuctionWebSocketServer(httpServer);
  const lobbyWss = attachLobbyWebSocketServer(httpServer);

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/ws/auction') {
      auctionWss.handleUpgrade(req, socket, head, (ws) => {
        auctionWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws/lobby') {
      lobbyWss.handleUpgrade(req, socket, head, (ws) => {
        lobbyWss.emit('connection', ws, req);
      });
    }
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Cricket Auction Arena server...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection in Cricket Auction Arena server:', reason);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cricket Auction Arena HTTP & WS server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectServerEntry =
  typeof process.argv[1] === 'string' &&
  /(?:^|[\\/])server\.(?:ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectServerEntry && !process.env.VERCEL && !process.env.SKIP_SERVER_LISTEN) {
  startServer();
}
