import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW } from '../src/data/phase01Catalog.ts';
import type {
  AchievementRecord,
  AdminGameAnalytics,
  AuctionRoomState,
  FranchiseHeadquartersData,
  GameEventRecord,
  GameHomeConfig,
  GameHubDashboardData,
  GameNotificationCategory,
  GameNotificationRecord,
  MatchmakingTicket,
  OfficialLeagueSeason,
  PlayerRole,
  UserProfile,
} from '../src/types/domain.ts';
import { auctionEngine } from './auctionEngine.ts';
import { aiPerformanceService } from './ai/aiPerformanceService.ts';
import { competitiveRankStore } from './competitiveRankStore.ts';
import { playerStore } from './playerStore.ts';

let activeTournamentProvider: ((user: UserProfile) => GameHubDashboardData['activeTournament']) | null = null;
export function registerActiveTournamentProvider(
  fn: (user: UserProfile) => GameHubDashboardData['activeTournament'],
) {
  activeTournamentProvider = fn;
}

let tournamentListProvider:
  | ((user: UserProfile) => GameHubDashboardData['activeTournamentsList'])
  | null = null;
export function registerTournamentListProvider(
  fn: (user: UserProfile) => GameHubDashboardData['activeTournamentsList'],
) {
  tournamentListProvider = fn;
}

let franchiseOverviewSummaryProvider:
  | ((user: UserProfile) => GameHubDashboardData['franchiseOverviewSummary'])
  | null = null;
export function registerFranchiseOverviewSummaryProvider(
  fn: (user: UserProfile) => GameHubDashboardData['franchiseOverviewSummary'],
) {
  franchiseOverviewSummaryProvider = fn;
}

let careerSummaryProvider:
  | ((user: UserProfile) => {
      activeCareerSave: GameHubDashboardData['activeCareerSave'];
      careerSavesCount: number;
      trophiesCount: number;
    })
  | null = null;
export function registerCareerSummaryProvider(
  fn: (user: UserProfile) => {
    activeCareerSave: GameHubDashboardData['activeCareerSave'];
    careerSavesCount: number;
    trophiesCount: number;
  },
) {
  careerSummaryProvider = fn;
}

let socialSummaryProvider:
  | ((user: UserProfile) => GameHubDashboardData['onlinePresenceSummary'])
  | null = null;
export function registerSocialSummaryProvider(
  fn: (user: UserProfile) => GameHubDashboardData['onlinePresenceSummary'],
) {
  socialSummaryProvider = fn;
}

let onlineLeaguesProvider: (() => OfficialLeagueSeason[]) | null = null;
export function registerOnlineLeaguesProvider(fn: () => OfficialLeagueSeason[]) {
  onlineLeaguesProvider = fn;
}

let matchmakingTicketProvider: ((userId: string) => MatchmakingTicket | null) | null = null;
export function registerMatchmakingTicketProvider(fn: (userId: string) => MatchmakingTicket | null) {
  matchmakingTicketProvider = fn;
}

function emptyRoleCounts(): Record<PlayerRole, number> {
  return {
    Batter: 0,
    'Wicketkeeper Batter': 0,
    'Batting All-rounder': 0,
    'Bowling All-rounder': 0,
    'Fast Bowler': 0,
    'Spin Bowler': 0,
  };
}

class GameHubStore {
  private homeConfig: GameHomeConfig;
  private events = new Map<string, GameEventRecord>();
  private notifications: GameNotificationRecord[] = [];
  private readBroadcastIdsByUser = new Map<string, Set<string>>();

  constructor() {
    const now = new Date().toISOString();
    this.homeConfig = {
      heroHeadline: 'YOUR FRANCHISE. YOUR LEGACY.',
      heroSubheadline: 'Build your squad. Outsmart your rivals. Win the championship.',
      announcementTitle: 'Franchise Headquarters & AI Auction Engine Active',
      announcementBody:
        'Five distinct AI ownership archetypes now compete across Solo, Multiplayer, and Challenge Arena tables with real-time squad analysis and adaptive purse discipline.',
      promoBannerText:
        'Weekly Franchise Showdown is live — defeat Expert AI rivals in the Marquee Battle to earn bonus XP and Reputation.',
      promoBannerCtaLabel: 'Enter Challenge Arena',
      promoBannerCtaRoute: '/challenges',
      featuredModes: ['solo', 'multiplayer', 'challenge', 'quick', 'custom'],
      visibleLobbyModes: [
        'career',
        'auction',
        'tournament',
        'multiplayer',
        'challenge',
        'custom',
        'franchise',
        'records',
      ],
      featuredPlayerIds: [],
      heroBackdropUrl: '/src/assets/images/hero_stadium_twilight_1797259581759.jpg',
      featuredChallengeId: 'chal-06',
      visibleLeagueCodes: ['AUS', 'WI', 'ZAF', 'PAK', 'ENG', 'IND'],
      updatedByEmail: null,
      updatedAt: now,
    };

    this.seedEvents(now);

    // Subscribe to completed auctions to automatically emit player notifications & career XP
    auctionEngine.onAuctionCompleted((room) => {
      this.handleAuctionCompletedNotifications(room);
    });
  }

  private seedEvents(now: string) {
    const inThreeDays = new Date(Date.now() + 1000 * 60 * 60 * 24 * 3).toISOString();
    const inSevenDays = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();

    const presets: GameEventRecord[] = [
      {
        id: 'evt-daily-1',
        code: 'DAILY-01',
        eventType: 'daily_challenge',
        title: 'Daily Rapid Hammer',
        subtitle: 'Daily Challenge · Albion 100-Ball Series',
        description:
          'Complete a rapid-timer auction while retaining at least 400K reserve purse under Normal AI pressure.',
        rewardSummary: '+350 XP · +140 Reputation',
        targetRoute: '/challenges',
        challengeId: 'chal-02',
        startsAt: now,
        endsAt: inThreeDays,
        isActive: true,
        priority: 1,
        updatedAt: now,
      },
      {
        id: 'evt-weekly-1',
        code: 'WEEKLY-01',
        eventType: 'weekly_challenge',
        title: 'Weekly Mega Rebuild',
        subtitle: 'Weekly Challenge · Premier Heritage League',
        description:
          'Navigate a 6-franchise mega table against Hard AI strategists and secure domestic depth alongside marquee signings.',
        rewardSummary: '+500 XP · +200 Reputation',
        targetRoute: '/challenges',
        challengeId: 'chal-03',
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 2,
        updatedAt: now,
      },
      {
        id: 'evt-featured-1',
        code: 'FEATURED-01',
        eventType: 'featured_challenge',
        title: 'Marquee Battle vs Expert AI',
        subtitle: 'Featured Showcase · Cape Diamond Twenty',
        description:
          'Confront Aggressive Owner and Tactical Manager AI archetypes for Elite talent without exceeding 45% of starting purse.',
        rewardSummary: '+650 XP · +260 Reputation · Marquee Conqueror Title',
        targetRoute: '/challenges',
        challengeId: 'chal-06',
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 3,
        updatedAt: now,
      },
      {
        id: 'evt-limited-1',
        code: 'LIMITED-01',
        eventType: 'limited_event',
        title: 'Online Multi-Owner Draft Nights',
        subtitle: 'Live Multiplayer Spotlight',
        description:
          'Host or join a live public room with instant WebSocket synchronized countdowns and AI franchise backfill.',
        rewardSummary: 'Live Head-to-Head Franchise Competition',
        targetRoute: '/auctions/multiplayer',
        challengeId: null,
        startsAt: now,
        endsAt: inSevenDays,
        isActive: true,
        priority: 4,
        updatedAt: now,
      },
    ];

    for (const evt of presets) {
      this.events.set(evt.id, evt);
    }
  }

  private handleAuctionCompletedNotifications(room: AuctionRoomState) {
    for (const participant of room.participants) {
      if (!participant.userId) continue;
      const myFranchise = room.franchises.find((f) => f.ownerUserId === participant.userId);
      if (!myFranchise) continue;

      if (room.summary.mode === 'challenge' && room.challengeEvaluation) {
        const passed = room.challengeEvaluation.status === 'completed';
        this.pushNotification({
          userId: participant.userId,
          category: passed ? 'challenge_completed' : 'system',
          title: passed
            ? `Challenge Passed: ${room.summary.title}`
            : `Challenge Concluded: ${room.summary.title}`,
          message: passed
            ? `You met all objectives and signed ${myFranchise.squadCount} player(s). Claim your XP and Reputation reward now.`
            : `Auction concluded with ${myFranchise.squadCount} signing(s). Review objective breakdowns in Challenge Arena.`,
          actionRoute: `/auctions/${room.summary.id}`,
          actionLabel: passed ? 'Claim Reward' : 'View Results',
        });
      } else {
        this.pushNotification({
          userId: participant.userId,
          category: 'system',
          title: `Auction Completed: ${room.summary.title}`,
          message: `${myFranchise.franchiseName} finished with ${myFranchise.squadCount} player(s) signed.`,
          actionRoute: `/franchise/squad`,
          actionLabel: 'Inspect Squad',
        });
      }
    }
  }

  // ---- Home Config & Events ----
  getHomeConfig(): GameHomeConfig {
    return this.homeConfig;
  }

  updateHomeConfig(patch: Partial<GameHomeConfig>, actorEmail: string): GameHomeConfig {
    this.homeConfig = {
      ...this.homeConfig,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    return this.homeConfig;
  }

  listEvents(includeInactive = false): GameEventRecord[] {
    return Array.from(this.events.values())
      .filter((e) => includeInactive || e.isActive)
      .sort((a, b) => a.priority - b.priority || b.updatedAt.localeCompare(a.updatedAt));
  }

  createEvent(input: Omit<GameEventRecord, 'id' | 'updatedAt'>): GameEventRecord {
    const created: GameEventRecord = {
      ...input,
      id: crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    };
    this.events.set(created.id, created);
    return created;
  }

  updateEvent(id: string, patch: Partial<GameEventRecord>): GameEventRecord | null {
    const existing = this.events.get(id);
    if (!existing) return null;
    const updated: GameEventRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    this.events.set(id, updated);
    return updated;
  }

  // ---- Notifications ----
  pushNotification(input: {
    userId: string | null;
    category: GameNotificationCategory;
    title: string;
    message: string;
    actionRoute?: string | null;
    actionLabel?: string | null;
  }): GameNotificationRecord {
    const created: GameNotificationRecord = {
      id: crypto.randomUUID(),
      userId: input.userId,
      category: input.category,
      title: input.title,
      message: input.message,
      actionRoute: input.actionRoute ?? null,
      actionLabel: input.actionLabel ?? null,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.notifications.unshift(created);
    if (this.notifications.length > 500) {
      this.notifications.length = 500;
    }
    return created;
  }

  seedStarterNotificationsIfNeeded(user: UserProfile) {
    const existingUserNotifs = this.notifications.some((n) => n.userId === user.id);
    if (existingUserNotifs) return;

    this.pushNotification({
      userId: user.id,
      category: 'event',
      title: 'Welcome to Franchise Headquarters',
      message:
        'Your Southern Bash starter franchise charter is ready. Enter Solo Auction or Challenge Arena to begin building your squad.',
      actionRoute: '/play',
      actionLabel: 'Quick Play',
    });
  }

  listNotificationsForUser(userId: string): GameNotificationRecord[] {
    const readBroadcasts = this.readBroadcastIdsByUser.get(userId) ?? new Set<string>();
    return this.notifications
      .filter((n) => n.userId === userId || n.userId === null)
      .map((n) =>
        n.userId === null
          ? { ...n, isRead: readBroadcasts.has(n.id) }
          : n,
      )
      .slice(0, 30);
  }

  markNotificationRead(userId: string, notificationId: string): boolean {
    const found = this.notifications.find(
      (n) => n.id === notificationId && (n.userId === userId || n.userId === null),
    );
    if (!found) return false;
    if (found.userId === null) {
      let set = this.readBroadcastIdsByUser.get(userId);
      if (!set) {
        set = new Set();
        this.readBroadcastIdsByUser.set(userId, set);
      }
      set.add(notificationId);
    } else {
      found.isRead = true;
    }
    return true;
  }

  markAllNotificationsRead(userId: string): void {
    let set = this.readBroadcastIdsByUser.get(userId);
    if (!set) {
      set = new Set();
      this.readBroadcastIdsByUser.set(userId, set);
    }
    for (const n of this.notifications) {
      if (n.userId === userId) {
        n.isRead = true;
      } else if (n.userId === null) {
        set.add(n.id);
      }
    }
  }

  // ---- Dynamic Achievements ----
  computeAchievements(
    user: UserProfile,
    detailedRooms: AuctionRoomState[],
    challengesPassedCount: number,
  ): AchievementRecord[] {
    const completedRooms = detailedRooms.filter((r) => r.summary.status === 'completed');
    let totalSignings = 0;
    let eliteSignings = 0;
    let bestPurseSavedPct = 0;

    for (const room of completedRooms) {
      const f = room.franchises.find((fr) => fr.ownerUserId === user.id);
      if (!f) continue;
      totalSignings += f.squadCount;
      const savedPct = Math.round((f.remainingPurse / Math.max(1, f.initialPurse)) * 100);
      if (f.squadCount >= room.rules.minSquadSize && savedPct > bestPurseSavedPct) {
        bestPurseSavedPct = savedPct;
      }
      for (const lot of room.lots) {
        if (lot.status === 'sold' && lot.soldToFranchiseId === f.id && lot.player.market.playerTier === 'Elite') {
          eliteSignings += 1;
        }
      }
    }

    const franchiseConfigured = Boolean(user.franchiseName && user.franchiseCity);

    return [
      {
        id: 'ach-founding',
        code: 'FOUNDING_OWNER',
        name: 'Founding Owner',
        description: 'Register and activate your franchise ownership charter.',
        category: 'Ownership',
        xpReward: 100,
        reputationReward: 50,
        unlocked: true,
        progressCurrent: 1,
        progressTarget: 1,
      },
      {
        id: 'ach-architect',
        code: 'CLUBHOUSE_ARCHITECT',
        name: 'Clubhouse Architect',
        description: 'Establish a custom franchise name, home city, and emblem.',
        category: 'Ownership',
        xpReward: 150,
        reputationReward: 75,
        unlocked: franchiseConfigured,
        progressCurrent: franchiseConfigured ? 1 : 0,
        progressTarget: 1,
      },
      {
        id: 'ach-hammer',
        code: 'FIRST_HAMMER',
        name: 'First Victory Hammer',
        description: 'Complete your first live player auction room.',
        category: 'Auctions',
        xpReward: 250,
        reputationReward: 100,
        unlocked: completedRooms.length >= 1,
        progressCurrent: Math.min(1, completedRooms.length),
        progressTarget: 1,
      },
      {
        id: 'ach-roster',
        code: 'SQUAD_BUILDER',
        name: 'Franchise Squad Builder',
        description: 'Acquire at least 5 players across completed auction rooms.',
        category: 'Auctions',
        xpReward: 300,
        reputationReward: 125,
        unlocked: totalSignings >= 5,
        progressCurrent: Math.min(5, totalSignings),
        progressTarget: 5,
      },
      {
        id: 'ach-marquee',
        code: 'MARQUEE_COLLECTOR',
        name: 'Marquee Collector',
        description: 'Outbid rival franchises to win an Elite-tier player.',
        category: 'Auctions',
        xpReward: 400,
        reputationReward: 160,
        unlocked: eliteSignings >= 1,
        progressCurrent: Math.min(1, eliteSignings),
        progressTarget: 1,
      },
      {
        id: 'ach-purse',
        code: 'PURSE_STRATEGIST',
        name: 'Purse Strategist',
        description: 'Finish a valid auction squad while preserving 20%+ of starting purse.',
        category: 'Auctions',
        xpReward: 350,
        reputationReward: 140,
        unlocked: bestPurseSavedPct >= 20,
        progressCurrent: Math.min(20, bestPurseSavedPct),
        progressTarget: 20,
      },
      {
        id: 'ach-challenger',
        code: 'CHALLENGE_CONTENDER',
        name: 'Challenge Contender',
        description: 'Pass at least 1 Challenge Arena scenario.',
        category: 'Challenges',
        xpReward: 400,
        reputationReward: 175,
        unlocked: challengesPassedCount >= 1,
        progressCurrent: Math.min(1, challengesPassedCount),
        progressTarget: 1,
      },
      {
        id: 'ach-veteran',
        code: 'SEASONED_OWNER',
        name: 'Seasoned Franchise Executive',
        description: 'Reach Owner Career Level 3 through auctions and challenges.',
        category: 'Progression',
        xpReward: 500,
        reputationReward: 250,
        unlocked: user.careerLevel >= 3,
        progressCurrent: Math.min(3, user.careerLevel),
        progressTarget: 3,
      },
    ];
  }

  // ---- Main Game Hub Projection ----
  getGameHubDashboardData(user: UserProfile): GameHubDashboardData {
    this.seedStarterNotificationsIfNeeded(user);

    const detailedRooms = auctionEngine.getDetailedUserAuctionRooms(user.id);
    const recentAuctions = detailedRooms.slice(0, 5).map((r) => r.summary);
    const continueRoom =
      detailedRooms.find(
        (r) =>
          r.summary.status === 'in_progress' ||
          r.summary.status === 'paused' ||
          r.summary.status === 'lobby',
      )?.summary ?? null;

    const attempts = auctionEngine.listChallengeAttemptsForUser(user.id);
    const passedChallengeIds = new Set(
      attempts
        .filter((a) => a.status === 'completed' || a.status === 'reward_claimed')
        .map((a) => a.challengeId),
    );

    const completedRooms = detailedRooms.filter((r) => r.summary.status === 'completed');
    let playersAcquiredTotal = 0;
    for (const r of detailedRooms) {
      const f = r.franchises.find((fr) => fr.ownerUserId === user.id);
      if (f) playersAcquiredTotal += f.squadCount;
    }

    const achievements = this.computeAchievements(user, detailedRooms, passedChallengeIds.size);
    const notifications = this.listNotificationsForUser(user.id);
    const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length;

    const xpGoal = user.careerLevel * 500;
    const xpProgressPct = Math.min(100, Math.round((user.careerXp / Math.max(1, xpGoal)) * 100));

    const visibleCodes = new Set(this.homeConfig.visibleLeagueCodes);
    const visibleLeagues = GLOBAL_LEAGUES_PREVIEW.filter(
      (l) => visibleCodes.size === 0 || visibleCodes.has(l.code),
    );
    const unlockedLeaguesCount = visibleLeagues.filter(
      (l) => user.careerLevel >= l.unlockedAtLevel,
    ).length;

    const recentActivity: GameHubDashboardData['recentActivity'] = [];
    for (const r of detailedRooms.slice(0, 4)) {
      const f = r.franchises.find((fr) => fr.ownerUserId === user.id);
      recentActivity.push({
        id: `act-room-${r.summary.id}`,
        title:
          r.summary.status === 'completed'
            ? `Completed ${r.summary.title}`
            : `Entered ${r.summary.title}`,
        detail: f
          ? `${f.franchiseName} · ${f.squadCount} signing(s) · Room ${r.summary.roomCode}`
          : `Room ${r.summary.roomCode}`,
        timestamp: r.summary.completedAt ?? r.summary.startedAt ?? r.summary.createdAt,
        route: `/auctions/${r.summary.id}`,
        category: 'auction',
      });
    }

    if (user.franchiseName) {
      recentActivity.push({
        id: `act-franchise-${user.id}`,
        title: `Franchise Chartered: ${user.franchiseName}`,
        detail: `${user.franchiseCity || 'Global Circuit'} · Preferred region ${user.preferredRegion}`,
        timestamp: user.updatedAt,
        route: '/franchise',
        category: 'franchise',
      });
    }

    recentActivity.push({
      id: `act-account-${user.id}`,
      title: 'Owner Charter Activated',
      detail: `Career Level ${user.careerLevel} · ${user.reputationPoints} Reputation`,
      timestamp: user.createdAt,
      route: '/career',
      category: 'career',
    });

    recentActivity.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const allChallenges = auctionEngine.listChallenges(false);
    const featuredChallenge =
      allChallenges.find((c) => c.id === this.homeConfig.featuredChallengeId) ??
      allChallenges[0] ??
      null;

    const { items: publishedPool } = playerStore.queryPublicPlayers({
      category: 'all',
      page: 1,
      pageSize: 60,
    });
    const sortedByOvr = [...publishedPool].sort(
      (a, b) => b.ratings.overallRating - a.ratings.overallRating,
    );
    const pickedFeatured: typeof sortedByOvr = [];
    const seenIds = new Set<string>();

    // First honor admin-configured featured players & exact ordering when set
    const configuredIds = this.homeConfig.featuredPlayerIds ?? [];
    for (const id of configuredIds) {
      const match = publishedPool.find((p) => p.id === id);
      if (match && !seenIds.has(match.id)) {
        pickedFeatured.push(match);
        seenIds.add(match.id);
      }
      if (pickedFeatured.length >= 6) break;
    }

    const desiredRoles: PlayerRole[] = [
      'Batter',
      'Fast Bowler',
      'Batting All-rounder',
      'Wicketkeeper Batter',
      'Spin Bowler',
      'Bowling All-rounder',
    ];
    for (const r of desiredRoles) {
      if (pickedFeatured.length >= 6) break;
      const match = sortedByOvr.find((p) => p.primaryRole === r && !seenIds.has(p.id));
      if (match) {
        pickedFeatured.push(match);
        seenIds.add(match.id);
      }
    }
    for (const p of sortedByOvr) {
      if (pickedFeatured.length >= 6) break;
      if (!seenIds.has(p.id)) {
        pickedFeatured.push(p);
        seenIds.add(p.id);
      }
    }

    const starterLeague =
      GLOBAL_LEAGUES_PREVIEW.find((l) => l.status === 'Starter') ?? GLOBAL_LEAGUES_PREVIEW[0];

    const franchiseOverviewSummary = franchiseOverviewSummaryProvider
      ? franchiseOverviewSummaryProvider(user)
      : {
          squadCount: 0,
          maxSquadSize: 22,
          overallStrength: 0,
          chemistryScore: 0,
          remainingPurse: 12000000,
          currency: 'USD',
          hasPlayingXI: false,
        };

    const activeTournamentsList = tournamentListProvider ? tournamentListProvider(user) : [];
    const careerProjection = careerSummaryProvider
      ? careerSummaryProvider(user)
      : { activeCareerSave: null, careerSavesCount: 0, trophiesCount: 0 };

    const onlinePresenceSummary = socialSummaryProvider
      ? socialSummaryProvider(user)
      : {
          onlineOwnersCount: 1,
          friendsOnlineCount: 0,
          pendingFriendRequestsCount: 0,
          pendingInvitesCount: 0,
          unreadSocialCount: 0,
        };
    const onlineLeaguesPreview = onlineLeaguesProvider ? onlineLeaguesProvider() : [];
    const upcomingOnlineMatches: GameHubDashboardData['upcomingOnlineMatches'] = activeTournamentsList
      .filter((t) => Boolean(t.nextMatchId))
      .slice(0, 4)
      .map((t) => ({
        matchId: t.nextMatchId!,
        tournamentId: t.id,
        tournamentName: t.name,
        leagueCode: t.leagueName,
        opponentName: t.nextMatchLabel || 'Scheduled Fixture',
        cricketFormat: t.cricketFormat,
        stageLabel: t.stageLabel,
        competitionMode: 'online_casual',
      }));

    return {
      homeConfig: this.homeConfig,
      activeEvents: this.listEvents(false),
      notifications,
      unreadNotificationsCount,
      achievements,
      careerSummary: {
        level: user.careerLevel,
        xp: user.careerXp,
        xpGoal,
        xpProgressPct,
        reputation: user.reputationPoints,
        auctionsPlayed: detailedRooms.length,
        auctionsCompleted: completedRooms.length,
        playersAcquiredTotal,
        challengesCompleted: passedChallengeIds.size,
        unlockedLeaguesCount,
        totalLeaguesCount: onlineLeaguesPreview.length > 0 ? onlineLeaguesPreview.length : visibleLeagues.length,
      },
      activeCareerSave: careerProjection.activeCareerSave,
      careerSavesCount: careerProjection.careerSavesCount,
      trophiesCount: careerProjection.trophiesCount,
      continueAuction: continueRoom,
      recentAuctions,
      recentActivity: recentActivity.slice(0, 6),
      publicMultiplayerRoomsCount: auctionEngine.listPublicMultiplayerRooms().length,
      featuredChallenge,
      challengeCount: allChallenges.length,
      activeChallengesPreview: allChallenges.slice(0, 3),
      availableLeaguesCount: onlineLeaguesPreview.length > 0 ? onlineLeaguesPreview.length : visibleLeagues.length,
      starterLeagueName: starterLeague?.name ?? 'Big Bash League',
      achievementsUnlockedCount: achievements.filter((a) => a.unlocked).length,
      featuredPlayers: pickedFeatured,
      franchiseOverviewSummary,
      activeTournamentsList,
      activeTournament: activeTournamentProvider ? activeTournamentProvider(user) : null,
      competitiveProfile: competitiveRankStore.getSnapshot(user.id),
      onlinePresenceSummary,
      onlineLeaguesPreview,
      upcomingOnlineMatches,
      activeMatchmakingTicket: matchmakingTicketProvider ? matchmakingTicketProvider(user.id) : null,
    };
  }

  // ---- Franchise HQ Projection ----
  getFranchiseHeadquartersData(user: UserProfile): FranchiseHeadquartersData {
    const detailedRooms = auctionEngine.getDetailedUserAuctionRooms(user.id);
    const activeRoom =
      detailedRooms.find(
        (r) =>
          r.summary.status === 'in_progress' ||
          r.summary.status === 'paused' ||
          r.summary.status === 'lobby',
      ) ?? null;
    const latestCompleted =
      detailedRooms.find((r) => r.summary.status === 'completed') ?? null;

    const squadRoster: FranchiseHeadquartersData['squadRoster'] = [];
    const recentTransactions: FranchiseHeadquartersData['recentTransactions'] = [];
    const roleBreakdown = emptyRoleCounts();

    let totalInitialPurse = 0;
    let totalSpent = 0;
    let totalRemaining = 0;
    let currency = 'USD';
    let highestSigningName: string | null = null;
    let highestSigningPrice = 0;

    // Aggregate primary active or most recent completed franchise snapshot + roster across rooms
    const referenceRoom = activeRoom ?? latestCompleted;
    if (referenceRoom) {
      const f = referenceRoom.franchises.find((fr) => fr.ownerUserId === user.id);
      if (f) {
        totalInitialPurse = f.initialPurse;
        totalSpent = f.totalSpent;
        totalRemaining = f.remainingPurse;
        currency = referenceRoom.rules.currency;
      }
    }

    for (const room of detailedRooms) {
      const f = room.franchises.find((fr) => fr.ownerUserId === user.id);
      if (!f) continue;

      for (const lot of room.lots) {
        if (lot.status === 'sold' && lot.soldToFranchiseId === f.id && lot.soldPrice !== null) {
          roleBreakdown[lot.player.primaryRole] =
            (roleBreakdown[lot.player.primaryRole] ?? 0) + 1;
          squadRoster.push({
            player: lot.player,
            purchasePrice: lot.soldPrice,
            currency: room.rules.currency,
            auctionTitle: room.summary.title,
            auctionId: room.summary.id,
            acquiredAt: room.summary.completedAt ?? room.summary.startedAt ?? room.summary.createdAt,
          });
          recentTransactions.push({
            id: `${room.summary.id}:${lot.id}`,
            playerName: lot.player.fullName,
            role: lot.player.primaryRole,
            amount: lot.soldPrice,
            currency: room.rules.currency,
            auctionTitle: room.summary.title,
            timestamp: room.summary.completedAt ?? room.summary.createdAt,
          });
          if (lot.soldPrice > highestSigningPrice) {
            highestSigningPrice = lot.soldPrice;
            highestSigningName = lot.player.fullName;
          }
        }
      }
    }

    const avgSigningCost =
      squadRoster.length > 0
        ? Math.round(
            squadRoster.reduce((acc, s) => acc + s.purchasePrice, 0) / squadRoster.length,
          )
        : 0;
    const purseUtilizationPct =
      totalInitialPurse > 0 ? Math.round((totalSpent / totalInitialPurse) * 100) : 0;

    return {
      profile: user,
      activeAuction: activeRoom?.summary ?? null,
      latestCompletedAuction: latestCompleted?.summary ?? null,
      squadRoster,
      financialSummary: {
        totalInitialPurse,
        totalSpent,
        totalRemaining,
        currency,
        avgSigningCost,
        highestSigningName,
        highestSigningPrice,
        purseUtilizationPct,
      },
      roleBreakdown,
      recentTransactions: recentTransactions.slice(0, 20),
    };
  }

  getAdminAnalytics(): AdminGameAnalytics {
    const globalStats = auctionEngine.getGlobalAnalyticsData();
    return {
      ...globalStats,
      aiMetrics: aiPerformanceService.getPersonaPerformanceMetrics(),
      recentAiDecisions: aiPerformanceService.listDecisionLogs({ limit: 35 }),
    };
  }
}

export const gameHubStore = new GameHubStore();
