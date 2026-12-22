import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart2,
  Bell,
  Building2,
  Gavel,
  Play,
  Radio,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { OnboardingWizard, renderFranchiseEmblemIcon } from '../components/game/OnboardingWizard.tsx';
import { FeaturedPlayerShowcase } from '../components/lobby/FeaturedPlayerShowcase.tsx';
import { LobbyClubhouseDrawer, type LobbyDrawerTab } from '../components/lobby/LobbyClubhouseDrawer.tsx';
import { SocialMatchmakingDrawer, type SocialDrawerTab } from '../components/lobby/SocialMatchmakingDrawer.tsx';
import {
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useOnlineStatus } from '../context/OnlineStatusContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { CareerSeasonStage, GameHubDashboardData, LobbyModeId } from '../types/domain.ts';

interface GameModeCardModel {
  id: LobbyModeId;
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

const STAGE_SHORT_LABELS: Record<CareerSeasonStage, string> = {
  season_announcement: 'Season Announcement',
  pre_season_prep: 'Pre-Season Prep',
  retention_release: 'Retention & Release',
  auction_preparation: 'Auction Preparation',
  player_auction: 'Player Auction',
  squad_finalization: 'Squad & Playing XI',
  tournament_fixtures: 'Fixtures Ready',
  league_competition: 'League Stage',
  playoffs: 'Playoffs',
  championship_final: 'Championship Final',
  season_awards: 'Season Awards',
  financial_settlement: 'Financial Settlement',
  season_review: 'Season Review',
  off_season: 'Off-Season',
  next_season_prep: 'Next Season Prep',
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

export function GameHomePage() {
  const { player } = useAuth();
  const { isBrowserOnline, socialOverview } = useOnlineStatus();
  const { navigate } = useRouter();
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<LobbyDrawerTab>('events');
  const [socialOpen, setSocialOpen] = useState(false);
  const [socialTab, setSocialTab] = useState<SocialDrawerTab>('queue');

  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [selectedModeId, setSelectedModeId] = useState<LobbyModeId>('career');
  const modeRailRef = useRef<HTMLDivElement | null>(null);

  const loadHub = useCallback(async () => {
    try {
      const data = await apiRequest<GameHubDashboardData>('/api/game/hub');
      setHub(data);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Cricket Auction Arena lobby.',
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

  const allGameModes = useMemo<GameModeCardModel[]>(() => {
    if (!player) return [];
    const careerSave = hub?.activeCareerSave ?? null;
    const franchiseLabel = careerSave?.franchiseName || player.franchiseName || 'Starter Franchise';
    const trophiesCount = hub?.trophiesCount ?? 0;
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

    const compRank = hub?.competitiveProfile ?? player.competitiveProfile;
    const onlineLeagues = hub?.onlineLeaguesPreview ?? [];
    const activeOnlineLeagues = onlineLeagues.filter(
      (l) => l.status === 'registration_open' || l.status === 'active' || l.status === 'playoffs',
    ).length;

    return [
      {
        id: 'career',
        title: 'Career Mode',
        shortTitle: 'Career Mode',
        kicker: 'Online Competitive · Franchise Dynasty',
        description:
          'Steward your franchise charter across cloud-persisted multi-season calendars, retentions, budgets, and global league promotions.',
        contextLine: careerSave
          ? `${careerSave.leagueName} · S${careerSave.currentSeasonNumber}`
          : `${activeOnlineLeagues || leagueCount} Official Leagues`,
        image: '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
        icon: Award,
        primaryCtaLabel: careerSave ? 'Resume Career' : 'Start Your Career',
        primaryRoute: '/career',
        secondaryCtaLabel: 'Official Leagues',
        secondaryRoute: '/leagues',
        stats: [
          { label: 'Active Save', value: careerSave ? careerSave.careerName : 'No Save Yet' },
          {
            label: 'Season / Stage',
            value: careerSave
              ? `S${careerSave.currentSeasonNumber} · ${STAGE_SHORT_LABELS[careerSave.currentStage]}`
              : 'Ready for Season 1',
          },
          { label: 'Owner Level', value: `Lv.${career.level} (${career.xpProgressPct}%)` },
          { label: 'Championships', value: `${trophiesCount} ${trophiesCount === 1 ? 'Title' : 'Titles'}` },
        ],
      },
      {
        id: 'auction',
        title: 'Auction Arena',
        shortTitle: 'Auction Arena',
        kicker: 'Casual / Practice (Unranked) · AI Floor',
        description:
          'Sharpen your bidding strategy against adaptive AI archetypes across Mini and Mega formats without risking Competitive MMR.',
        contextLine: activeAuction
          ? `Live · ${activeAuction.roomCode}`
          : `${leagueCount} Leagues · Practice vs AI`,
        image: '/src/assets/images/quickplay_solo_arena_1797259581511.jpg',
        icon: Gavel,
        primaryCtaLabel: activeAuction ? 'Resume Live Auction' : 'Enter Practice Setup',
        primaryRoute: activeAuction ? `/auctions/${activeAuction.id}` : '/auctions/solo',
        secondaryCtaLabel: 'All Formats',
        secondaryRoute: '/auctions',
        stats: [
          { label: 'Active Table', value: activeAuction ? activeAuction.roomCode : 'Ready to Launch' },
          { label: 'Impact', value: 'Unranked (Owner XP)' },
          { label: 'Circuit', value: `${leagueCount} Official Presets` },
          { label: 'Completed', value: `${career.auctionsCompleted} Auctions` },
        ],
      },
      {
        id: 'tournament',
        title: 'Tournament Mode',
        shortTitle: 'Tournament',
        kicker: 'Online Competitive · Official Leagues',
        description:
          'Enter live IPL, WPL, PSL, BBL, SA20, CPL & ILT20 seasons or custom brackets with full NRR standings and match simulation.',
        contextLine: activeTourney
          ? `${activeTourney.name} · ${activeTourney.cricketFormat}`
          : `${activeOnlineLeagues} Live Circuits`,
        image: '/src/assets/images/mode_tournament_stadium_1797409192916.jpg',
        icon: Trophy,
        primaryCtaLabel: activeTourney?.nextMatchId ? 'Play Next Match' : 'Open Tournaments',
        primaryRoute: activeTourney?.nextMatchId
          ? `/matches/${activeTourney.nextMatchId}`
          : activeTourney
          ? `/tournaments/${activeTourney.id}`
          : '/tournaments',
        secondaryCtaLabel: 'Official Leagues',
        secondaryRoute: '/leagues',
        stats: [
          { label: 'Active Cup', value: activeTourney ? activeTourney.name : 'Open Enrollment' },
          {
            label: 'Stage',
            value: activeTourney ? activeTourney.status.replace(/_/g, ' ') : starterLeagueName,
          },
          {
            label: 'Table Pos',
            value: activeTourney?.humanPosition
              ? `#${activeTourney.humanPosition} (${activeTourney.humanPoints ?? 0} pts)`
              : 'Not Enrolled',
          },
          { label: 'Next Fixture', value: activeTourney?.nextMatchLabel || 'Select Tournament' },
        ],
      },
      {
        id: 'multiplayer',
        title: 'Multiplayer',
        shortTitle: 'Multiplayer',
        kicker: 'Online Ranked · Live PvP Bidding',
        description:
          'Compete against real franchise owners in Ranked ELO auction rooms, Friends tables, or Ranked Matchmaking Queues.',
        contextLine: `${mpCount} Public · ${socialOverview.summary.onlineOwnersCount} Owners Online`,
        image: '/src/assets/images/mode_multiplayer_arena_1797409193080.jpg',
        icon: Radio,
        primaryCtaLabel: 'Open Online Lobby',
        primaryRoute: '/auctions/multiplayer',
        secondaryCtaLabel: 'Official Leagues',
        secondaryRoute: '/leagues',
        stats: [
          { label: 'Competitive Rank', value: compRank ? `${compRank.rankTier} ${compRank.division}` : 'Bronze I' },
          { label: 'MMR Rating', value: compRank ? `${compRank.rankedRating} MMR` : '1000 MMR' },
          { label: 'Public Rooms', value: `${mpCount} Active` },
          { label: 'Ranked Rule', value: 'Min 2 Humans · No AI' },
        ],
      },
      {
        id: 'challenge',
        title: 'Challenge Mode',
        shortTitle: 'Challenges',
        kicker: 'Casual / Practice (Unranked) · Trials',
        description:
          'Prove your recruitment discipline against curated budget caps and Expert AI traps for Owner Profile XP and Reputation.',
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
        title: 'Custom & Offline Practice',
        shortTitle: 'Quick & Offline',
        kicker: 'Custom Rules & Offline Sandbox',
        description:
          'Build custom auction purses or run local Offline Practice drills when disconnected. Offline drills never affect Ranked MMR.',
        contextLine: isBrowserOnline ? 'Custom Cup & Offline Drill' : 'Offline Practice Ready',
        image: '/src/assets/images/hero_stadium_twilight_1797259581759.jpg',
        icon: Sliders,
        primaryCtaLabel: 'Play Hub & Practice',
        primaryRoute: '/play',
        secondaryCtaLabel: 'Offline Sandbox',
        secondaryRoute: '/play?offline=1',
        stats: [
          { label: 'Offline Sandbox', value: 'Unranked Local Sim' },
          { label: 'Cup Builder', value: 'T20 · T10 · ODI · Test' },
          { label: 'AI Control', value: 'Easy to Expert' },
          { label: 'Leagues', value: `${leagueCount} Presets` },
        ],
      },
      {
        id: 'franchise',
        title: 'My Franchise',
        shortTitle: 'My Franchise',
        kicker: 'Online Club Headquarters',
        description:
          'Manage squad roster, training, contracts, facilities, purse ledger, chemistry, and Playing XI balance.',
        contextLine: `${fhq.squadCount}/${fhq.maxSquadSize} Squad · OVR ${fhq.overallStrength}`,
        image: '/src/assets/images/hq_boardroom_warroom_1797259582025.jpg',
        icon: Building2,
        primaryCtaLabel: 'Enter Franchise HQ',
        primaryRoute: '/franchise',
        secondaryCtaLabel: 'Playing XI',
        secondaryRoute: '/franchise/playing-xi',
        stats: [
          { label: 'Club Identity', value: franchiseLabel },
          { label: 'Squad / OVR', value: `${fhq.squadCount}/${fhq.maxSquadSize} · ${fhq.overallStrength}` },
          { label: 'Available Purse', value: formatCompactMoney(fhq.remainingPurse, fhq.currency) },
          { label: 'Playing XI', value: fhq.hasPlayingXI ? 'Validated' : 'Needs Lineup' },
        ],
      },
      {
        id: 'records',
        title: 'Ranked & Records',
        shortTitle: 'Leaderboards',
        kicker: 'Seasonal Rankings & Heritage',
        description:
          'Inspect global Competitive MMR leaderboards, seasonal rank tiers, franchise records, and player scouting.',
        contextLine: compRank ? `${compRank.rankTier} · ${compRank.rankedRating} MMR` : `${unlockedAch}/${totalAch} Honors`,
        image: '/src/assets/images/mode_records_heritage_1797409194108.jpg',
        icon: BarChart2,
        primaryCtaLabel: 'Leaderboards & Stats',
        primaryRoute: '/analytics',
        secondaryCtaLabel: 'Player Scouting',
        secondaryRoute: '/players',
        stats: [
          { label: 'Ranked Tier', value: compRank ? `${compRank.rankTier} ${compRank.division}` : 'Bronze I' },
          { label: 'Ranked W / L', value: compRank ? `${compRank.rankedWins} - ${compRank.rankedLosses}` : '0 - 0' },
          { label: 'Achievements', value: `${unlockedAch}/${totalAch}` },
          { label: 'Owner Level', value: `Lv.${career.level} (${career.reputation} Rep)` },
        ],
      },
    ];
  }, [player, hub, isBrowserOnline, socialOverview.summary.onlineOwnersCount]);

  const gameModes = useMemo(() => {
    const visible = hub?.homeConfig.visibleLobbyModes;
    if (!visible || visible.length === 0) return allGameModes;
    const allowed = new Set(visible);
    const filtered = allGameModes.filter((m) => allowed.has(m.id));
    return filtered.length > 0 ? filtered : allGameModes;
  }, [allGameModes, hub?.homeConfig.visibleLobbyModes]);

  useEffect(() => {
    if (gameModes.length > 0 && !gameModes.some((m) => m.id === selectedModeId)) {
      setSelectedModeId(gameModes[0].id);
    }
  }, [gameModes, selectedModeId]);

  const selectedMode = useMemo(
    () => gameModes.find((m) => m.id === selectedModeId) ?? gameModes[0] ?? null,
    [gameModes, selectedModeId],
  );

  // Real Featured Events & Competitions ONLY (no fake events)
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
        badge: `${t.cricketFormat} Cup`,
        title: t.name,
        meta: `${t.stageLabel} · ${t.progressPct}% complete`,
        route: t.nextMatchId ? `/matches/${t.nextMatchId}` : `/tournaments/${t.id}`,
      });
    }

    for (const um of hub.upcomingOnlineMatches ?? []) {
      items.push({
        id: `um-${um.matchId}`,
        badge: `${um.competitionMode === 'online_ranked' ? 'Ranked' : 'Online'} · ${um.leagueCode}`,
        title: `vs ${um.opponentName}`,
        meta: `${um.tournamentName} · ${um.stageLabel}`,
        route: `/matches/${um.matchId}`,
      });
    }

    for (const lg of (hub.onlineLeaguesPreview ?? []).filter((l) => l.status === 'registration_open' || l.status === 'active').slice(0, 2)) {
      items.push({
        id: `olg-${lg.id}`,
        badge: `${lg.code} · ${lg.isRanked ? 'Ranked League' : 'Official League'}`,
        title: lg.name,
        meta: `${lg.registeredUserIds.length}/${lg.maxFranchises} Franchises · ${lg.seasonLabel}`,
        route: '/leagues',
      });
    }

    for (const evt of hub.activeEvents.slice(0, 2)) {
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

  // Real Continue Playing State (Career save first, plus active auction/match shortcut)
  const continueState = useMemo(() => {
    const save = hub?.activeCareerSave ?? null;
    const liveAuction = hub?.continueAuction ?? null;
    const activeTourney = hub?.activeTournament ?? null;

    if (save) {
      const stageLabel = STAGE_SHORT_LABELS[save.currentStage] ?? save.currentStage;
      const lastPlayed = new Date(save.updatedAt).toLocaleDateString();
      return {
        hasCareerSave: true,
        kicker: `Continue Career · Season ${save.currentSeasonNumber}`,
        title: save.careerName,
        subtitle: `${save.franchiseName} · ${save.leagueName} · ${stageLabel} · Saved ${lastPlayed}`,
        mobileSubtitle: `${save.leagueName} · S${save.currentSeasonNumber} · ${stageLabel}`,
        ctaLabel: 'Resume',
        route: '/career',
        secondaryLabel: liveAuction
          ? `Auction ${liveAuction.roomCode}`
          : activeTourney?.nextMatchId
          ? `Match ${activeTourney.cricketFormat}`
          : null,
        secondaryRoute: liveAuction
          ? `/auctions/${liveAuction.id}`
          : activeTourney?.nextMatchId
          ? `/matches/${activeTourney.nextMatchId}`
          : null,
      };
    }

    if (liveAuction) {
      return {
        hasCareerSave: false,
        kicker: 'Active Auction Table',
        title: liveAuction.title,
        subtitle: `${liveAuction.leagueName} · ${liveAuction.completedLots}/${liveAuction.totalLots} Lots`,
        mobileSubtitle: `${liveAuction.roomCode} · ${liveAuction.completedLots}/${liveAuction.totalLots} Lots`,
        ctaLabel: 'Resume Auction',
        route: `/auctions/${liveAuction.id}`,
        secondaryLabel: 'Start Career',
        secondaryRoute: '/career',
      };
    }

    if (activeTourney?.nextMatchId) {
      return {
        hasCareerSave: false,
        kicker: 'Next Fixture Scheduled',
        title: activeTourney.name,
        subtitle: activeTourney.nextMatchLabel || `${activeTourney.cricketFormat} Championship`,
        mobileSubtitle: activeTourney.nextMatchLabel || activeTourney.cricketFormat,
        ctaLabel: 'Play Match',
        route: `/matches/${activeTourney.nextMatchId}`,
        secondaryLabel: 'Start Career',
        secondaryRoute: '/career',
      };
    }

    return {
      hasCareerSave: false,
      kicker: 'No Active Career Save',
      title: 'Start Your Career',
      subtitle: 'Establish your franchise charter, squad retention strategy, and multi-season legacy.',
      mobileSubtitle: 'Begin Season 1 Dynasty',
      ctaLabel: 'Start Career',
      route: '/career',
      secondaryLabel: null,
      secondaryRoute: null,
    };
  }, [hub]);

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

  const fhq = hub?.franchiseOverviewSummary;
  const activeSave = hub?.activeCareerSave;
  const displayFranchiseName = activeSave?.franchiseName || player.franchiseName || 'Unchartered Franchise';
  const displayLeague = activeSave?.leagueName || hub?.starterLeagueName || 'Starter Circuit';
  const trophiesCount = hub?.trophiesCount ?? 0;
  const backdropSrc =
    hub?.homeConfig.heroBackdropUrl || '/src/assets/images/hero_stadium_twilight_1797259581759.jpg';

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

      {/* Cricket Video-Game Main Lobby Stage — Strictly Non-Scrolling Across All Viewports */}
      <div className="relative flex-1 min-h-0 flex flex-col bg-[#071224] text-white overflow-hidden">
        {/* Atmospheric Broadcast Backdrop */}
        <img
          src={backdropSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-25 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#071224]/92 via-[#0B1B33]/82 to-[#06101F]/97 pointer-events-none"
        />

        {notice && (
          <div className="relative z-20 shrink-0 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 pt-1.5">
            <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !hub ? (
          <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center p-4">
            <div className="bg-[#0B1B33]/90 border border-[#243B61] rounded-lg p-6 w-full max-w-md">
              <LoadingStateBlock dark label="Loading Cricket Auction Arena..." />
            </div>
          </div>
        ) : (
          <>
            {/* ====================================================================
                1. DESKTOP COMPOSITION (lg: >= 1024px)
               ==================================================================== */}
            <div className="hidden lg:flex relative z-10 flex-1 min-h-0 flex-col justify-between">
              {/* Top Command Strip: Clickable Franchise Quick Overview + Continue Playing + Dispatches */}
              <div className="shrink-0 max-w-[1440px] w-full mx-auto px-6 lg:px-8 pt-2.5">
                <div className="grid grid-cols-12 gap-3">
                  {/* Clickable Franchise Quick Overview -> /franchise */}
                  <button
                    type="button"
                    onClick={() => navigate('/franchise')}
                    aria-label="Open My Franchise Headquarters"
                    className="col-span-5 text-left bg-[#0B1B33]/92 hover:bg-[#0E2240] border border-[#1F3352] hover:border-[#D4AF37] rounded-lg px-3.5 py-2 flex items-center justify-between gap-3 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 bg-[#1E40AF] border border-[#D4AF37] rounded-md flex items-center justify-center text-[#D4AF37] shrink-0">
                        {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-4 h-4')}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="font-display-sans text-xs font-bold text-white truncate">
                            {displayFranchiseName}
                          </p>
                          <span className="text-[10px] font-display-sans text-[#D4AF37] font-semibold whitespace-nowrap shrink-0">
                            · {displayLeague}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-data text-slate-300 truncate tabular-nums">
                          {(hub.competitiveProfile || player.competitiveProfile)
                            ? `${(hub.competitiveProfile || player.competitiveProfile)!.rankTier} ${(hub.competitiveProfile || player.competitiveProfile)!.division} · ${(hub.competitiveProfile || player.competitiveProfile)!.rankedRating} MMR`
                            : 'Bronze I · 1000 MMR'}{' '}
                          · {socialOverview.summary.onlineOwnersCount} Online ·{' '}
                          {fhq ? formatCompactMoney(fhq.remainingPurse, fhq.currency) : 'USD 12.00M'} ·{' '}
                          {trophiesCount} {trophiesCount === 1 ? 'Trophy' : 'Trophies'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-slate-400 group-hover:text-[#D4AF37] whitespace-nowrap shrink-0">
                      HQ →
                    </span>
                  </button>

                  {/* Continue Playing / Start Your Career Panel */}
                  <div className="col-span-7 bg-[#0B1B33]/92 border border-[#1F3352] rounded-lg px-3.5 py-2 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-display-sans font-bold uppercase tracking-[0.14em] text-[#D4AF37] truncate">
                        {continueState.kicker}
                      </p>
                      <p className="font-editorial text-sm font-bold text-white truncate">
                        {continueState.title}
                      </p>
                      <p className="text-[11px] text-slate-300 truncate tabular-nums">
                        {continueState.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {continueState.secondaryLabel && continueState.secondaryRoute && (
                        <button
                          type="button"
                          onClick={() => navigate(continueState.secondaryRoute!)}
                          className="border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] text-slate-200 hover:text-white font-display-sans font-semibold text-xs px-3 min-h-[34px] rounded whitespace-nowrap cursor-pointer"
                        >
                          {continueState.secondaryLabel}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(continueState.route)}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[36px] rounded whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{continueState.ctaLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSocialTab('queue');
                          setSocialOpen(true);
                        }}
                        aria-label="Open Ranked Matchmaking Queue"
                        className="inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#1E40AF]/30 text-white font-display-sans font-semibold text-xs px-2.5 min-h-[36px] rounded whitespace-nowrap cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                        <span>Queue</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerTab('events');
                          setDrawerOpen(true);
                        }}
                        aria-label="Open Updates and Events Feed"
                        className="inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#0E2240] text-slate-100 font-display-sans font-semibold text-xs px-3 min-h-[36px] rounded whitespace-nowrap cursor-pointer"
                      >
                        <Bell className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                        <span>Dispatches</span>
                        {hub.unreadNotificationsCount > 0 && (
                          <span className="font-mono-data text-[#D4AF37] font-bold tabular-nums">
                            ({hub.unreadNotificationsCount})
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowOnboarding(true)}
                        aria-label="Club Setup"
                        className="inline-flex items-center justify-center border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] text-[#D4AF37] w-9 min-h-[36px] rounded cursor-pointer"
                        title="Franchise Identity Setup"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Center Stage: 5-Col Featured Player Showcase + 7-Col Selected Mode Spotlight & Real Events */}
              <div className="flex-1 min-h-0 max-w-[1440px] w-full mx-auto px-6 lg:px-8 py-2.5 overflow-hidden">
                <div className="grid grid-cols-12 gap-4 h-full min-h-0">
                  <div className="col-span-5 min-h-0 flex flex-col">
                    <FeaturedPlayerShowcase
                      variant="desktop"
                      players={featuredPlayers}
                      activeIndex={featuredIndex}
                      onSelectIndex={setFeaturedIndex}
                      onInspectPlayer={(pid) => navigate(`/players?playerId=${pid}`)}
                      onOpenScouting={() => navigate('/players')}
                    />
                  </div>

                  <div className="col-span-7 min-h-0 flex flex-col gap-2.5">
                    {selectedMode && (
                      <section
                        aria-label="Selected Game Mode"
                        className="flex-1 min-h-0 relative bg-[#0B1B33] border border-[#243B61] rounded-lg overflow-hidden flex flex-col justify-between p-4 xl:p-5"
                      >
                        <img
                          src={selectedMode.image}
                          alt={selectedMode.title}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center opacity-30 pointer-events-none"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-r from-[#071224]/96 via-[#0B1B33]/88 to-[#0B1B33]/65 pointer-events-none"
                        />

                        <div className="relative z-10 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                              {selectedMode.kicker}
                            </p>
                            <h1 className="mt-0.5 font-editorial text-2xl xl:text-3xl font-bold text-white tracking-tight truncate">
                              {selectedMode.title}
                            </h1>
                            <p className="mt-1 text-xs xl:text-sm text-slate-200 max-w-xl leading-snug line-clamp-2">
                              {selectedMode.description}
                            </p>
                          </div>

                          <div className="w-10 h-10 bg-[#081529]/90 border border-[#D4AF37]/60 rounded-md flex items-center justify-center text-[#D4AF37] shrink-0">
                            <selectedMode.icon className="w-5 h-5" />
                          </div>
                        </div>

                        <div className="relative z-10 grid grid-cols-4 gap-2">
                          {selectedMode.stats.map((st) => (
                            <div
                              key={st.label}
                              className="bg-[#081529]/90 border border-[#1F3352] rounded-md px-2.5 py-2 min-w-0"
                            >
                              <p className="text-[9px] font-display-sans uppercase tracking-wider text-slate-400 truncate">
                                {st.label}
                              </p>
                              <p className="mt-0.5 font-display-sans font-bold text-xs text-white truncate tabular-nums">
                                {st.value}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="relative z-10 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => navigate(selectedMode.primaryRoute)}
                            className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 min-h-[38px] rounded whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{selectedMode.primaryCtaLabel}</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          {selectedMode.secondaryCtaLabel && selectedMode.secondaryRoute && (
                            <button
                              type="button"
                              onClick={() => navigate(selectedMode.secondaryRoute!)}
                              className="inline-flex items-center gap-1.5 border border-white/30 hover:border-[#D4AF37] bg-[#081529]/85 text-white font-display-sans font-semibold text-xs px-3.5 min-h-[38px] rounded whitespace-nowrap cursor-pointer transition-colors"
                            >
                              <span>{selectedMode.secondaryCtaLabel}</span>
                            </button>
                          )}
                        </div>
                      </section>
                    )}

                    {/* Real Featured Events & Active Competitions Strip */}
                    <section
                      aria-label="Featured Events and Competitions"
                      className="shrink-0 bg-[#081529]/95 border border-[#1F3352] rounded-lg px-3.5 py-2"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.14em] text-[#D4AF37]">
                          Featured Events &amp; Active Competitions
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerTab('events');
                            setDrawerOpen(true);
                          }}
                          className="text-[11px] font-display-sans font-semibold text-slate-300 hover:text-[#D4AF37] whitespace-nowrap cursor-pointer"
                        >
                          Updates &amp; Schedule →
                        </button>
                      </div>

                      {featuredCompetitions.length === 0 ? (
                        <p className="text-xs text-slate-400 py-1 truncate">
                          No active tournaments or live tables scheduled. Launch a cup or auction from any mode below.
                        </p>
                      ) : (
                        <div className="flex gap-2 overflow-x-auto hud-scroll snap-x">
                          {featuredCompetitions.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => navigate(item.route)}
                              className="snap-start shrink-0 w-56 text-left bg-[#0E2240] hover:bg-[#132D54] border border-[#243B61] hover:border-[#D4AF37] rounded-md px-2.5 py-1.5 transition-colors cursor-pointer"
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
              </div>

              {/* Bottom Desktop Interactive Game Mode Flashcards Dock */}
              <section
                aria-label="Game Modes Selector"
                className="shrink-0 border-t border-[#1F3352] bg-[#06101F]/96 backdrop-blur-sm"
              >
                <div className="max-w-[1440px] mx-auto px-6 lg:px-8 py-2">
                  <div
                    ref={modeRailRef}
                    onKeyDown={handleModeRailKeyDown}
                    className="grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${Math.max(1, gameModes.length)}, minmax(0, 1fr))` }}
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
                          className={`group relative h-[78px] text-left rounded-md overflow-hidden border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
                            selected
                              ? 'border-[#D4AF37] ring-1 ring-[#D4AF37] bg-[#13294B] -translate-y-0.5 shadow-lg'
                              : 'border-[#243B61] hover:border-[#D4AF37]/70 bg-[#0B1B33]'
                          }`}
                        >
                          <img
                            src={mode.image}
                            alt=""
                            aria-hidden="true"
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 pointer-events-none ${
                              selected ? 'opacity-40' : 'opacity-20 group-hover:opacity-30'
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-t from-[#071224]/95 via-[#081529]/75 to-[#081529]/55 pointer-events-none"
                          />
                          <div className="relative z-10 h-full p-2.5 flex flex-col justify-between">
                            <div className="flex items-center justify-between gap-1">
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  selected ? 'text-[#D4AF37]' : 'text-slate-300 group-hover:text-[#D4AF37]'
                                }`}
                              />
                              <span className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-slate-300">
                                {selected ? 'Enter →' : 'Select'}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className="font-display-sans font-bold text-xs text-white truncate">
                                {mode.shortTitle}
                              </p>
                              <p className="text-[10px] text-slate-300 truncate">{mode.contextLine}</p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>

            {/* ====================================================================
                2. MOBILE & TABLET PORTRAIT COMPOSITION (< lg, height > 520px)
               ==================================================================== */}
            <div className="flex lg:hidden [@media(max-height:520px)]:hidden relative z-10 flex-1 min-h-0 flex-col justify-between gap-2 px-2.5 sm:px-5 py-2 overflow-hidden">
              {/* Top: Clickable Franchise Overview Strip + Continue Playing / Dispatches */}
              <div className="shrink-0 grid grid-cols-12 gap-1.5">
                <button
                  type="button"
                  onClick={() => navigate('/franchise')}
                  aria-label="Open My Franchise Headquarters"
                  className="col-span-7 text-left bg-[#0B1B33]/95 border border-[#1F3352] hover:border-[#D4AF37] rounded-lg px-2.5 py-1.5 flex items-center gap-2 min-w-0 cursor-pointer"
                >
                  <div className="w-7 h-7 bg-[#1E40AF] border border-[#D4AF37] rounded flex items-center justify-center text-[#D4AF37] shrink-0">
                    {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-3.5 h-3.5')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display-sans text-[11px] font-bold text-white truncate">
                      {displayFranchiseName}
                    </p>
                    <p className="text-[10px] font-mono-data text-slate-300 truncate tabular-nums">
                      {fhq ? `${fhq.squadCount}/${fhq.maxSquadSize}` : '0/22'} ·{' '}
                      {fhq ? formatCompactMoney(fhq.remainingPurse, fhq.currency) : 'USD 12M'} · {trophiesCount} Titles
                    </p>
                  </div>
                </button>

                <div className="col-span-5 flex items-stretch gap-1">
                  <button
                    type="button"
                    onClick={() => navigate(continueState.route)}
                    className="flex-1 min-w-0 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-[11px] px-2 rounded-lg flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{continueState.ctaLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('events');
                      setDrawerOpen(true);
                    }}
                    aria-label="Open Events and Dispatches"
                    className="w-9 shrink-0 bg-[#0E2240] border border-[#243B61] rounded-lg flex items-center justify-center text-[#D4AF37] relative cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    {hub.unreadNotificationsCount > 0 && (
                      <span className="absolute top-1 right-1 w-2 h-2 bg-[#D4AF37]" />
                    )}
                  </button>
                </div>
              </div>

              {/* Middle-Top: Controlled-Height Swipeable Featured Player Showcase */}
              <FeaturedPlayerShowcase
                variant="portrait"
                players={featuredPlayers}
                activeIndex={featuredIndex}
                onSelectIndex={setFeaturedIndex}
                onInspectPlayer={(pid) => navigate(`/players?playerId=${pid}`)}
                onOpenScouting={() => navigate('/players')}
              />

              {/* Bottom-Fill: Horizontally Swipeable Game-Mode Flashcard Carousel */}
              <section
                aria-label="Game Modes Carousel"
                className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-hidden"
              >
                <div className="shrink-0 flex items-center justify-between gap-2 px-0.5">
                  <span className="font-display-sans text-[10px] font-bold uppercase tracking-[0.14em] text-[#D4AF37]">
                    Select Game Mode · Swipe Cards
                  </span>
                  {featuredCompetitions.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('events');
                        setDrawerOpen(true);
                      }}
                      className="text-[10px] font-display-sans font-semibold text-slate-200 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      {featuredCompetitions.length} Active Event{featuredCompetitions.length === 1 ? '' : 's'}
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono-data text-slate-400 tabular-nums">
                      {gameModes.length} Modes
                    </span>
                  )}
                </div>

                {/* Swipeable Flashcards Track */}
                <div className="flex-1 min-h-0 flex gap-2.5 overflow-x-auto hud-scroll snap-x snap-mandatory pb-1">
                  {gameModes.map((mode) => {
                    const Icon = mode.icon;
                    const selected = mode.id === selectedModeId;
                    return (
                      <article
                        key={mode.id}
                        onClick={() => setSelectedModeId(mode.id)}
                        className={`snap-center shrink-0 w-[84vw] sm:w-[62vw] max-w-[360px] h-full min-h-0 relative rounded-lg overflow-hidden border flex flex-col justify-between p-3 ${
                          selected ? 'border-[#D4AF37] bg-[#0E2240]' : 'border-[#243B61] bg-[#0B1B33]'
                        }`}
                      >
                        <img
                          src={mode.image}
                          alt={mode.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center opacity-30 pointer-events-none"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#071224] via-[#0B1B33]/85 to-[#081529]/55 pointer-events-none"
                        />

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10px] font-display-sans font-bold uppercase tracking-[0.14em] text-[#D4AF37]">
                              {mode.kicker}
                            </p>
                            <h3 className="font-editorial text-xl font-bold text-white truncate leading-tight">
                              {mode.title}
                            </h3>
                            <p className="mt-1 text-xs text-slate-200 line-clamp-2 leading-snug">
                              {mode.description}
                            </p>
                          </div>
                          <div className="w-8 h-8 bg-[#081529]/90 border border-[#D4AF37]/60 rounded flex items-center justify-center text-[#D4AF37] shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                        </div>

                        <div className="relative z-10 space-y-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            {mode.stats.slice(0, 2).map((st) => (
                              <div
                                key={st.label}
                                className="bg-[#081529]/90 border border-[#1F3352] rounded px-2 py-1 min-w-0"
                              >
                                <p className="text-[9px] uppercase text-slate-400 truncate">{st.label}</p>
                                <p className="font-display-sans font-bold text-[11px] text-white truncate tabular-nums">
                                  {st.value}
                                </p>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(mode.primaryRoute);
                              }}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs min-h-[38px] rounded whitespace-nowrap cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{mode.primaryCtaLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            {mode.secondaryCtaLabel && mode.secondaryRoute && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(mode.secondaryRoute!);
                                }}
                                className="px-3 min-h-[38px] border border-white/30 bg-[#081529]/90 text-white font-display-sans font-semibold text-[11px] rounded whitespace-nowrap cursor-pointer"
                              >
                                {mode.secondaryCtaLabel}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* ====================================================================
                3. MOBILE LANDSCAPE COMPOSITION (< lg, height <= 520px)
               ==================================================================== */}
            <div className="hidden [@media(max-height:520px)]:flex lg:!hidden relative z-10 flex-1 min-h-0 px-2.5 py-1.5 overflow-hidden">
              <div className="grid grid-cols-12 gap-2 w-full h-full min-h-0">
                {/* Left 5 Columns: Clickable Franchise Overview + Landscape Featured Player */}
                <div className="col-span-5 min-h-0 flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate('/franchise')}
                    className="shrink-0 text-left bg-[#0B1B33]/95 border border-[#1F3352] hover:border-[#D4AF37] rounded-md px-2 py-1 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="w-6 h-6 bg-[#1E40AF] border border-[#D4AF37] rounded flex items-center justify-center text-[#D4AF37] shrink-0">
                        {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-3 h-3')}
                      </div>
                      <div className="min-w-0">
                        <p className="font-display-sans text-[10px] font-bold text-white truncate">
                          {displayFranchiseName}
                        </p>
                        <p className="text-[9px] font-mono-data text-slate-300 truncate tabular-nums">
                          {fhq ? `${fhq.squadCount}/${fhq.maxSquadSize}` : '0/22'} ·{' '}
                          {fhq ? formatCompactMoney(fhq.remainingPurse, fhq.currency) : 'USD 12M'} · {trophiesCount} Titles
                        </p>
                      </div>
                    </div>
                    <span className="text-[9px] font-display-sans font-bold text-[#D4AF37] shrink-0">HQ</span>
                  </button>

                  <FeaturedPlayerShowcase
                    variant="landscape"
                    players={featuredPlayers}
                    activeIndex={featuredIndex}
                    onSelectIndex={setFeaturedIndex}
                    onInspectPlayer={(pid) => navigate(`/players?playerId=${pid}`)}
                    onOpenScouting={() => navigate('/players')}
                  />
                </div>

                {/* Right 7 Columns: Continue Bar + Mode Spotlight + Horizontal Mode Selector */}
                <div className="col-span-7 min-h-0 flex flex-col gap-1.5">
                  {/* Compact Continue Playing + Dispatches Row */}
                  <div className="shrink-0 bg-[#0B1B33]/95 border border-[#1F3352] rounded-md px-2.5 py-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] truncate">
                        {continueState.kicker}
                      </p>
                      <p className="text-[11px] font-display-sans font-semibold text-white truncate">
                        {continueState.title} · {continueState.mobileSubtitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigate(continueState.route)}
                        className="inline-flex items-center gap-1 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[10px] px-2.5 min-h-[28px] rounded whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        <span>{continueState.ctaLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerTab('events');
                          setDrawerOpen(true);
                        }}
                        aria-label="Open Events and Dispatches"
                        className="w-7 min-h-[28px] bg-[#0E2240] border border-[#243B61] rounded flex items-center justify-center text-[#D4AF37] cursor-pointer"
                      >
                        <Bell className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Selected Mode Spotlight */}
                  {selectedMode && (
                    <section
                      aria-label="Selected Game Mode"
                      className="flex-1 min-h-0 relative bg-[#0B1B33] border border-[#243B61] rounded-md overflow-hidden p-2.5 flex flex-col justify-between"
                    >
                      <img
                        src={selectedMode.image}
                        alt={selectedMode.title}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-r from-[#071224]/95 via-[#0B1B33]/85 to-[#0B1B33]/65 pointer-events-none"
                      />

                      <div className="relative z-10 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                            {selectedMode.kicker}
                          </p>
                          <h1 className="font-editorial text-lg font-bold text-white truncate leading-tight">
                            {selectedMode.title}
                          </h1>
                          <p className="text-[11px] text-slate-200 line-clamp-1">
                            {selectedMode.description}
                          </p>
                        </div>
                        <selectedMode.icon className="w-4 h-4 text-[#D4AF37] shrink-0" />
                      </div>

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[10px] font-mono-data text-slate-200 truncate tabular-nums">
                          {selectedMode.stats.slice(0, 2).map((st) => (
                            <span key={st.label} className="bg-[#081529]/90 border border-[#1F3352] rounded px-2 py-0.5 truncate">
                              {st.label}: <strong className="text-white">{st.value}</strong>
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(selectedMode.primaryRoute)}
                          className="inline-flex items-center gap-1 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[11px] px-3 min-h-[32px] rounded whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3" aria-hidden="true" />
                          <span>{selectedMode.primaryCtaLabel}</span>
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Horizontal Swipeable Mode Cards */}
                  <div className="shrink-0 flex gap-1.5 overflow-x-auto hud-scroll snap-x">
                    {gameModes.map((mode) => {
                      const selected = mode.id === selectedModeId;
                      const Icon = mode.icon;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              navigate(mode.primaryRoute);
                            } else {
                              setSelectedModeId(mode.id);
                            }
                          }}
                          className={`snap-start shrink-0 px-2.5 h-[44px] rounded border flex items-center gap-1.5 text-left cursor-pointer ${
                            selected
                              ? 'bg-[#13294B] border-[#D4AF37] text-white'
                              : 'bg-[#081529] border-[#243B61] text-slate-300'
                          }`}
                        >
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-[#D4AF37]' : 'text-slate-400'}`} />
                          <span className="font-display-sans font-bold text-[10px] whitespace-nowrap">
                            {mode.shortTitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <LobbyClubhouseDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onChangeTab={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        hub={hub}
        player={player}
        onNavigate={(route) => navigate(route)}
        onMarkNotificationRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllRead}
      />

      <SocialMatchmakingDrawer
        open={socialOpen}
        initialTab={socialTab}
        onClose={() => setSocialOpen(false)}
        onNavigate={(route) => navigate(route)}
      />
    </GameLayout>
  );
}
