import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart2,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Globe2,
  Lock,
  Play,
  Radio,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { OnboardingWizard, renderFranchiseEmblemIcon } from '../components/game/OnboardingWizard.tsx';
import {
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { GameHubDashboardData, PlayerRole, PublicPlayerProfile } from '../types/domain.ts';

type ClubhouseDrawerTab = 'events' | 'inbox' | 'career' | 'activity' | 'leagues';

type GameModeId =
  | 'career'
  | 'auction'
  | 'tournament'
  | 'multiplayer'
  | 'challenge'
  | 'custom'
  | 'franchise'
  | 'records';

interface GameModeCardModel {
  id: GameModeId;
  title: string;
  shortTitle: string;
  kicker: string;
  description: string;
  contextLine: string;
  image: string;
  icon: React.ComponentType<{ className?: string }>;
  primaryCtaLabel: string;
  primaryRoute: string;
  secondaryCtaLabel?: string;
  secondaryRoute?: string;
  stats: Array<{ label: string; value: string }>;
}

const ROLE_PORTRAIT_FALLBACKS: Record<PlayerRole, string> = {
  Batter: '/src/assets/images/featured_batter_portrait_1797409191764.jpg',
  'Wicketkeeper Batter': '/src/assets/images/featured_batter_portrait_1797409191764.jpg',
  'Fast Bowler': '/src/assets/images/featured_bowler_portrait_1797409191786.jpg',
  'Spin Bowler': '/src/assets/images/featured_bowler_portrait_1797409191786.jpg',
  'Batting All-rounder': '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
  'Bowling All-rounder': '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
};

function formatCompactMoney(amount: number, currency: string): string {
  if (amount >= 1_000_000) {
    return `${currency} ${(amount / 1_000_000).toFixed(2)}M`;
  }
  if (amount >= 1_000) {
    return `${currency} ${Math.round(amount / 1_000)}K`;
  }
  return `${currency} ${amount.toLocaleString()}`;
}

function FeaturedPlayerPortrait({ player }: { player: PublicPlayerProfile }) {
  const roleFallback =
    ROLE_PORTRAIT_FALLBACKS[player.primaryRole] ??
    '/src/assets/images/featured_batter_portrait_1797409191764.jpg';
  const [src, setSrc] = useState<string>(player.photoUrl || roleFallback);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setSrc(player.photoUrl || roleFallback);
    setFailedAll(false);
  }, [player.id, player.photoUrl, roleFallback]);

  if (failedAll) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#13294B] to-[#081529] flex flex-col items-center justify-center text-[#D4AF37]">
        <span className="font-editorial text-4xl font-bold">
          {player.displayName.slice(0, 2).toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={player.fullName}
      referrerPolicy="no-referrer"
      onError={() => {
        if (src !== roleFallback) {
          setSrc(roleFallback);
        } else {
          setFailedAll(true);
        }
      }}
      className="w-full h-full object-cover object-top"
    />
  );
}

export function GameHomePage() {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<ClubhouseDrawerTab>('events');

  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [selectedModeId, setSelectedModeId] = useState<GameModeId>('career');
  const touchStartX = useRef<number | null>(null);
  const modeRailRef = useRef<HTMLDivElement | null>(null);

  const loadHub = useCallback(async () => {
    try {
      const data = await apiRequest<GameHubDashboardData>('/api/game/hub');
      setHub(data);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Cricket Auction Arena menu.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  useEffect(() => {
    if (player && !player.onboardingCompleted) {
      setShowOnboarding(true);
    }
  }, [player]);

  const featuredPlayers = hub?.featuredPlayers ?? [];
  useEffect(() => {
    if (featuredIndex >= featuredPlayers.length && featuredPlayers.length > 0) {
      setFeaturedIndex(0);
    }
  }, [featuredIndex, featuredPlayers.length]);

  const activeFeaturedPlayer = featuredPlayers[featuredIndex] ?? null;

  const gameModes = useMemo<GameModeCardModel[]>(() => {
    if (!player) return [];
    const franchiseLabel = player.franchiseName || 'Starter Franchise';
    const career = hub?.careerSummary ?? {
      level: player.careerLevel,
      xp: player.careerXp,
      xpGoal: player.careerLevel * 500,
      xpProgressPct: Math.min(100, Math.round((player.careerXp / Math.max(1, player.careerLevel * 500)) * 100)),
      reputation: player.reputationPoints,
      auctionsPlayed: 0,
      auctionsCompleted: 0,
      playersAcquiredTotal: 0,
      challengesCompleted: 0,
      unlockedLeaguesCount: 1,
      totalLeaguesCount: 6,
    };
    const fhq = hub?.franchiseOverviewSummary ?? {
      squadCount: 0,
      maxSquadSize: 22,
      overallStrength: 0,
      chemistryScore: 0,
      remainingPurse: 12000000,
      currency: 'USD',
      hasPlayingXI: false,
    };
    const activeTourney = hub?.activeTournament ?? null;
    const activeAuction = hub?.continueAuction ?? null;
    const mpCount = hub?.publicMultiplayerRoomsCount ?? 0;
    const challengeTotal = hub?.challengeCount ?? 0;
    const featuredChal = hub?.featuredChallenge ?? null;
    const leagueCount = hub?.availableLeaguesCount ?? GLOBAL_LEAGUES_PREVIEW.length;
    const starterLeagueName = hub?.starterLeagueName ?? 'Southern Bash League';
    const unlockedAch = hub?.achievementsUnlockedCount ?? 0;
    const totalAch = hub?.achievements.length ?? 8;

    return [
      {
        id: 'career',
        title: 'Career Mode',
        shortTitle: 'Career',
        kicker: 'Owner Progression',
        description:
          'Steward your franchise charter across global leagues, unlock prestigious competitions, and raise your owner reputation.',
        contextLine: `${franchiseLabel} · Lv.${career.level} (${career.xpProgressPct}%)`,
        image: '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
        icon: Award,
        primaryCtaLabel: 'Continue Career',
        primaryRoute: '/career',
        secondaryCtaLabel: 'Leagues',
        secondaryRoute: '/leagues',
        stats: [
          { label: 'Franchise', value: franchiseLabel },
          { label: 'Season', value: 'Season I' },
          { label: 'Level & XP', value: `Lv.${career.level} (${career.xpProgressPct}%)` },
          { label: 'Leagues', value: `${career.unlockedLeaguesCount}/${career.totalLeaguesCount} Open` },
        ],
      },
      {
        id: 'auction',
        title: 'Auction Arena',
        shortTitle: 'Auction',
        kicker: 'Live Bidding Floor',
        description:
          'Outmaneuver five distinct AI franchise archetypes across Mini and Mega auctions with disciplined purse management.',
        contextLine: activeAuction
          ? `Live: ${activeAuction.title}`
          : `${leagueCount} Leagues · Mini & Mega`,
        image: '/src/assets/images/quickplay_solo_arena_1797259581511.jpg',
        icon: Gavel,
        primaryCtaLabel: activeAuction ? 'Continue Auction' : 'Enter Auction Setup',
        primaryRoute: activeAuction ? `/auctions/${activeAuction.id}` : '/auctions/solo',
        secondaryCtaLabel: 'All Formats',
        secondaryRoute: '/auctions',
        stats: [
          { label: 'Active Table', value: activeAuction ? activeAuction.roomCode : 'Ready to Launch' },
          { label: 'Formats', value: 'Mini · Mega · Rapid' },
          { label: 'Circuit', value: `${leagueCount} Global Leagues` },
          { label: 'Completed', value: `${career.auctionsCompleted} Auctions` },
        ],
      },
      {
        id: 'tournament',
        title: 'Tournament Mode',
        shortTitle: 'Tournaments',
        kicker: 'Championship Circuit',
        description:
          'Compete through full group schedules, NRR standings, playoffs, and live ball-by-ball or instant match simulation.',
        contextLine: activeTourney
          ? `${activeTourney.name} · ${activeTourney.cricketFormat}`
          : 'T20 · T10 · ODI · Test',
        image: '/src/assets/images/mode_tournament_stadium_1797409192916.jpg',
        icon: Trophy,
        primaryCtaLabel: activeTourney?.nextMatchId ? 'Play Next Fixture' : 'Open Tournaments',
        primaryRoute: activeTourney?.nextMatchId
          ? `/matches/${activeTourney.nextMatchId}`
          : activeTourney
          ? `/tournaments/${activeTourney.id}`
          : '/tournaments',
        secondaryCtaLabel: activeTourney ? 'Standings' : 'Browse Cups',
        secondaryRoute: activeTourney ? `/tournaments/${activeTourney.id}` : '/tournaments',
        stats: [
          { label: 'Active Cup', value: activeTourney ? activeTourney.name : 'Open Enrollment' },
          { label: 'Stage', value: activeTourney ? activeTourney.status.replace('_', ' ') : starterLeagueName },
          {
            label: 'Table Pos',
            value: activeTourney?.humanPosition ? `#${activeTourney.humanPosition} (${activeTourney.humanPoints ?? 0} pts)` : 'Not Enrolled',
          },
          { label: 'Next Fixture', value: activeTourney?.nextMatchLabel || 'Select Tournament' },
        ],
      },
      {
        id: 'multiplayer',
        title: 'Multiplayer',
        shortTitle: 'Multiplayer',
        kicker: 'Online Bidding Rooms',
        description:
          'Host private invite-code tables or enter public multiplayer auction rooms with WebSocket synchronized countdowns.',
        contextLine: `${mpCount} Public Room${mpCount === 1 ? '' : 's'} Online`,
        image: '/src/assets/images/mode_multiplayer_arena_1797409193080.jpg',
        icon: Radio,
        primaryCtaLabel: 'Open Lobby',
        primaryRoute: '/auctions/multiplayer',
        secondaryCtaLabel: 'Host Room',
        secondaryRoute: '/auctions/multiplayer',
        stats: [
          { label: 'Online Sync', value: 'WebSocket Live' },
          { label: 'Public Rooms', value: `${mpCount} Active` },
          { label: 'AI Backfill', value: 'Available' },
          { label: 'Entry Mode', value: 'Create or Join Code' },
        ],
      },
      {
        id: 'challenge',
        title: 'Challenge Mode',
        shortTitle: 'Challenges',
        kicker: 'Scenario Trials',
        description:
          'Test your recruitment discipline against curated budget caps, role targets, and Expert AI bidding traps.',
        contextLine: `${challengeTotal} Scenarios · ${career.challengesCompleted} Cleared`,
        image: '/src/assets/images/quickplay_challenge_trophy_1797259582862.jpg',
        icon: Swords,
        primaryCtaLabel: 'Enter Challenges',
        primaryRoute: '/challenges',
        stats: [
          { label: 'Available', value: `${challengeTotal} Scenarios` },
          { label: 'Difficulty', value: featuredChal ? featuredChal.difficulty : 'Varied' },
          { label: 'Top Reward', value: featuredChal ? `+${featuredChal.rewardXp} XP` : 'XP & Titles' },
          { label: 'Cleared', value: `${career.challengesCompleted}/${challengeTotal}` },
        ],
      },
      {
        id: 'custom',
        title: 'Custom Game',
        shortTitle: 'Custom Game',
        kicker: 'Bespoke Rulesets',
        description:
          'Configure custom auction budgets, overseas limits, AI personalities, or launch a custom tournament bracket.',
        contextLine: 'Custom Auction & Tournament',
        image: '/src/assets/images/hero_stadium_twilight_1797259581759.jpg',
        icon: Sliders,
        primaryCtaLabel: 'Create Auction',
        primaryRoute: '/auctions/solo',
        secondaryCtaLabel: 'Create Tournament',
        secondaryRoute: '/tournaments?action=create',
        stats: [
          { label: 'Auction Builder', value: 'Purse · Squad · Pacing' },
          { label: 'Cup Builder', value: 'T20 · T10 · ODI · Test' },
          { label: 'AI Control', value: 'Easy to Expert' },
          { label: 'Leagues', value: `${leagueCount} Presets` },
        ],
      },
      {
        id: 'franchise',
        title: 'Franchise HQ',
        shortTitle: 'Franchise HQ',
        kicker: 'Club Operations',
        description:
          'Inspect squad strength, adjust batting and bowling tactics, track purse ledger, and finalize your Playing XI.',
        contextLine: `${fhq.squadCount}/${fhq.maxSquadSize} Squad · OVR ${fhq.overallStrength}`,
        image: '/src/assets/images/hq_boardroom_warroom_1797259582025.jpg',
        icon: Building2,
        primaryCtaLabel: 'Enter Franchise HQ',
        primaryRoute: '/franchise',
        secondaryCtaLabel: 'Playing XI',
        secondaryRoute: '/franchise/playing-xi',
        stats: [
          { label: 'Squad Size', value: `${fhq.squadCount}/${fhq.maxSquadSize}` },
          { label: 'Club OVR / Chem', value: `${fhq.overallStrength} / ${fhq.chemistryScore}%` },
          { label: 'Available Purse', value: formatCompactMoney(fhq.remainingPurse, fhq.currency) },
          { label: 'Playing XI', value: fhq.hasPlayingXI ? 'Validated & Ready' : 'Needs Lineup' },
        ],
      },
      {
        id: 'records',
        title: 'Records & Stats',
        shortTitle: 'Records',
        kicker: 'Club Heritage',
        description:
          'Review historical franchise records, tournament leaderboards, unlocked honors, and full player scouting profiles.',
        contextLine: `${unlockedAch}/${totalAch} Honors · ${career.playersAcquiredTotal} Signings`,
        image: '/src/assets/images/mode_records_heritage_1797409194108.jpg',
        icon: BarChart2,
        primaryCtaLabel: 'Open Records',
        primaryRoute: '/records',
        secondaryCtaLabel: 'Player Database',
        secondaryRoute: '/players',
        stats: [
          { label: 'Total Signings', value: `${career.playersAcquiredTotal} Players` },
          { label: 'Auctions Played', value: `${career.auctionsPlayed}` },
          { label: 'Achievements', value: `${unlockedAch}/${totalAch}` },
          { label: 'Reputation', value: `${career.reputation} Pts` },
        ],
      },
    ];
  }, [player, hub]);

  const selectedMode = useMemo(
    () => gameModes.find((m) => m.id === selectedModeId) ?? gameModes[0] ?? null,
    [gameModes, selectedModeId],
  );

  // Build real Featured Events & Competitions list from DB/store ONLY
  const featuredCompetitions = useMemo(() => {
    if (!hub) return [];
    const items: Array<{
      id: string;
      badge: string;
      title: string;
      meta: string;
      route: string;
    }> = [];

    if (hub.continueAuction) {
      items.push({
        id: `auc-${hub.continueAuction.id}`,
        badge: hub.continueAuction.status === 'in_progress' ? 'Live Auction' : 'Saved Auction',
        title: hub.continueAuction.title,
        meta: `${hub.continueAuction.leagueName} · ${hub.continueAuction.completedLots}/${hub.continueAuction.totalLots} Lots`,
        route: `/auctions/${hub.continueAuction.id}`,
      });
    }

    for (const t of hub.activeTournamentsList.slice(0, 3)) {
      items.push({
        id: `tour-${t.id}`,
        badge: `${t.cricketFormat} Tournament`,
        title: t.name,
        meta: `${t.stageLabel} · ${t.progressPct}% complete`,
        route: t.nextMatchId ? `/matches/${t.nextMatchId}` : `/tournaments/${t.id}`,
      });
    }

    for (const evt of hub.activeEvents.slice(0, 3)) {
      items.push({
        id: `evt-${evt.id}`,
        badge: evt.eventType.replace(/_/g, ' '),
        title: evt.title,
        meta: evt.rewardSummary,
        route: evt.targetRoute || '/challenges',
      });
    }

    return items.slice(0, 6);
  }, [hub]);

  // Highest-priority real Resume / Continue action
  const resumeAction = useMemo(() => {
    if (!player) return null;
    if (hub?.continueAuction) {
      return {
        label: `Resume Auction: ${hub.continueAuction.roomCode}`,
        mobileLabel: 'Resume Auction',
        route: `/auctions/${hub.continueAuction.id}`,
      };
    }
    if (hub?.activeTournament?.nextMatchId) {
      return {
        label: `Play Next Match: ${hub.activeTournament.cricketFormat}`,
        mobileLabel: 'Play Next Match',
        route: `/matches/${hub.activeTournament.nextMatchId}`,
      };
    }
    if (hub?.featuredChallenge) {
      return {
        label: `Featured Trial: ${hub.featuredChallenge.name}`,
        mobileLabel: 'Enter Challenge',
        route: '/challenges',
      };
    }
    return {
      label: 'Continue Career',
      mobileLabel: 'Continue Career',
      route: '/career',
    };
  }, [player, hub]);

  if (!player) return null;

  const handleMarkNotificationRead = async (id: string, route: string | null) => {
    try {
      await apiRequest(`/api/game/notifications/${id}/read`, { method: 'POST' });
      setHub((prev) =>
        prev
          ? {
              ...prev,
              unreadNotificationsCount: Math.max(0, prev.unreadNotificationsCount - 1),
              notifications: prev.notifications.map((n) =>
                n.id === id ? { ...n, isRead: true } : n,
              ),
            }
          : prev,
      );
    } catch {
      // ignore
    }
    if (route) {
      setDrawerOpen(false);
      navigate(route);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/game/notifications/read-all', { method: 'POST' });
      setHub((prev) =>
        prev
          ? {
              ...prev,
              unreadNotificationsCount: 0,
              notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
            }
          : prev,
      );
    } catch {
      // ignore
    }
  };

  const cycleFeaturedPlayer = (delta: number) => {
    if (featuredPlayers.length <= 1) return;
    setFeaturedIndex((prev) => (prev + delta + featuredPlayers.length) % featuredPlayers.length);
  };

  const handlePlayerTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handlePlayerTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(diff) > 36) {
      cycleFeaturedPlayer(diff > 0 ? 1 : -1);
    }
  };

  const handleModeRailKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const idx = gameModes.findIndex((m) => m.id === selectedModeId);
    if (idx < 0) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + delta + gameModes.length) % gameModes.length;
    const nextMode = gameModes[nextIdx];
    if (nextMode) {
      setSelectedModeId(nextMode.id);
      const buttons = modeRailRef.current?.querySelectorAll<HTMLButtonElement>('button[data-mode-card]');
      buttons?.[nextIdx]?.focus();
    }
  };

  const visibleCodes = new Set(hub?.homeConfig.visibleLeagueCodes ?? []);
  const leaguesToDisplay = GLOBAL_LEAGUES_PREVIEW.filter(
    (l) => visibleCodes.size === 0 || visibleCodes.has(l.code),
  );

  return (
    <GameLayout title="Main Menu" hidePageHeader viewportLocked darkBackdrop>
      {showOnboarding && (
        <OnboardingWizard
          initialStep={player.onboardingStep}
          onComplete={() => {
            setShowOnboarding(false);
            void loadHub();
          }}
          onSkip={() => {
            setShowOnboarding(false);
            void loadHub();
          }}
        />
      )}

      {/* Sports Video-Game Main Menu Stage — Strictly Non-Scrolling Across All Devices */}
      <div className="relative flex-1 min-h-0 flex flex-col justify-between bg-[#071224] text-white overflow-hidden">
        {/* Atmospheric Stadium Backdrop */}
        <img
          src="/src/assets/images/hero_stadium_twilight_1797259581759.jpg"
          alt="Cricket stadium floodlights"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-25 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#071224]/92 via-[#0B1B33]/82 to-[#06101F]/98 pointer-events-none"
        />

        {/* 1. Compact Franchise Identity & Resume Command Bar */}
        <div className="relative z-10 shrink-0 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 pt-1.5 sm:pt-2.5 space-y-1.5">
          {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

          <div className="bg-[#0B1B33]/92 border border-[#1F3352] px-2.5 sm:px-4 py-1.5 sm:py-2 [@media(max-height:500px)]:py-1 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 [@media(max-height:500px)]:w-7 [@media(max-height:500px)]:h-7 bg-[#1E40AF] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] shrink-0">
                {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-4 h-4')}
              </div>
              <div className="min-w-0">
                <p className="font-display-sans text-xs sm:text-sm font-bold text-white truncate">
                  {player.franchiseName || 'Unchartered Franchise'}
                </p>
                <p className="text-[10px] sm:text-[11px] font-display-sans text-slate-300 truncate tabular-nums">
                  {player.franchiseCity || 'Global Circuit'} · Season I · Lv.{player.careerLevel} ·{' '}
                  {player.reputationPoints} Rep
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {resumeAction && (
                <button
                  type="button"
                  onClick={() => navigate(resumeAction.route)}
                  className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-[11px] sm:text-xs px-2.5 sm:px-3.5 min-h-[38px] sm:min-h-[36px] [@media(max-height:500px)]:min-h-[32px] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{resumeAction.mobileLabel}</span>
                  <span className="hidden sm:inline">{resumeAction.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setDrawerTab('events');
                  setDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#0E2240] text-slate-100 font-display-sans font-semibold text-[11px] sm:text-xs px-2.5 sm:px-3 min-h-[38px] sm:min-h-[36px] [@media(max-height:500px)]:min-h-[32px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span className="hidden md:inline">Clubhouse Feed</span>
                {hub && hub.unreadNotificationsCount > 0 && (
                  <span className="font-mono-data text-[#D4AF37] font-bold tabular-nums">
                    ({hub.unreadNotificationsCount})
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                aria-label="Club Setup"
                className="hidden md:inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] text-slate-300 hover:text-white font-display-sans font-semibold text-xs px-2.5 min-h-[36px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>Setup</span>
              </button>
            </div>
          </div>
        </div>

        {/* 2. Center Main Menu Arena: Featured Player Showcase + Selected Mode Spotlight & Events */}
        <div className="relative z-10 flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5 sm:py-2.5 flex flex-col overflow-hidden">
          {loading || !hub ? (
            <div className="bg-[#0B1B33]/90 border border-[#243B61] p-6 m-auto w-full max-w-lg">
              <LoadingStateBlock dark label="Loading Cricket Auction Arena..." />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 landscape:grid-cols-12 gap-2 sm:gap-3 lg:gap-4 flex-1 min-h-0 overflow-hidden">
              {/* LEFT: Featured Player Showcase */}
              <section
                aria-label="Featured Player Showcase"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    cycleFeaturedPlayer(-1);
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    cycleFeaturedPlayer(1);
                  }
                }}
                onTouchStart={handlePlayerTouchStart}
                onTouchEnd={handlePlayerTouchEnd}
                className="lg:col-span-5 landscape:col-span-5 bg-[#081529] border border-[#243B61] relative overflow-hidden flex flex-col justify-between min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
              >
                {activeFeaturedPlayer ? (
                  <div className="flex flex-row sm:flex-col h-full min-h-0 relative">
                    {/* Portrait Image Container */}
                    <div className="w-24 sm:w-full sm:flex-1 sm:min-h-0 [@media(max-height:500px)]:w-28 [@media(max-height:500px)]:h-full relative shrink-0 overflow-hidden bg-[#0B1B33]">
                      <FeaturedPlayerPortrait player={activeFeaturedPlayer} />
                      <div
                        aria-hidden="true"
                        className="hidden sm:block absolute inset-0 bg-gradient-to-t from-[#081529] via-[#081529]/30 to-transparent"
                      />

                      {/* Carousel Counter & Arrows overlaid on top-right on desktop/sm */}
                      <div className="hidden sm:flex [@media(max-height:500px)]:hidden absolute top-2.5 inset-x-2.5 items-center justify-between gap-2">
                        <span className="bg-[#081529]/85 border border-[#243B61] px-2 py-0.5 text-[10px] font-display-sans font-bold uppercase tracking-[0.14em] text-[#D4AF37]">
                          Featured · {String(featuredIndex + 1).padStart(2, '0')}/
                          {String(featuredPlayers.length).padStart(2, '0')}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cycleFeaturedPlayer(-1)}
                            aria-label="Previous featured player"
                            className="w-7 h-7 bg-[#081529]/85 border border-[#243B61] hover:border-[#D4AF37] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => cycleFeaturedPlayer(1)}
                            aria-label="Next featured player"
                            className="w-7 h-7 bg-[#081529]/85 border border-[#243B61] hover:border-[#D4AF37] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Player Info & Real Stats Overlay / Panel */}
                    <div className="flex-1 min-w-0 p-2 sm:p-3.5 lg:shrink-0 bg-[#081529]/95 flex flex-col justify-between gap-1.5 sm:gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[9px] sm:text-[10px] font-display-sans font-bold uppercase tracking-[0.12em] text-[#D4AF37] truncate">
                            {activeFeaturedPlayer.nationality} · {activeFeaturedPlayer.primaryRole}
                          </p>
                          <h2 className="mt-0.5 font-editorial text-sm sm:text-xl font-bold text-white truncate">
                            {activeFeaturedPlayer.fullName}
                          </h2>
                        </div>

                        <div className="bg-[#0E2240] border border-[#D4AF37]/70 px-2 py-0.5 text-center shrink-0">
                          <p className="text-[8px] font-display-sans uppercase tracking-wider text-[#D4AF37]">
                            OVR
                          </p>
                          <p className="font-display-sans font-bold text-sm sm:text-lg leading-none text-white tabular-nums">
                            {activeFeaturedPlayer.ratings.overallRating}
                          </p>
                        </div>
                      </div>

                      <p className="hidden lg:line-clamp-2 text-xs text-slate-300 leading-snug">
                        {activeFeaturedPlayer.description || activeFeaturedPlayer.biography}
                      </p>

                      {/* Real Career & Ratings Strip */}
                      <div className="grid grid-cols-4 gap-1 border-y border-[#1F3352] py-1 sm:py-1.5 text-center">
                        <div>
                          <p className="text-[8px] sm:text-[9px] uppercase text-slate-400">Mat</p>
                          <p className="font-mono-data font-bold text-[11px] sm:text-xs text-white tabular-nums">
                            {activeFeaturedPlayer.form.careerMatches}
                          </p>
                        </div>
                        <div>
                          <p className="text-[8px] sm:text-[9px] uppercase text-slate-400">Runs</p>
                          <p className="font-mono-data font-bold text-[11px] sm:text-xs text-white tabular-nums">
                            {activeFeaturedPlayer.form.careerRuns.toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-[8px] sm:text-[9px] uppercase text-slate-400">Wkts</p>
                          <p className="font-mono-data font-bold text-[11px] sm:text-xs text-white tabular-nums">
                            {activeFeaturedPlayer.form.careerWickets}
                          </p>
                        </div>
                        <div>
                          <p className="text-[8px] sm:text-[9px] uppercase text-slate-400">
                            {activeFeaturedPlayer.primaryRole.includes('Bowler') ? 'Econ' : 'SR'}
                          </p>
                          <p className="font-mono-data font-bold text-[11px] sm:text-xs text-[#D4AF37] tabular-nums">
                            {activeFeaturedPlayer.primaryRole.includes('Bowler')
                              ? activeFeaturedPlayer.form.careerEconomy.toFixed(2)
                              : activeFeaturedPlayer.form.careerStrikeRate.toFixed(1)}
                          </p>
                        </div>
                      </div>

                      {/* Actions + Mobile Arrows */}
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/players?playerId=${activeFeaturedPlayer.id}`)}
                          className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-[11px] sm:text-xs px-2.5 sm:px-3 min-h-[34px] sm:min-h-[36px] whitespace-nowrap cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                          <span>Scouting Profile</span>
                        </button>

                        <div className="flex sm:hidden [@media(max-height:500px)]:flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => cycleFeaturedPlayer(-1)}
                            aria-label="Previous featured player"
                            className="min-h-[34px] min-w-[34px] bg-[#0E2240] border border-[#243B61] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => cycleFeaturedPlayer(1)}
                            aria-label="Next featured player"
                            className="min-h-[34px] min-w-[34px] bg-[#0E2240] border border-[#243B61] text-white flex items-center justify-center cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="hidden sm:flex [@media(max-height:500px)]:hidden items-center gap-1">
                          {featuredPlayers.map((fp, idx) => (
                            <button
                              key={fp.id}
                              type="button"
                              onClick={() => setFeaturedIndex(idx)}
                              aria-label={`Show featured player ${fp.fullName}`}
                              className={`h-1.5 transition-all cursor-pointer ${
                                idx === featuredIndex
                                  ? 'w-5 bg-[#D4AF37]'
                                  : 'w-2 bg-[#243B61] hover:bg-slate-400'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 flex-1 flex flex-col justify-center text-center">
                    <p className="font-editorial text-base font-bold text-white">Player Scouting Pool</p>
                    <p className="mt-1 text-xs text-slate-300">
                      Published cricketers appear here once activated in Player Database.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/players')}
                      className="mt-3 mx-auto bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-4 py-2 cursor-pointer"
                    >
                      Open Scouting Center
                    </button>
                  </div>
                )}
              </section>

              {/* RIGHT: Selected Game Mode Detail + Featured Events & Competitions */}
              <div className="lg:col-span-7 landscape:col-span-7 flex flex-col gap-2 sm:gap-2.5 min-h-0 overflow-hidden">
                {/* Selected Mode Spotlight */}
                {selectedMode && (
                  <section
                    aria-label="Selected Game Mode"
                    className="flex-1 min-h-0 relative bg-[#0B1B33] border border-[#243B61] overflow-hidden flex flex-col justify-between p-3 sm:p-4 lg:p-5 [@media(max-height:500px)]:p-2.5"
                  >
                    <img
                      src={selectedMode.image}
                      alt={selectedMode.title}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover object-center opacity-30 pointer-events-none"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[#071224]/95 via-[#0B1B33]/88 to-[#0B1B33]/65 pointer-events-none"
                    />

                    <div className="relative z-10 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                          {selectedMode.kicker}
                        </p>
                        <h1 className="mt-0.5 font-editorial text-lg sm:text-2xl xl:text-3xl font-bold text-white tracking-tight truncate">
                          {selectedMode.title}
                        </h1>
                        <p className="mt-1 text-[11px] sm:text-xs text-slate-200 max-w-xl leading-snug line-clamp-2 [@media(max-height:500px)]:line-clamp-1">
                          {selectedMode.description}
                        </p>
                      </div>

                      <div className="hidden sm:flex [@media(max-height:500px)]:hidden w-9 h-9 bg-[#081529]/90 border border-[#D4AF37]/60 items-center justify-center text-[#D4AF37] shrink-0">
                        <selectedMode.icon className="w-4 h-4" />
                      </div>
                    </div>

                    {/* Live Mode Telemetry Grid */}
                    <div className="relative z-10 mt-1.5 sm:mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {selectedMode.stats.map((st) => (
                        <div
                          key={st.label}
                          className="bg-[#081529]/88 border border-[#1F3352] px-2.5 py-1.5 min-w-0"
                        >
                          <p className="text-[9px] font-display-sans uppercase tracking-wider text-slate-400 truncate">
                            {st.label}
                          </p>
                          <p className="font-display-sans font-bold text-[11px] sm:text-xs text-white truncate tabular-nums">
                            {st.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Enter / Secondary CTA */}
                    <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(selectedMode.primaryRoute)}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 min-h-[38px] [@media(max-height:500px)]:min-h-[32px] whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{selectedMode.primaryCtaLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      {selectedMode.secondaryCtaLabel && selectedMode.secondaryRoute && (
                        <button
                          type="button"
                          onClick={() => navigate(selectedMode.secondaryRoute!)}
                          className="inline-flex items-center gap-1.5 border border-white/30 hover:border-[#D4AF37] bg-[#081529]/85 text-white font-display-sans font-semibold text-xs px-3 min-h-[38px] [@media(max-height:500px)]:min-h-[32px] whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <span>{selectedMode.secondaryCtaLabel}</span>
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* Featured Events & Active Competitions Strip (hidden only on ultra-short <=500px landscape where Drawer has them) */}
                <section
                  aria-label="Featured Events and Competitions"
                  className="shrink-0 [@media(max-height:500px)]:hidden bg-[#081529]/95 border border-[#1F3352] px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.14em] text-[#D4AF37]">
                      Featured Competitions &amp; Events
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('events');
                        setDrawerOpen(true);
                      }}
                      className="text-[11px] font-display-sans font-semibold text-slate-300 hover:text-[#D4AF37] whitespace-nowrap cursor-pointer"
                    >
                      View All Dispatches
                    </button>
                  </div>

                  {featuredCompetitions.length === 0 ? (
                    <p className="text-[11px] text-slate-400 py-1 truncate">
                      No active tournaments scheduled. Launch a cup from Tournament Mode.
                    </p>
                  ) : (
                    <div className="flex gap-2 overflow-x-auto hud-scroll snap-x">
                      {featuredCompetitions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigate(item.route)}
                          className="snap-start shrink-0 w-48 sm:w-56 text-left bg-[#0E2240] hover:bg-[#132D54] border border-[#243B61] hover:border-[#D4AF37] px-2.5 py-1.5 transition-colors cursor-pointer"
                        >
                          <p className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] truncate">
                            {item.badge}
                          </p>
                          <p className="font-editorial text-xs font-bold text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-[10px] text-slate-300 truncate">{item.meta}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>

        {/* 3. Bottom Horizontal Game Mode Flashcards Rail (All 8 Modes) */}
        <section
          aria-label="Game Modes Selector"
          className="relative z-10 shrink-0 border-t border-[#1F3352] bg-[#06101F]/96 backdrop-blur-sm"
        >
          <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5 sm:py-2 [@media(max-height:500px)]:py-1">
            <div
              ref={modeRailRef}
              onKeyDown={handleModeRailKeyDown}
              className="flex lg:grid lg:grid-cols-8 gap-1.5 sm:gap-2 overflow-x-auto hud-scroll snap-x"
            >
              {gameModes.map((mode) => {
                const selected = mode.id === selectedModeId;
                const Icon = mode.icon;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    data-mode-card={mode.id}
                    aria-pressed={selected}
                    onClick={() => {
                      if (selected) {
                        navigate(mode.primaryRoute);
                      } else {
                        setSelectedModeId(mode.id);
                      }
                    }}
                    className={`group relative snap-start shrink-0 w-[138px] sm:w-[168px] lg:w-auto h-[62px] sm:h-[78px] [@media(max-height:500px)]:h-[52px] text-left overflow-hidden border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                      selected
                        ? 'border-[#D4AF37] ring-1 ring-[#D4AF37] bg-[#13294B]'
                        : 'border-[#243B61] hover:border-[#D4AF37]/70 bg-[#0B1B33]'
                    }`}
                  >
                    <img
                      src={mode.image}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 pointer-events-none ${
                        selected ? 'opacity-40' : 'opacity-20 group-hover:opacity-30'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#071224]/95 via-[#081529]/75 to-[#081529]/55 pointer-events-none"
                    />
                    <div className="relative z-10 h-full p-2 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1">
                        <Icon
                          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                            selected ? 'text-[#D4AF37]' : 'text-slate-300 group-hover:text-[#D4AF37]'
                          }`}
                        />
                        <span className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-slate-300">
                          {selected ? 'Enter →' : 'Select'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-display-sans font-bold text-[11px] sm:text-xs text-white truncate">
                          {mode.shortTitle}
                        </p>
                        <p className="hidden sm:block [@media(max-height:500px)]:hidden text-[10px] text-slate-300 truncate">
                          {mode.contextLine}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Clubhouse Slide-Over Drawer (Events, Inbox, Career, Activity, Leagues) */}
      {drawerOpen && hub && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Clubhouse Feed Drawer"
        >
          <button
            type="button"
            aria-label="Close drawer"
            className="flex-1"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="w-full max-w-2xl bg-[#0B1B33] text-white border-l border-[#243B61] h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[#1F3352] flex items-center justify-between shrink-0">
              <div>
                <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                  Executive Dispatch
                </p>
                <h2 className="font-editorial text-xl font-bold text-white">Clubhouse Feed &amp; Honors</h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close clubhouse drawer"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-[#1F3352] flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#081529]">
              {(
                [
                  { key: 'events', label: 'Active Events', icon: CalendarClock },
                  { key: 'inbox', label: `Inbox (${hub.unreadNotificationsCount})`, icon: Bell },
                  { key: 'career', label: 'Career & Honors', icon: Award },
                  { key: 'activity', label: 'Activity', icon: Swords },
                  { key: 'leagues', label: 'Leagues', icon: Globe2 },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = drawerTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setDrawerTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#D4AF37] text-[#0B1B33]'
                        : 'text-slate-300 hover:bg-[#13294B] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
              {drawerTab === 'events' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {hub.activeEvents.length === 0 ? (
                    <p className="text-sm text-slate-400">No active events scheduled.</p>
                  ) : (
                    hub.activeEvents.map((evt) => (
                      <div
                        key={evt.id}
                        className="border border-[#1F3352] bg-[#081529] p-4 flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] font-display-sans">
                            <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                              {evt.eventType.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono-data text-slate-400">{evt.code}</span>
                          </div>
                          <h3 className="mt-1.5 font-editorial text-lg font-bold text-white">{evt.title}</h3>
                          <p className="text-xs font-display-sans font-semibold text-slate-300 mt-0.5">
                            {evt.subtitle}
                          </p>
                          <p className="mt-2 text-xs text-slate-400 leading-relaxed">{evt.description}</p>
                        </div>
                        <div className="mt-4 pt-3 border-t border-[#1F3352] flex items-center justify-between gap-2">
                          <span className="text-[11px] font-display-sans font-semibold text-emerald-400">
                            {evt.rewardSummary}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              navigate(evt.targetRoute || '/challenges');
                            }}
                            className="inline-flex items-center gap-1 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-[11px] px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Enter</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'inbox' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">
                      {hub.unreadNotificationsCount} unread dispatches
                    </span>
                    {hub.unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#081529]">
                    {hub.notifications.length === 0 ? (
                      <p className="p-5 text-sm text-slate-400">All dispatches cleared.</p>
                    ) : (
                      hub.notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-4 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-70' : ''}`}
                        >
                          <div className="min-w-0">
                            <p className="font-display-sans font-semibold text-sm text-white truncate">
                              {!n.isRead && <span className="text-[#D4AF37] mr-1.5">NEW ·</span>}
                              {n.title}
                            </p>
                            <p className="text-xs text-slate-300 mt-1 leading-relaxed">{n.message}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(n.id, n.actionRoute)}
                            className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {n.actionLabel || (n.isRead ? 'View' : 'Mark read')}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {drawerTab === 'career' && (
                <div className="space-y-5">
                  <div className="bg-[#081529] border border-[#1F3352] p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-display-sans font-semibold text-white">
                        Progress to Level {hub.careerSummary.level + 1}
                      </span>
                      <span className="font-mono-data text-[#D4AF37] tabular-nums">
                        {hub.careerSummary.xp} / {hub.careerSummary.xpGoal} XP
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-[#0B1B33] border border-[#243B61] overflow-hidden">
                      <div
                        className="h-full bg-[#D4AF37]"
                        style={{ width: `${Math.max(4, hub.careerSummary.xpProgressPct)}%` }}
                      />
                    </div>
                    <div className="flex justify-between pt-2 text-xs text-slate-300">
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          navigate('/career');
                        }}
                        className="text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                      >
                        Open Full Career Dossier
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          navigate('/achievements');
                        }}
                        className="text-slate-200 hover:underline cursor-pointer"
                      >
                        All Achievements ({hub.achievements.filter((a) => a.unlocked).length}/{hub.achievements.length})
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#081529]">
                    {hub.achievements.slice(0, 6).map((ach) => (
                      <div key={ach.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-display-sans font-semibold text-white truncate">{ach.name}</p>
                          <p className="text-slate-400 truncate">{ach.description}</p>
                        </div>
                        {ach.unlocked ? (
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-label="Unlocked" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-label="Locked" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {drawerTab === 'activity' && (
                <div className="border border-[#1F3352] bg-[#081529] divide-y divide-[#1F3352]">
                  {hub.recentActivity.length === 0 ? (
                    <p className="p-5 text-sm text-slate-400">
                      No auctions or matches recorded yet. Launch a tournament or auction to begin your ledger.
                    </p>
                  ) : (
                    hub.recentActivity.map((act) => (
                      <div key={act.id} className="p-3.5 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerOpen(false);
                              navigate(act.route);
                            }}
                            className="font-display-sans font-semibold text-sm text-white hover:text-[#D4AF37] text-left cursor-pointer"
                          >
                            {act.title}
                          </button>
                          <p className="text-xs text-slate-400 mt-0.5">{act.detail}</p>
                        </div>
                        <span className="text-[11px] font-mono-data text-slate-400 shrink-0 tabular-nums">
                          {new Date(act.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'leagues' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {leaguesToDisplay.map((lg) => {
                    const unlocked = player.careerLevel >= lg.unlockedAtLevel;
                    return (
                      <div
                        key={lg.id}
                        className={`border p-4 flex flex-col justify-between ${
                          unlocked
                            ? 'bg-[#0E2240] border-[#D4AF37]/50'
                            : 'bg-[#081529] border-[#1F3352] opacity-80'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between text-xs font-display-sans">
                            <span className="text-[#D4AF37] font-bold">
                              {lg.code} · {lg.country}
                            </span>
                            <span className={unlocked ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                              {unlocked ? 'Unlocked' : `Lv. ${lg.unlockedAtLevel}`}
                            </span>
                          </div>
                          <h3 className="mt-1.5 font-editorial text-lg font-bold text-white">{lg.name}</h3>
                          <p className="mt-0.5 text-xs text-slate-400">{lg.tier}</p>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-[#1F3352] flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                          <span>{lg.purseLabel}</span>
                          <span>{lg.squadRule}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </GameLayout>
  );
}
