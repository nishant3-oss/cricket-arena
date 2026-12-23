import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.ts';
import type { AdminUser, AuthAdminStatus, UserProfile } from '../types/domain.ts';

interface AuthContextValue {
  player: UserProfile | null;
  playerLoading: boolean;
  admin: AdminUser | null;
  adminLoading: boolean;
  adminSessionNotice: string | null;
  clearAdminSessionNotice: () => void;
  persistenceMode: 'supabase' | 'development';
  publicSettings: Record<string, boolean | number | string>;
  refreshPlayerSession: () => Promise<UserProfile | null>;
  refreshAdminSession: () => Promise<AdminUser | null>;
  loginPlayer: (email: string, password: string) => Promise<UserProfile>;
  registerPlayer: (payload: {
    email: string;
    password: string;
    displayName: string;
    franchiseName?: string;
    franchiseCity?: string;
    preferredRegion?: string;
  }) => Promise<UserProfile>;
  logoutPlayer: () => Promise<void>;
  updatePlayerProfile: (patch: {
    displayName?: string;
    franchiseName?: string | null;
    franchiseCity?: string | null;
    preferredRegion?: string;
    bio?: string;
    notificationsEnabled?: boolean;
    franchiseEmblem?: string;
    franchiseTagline?: string;
    onboardingCompleted?: boolean;
    onboardingStep?: number;
  }) => Promise<UserProfile>;
  getAdminStatus: () => Promise<AuthAdminStatus>;
  claimSuperAdmin: (payload: {
    email: string;
    fullName: string;
    password: string;
  }) => Promise<AdminUser>;
  loginAdmin: (email: string, password: string) => Promise<AdminUser>;
  logoutAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [player, setPlayer] = useState<UserProfile | null>(null);
  const [playerLoading, setPlayerLoading] = useState(true);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminSessionNotice, setAdminSessionNotice] = useState<string | null>(null);
  const [persistenceMode, setPersistenceMode] = useState<'supabase' | 'development'>('development');
  const [publicSettings, setPublicSettings] = useState<Record<string, boolean | number | string>>({});

  const clearAdminSessionNotice = useCallback(() => {
    setAdminSessionNotice(null);
  }, []);

  const refreshPlayerSession = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const [sessionRes, platformRes] = await Promise.all([
        apiRequest<{ authenticated: boolean; user: UserProfile | null; persistenceMode: 'supabase' | 'development' }>(
          '/api/auth/session',
        ),
        apiRequest<{ persistenceMode: 'supabase' | 'development'; publicSettings: Record<string, boolean | number | string> }>(
          '/api/platform/status',
        ),
      ]);
      setPlayer(sessionRes.authenticated ? sessionRes.user : null);
      setPersistenceMode(sessionRes.persistenceMode ?? platformRes.persistenceMode);
      setPublicSettings(platformRes.publicSettings ?? {});
      return sessionRes.authenticated ? sessionRes.user : null;
    } catch {
      setPlayer(null);
      return null;
    } finally {
      setPlayerLoading(false);
    }
  }, []);

  const refreshAdminSession = useCallback(async (): Promise<AdminUser | null> => {
    try {
      const res = await apiRequest<{ authenticated: boolean; admin: AdminUser | null }>(
        '/api/admin/auth/session',
      );
      setAdmin(res.authenticated ? res.admin : null);
      return res.authenticated ? res.admin : null;
    } catch {
      setAdmin(null);
      return null;
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPlayerSession();
    void refreshAdminSession();
  }, [refreshPlayerSession, refreshAdminSession]);

  useEffect(() => {
    const handleAdminUnauthorized = () => {
      setAdmin(null);
      setAdminSessionNotice(
        'Your administrator session expired. Please sign in again to continue.',
      );
    };
    window.addEventListener('caa:admin-unauthorized', handleAdminUnauthorized);
    return () => {
      window.removeEventListener('caa:admin-unauthorized', handleAdminUnauthorized);
    };
  }, []);

  const loginPlayer = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ user: UserProfile; persistenceMode: 'supabase' | 'development' }>(
      '/api/auth/login',
      { method: 'POST', body: { email, password } },
    );
    setPlayer(res.user);
    setPersistenceMode(res.persistenceMode);
    return res.user;
  }, []);

  const registerPlayer = useCallback(
    async (payload: {
      email: string;
      password: string;
      displayName: string;
      franchiseName?: string;
      franchiseCity?: string;
      preferredRegion?: string;
    }) => {
      const res = await apiRequest<{ user: UserProfile; persistenceMode: 'supabase' | 'development' }>(
        '/api/auth/register',
        { method: 'POST', body: payload },
      );
      setPlayer(res.user);
      setPersistenceMode(res.persistenceMode);
      return res.user;
    },
    [],
  );

  const logoutPlayer = useCallback(async () => {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setPlayer(null);
  }, []);

  const updatePlayerProfile = useCallback(
    async (patch: {
      displayName?: string;
      franchiseName?: string | null;
      franchiseCity?: string | null;
      preferredRegion?: string;
      bio?: string;
      notificationsEnabled?: boolean;
      franchiseEmblem?: string;
      franchiseTagline?: string;
      onboardingCompleted?: boolean;
      onboardingStep?: number;
    }) => {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: patch,
      });
      setPlayer(res.user);
      return res.user;
    },
    [],
  );

  const getAdminStatus = useCallback(() => {
    return apiRequest<AuthAdminStatus>('/api/admin/auth/status');
  }, []);

  const claimSuperAdmin = useCallback(
    async (payload: { email: string; fullName: string; password: string }) => {
      const res = await apiRequest<{ admin: AdminUser }>('/api/admin/auth/claim-super-admin', {
        method: 'POST',
        body: payload,
      });
      setAdmin(res.admin);
      setAdminSessionNotice(null);
      return res.admin;
    },
    [],
  );

  const loginAdmin = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ admin: AdminUser }>('/api/admin/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setAdmin(res.admin);
    setAdminSessionNotice(null);
    return res.admin;
  }, []);

  const logoutAdmin = useCallback(async () => {
    await apiRequest<{ ok: boolean }>('/api/admin/auth/logout', { method: 'POST' });
    setAdmin(null);
    setAdminSessionNotice(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        player,
        playerLoading,
        admin,
        adminLoading,
        adminSessionNotice,
        clearAdminSessionNotice,
        persistenceMode,
        publicSettings,
        refreshPlayerSession,
        refreshAdminSession,
        loginPlayer,
        registerPlayer,
        logoutPlayer,
        updatePlayerProfile,
        getAdminStatus,
        claimSuperAdmin,
        loginAdmin,
        logoutAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
