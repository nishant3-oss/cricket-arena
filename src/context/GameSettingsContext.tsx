import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BookmarkCheck,
  Home,
  Pause,
  Play,
  Radio,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from './AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { auctionSound } from '../lib/auctionAudio.ts';
import type { GamePauseStateRecord, GameSettingsRecord } from '../types/domain.ts';

interface ActiveModeMeta {
  mode: GamePauseStateRecord['mode'];
  entityId: string;
  title: string;
  route: string;
  isMultiplayer?: boolean;
  snapshot?: Record<string, unknown>;
}

interface GameSettingsContextValue {
  settings: GameSettingsRecord | null;
  loading: boolean;
  updateSettings: (patch: Partial<GameSettingsRecord>) => Promise<GameSettingsRecord | null>;
  pauseStates: GamePauseStateRecord[];
  pauseOpen: boolean;
  setPauseOpen: (open: boolean) => void;
  savePauseState: (payload: {
    mode: GamePauseStateRecord['mode'];
    entityId: string;
    title: string;
    route: string;
    snapshot?: Record<string, unknown>;
  }) => Promise<void>;
  clearPauseState: (mode: GamePauseStateRecord['mode'], entityId: string) => Promise<void>;
  reloadPauseStates: () => Promise<void>;
  activeModeMeta: ActiveModeMeta | null;
  setActiveModeMeta: (meta: ActiveModeMeta | null) => void;
}

const GameSettingsContext = createContext<GameSettingsContextValue | null>(null);

const DEFAULT_FALLBACK: Omit<GameSettingsRecord, 'userId' | 'updatedAt'> = {
  musicVolume: 40,
  sfxVolume: 75,
  soundMuted: false,
  commentaryEnabled: true,
  animationLevel: 'full',
  reducedMotion: false,
  interfaceScale: 'standard',
  highContrastHud: false,
  language: 'en',
  notifyAuctionAlerts: true,
  notifyMatchResults: true,
  notifyMedicalReports: true,
  notifyContractExpiry: true,
};

function applyDocumentPreferences(settings: Omit<GameSettingsRecord, 'userId' | 'updatedAt'> | null, activeInGame: boolean) {
  if (typeof document === 'undefined') return;
  const s = settings || DEFAULT_FALLBACK;
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  document.documentElement.dataset.reducedMotion = String(
    Boolean(s.reducedMotion || s.animationLevel === 'minimal'),
  );
  document.documentElement.dataset.highContrast = String(Boolean(s.highContrastHud));
  document.documentElement.dataset.animationLevel = s.animationLevel;
  document.documentElement.dataset.uiScale =
    isMobileViewport && s.interfaceScale === 'standard' ? 'compact' : s.interfaceScale;
  document.documentElement.lang = s.language === 'hi-LATN' ? 'en-IN' : s.language;

  if (activeInGame) {
    let px: string;
    if (isMobileViewport) {
      px =
        s.interfaceScale === 'compact'
          ? '13.5px'
          : s.interfaceScale === 'comfortable'
            ? '15px'
            : '14px';
    } else {
      px =
        s.interfaceScale === 'compact'
          ? '14.5px'
          : s.interfaceScale === 'comfortable'
            ? '17px'
            : '16px';
    }
    document.documentElement.style.fontSize = px;
  } else {
    document.documentElement.style.fontSize = '';
  }

  auctionSound.applySettings({
    musicVolume: s.musicVolume,
    sfxVolume: s.sfxVolume,
    soundMuted: s.soundMuted,
    commentaryEnabled: s.commentaryEnabled,
  });
}

export function GameSettingsProvider({ children }: { children: React.ReactNode }) {
  const { player } = useAuth();
  const { pathname, navigate } = useRouter();
  const [settings, setSettings] = useState<GameSettingsRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [pauseStates, setPauseStates] = useState<GamePauseStateRecord[]>([]);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [activeModeMeta, setActiveModeMeta] = useState<ActiveModeMeta | null>(null);
  const [savingPause, setSavingPause] = useState(false);

  const isPlayerRoute =
    Boolean(player) &&
    pathname !== '/' &&
    !pathname.startsWith('/admin') &&
    !pathname.startsWith('/login') &&
    !pathname.startsWith('/register') &&
    !pathname.startsWith('/reset-password');

  const reloadAll = useCallback(async () => {
    if (!player) return;
    setLoading(true);
    try {
      const [settingsRes, pauseRes] = await Promise.all([
        apiRequest<{ settings: GameSettingsRecord }>('/api/settings/game'),
        apiRequest<{ pauseStates: GamePauseStateRecord[] }>('/api/game/pause'),
      ]);
      setSettings(settingsRes.settings);
      setPauseStates(pauseRes.pauseStates);
    } catch {
      // keep fallback preferences silently
    } finally {
      setLoading(false);
    }
  }, [player]);

  const reloadPauseStates = useCallback(async () => {
    if (!player) return;
    try {
      const res = await apiRequest<{ pauseStates: GamePauseStateRecord[] }>('/api/game/pause');
      setPauseStates(res.pauseStates);
    } catch {
      // ignore
    }
  }, [player]);

  useEffect(() => {
    if (player) {
      void reloadAll();
    } else {
      setSettings(null);
      setPauseStates([]);
      setPauseOpen(false);
      auctionSound.stopAmbient();
    }
  }, [player, reloadAll]);

  useEffect(() => {
    applyDocumentPreferences(settings, isPlayerRoute);
    const onResize = () => applyDocumentPreferences(settings, isPlayerRoute);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [settings, isPlayerRoute]);

  useEffect(() => {
    if (!isPlayerRoute) return;
    const onFirstGesture = () => {
      auctionSound.startAmbientOnGesture();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, [isPlayerRoute]);

  useEffect(() => {
    if (!isPlayerRoute) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // Don't hijack Escape when another modal dialog outside pause is open unless pause is already open
      setPauseOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlayerRoute]);

  const updateSettings = useCallback(
    async (patch: Partial<GameSettingsRecord>): Promise<GameSettingsRecord | null> => {
      try {
        const res = await apiRequest<{ settings: GameSettingsRecord }>('/api/settings/game', {
          method: 'PUT',
          body: patch,
        });
        setSettings(res.settings);
        return res.settings;
      } catch {
        return null;
      }
    },
    [],
  );

  const savePauseState = useCallback(
    async (payload: {
      mode: GamePauseStateRecord['mode'];
      entityId: string;
      title: string;
      route: string;
      snapshot?: Record<string, unknown>;
    }) => {
      const res = await apiRequest<{ pauseState: GamePauseStateRecord }>('/api/game/pause', {
        method: 'POST',
        body: payload,
      });
      setPauseStates((prev) => [
        res.pauseState,
        ...prev.filter((p) => !(p.mode === payload.mode && p.entityId === payload.entityId)),
      ]);
    },
    [],
  );

  const clearPauseState = useCallback(
    async (mode: GamePauseStateRecord['mode'], entityId: string) => {
      try {
        await apiRequest(`/api/game/pause/${mode}/${encodeURIComponent(entityId)}`, {
          method: 'DELETE',
        });
        setPauseStates((prev) =>
          prev.filter((p) => !(p.mode === mode && p.entityId === entityId)),
        );
      } catch {
        // ignore
      }
    },
    [],
  );

  const inferModeFromPath = (): ActiveModeMeta | null => {
    if (activeModeMeta) return activeModeMeta;
    if (pathname.startsWith('/matches/')) {
      const id = pathname.slice('/matches/'.length);
      return { mode: 'match', entityId: id, title: 'Live Match Center', route: pathname };
    }
    if (pathname.startsWith('/tournaments/')) {
      const id = pathname.slice('/tournaments/'.length);
      return { mode: 'tournament', entityId: id, title: 'Active Tournament', route: pathname };
    }
    if (
      pathname.startsWith('/auctions/') &&
      pathname !== '/auctions/solo' &&
      pathname !== '/auctions/multiplayer'
    ) {
      const id = pathname.slice('/auctions/'.length);
      return { mode: 'auction', entityId: id, title: 'Auction Room Session', route: pathname };
    }
    if (pathname === '/career') {
      return { mode: 'career', entityId: 'active-career', title: 'Career Mode Season', route: '/career' };
    }
    return null;
  };

  const currentMode = inferModeFromPath();
  const isMuted = settings?.soundMuted ?? false;

  const handleSaveAndReturnHome = async () => {
    if (currentMode && !currentMode.isMultiplayer) {
      setSavingPause(true);
      try {
        await savePauseState({
          mode: currentMode.mode,
          entityId: currentMode.entityId,
          title: currentMode.title,
          route: currentMode.route,
          snapshot: {
            ...(currentMode.snapshot || {}),
            savedFromPath: pathname,
          },
        });
      } finally {
        setSavingPause(false);
      }
    }
    setPauseOpen(false);
    navigate('/home');
  };

  return (
    <GameSettingsContext.Provider
      value={{
        settings,
        loading,
        updateSettings,
        pauseStates,
        pauseOpen,
        setPauseOpen,
        savePauseState,
        clearPauseState,
        reloadPauseStates,
        activeModeMeta,
        setActiveModeMeta,
      }}
    >
      {children}

      {pauseOpen && isPlayerRoute && (
        <div
          className="fixed inset-0 z-[100] bg-[#040B17]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Game Pause Menu"
        >
          <div className="w-full max-w-lg bg-[#0B1B33] text-white border border-[#2A4570] rounded-xl overflow-hidden shadow-2xl">
            <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-[#081529] border-b border-[#1F3352] flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Pause className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="font-editorial text-base sm:text-lg font-bold text-white leading-tight truncate">
                    Game Menu &amp; Pause HUD
                  </h2>
                  <p className="text-[10px] sm:text-[11px] font-display-sans text-slate-400 uppercase tracking-wider truncate">
                    {currentMode ? currentMode.title : 'Clubhouse Quick Controls'} · Press Esc to resume
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPauseOpen(false)}
                aria-label="Resume game"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
              {currentMode?.isMultiplayer && (
                <div className="bg-[#0E2240] border border-[#F59E0B]/50 rounded-lg p-2.5 sm:p-3 flex items-start gap-2.5 text-xs">
                  <Radio className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-slate-200 leading-relaxed">
                    Multiplayer rooms stay synchronized on the authoritative server clock so rival owners remain in sync. You can adjust audio or leave cleanly anytime.
                  </p>
                </div>
              )}

              {/* Quick Audio Strip */}
              <div className="bg-[#081529] border border-[#1F3352] rounded-lg p-3 sm:p-3.5 space-y-2.5 sm:space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Audio &amp; Commentary
                  </span>
                  <button
                    type="button"
                    onClick={() => void updateSettings({ soundMuted: !isMuted })}
                    className={`inline-flex items-center gap-1.5 px-3 min-h-[34px] text-xs font-display-sans font-bold uppercase tracking-wider border rounded-md cursor-pointer ${
                      isMuted
                        ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-red-200'
                        : 'bg-[#16A34A]/15 border-[#16A34A]/60 text-emerald-200'
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Muted</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Audio On</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-300 font-display-sans text-[11px]">
                      <span>SFX Volume</span>
                      <span className="tabular-nums text-[#D4AF37]">
                        {settings?.sfxVolume ?? 75}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings?.sfxVolume ?? 75}
                      onChange={(e) =>
                        void updateSettings({ sfxVolume: Number(e.target.value) })
                      }
                      className="w-full accent-[#D4AF37]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-300 font-display-sans text-[11px]">
                      <span>Ambient Music</span>
                      <span className="tabular-nums text-[#D4AF37]">
                        {settings?.musicVolume ?? 40}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={settings?.musicVolume ?? 40}
                      onChange={(e) =>
                        void updateSettings({ musicVolume: Number(e.target.value) })
                      }
                      className="w-full accent-[#D4AF37]"
                    />
                  </label>
                </div>
              </div>

              {/* Saved Single-Player Sessions */}
              {pauseStates.length > 0 && (
                <div className="bg-[#081529] border border-[#1F3352] rounded-lg p-2.5 sm:p-3">
                  <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 mb-2">
                    Saved Paused Sessions ({pauseStates.length})
                  </p>
                  <div className="space-y-1.5 max-h-28 sm:max-h-32 overflow-y-auto hud-scroll">
                    {pauseStates.map((ps) => (
                      <div
                        key={ps.id}
                        className="flex items-center justify-between gap-2 bg-[#0E2240] border border-[#1F3352] rounded-md px-2.5 py-1.5 sm:py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-display-sans font-semibold text-white truncate">
                            {ps.title}
                          </p>
                          <p className="text-[10px] text-slate-400 uppercase font-display-sans">
                            {ps.mode} · Saved {new Date(ps.pausedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPauseOpen(false);
                              navigate(ps.route);
                            }}
                            className="px-2.5 py-1.5 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[11px] uppercase rounded-sm cursor-pointer whitespace-nowrap"
                          >
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => void clearPauseState(ps.mode, ps.entityId)}
                            aria-label="Discard saved session"
                            className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setPauseOpen(false)}
                  className="inline-flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#E0BE52] text-[#0B1B33] font-display-sans font-bold text-xs uppercase tracking-wider min-h-[40px] sm:min-h-[44px] px-4 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resume</span>
                </button>

                <button
                  type="button"
                  disabled={savingPause}
                  onClick={handleSaveAndReturnHome}
                  className="inline-flex items-center justify-center gap-2 bg-[#1E40AF] hover:bg-[#1D4ED8] text-white font-display-sans font-semibold text-xs uppercase tracking-wider min-h-[40px] sm:min-h-[44px] px-3 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {currentMode && !currentMode.isMultiplayer ? (
                    <>
                      <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{savingPause ? 'Saving...' : 'Save & Hub'}</span>
                    </>
                  ) : (
                    <>
                      <Home className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Main Menu</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPauseOpen(false);
                    navigate('/settings');
                  }}
                  className="inline-flex items-center justify-center gap-2 bg-[#0E2240] hover:bg-[#16315B] border border-[#2A4570] text-slate-200 font-display-sans font-semibold text-xs uppercase tracking-wider min-h-[40px] sm:min-h-[44px] px-3 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </GameSettingsContext.Provider>
  );
}

export function useGameSettings(): GameSettingsContextValue {
  const ctx = useContext(GameSettingsContext);
  if (!ctx) {
    throw new Error('useGameSettings must be used inside GameSettingsProvider');
  }
  return ctx;
}
