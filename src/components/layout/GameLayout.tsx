import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  BarChart2,
  Bell,
  Building2,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Compass,
  FileSignature,
  Gavel,
  Globe2,
  Home,
  LogOut,
  Menu,
  Pause,
  Play,
  Radio,
  RotateCw,
  Search,
  Settings,
  Sliders,
  Swords,
  Trophy,
  UserCircle2,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { Link, useRouter } from '../../lib/router.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useGameSettings } from '../../context/GameSettingsContext.tsx';
import { useOnlineStatus } from '../../context/OnlineStatusContext.tsx';
import { apiRequest } from '../../lib/api.ts';
import { BrandWordmark } from '../ui/BrandMark.tsx';
import { LoadingStateBlock } from '../ui/EditorialPrimitives.tsx';
import { renderFranchiseEmblemIcon } from '../game/OnboardingWizard.tsx';
import { SocialMatchmakingDrawer, type SocialDrawerTab } from '../lobby/SocialMatchmakingDrawer.tsx';
import type { GameHubDashboardData, GameNotificationRecord } from '../../types/domain.ts';

const TOP_BAR_NAV = [
  { to: '/home', label: 'Home', matchPrefixes: ['/home'] },
  { to: '/leagues', label: 'Leagues', matchPrefixes: ['/leagues'] },
  { to: '/records', label: 'Records', matchPrefixes: ['/records'] },
  { to: '/achievements', label: 'Achievements', matchPrefixes: ['/achievements'] },
  { to: '/profile', label: 'Profile', matchPrefixes: ['/profile'] },
  { to: '/settings', label: 'Settings', matchPrefixes: ['/settings'] },
];

const MORE_CONSOLE_NAV = [
  { to: '/career', label: 'Career Mode', icon: Award, group: 'Modes' },
  { to: '/auctions', label: 'Auction Arena', icon: Gavel, group: 'Modes' },
  { to: '/tournaments', label: 'Tournament Mode', icon: Trophy, group: 'Modes' },
  { to: '/auctions/multiplayer', label: 'Multiplayer Lobby', icon: Radio, group: 'Modes' },
  { to: '/challenges', label: 'Challenge Mode', icon: Swords, group: 'Modes' },
  { to: '/play', label: 'Quick Play Hub', icon: Play, group: 'Modes' },
  { to: '/franchise', label: 'Franchise HQ', icon: Building2, group: 'Clubhouse' },
  { to: '/franchise/squad', label: 'Squad Roster', icon: Users, group: 'Clubhouse' },
  { to: '/franchise/playing-xi', label: 'Playing XI Builder', icon: ClipboardList, group: 'Clubhouse' },
  { to: '/franchise/training', label: 'Training & Medical', icon: Activity, group: 'Clubhouse' },
  { to: '/franchise/contracts', label: 'Player Contracts', icon: FileSignature, group: 'Clubhouse' },
  { to: '/franchise/facilities', label: 'Club Facilities', icon: Warehouse, group: 'Clubhouse' },
  { to: '/franchise/strategy', label: 'Strategy & Chemistry', icon: Sliders, group: 'Clubhouse' },
  { to: '/players', label: 'Scouting & Players', icon: Search, group: 'Scouting' },
];

const MOBILE_BOTTOM_TABS = [
  { to: '/home', label: 'Home', icon: Home, matchPrefixes: ['/home'] },
  { to: '/play', label: 'Play', icon: Play, matchPrefixes: ['/play'] },
  { to: '/auctions', label: 'Auction', icon: Gavel, matchPrefixes: ['/auctions', '/game-modes'] },
  { to: '/franchise', label: 'Franchise', icon: Building2, matchPrefixes: ['/franchise', '/squad'] },
];

const MOBILE_DRAWER_SECTIONS = [
  {
    heading: 'Game Modes & Legacy',
    items: [
      { to: '/tournaments', label: 'Tournaments', icon: Trophy },
      { to: '/challenges', label: 'Challenges', icon: Swords },
      { to: '/career', label: 'Career Mode', icon: Award },
      { to: '/auctions/multiplayer', label: 'Multiplayer Rooms', icon: Radio },
      { to: '/records', label: 'Analytics & Records', icon: BarChart2 },
    ],
  },
  {
    heading: 'Clubhouse & Scouting',
    items: [
      { to: '/players', label: 'Scouting & Players', icon: Search },
      { to: '/franchise/squad', label: 'Squad Roster', icon: Users },
      { to: '/franchise/playing-xi', label: 'Playing XI Builder', icon: ClipboardList },
      { to: '/franchise/training', label: 'Training & Medical', icon: Activity },
      { to: '/franchise/contracts', label: 'Player Contracts', icon: FileSignature },
      { to: '/franchise/facilities', label: 'Club Facilities', icon: Warehouse },
      { to: '/franchise/strategy', label: 'Strategy & Chemistry', icon: Sliders },
      { to: '/leagues', label: 'Global Leagues', icon: Globe2 },
    ],
  },
  {
    heading: 'Account',
    items: [
      { to: '/profile', label: 'Owner Profile', icon: UserCircle2 },
      { to: '/achievements', label: 'Achievements', icon: Award },
      { to: '/settings', label: 'Game Settings', icon: Settings },
    ],
  },
];

function isNavActive(pathname: string, to: string, prefixes?: string[]): boolean {
  if (to === '/auctions/multiplayer') return pathname === '/auctions/multiplayer';
  if (to === '/auctions') {
    return (
      pathname === '/auctions' ||
      pathname === '/game-modes' ||
      pathname === '/auctions/solo' ||
      (pathname.startsWith('/auctions/') && pathname !== '/auctions/multiplayer')
    );
  }
  if (to === '/challenges') {
    return pathname === '/challenges' || pathname === '/game-modes/challenges';
  }
  if (prefixes) {
    return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
  return pathname === to;
}

export function LandscapeRecommendedBanner({
  storageKey,
  message = 'Landscape view is recommended for the full tactical board, live tickers, and side-by-side controls.',
}: {
  storageKey: string;
  message?: string;
}) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(`landscape_banner_${storageKey}`) === '1';
    } catch {
      return false;
    }
  });
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(w < 900 && h > w);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (dismissed || !isPortraitMobile) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(`landscape_banner_${storageKey}`, '1');
    } catch {
      // ignore storage failure
    }
  };

  return (
    <div
      role="status"
      className="bg-[#0E2240] text-white border-b border-[#D4AF37]/45 px-3 py-1.5 flex items-center justify-between gap-2.5 text-xs shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        <RotateCw className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
        <p className="text-[11px] text-slate-200 leading-snug truncate">{message}</p>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss orientation tip"
        className="min-h-[30px] min-w-[30px] flex items-center justify-center text-slate-300 hover:text-white shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function GameLayout({
  title,
  subtitle,
  hidePageHeader = false,
  headerActions,
  viewportLocked = true,
  darkBackdrop = false,
  children,
}: {
  title: string;
  subtitle?: string;
  hidePageHeader?: boolean;
  headerActions?: React.ReactNode;
  viewportLocked?: boolean;
  darkBackdrop?: boolean;
  children: React.ReactNode;
}) {
  const { player, playerLoading, logoutPlayer, persistenceMode, publicSettings } = useAuth();
  const { setPauseOpen, pauseStates } = useGameSettings();
  const {
    isBrowserOnline,
    wsConnected,
    socialOverview,
    matchedNotification,
    clearMatchedNotification,
  } = useOnlineStatus();
  const { pathname, navigate } = useRouter();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [socialDrawerOpen, setSocialDrawerOpen] = useState(false);
  const [socialDrawerTab, setSocialDrawerTab] = useState<SocialDrawerTab>('friends');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<GameNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.body.classList.add('game-viewport-lock');
    return () => {
      document.body.classList.remove('game-viewport-lock');
    };
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const hub = await apiRequest<GameHubDashboardData>('/api/game/hub');
      setNotifications(hub.notifications);
      setUnreadCount(hub.unreadNotificationsCount);
    } catch {
      // ignore background notification fetch errors
    }
  }, []);

  useEffect(() => {
    if (!playerLoading && !player) {
      navigate('/login', { replace: true });
    } else if (player) {
      void loadNotifications();
    }
  }, [playerLoading, player, navigate, loadNotifications]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (playerLoading) {
    return (
      <div className="h-dvh w-screen overflow-hidden bg-[#0B1B33] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingStateBlock dark label="Entering Franchise Headquarters..." />
        </div>
      </div>
    );
  }

  if (!player) {
    return null;
  }

  const maintenanceMode = Boolean(publicSettings['platform.maintenance_mode']);
  const xpGoal = player.careerLevel * 500;
  const xpPct = Math.min(100, Math.round((player.careerXp / Math.max(1, xpGoal)) * 100));
  const compRank = player.competitiveProfile;
  const pendingSocialAlerts =
    socialOverview.summary.pendingFriendRequestsCount + socialOverview.summary.pendingInvitesCount;
  const moreRouteActive = MORE_CONSOLE_NAV.some((item) => isNavActive(pathname, item.to));
  const mobileMoreRouteActive = MOBILE_DRAWER_SECTIONS.some((sec) =>
    sec.items.some((item) => isNavActive(pathname, item.to)),
  );

  const handleLogout = async () => {
    await logoutPlayer();
    navigate('/', { replace: true });
  };

  const handleMarkRead = async (id: string, route: string | null) => {
    try {
      await apiRequest(`/api/game/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
    if (route) {
      setNotifOpen(false);
      navigate(route);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/game/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleDesktopNavKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const links = Array.from(desktopNavRef.current?.querySelectorAll<HTMLElement>('a') ?? []);
    if (links.length === 0) return;
    const activeIndex = links.indexOf(document.activeElement as HTMLElement);
    if (activeIndex < 0) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (activeIndex + delta + links.length) % links.length;
    links[nextIdx]?.focus();
  };

  return (
    <div
      className={`h-dvh w-screen overflow-hidden flex flex-col ${
        darkBackdrop ? 'bg-[#081529] text-white' : 'bg-[#F8F6F0] text-[#1A2333]'
      }`}
    >
      {/* Top Game Console Bar (40px short landscape / 44px mobile / 52px desktop) */}
      <header className="shrink-0 z-40 bg-[#081529]/95 backdrop-blur-md text-white border-b border-[#1F3352] h-11 [@media(max-height:500px)]:h-10 lg:h-[52px]">
        <div className="h-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 lg:gap-4">
          {/* Left: Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <Link to="/home" className="whitespace-nowrap shrink-0">
              <BrandWordmark dark compact />
            </Link>
          </div>

          {/* Center: Sports Video-Game Navigation Rail (Desktop) */}
          <nav
            ref={desktopNavRef}
            onKeyDown={handleDesktopNavKeyDown}
            aria-label="Primary game navigation"
            className="hidden lg:flex items-center gap-0.5 xl:gap-1 min-w-0"
          >
            {TOP_BAR_NAV.map((item) => {
              const active = isNavActive(pathname, item.to, item.matchPrefixes);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex items-center px-2.5 xl:px-3 py-1.5 text-[11px] xl:text-xs font-display-sans font-bold uppercase tracking-[0.08em] whitespace-nowrap shrink-0 transition-colors border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                    active
                      ? 'border-[#D4AF37] text-[#D4AF37] bg-[#0E2240]/85'
                      : 'border-transparent text-slate-300 hover:text-white hover:bg-[#13294B]/60'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}

            {/* Clubhouse Secondary Links */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-expanded={moreMenuOpen}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] xl:text-xs font-display-sans font-bold uppercase tracking-[0.08em] whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                  moreMenuOpen || moreRouteActive
                    ? 'border-[#D4AF37] text-[#D4AF37] bg-[#0E2240]/85'
                    : 'border-transparent text-slate-300 hover:text-white hover:bg-[#13294B]/60'
                }`}
              >
                <span>Modes</span>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 xl:left-0 mt-1.5 w-64 bg-[#0B1B33] border border-[#243B61] rounded-xl shadow-2xl z-50 p-2 overflow-hidden">
                  <div className="px-2.5 py-1.5 border-b border-[#1F3352] mb-1.5 flex items-center justify-between text-[10px] font-display-sans uppercase tracking-wider text-slate-400">
                    <span className="truncate">{player.franchiseName || 'Starter Franchise'}</span>
                    <span className="text-[#D4AF37] shrink-0">Lv. {player.careerLevel}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-0.5 max-h-[65dvh] overflow-y-auto hud-scroll">
                    {MORE_CONSOLE_NAV.map((item) => {
                      const active = isNavActive(pathname, item.to);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMoreMenuOpen(false)}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 text-xs font-display-sans transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#1E40AF] text-white font-semibold'
                              : 'text-slate-200 hover:bg-[#13294B] hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          <span className="text-[10px] text-slate-400">{item.group}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Right: Compact Owner Level + Competitive Rank + Online Social + Pause + Notifications */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div className="hidden md:flex items-center gap-2 bg-[#0E2240] border border-[#1F3352] px-2.5 py-1 text-[11px] font-display-sans tabular-nums">
              <span className="text-[#D4AF37] font-bold">Lv.{player.careerLevel}</span>
              <span className="hidden xl:block w-8 h-1.5 bg-[#081529] overflow-hidden">
                <span className="block h-full bg-[#D4AF37]" style={{ width: `${Math.max(8, xpPct)}%` }} />
              </span>
              {compRank && (
                <>
                  <span className="text-slate-500" aria-hidden="true">|</span>
                  <span className="text-emerald-300 font-bold" title="Competitive Rank Tier & MMR">
                    {compRank.rankTier} {compRank.rankedRating}
                  </span>
                </>
              )}
              <span className="hidden xl:inline text-slate-500" aria-hidden="true">|</span>
              <span className="hidden xl:inline text-slate-300">
                {isBrowserOnline ? (wsConnected ? `${socialOverview.summary.onlineOwnersCount} Online` : 'Online') : 'Offline'}
              </span>
            </div>

            <span className="lg:hidden text-[11px] font-display-sans text-slate-300 max-w-[100px] truncate tabular-nums">
              {compRank ? `${compRank.rankTier} ${compRank.rankedRating}` : `${player.franchiseName || 'Club'} · L${player.careerLevel}`}
            </span>

            {/* Online Social & Matchmaking Queue Drawer Trigger */}
            <button
              type="button"
              onClick={() => {
                setSocialDrawerTab('friends');
                setSocialDrawerOpen(true);
              }}
              aria-label="Open Friends, Invites and Matchmaking"
              className="relative inline-flex items-center gap-1 min-h-[38px] min-w-[38px] lg:min-h-[34px] lg:px-2.5 justify-center border border-[#243B61] bg-[#0E2240] hover:border-[#D4AF37] text-slate-200 hover:text-[#D4AF37] transition-colors cursor-pointer text-[11px] font-display-sans font-bold uppercase tracking-wider whitespace-nowrap shrink-0 rounded-md"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Social</span>
              {pendingSocialAlerts > 0 && (
                <span className="min-w-[14px] h-3.5 px-1 bg-[#D4AF37] text-[#0B1B33] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {pendingSocialAlerts}
                </span>
              )}
            </button>

            {/* Pause / Game Menu Trigger */}
            <button
              type="button"
              onClick={() => setPauseOpen(true)}
              aria-label="Pause or open game menu"
              className="relative inline-flex items-center gap-1 min-h-[38px] min-w-[38px] lg:min-h-[34px] lg:px-2.5 justify-center border border-[#243B61] bg-[#0E2240] hover:border-[#D4AF37] text-slate-200 hover:text-[#D4AF37] transition-colors cursor-pointer text-[11px] font-display-sans font-bold uppercase tracking-wider whitespace-nowrap shrink-0 rounded-md"
            >
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Pause</span>
              {pauseStates.length > 0 && (
                <span className="min-w-[14px] h-3.5 px-1 bg-[#D4AF37] text-[#0B1B33] text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {pauseStates.length}
                </span>
              )}
            </button>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen) void loadNotifications();
                }}
                aria-label="Franchise notifications"
                className="relative min-h-[38px] min-w-[38px] lg:min-h-[34px] lg:min-w-[34px] flex items-center justify-center text-slate-200 hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[15px] h-3.5 px-1 bg-[#D4AF37] text-[#0B1B33] text-[10px] font-display-sans font-bold flex items-center justify-center tabular-nums rounded-sm">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-[calc(100vw-1.5rem)] max-w-sm sm:w-96 bg-[#0B1B33] text-white border border-[#243B61] rounded-xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-[#1F3352] flex items-center justify-between">
                    <span className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      HQ Dispatches ({unreadCount} Unread)
                    </span>
                    <div className="flex items-center gap-3">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mark all</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto hud-scroll divide-y divide-[#1F3352]">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400">No HQ dispatches yet.</p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleMarkRead(n.id, n.actionRoute)}
                          className={`w-full text-left p-2.5 sm:p-3 hover:bg-[#13294B] transition-colors cursor-pointer ${
                            n.isRead ? 'opacity-70' : 'bg-[#0E2240]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display-sans font-semibold text-xs text-white truncate">
                              {n.title}
                            </p>
                            {!n.isRead && (
                              <span className="text-[10px] font-display-sans font-bold uppercase text-[#D4AF37] shrink-0">
                                New
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Compact Menu button shown only on short landscape phones where bottom bar auto-hides */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((v) => !v)}
              aria-label="Open full navigation menu"
              className="hidden [@media(max-height:500px)]:flex lg:!hidden min-h-[38px] min-w-[38px] items-center justify-center border border-[#243B61] bg-[#0E2240] text-slate-200 hover:text-[#D4AF37] cursor-pointer rounded-md"
            >
              {mobileDrawerOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <Link
              to="/profile"
              aria-label="Owner profile"
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center text-[#D4AF37]"
            >
              <span className="w-7 h-7 bg-[#1E40AF] border border-[#D4AF37]/70 flex items-center justify-center rounded-sm">
                {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-3.5 h-3.5')}
              </span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign Out"
              className="hidden lg:inline-flex items-center gap-1.5 text-xs font-display-sans font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer px-2 py-1.5 border border-transparent hover:border-[#243B61]"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {!isBrowserOnline && (
        <div className="shrink-0 bg-[#7F1D1D] text-white border-b border-rose-400/50 px-3 sm:px-6 py-1.5 flex items-center justify-between gap-3 text-xs">
          <span className="font-display-sans font-semibold truncate">
            Offline Mode: Ranked matches, Official Leagues, Career progression, and Online Multiplayer are locked until reconnected.
          </span>
          <button
            type="button"
            onClick={() => navigate('/play?offline=1')}
            className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[11px] px-2.5 py-1 rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            Offline Practice
          </button>
        </div>
      )}

      {matchedNotification?.status === 'matched' && matchedNotification.matchedRoomId && (
        <div className="shrink-0 bg-[#1E40AF] text-white border-b border-[#D4AF37] px-3 sm:px-6 py-1.5 flex items-center justify-between gap-3 text-xs">
          <span className="font-display-sans font-semibold truncate">
            Ranked Matchmaking Ready: {matchedNotification.leagueCode} Room {matchedNotification.matchedRoomCode}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const rid = matchedNotification.matchedRoomId!;
                clearMatchedNotification();
                navigate(`/auctions/${rid}`);
              }}
              className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[11px] px-3 py-1 rounded-sm cursor-pointer"
            >
              Enter Room
            </button>
            <button
              type="button"
              onClick={clearMatchedNotification}
              className="text-slate-200 hover:text-white text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {maintenanceMode && (
        <div className="shrink-0 bg-amber-50 border-b border-[#F59E0B]/40 px-4 py-1 text-center text-[11px] font-display-sans font-semibold text-amber-950">
          Platform Maintenance Notice: Administrators have enabled maintenance lock while applying live updates.
        </div>
      )}

      {/* Mobile "More" Full Clubhouse Drawer */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 top-11 [@media(max-height:500px)]:top-10 bottom-[52px] [@media(max-height:500px)]:bottom-0 z-50 bg-black/75 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Full Game Navigation Drawer"
        >
          <button
            type="button"
            aria-label="Close navigation drawer"
            className="flex-1"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <nav className="w-80 max-w-[85vw] bg-[#0B1B33] text-white h-full border-l border-[#1F3352] p-3.5 flex flex-col justify-between overflow-y-auto hud-scroll">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2.5 pb-2.5 border-b border-[#1F3352]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 bg-[#1E40AF] border border-[#D4AF37]/60 flex items-center justify-center text-[#D4AF37] shrink-0">
                    {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-4 h-4')}
                  </div>
                  <div className="min-w-0">
                    <p className="font-display-sans font-bold text-xs text-white truncate">
                      {player.franchiseName || 'Unchartered Franchise'}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {player.franchiseCity || 'Global Circuit'} · {persistenceMode === 'supabase' ? 'Cloud' : 'Local'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close menu"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {MOBILE_DRAWER_SECTIONS.map((sec) => (
                <div key={sec.heading}>
                  <p className="px-2 mb-1 font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                    {sec.heading}
                  </p>
                  <div className="space-y-0.5">
                    {sec.items.map((item) => {
                      const active = isNavActive(pathname, item.to);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileDrawerOpen(false)}
                          className={`flex items-center gap-2.5 px-3 min-h-[38px] text-xs font-display-sans font-medium transition-colors whitespace-nowrap rounded-md ${
                            active
                              ? 'bg-[#D4AF37] text-[#0B1B33] font-bold'
                              : 'text-slate-200 hover:bg-[#13294B] hover:text-white'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${active ? 'text-[#0B1B33]' : 'text-[#D4AF37]'}`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 w-full flex items-center justify-center gap-2 border border-[#243B61] min-h-[40px] text-xs font-display-sans font-semibold text-slate-200 hover:text-white hover:bg-[#13294B] cursor-pointer rounded-md"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </nav>
        </div>
      )}

      {/* Main Game Viewport — Strictly Non-Scrolling Across All Routes & Devices */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden pb-[52px] [@media(max-height:500px)]:pb-0 lg:pb-0">
        {viewportLocked || hidePageHeader ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {children}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 py-2 sm:py-4">
            <div className="shrink-0 mb-2 sm:mb-3.5 flex items-center justify-between gap-2.5 border-b border-[#E2DDD3] pb-1.5 sm:pb-2.5">
              <div className="min-w-0">
                <h1 className="font-editorial text-base sm:text-2xl font-bold text-[#0B1B33] tracking-tight truncate">
                  {title}
                </h1>
                {subtitle && <p className="hidden sm:block mt-0.5 text-xs text-[#475569] truncate">{subtitle}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {headerActions}
                <div className="hidden md:flex items-center gap-1.5 text-xs font-display-sans text-[#475569]">
                  <Compass className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>{player.franchiseName || 'Starter Franchise'} · Season I</span>
                </div>
              </div>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {children}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom 5-Tab Bar (auto-hides on short landscape screens <= 500px height) */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden [@media(max-height:500px)]:hidden fixed bottom-0 inset-x-0 z-40 bg-[#081529] text-white border-t border-[#1F3352] grid grid-cols-5 h-[52px]"
      >
        {MOBILE_BOTTOM_TABS.map((item) => {
          const active = !mobileDrawerOpen && isNavActive(pathname, item.to, item.matchPrefixes);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileDrawerOpen(false)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-display-sans font-medium min-h-[44px] ${
                active ? 'text-[#D4AF37] font-bold bg-[#0E2240]/60' : 'text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen((v) => !v)}
          aria-expanded={mobileDrawerOpen}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-display-sans font-medium min-h-[44px] cursor-pointer ${
            mobileDrawerOpen || mobileMoreRouteActive
              ? 'text-[#D4AF37] font-bold bg-[#0E2240]/60'
              : 'text-slate-300'
          }`}
        >
          {mobileDrawerOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
          <span>More</span>
        </button>
      </nav>

      <SocialMatchmakingDrawer
        open={socialDrawerOpen}
        initialTab={socialDrawerTab}
        onClose={() => setSocialDrawerOpen(false)}
        onNavigate={(route) => navigate(route)}
      />
    </div>
  );
}
