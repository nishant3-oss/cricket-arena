import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW } from '../src/data/phase01Catalog.ts';
import { LEAGUE_AUCTION_PRESETS, NEUTRAL_FRANCHISE_POOL } from '../src/lib/auctionRules.ts';
import type {
  AdminUser,
  AiDifficulty,
  AuctionFormat,
  AuctionRoomState,
  BattingApproach,
  BowlingApproach,
  CareerAdminConfig,
  CareerAiFranchiseState,
  CareerFinancialEntry,
  CareerFranchiseLegacy,
  CareerFranchiseRecords,
  CareerFranchiseTier,
  CareerObjectiveRecord,
  CareerPlayerDevelopmentLog,
  CareerPlayerLifecycleState,
  CareerPlayerRetirementRecord,
  CareerPlayerSeasonEntry,
  CareerRetentionRuleConfig,
  CareerRewardRecord,
  CareerSaveRecord,
  CareerSaveSlotSummary,
  CareerSaveStatus,
  CareerSeasonAwards,
  CareerSeasonStage,
  CareerSeasonStageEvent,
  CareerSeasonSummary,
  CareerSquadMember,
  CareerTrophyRecord,
  CricketFormat,
  PlayerRecord,
  PlayerRole,
  PublicPlayerProfile,
  TeamPhilosophy,
  TournamentFormat,
  TournamentRecord,
  UserProfile,
} from '../src/types/domain.ts';
import { aiPersonalityService } from './ai/aiPersonalityService.ts';
import { auctionEngine } from './auctionEngine.ts';
import { registerCareerSummaryProvider } from './gameHubStore.ts';
import {
  applyDeltasToPlayerProfile,
  createInitialPlayerLifecycleState,
  DEFAULT_CAREER_ADMIN_CONFIG,
  evaluateFranchiseTier,
  evaluatePlayerRetirement,
  evaluatePlayerSeasonProgression,
  generateYouthIntakeBatch,
} from './careerPlayerLifecycle.ts';
import { gameHubStore } from './gameHubStore.ts';
import { playerStore } from './playerStore.ts';
import { arenaStore } from './store.ts';
import { tournamentStore } from './tournamentStore.ts';

export const CAREER_STAGE_ORDER: CareerSeasonStage[] = [
  'season_announcement',
  'pre_season_prep',
  'retention_release',
  'auction_preparation',
  'player_auction',
  'squad_finalization',
  'tournament_fixtures',
  'league_competition',
  'playoffs',
  'championship_final',
  'season_awards',
  'financial_settlement',
  'season_review',
  'off_season',
  'next_season_prep',
];

const STAGE_NEXT_LABELS: Record<CareerSeasonStage, string> = {
  season_announcement: 'Confirm Season Entry & Advance',
  pre_season_prep: 'Proceed to Retention & Release',
  retention_release: 'Finalize Retentions & Prep Auction',
  auction_preparation: 'Enter Season Auction Stage',
  player_auction: 'Proceed to Squad Finalization',
  squad_finalization: 'Proceed to Tournament Fixtures',
  tournament_fixtures: 'Start League Competition',
  league_competition: 'Advance to Playoffs',
  playoffs: 'Advance to Championship Final',
  championship_final: 'Proceed to Season Awards',
  season_awards: 'Proceed to Financial Settlement',
  financial_settlement: 'Open Season Review',
  season_review: 'Begin Off-Season Progression',
  off_season: 'Prepare Next Season',
  next_season_prep: 'Launch Next Season',
};

interface InternalCareerRecord {
  id: string;
  userId: string;
  careerName: string;
  status: CareerSaveStatus;
  franchiseIdentity: CareerSaveRecord['franchiseIdentity'];
  leagueCode: string;
  leagueName: string;
  currentSeasonNumber: number;
  currentStage: CareerSeasonStage;
  franchiseTier: CareerFranchiseTier;
  reputationScore: number;
  careerXp: number;
  financialState: CareerSaveRecord['financialState'];
  squad: CareerSquadMember[];
  playingXIPlayerIds: string[];
  captainPlayerId: string | null;
  viceCaptainPlayerId: string | null;
  aiFranchises: CareerAiFranchiseState[];
  activeAuctionRoomId: string | null;
  activeTournamentId: string | null;
  pendingRetentionDecisions: CareerSaveRecord['pendingRetentionDecisions'];
  seasonSummaries: CareerSeasonSummary[];
  stageEvents: CareerSeasonStageEvent[];
  playerStates: Record<string, CareerPlayerLifecycleState>;
  retiredPlayers: CareerPlayerRetirementRecord[];
  legacy: CareerFranchiseLegacy;
  objectives: CareerObjectiveRecord[];
  rewards: CareerRewardRecord[];
  unlockedLeagueCodes: string[];
  // Idempotency / runtime guards
  appliedStageKeys: Set<string>;
  syncedAuctionIds: Set<string>;
  syncedTournamentIds: Set<string>;
  consecutiveWinsCurrent: number;
  droughtCounterCurrent: number;
  seasonMatchRevenue: number;
  seasonPrizeRevenue: number;
  lastAuctionUnsoldIds: string[];
  createdAt: string;
  updatedAt: string;
}

function emptyRecords(): CareerFranchiseRecords {
  return {
    mostRunsInSeason: null,
    mostWicketsInSeason: null,
    highestIndividualScore: null,
    bestBowlingFigures: null,
    highestPartnership: null,
    highestTeamTotal: null,
    biggestVictory: null,
    mostConsecutiveWins: 0,
    longestChampionshipDrought: 0,
    mostSuccessfulSeason: null,
    mostExpensiveAcquisition: null,
    bestBargainAcquisition: null,
  };
}

class CareerStoreManager {
  private careers = new Map<string, InternalCareerRecord>();
  private adminConfig: CareerAdminConfig = JSON.parse(
    JSON.stringify(DEFAULT_CAREER_ADMIN_CONFIG),
  ) as CareerAdminConfig;

  constructor() {
    auctionEngine.onAuctionCompleted((room) => {
      const link = auctionEngine.getRoomCareerLink(room.summary.id);
      if (link) {
        try {
          this.syncAuctionRoomIntoCareer(link.careerId, room);
        } catch {
          // ignore background sync issues
        }
      }
    });

    tournamentStore.onTournamentUpdated((tournament) => {
      for (const career of this.careers.values()) {
        if (career.activeTournamentId === tournament.id) {
          try {
            this.syncTournamentProgressIntoCareer(career, tournament);
          } catch {
            // ignore background sync issues
          }
        }
      }
    });
  }

  // ---- Config Helpers ----
  getAdminConfig(): CareerAdminConfig {
    return JSON.parse(JSON.stringify(this.adminConfig)) as CareerAdminConfig;
  }

  updateAdminConfig(
    patch: Partial<CareerAdminConfig>,
    actor: AdminUser,
  ): CareerAdminConfig {
    const next: CareerAdminConfig = {
      ...this.adminConfig,
      seasonMatchXpWin:
        typeof patch.seasonMatchXpWin === 'number'
          ? Math.max(20, Math.min(2000, Math.round(patch.seasonMatchXpWin)))
          : this.adminConfig.seasonMatchXpWin,
      seasonMatchXpLoss:
        typeof patch.seasonMatchXpLoss === 'number'
          ? Math.max(5, Math.min(1000, Math.round(patch.seasonMatchXpLoss)))
          : this.adminConfig.seasonMatchXpLoss,
      championshipReputationBonus:
        typeof patch.championshipReputationBonus === 'number'
          ? Math.max(50, Math.min(2000, Math.round(patch.championshipReputationBonus)))
          : this.adminConfig.championshipReputationBonus,
      playoffReputationBonus:
        typeof patch.playoffReputationBonus === 'number'
          ? Math.max(10, Math.min(1000, Math.round(patch.playoffReputationBonus)))
          : this.adminConfig.playoffReputationBonus,
      woodenSpoonReputationPenalty:
        typeof patch.woodenSpoonReputationPenalty === 'number'
          ? Math.max(-500, Math.min(0, Math.round(patch.woodenSpoonReputationPenalty)))
          : this.adminConfig.woodenSpoonReputationPenalty,
      allowManualSeasonAdvance:
        typeof patch.allowManualSeasonAdvance === 'boolean'
          ? patch.allowManualSeasonAdvance
          : this.adminConfig.allowManualSeasonAdvance,
      lifecycle: patch.lifecycle
        ? {
            ...this.adminConfig.lifecycle,
            ...patch.lifecycle,
            maxAnnualGain: Math.max(1, Math.min(12, Math.round(patch.lifecycle.maxAnnualGain ?? this.adminConfig.lifecycle.maxAnnualGain))),
            maxAnnualDecline: Math.max(1, Math.min(12, Math.round(patch.lifecycle.maxAnnualDecline ?? this.adminConfig.lifecycle.maxAnnualDecline))),
          }
        : this.adminConfig.lifecycle,
      youthIntake: patch.youthIntake
        ? {
            ...this.adminConfig.youthIntake,
            ...patch.youthIntake,
            prospectsPerIntake: Math.max(1, Math.min(12, Math.round(patch.youthIntake.prospectsPerIntake ?? this.adminConfig.youthIntake.prospectsPerIntake))),
          }
        : this.adminConfig.youthIntake,
      franchiseTiers: Array.isArray(patch.franchiseTiers) && patch.franchiseTiers.length > 0
        ? patch.franchiseTiers
        : this.adminConfig.franchiseTiers,
      retentionRules: Array.isArray(patch.retentionRules) && patch.retentionRules.length > 0
        ? patch.retentionRules
        : this.adminConfig.retentionRules,
      leagueUnlockRules: Array.isArray(patch.leagueUnlockRules) && patch.leagueUnlockRules.length > 0
        ? patch.leagueUnlockRules
        : this.adminConfig.leagueUnlockRules,
      updatedByEmail: actor.email,
      updatedAt: new Date().toISOString(),
    };

    this.adminConfig = next;
    return this.getAdminConfig();
  }

  triggerYouthIntakeByAdmin(actor: AdminUser, count?: number): {
    createdCount: number;
    requireAdminApproval: boolean;
    players: PlayerRecord[];
  } {
    const players = generateYouthIntakeBatch({
      config: this.adminConfig,
      actor,
      count,
    });
    return {
      createdCount: players.length,
      requireAdminApproval: this.adminConfig.youthIntake.requireAdminApproval,
      players,
    };
  }

  listCareersForAdminInspector() {
    const list = Array.from(this.careers.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    return list.map((c) => {
      const owner = arenaStore.getPlayerById(c.userId);
      const devLogs = Object.values(c.playerStates)
        .flatMap((ps) => ps.developmentLogs)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12);
      return {
        id: c.id,
        careerName: c.careerName,
        ownerDisplayName: owner?.displayName ?? 'Owner',
        ownerEmail: owner?.email ?? '',
        franchiseName: c.franchiseIdentity.name,
        leagueCode: c.leagueCode,
        leagueName: c.leagueName,
        status: c.status,
        currentSeasonNumber: c.currentSeasonNumber,
        currentStage: c.currentStage,
        franchiseTier: c.franchiseTier,
        reputationScore: c.reputationScore,
        careerXp: c.careerXp,
        totalChampionships: c.legacy.totalChampionships,
        retiredCount: c.retiredPlayers.length,
        unlockedLeaguesCount: c.unlockedLeagueCodes.length,
        recentDevelopmentLogs: devLogs,
        updatedAt: c.updatedAt,
      };
    });
  }

  private getRetentionRule(leagueCode: string): CareerRetentionRuleConfig {
    return (
      this.adminConfig.retentionRules.find((r) => r.leagueCode === leagueCode) ??
      this.adminConfig.retentionRules[0]
    );
  }

  private getLeaguePreset(leagueCode: string) {
    return LEAGUE_AUCTION_PRESETS[leagueCode] ?? LEAGUE_AUCTION_PRESETS.AUS;
  }

  private pushStageEvent(
    career: InternalCareerRecord,
    title: string,
    detail: string,
  ) {
    career.stageEvents.unshift({
      id: crypto.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      stage: career.currentStage,
      title,
      detail,
      createdAt: new Date().toISOString(),
    });
    if (career.stageEvents.length > 80) career.stageEvents.length = 80;
  }

  private pushFinancialEntry(
    career: InternalCareerRecord,
    params: {
      type: CareerFinancialEntry['type'];
      direction: CareerFinancialEntry['direction'];
      amount: number;
      description: string;
    },
  ) {
    const amt = Math.max(0, Math.round(params.amount));
    if (params.direction === 'debit') {
      career.financialState.currentPurse = Math.max(0, career.financialState.currentPurse - amt);
      career.financialState.totalSpentAllTime += amt;
    } else {
      career.financialState.currentPurse += amt;
      if (params.type === 'prize_money' || params.type === 'match_revenue') {
        career.financialState.totalRewardsAllTime += amt;
      }
    }
    career.financialState.ledger.unshift({
      id: crypto.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      type: params.type,
      direction: params.direction,
      amount: amt,
      balanceAfter: career.financialState.currentPurse,
      currency: career.financialState.currency,
      description: params.description,
      createdAt: new Date().toISOString(),
    });
    if (career.financialState.ledger.length > 200) {
      career.financialState.ledger.length = 200;
    }
  }

  private ensurePlayerState(
    career: InternalCareerRecord,
    player: PublicPlayerProfile,
  ): CareerPlayerLifecycleState {
    if (!career.playerStates[player.id]) {
      career.playerStates[player.id] = createInitialPlayerLifecycleState(player);
    }
    return career.playerStates[player.id];
  }

  private getCareerEffectivePlayerProfile(
    career: InternalCareerRecord,
    playerId: string,
  ): PublicPlayerProfile | null {
    const base = playerStore.getPublicPlayerById(playerId);
    if (!base) return null;
    const state = career.playerStates[playerId];
    return applyDeltasToPlayerProfile(base, state, playerStore.getRatingConfig());
  }

  private refreshCareerSquadRatings(career: InternalCareerRecord) {
    const ratingCfg = playerStore.getRatingConfig();
    career.squad = career.squad.map((m) => {
      const base = playerStore.getPublicPlayerById(m.playerId);
      const st = career.playerStates[m.playerId];
      if (!base || !st) return m;
      const eff = applyDeltasToPlayerProfile(base, st, ratingCfg);
      return {
        ...m,
        overallRating: eff.ratings.overallRating,
        battingRating: eff.ratings.battingRating,
        bowlingRating: eff.ratings.bowlingRating,
        fieldingRating: eff.ratings.fieldingRating,
        effectiveAge: st.effectiveAge,
        status: st.isRetired ? 'retired' : m.status,
      };
    });
  }

  private evaluateLeagueUnlocks(
    career: InternalCareerRecord,
    user: UserProfile,
  ): string[] {
    const newlyUnlocked: string[] = [];
    for (const rule of this.adminConfig.leagueUnlockRules) {
      if (!rule.isActive) continue;
      if (career.unlockedLeagueCodes.includes(rule.leagueCode)) continue;

      let satisfied = false;
      const seasonsCompleted = career.seasonSummaries.length;
      const playoffCount = career.seasonSummaries.filter((s) => s.qualifiedPlayoffs).length;
      const champCount = career.legacy.totalChampionships;

      if (rule.conditionType === 'starter') satisfied = true;
      else if (rule.conditionType === 'season_complete') satisfied = seasonsCompleted >= rule.targetValue;
      else if (rule.conditionType === 'qualify_playoffs') satisfied = playoffCount >= rule.targetValue;
      else if (rule.conditionType === 'win_championship') satisfied = champCount >= rule.targetValue;
      else if (rule.conditionType === 'reputation_threshold') satisfied = career.reputationScore >= rule.targetValue;
      else if (rule.conditionType === 'career_level') {
        satisfied = user.careerLevel >= rule.targetValue || champCount >= 2;
      }

      if (satisfied) {
        career.unlockedLeagueCodes.push(rule.leagueCode);
        newlyUnlocked.push(rule.leagueCode);
        this.grantCareerRewardIdempotent(career, {
          rewardKey: `league_unlock:${rule.leagueCode}`,
          category: 'League Unlock',
          title: `${rule.leagueName} License`,
          description: `Unlocked entry into ${rule.leagueName} (${rule.leagueCode}).`,
        });
      }
    }
    return newlyUnlocked;
  }

  private grantCareerRewardIdempotent(
    career: InternalCareerRecord,
    input: Omit<CareerRewardRecord, 'id' | 'seasonNumber' | 'claimedAt'>,
  ): boolean {
    if (career.rewards.some((r) => r.rewardKey === input.rewardKey)) {
      return false;
    }
    career.rewards.unshift({
      ...input,
      id: crypto.randomUUID(),
      seasonNumber: career.currentSeasonNumber,
      claimedAt: new Date().toISOString(),
    });
    return true;
  }

  private seedSeasonObjectives(career: InternalCareerRecord) {
    const season = career.currentSeasonNumber;
    const seasonTag = `s${season}`;

    const candidates: Array<Omit<CareerObjectiveRecord, 'id' | 'currentValue' | 'completed' | 'rewardClaimed'>> = [
      {
        code: `${seasonTag}_complete_auction`,
        seasonNumber: season,
        horizon: 'short_term',
        title: `Complete Season ${season} Player Auction`,
        description: `Draft a competitive squad in the ${career.leagueName} auction room.`,
        targetValue: 1,
        rewardXp: 120,
        rewardReputation: 45,
      },
      {
        code: `${seasonTag}_win_matches`,
        seasonNumber: season,
        horizon: 'seasonal',
        title: `Win 2+ Matches in Season ${season}`,
        description: 'Build momentum across league fixtures and tactical matchups.',
        targetValue: 2,
        rewardXp: 180,
        rewardReputation: 70,
      },
      {
        code: `${seasonTag}_playoff_berth`,
        seasonNumber: season,
        horizon: 'seasonal',
        title: `Qualify for Season ${season} Playoffs`,
        description: 'Finish in the qualification zone to compete for the title.',
        targetValue: 1,
        rewardXp: 240,
        rewardReputation: 110,
      },
    ];

    if (season === 1) {
      candidates.push({
        code: 'career_first_trophy',
        seasonNumber: season,
        horizon: 'long_term',
        title: 'Claim Inaugural Franchise Championship',
        description: 'Lift your club’s first league trophy and engrave it in the Trophy Cabinet.',
        targetValue: 1,
        rewardXp: 450,
        rewardReputation: 200,
      });
      candidates.push({
        code: 'career_established_tier',
        seasonNumber: season,
        horizon: 'long_term',
        title: 'Reach Established Franchise Tier',
        description: 'Grow your club through multiple seasons and sustained reputation.',
        targetValue: 1,
        rewardXp: 350,
        rewardReputation: 150,
      });
    }

    for (const c of candidates) {
      if (!career.objectives.some((o) => o.code === c.code)) {
        career.objectives.push({
          ...c,
          id: crypto.randomUUID(),
          currentValue: 0,
          completed: false,
          rewardClaimed: false,
        });
      }
    }
  }

  private evaluateObjectivesAndRewards(career: InternalCareerRecord) {
    const sNum = career.currentSeasonNumber;
    const seasonTag = `s${sNum}`;
    const auctionDone =
      career.activeAuctionRoomId && career.syncedAuctionIds.has(career.activeAuctionRoomId)
        ? 1
        : 0;
    const tour = career.activeTournamentId
      ? tournamentStore.getTournament(career.activeTournamentId, career.userId)
      : null;
    const myStanding = tour?.humanTeamKey
      ? tour.standings.find((st) => st.teamKey === tour.humanTeamKey)
      : null;
    const seasonSummary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);

    for (const obj of career.objectives) {
      if (obj.code === `${seasonTag}_complete_auction`) {
        obj.currentValue = Math.max(obj.currentValue, auctionDone);
      } else if (obj.code === `${seasonTag}_win_matches`) {
        obj.currentValue = Math.max(obj.currentValue, myStanding?.wins ?? seasonSummary?.wins ?? 0);
      } else if (obj.code === `${seasonTag}_playoff_berth`) {
        const qualified = seasonSummary?.qualifiedPlayoffs || (tour?.status === 'completed' && myStanding && myStanding.position <= tour.qualificationSlots);
        obj.currentValue = Math.max(obj.currentValue, qualified ? 1 : 0);
      } else if (obj.code === 'career_first_trophy') {
        obj.currentValue = Math.max(obj.currentValue, career.legacy.totalChampionships >= 1 ? 1 : 0);
      } else if (obj.code === 'career_established_tier') {
        const tierOrder: CareerFranchiseTier[] = [
          'Emerging Franchise',
          'Rising Contender',
          'Established Franchise',
          'Elite Franchise',
          'Legendary Franchise',
        ];
        obj.currentValue = tierOrder.indexOf(career.franchiseTier) >= 2 ? 1 : 0;
      }

      if (!obj.completed && obj.currentValue >= obj.targetValue) {
        obj.completed = true;
      }

      if (obj.completed && !obj.rewardClaimed) {
        obj.rewardClaimed = true;
        career.careerXp += obj.rewardXp;
        career.reputationScore += obj.rewardReputation;
        arenaStore.grantPlayerChallengeReward(career.userId, obj.rewardXp, obj.rewardReputation);
        this.grantCareerRewardIdempotent(career, {
          rewardKey: `obj_badge:${obj.code}`,
          category: 'Profile Badge',
          title: `${obj.title} Distinction`,
          description: `Earned for completing objective: ${obj.title}.`,
        });
      }
    }

    career.franchiseTier = evaluateFranchiseTier(
      career.reputationScore,
      career.legacy.totalSeasonsPlayed,
      career.legacy.totalChampionships,
      this.adminConfig.franchiseTiers,
    );
  }

  private getOwnedCareerOrThrow(userId: string, careerId: string): InternalCareerRecord {
    const career = this.careers.get(careerId);
    if (!career) throw new Error('CAREER_NOT_FOUND');
    if (career.userId !== userId) throw new Error('CAREER_FORBIDDEN');
    return career;
  }

  // ---- Stage Eligibility Guards ----
  private evaluateStageAdvanceCondition(
    career: InternalCareerRecord,
  ): CareerSaveRecord['currentStageCondition'] {
    const blockingReasons: string[] = [];
    const s = career.currentStage;

    if (career.status === 'archived') {
      blockingReasons.push('Restore this archived career save before advancing seasons.');
    }

    if (s === 'player_auction') {
      const room = career.activeAuctionRoomId
        ? auctionEngine.getRoomStateForUser(career.activeAuctionRoomId, career.userId)
        : null;
      if (!room) {
        blockingReasons.push('Launch the Season Auction before advancing.');
      } else if (room.summary.status !== 'completed') {
        blockingReasons.push('Complete or Quick-Resolve the active Season Auction before finalizing your squad.');
      }
    }

    if (s === 'squad_finalization') {
      const activeCount = career.squad.filter((m) => m.status === 'active').length;
      if (activeCount > 0 && career.playingXIPlayerIds.length === 0) {
        blockingReasons.push('Confirm your Playing XI (or use Auto-Pick XI) before generating fixtures.');
      }
    }

    if (s === 'tournament_fixtures') {
      if (!career.activeTournamentId) {
        blockingReasons.push('Generate the Season Tournament schedule before entering league play.');
      }
    }

    if (s === 'league_competition') {
      const tour = career.activeTournamentId
        ? tournamentStore.getTournament(career.activeTournamentId, career.userId)
        : null;
      if (!tour) {
        blockingReasons.push('Launch Season Tournament first.');
      } else {
        const pendingLeague = tour.matches.some((m) => !m.isPlayoffMatch && m.status !== 'completed');
        if (pendingLeague) {
          blockingReasons.push('Complete all League Stage fixtures before advancing to Playoffs.');
        }
      }
    }

    if (s === 'playoffs') {
      const tour = career.activeTournamentId
        ? tournamentStore.getTournament(career.activeTournamentId, career.userId)
        : null;
      if (tour) {
        const pendingPlayoffs = tour.matches.some(
          (m) => m.isPlayoffMatch && m.stageCode !== 'FINAL' && m.status !== 'completed',
        );
        if (pendingPlayoffs) {
          blockingReasons.push('Complete all Playoff qualifiers/semifinals before the Championship Final.');
        }
      }
    }

    if (s === 'championship_final') {
      const tour = career.activeTournamentId
        ? tournamentStore.getTournament(career.activeTournamentId, career.userId)
        : null;
      if (!tour || tour.status !== 'completed') {
        blockingReasons.push('Simulate or complete the Championship Final before Season Awards.');
      }
    }

    return {
      canAdvance: blockingReasons.length === 0,
      blockingReasons,
      recommendedActionLabel: STAGE_NEXT_LABELS[s],
    };
  }

  private toSlotSummary(c: InternalCareerRecord): CareerSaveSlotSummary {
    return {
      id: c.id,
      userId: c.userId,
      careerName: c.careerName,
      status: c.status,
      franchiseName: c.franchiseIdentity.name,
      franchiseCity: c.franchiseIdentity.city,
      franchiseEmblem: c.franchiseIdentity.emblem,
      franchiseAccentHex: c.franchiseIdentity.accentHex,
      leagueCode: c.leagueCode,
      leagueName: c.leagueName,
      currentSeasonNumber: c.currentSeasonNumber,
      currentStage: c.currentStage,
      franchiseTier: c.franchiseTier,
      reputationScore: c.reputationScore,
      careerXp: c.careerXp,
      totalChampionships: c.legacy.totalChampionships,
      squadCount: c.squad.filter((m) => m.status === 'active').length,
      remainingPurse: c.financialState.currentPurse,
      currency: c.financialState.currency,
      updatedAt: c.updatedAt,
      createdAt: c.createdAt,
    };
  }

  private toCareerSaveRecord(c: InternalCareerRecord, user: UserProfile): CareerSaveRecord {
    const condition = this.evaluateStageAdvanceCondition(c);
    return {
      id: c.id,
      userId: c.userId,
      careerName: c.careerName,
      status: c.status,
      franchiseIdentity: { ...c.franchiseIdentity },
      leagueCode: c.leagueCode,
      leagueName: c.leagueName,
      currentSeasonNumber: c.currentSeasonNumber,
      currentStage: c.currentStage,
      currentStageCondition: condition,
      franchiseTier: c.franchiseTier,
      reputationScore: c.reputationScore,
      careerXp: c.careerXp,
      financialState: {
        ...c.financialState,
        ledger: c.financialState.ledger.slice(0, 60),
      },
      squad: [...c.squad],
      playingXIPlayerIds: [...c.playingXIPlayerIds],
      captainPlayerId: c.captainPlayerId,
      viceCaptainPlayerId: c.viceCaptainPlayerId,
      aiFranchises: c.aiFranchises.map((a) => ({ ...a, decisionLog: a.decisionLog.slice(0, 10) })),
      activeAuctionRoomId: c.activeAuctionRoomId,
      activeTournamentId: c.activeTournamentId,
      pendingRetentionDecisions: [...c.pendingRetentionDecisions],
      seasonSummaries: [...c.seasonSummaries],
      stageEvents: c.stageEvents.slice(0, 30),
      playerStates: c.playerStates,
      retiredPlayers: [...c.retiredPlayers],
      legacy: {
        ...c.legacy,
        trophies: [...c.legacy.trophies],
        reputationHistory: c.legacy.reputationHistory.slice(0, 25),
      },
      objectives: [...c.objectives],
      rewards: [...c.rewards],
      unlockedLeagueCodes: [...c.unlockedLeagueCodes],
      leagueUnlockStatus: this.adminConfig.leagueUnlockRules.map((rule) => ({
        leagueCode: rule.leagueCode,
        leagueName: rule.leagueName,
        unlocked:
          c.unlockedLeagueCodes.includes(rule.leagueCode) ||
          (rule.conditionType === 'career_level' && user.careerLevel >= rule.targetValue),
        conditionType: rule.conditionType,
        targetValue: rule.targetValue,
        description: rule.description,
      })),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  // ---- CRUD Operations ----
  listCareersForUser(userId: string): CareerSaveSlotSummary[] {
    return Array.from(this.careers.values())
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => this.toSlotSummary(c));
  }

  getCareer(userId: string, careerId: string): CareerSaveRecord {
    const c = this.getOwnedCareerOrThrow(userId, careerId);
    const user = arenaStore.getPlayerById(userId);
    if (!user) throw new Error('CAREER_FORBIDDEN');
    return this.toCareerSaveRecord(c, user);
  }

  createCareer(
    user: UserProfile,
    input: {
      careerName: string;
      franchiseName: string;
      franchiseCity: string;
      shortCode?: string;
      emblem?: string;
      accentHex?: string;
      leagueCode?: string;
      philosophy?: TeamPhilosophy;
      battingApproach?: BattingApproach;
      bowlingApproach?: BowlingApproach;
    },
  ): CareerSaveRecord {
    const requestedLeague = input.leagueCode || 'BBL';
    const unlockRule = this.adminConfig.leagueUnlockRules.find((r) => r.leagueCode === requestedLeague);
    const isStarter =
      !unlockRule ||
      unlockRule.conditionType === 'starter' ||
      ['AUS', 'BBL', 'IPL', 'WPL', 'PSL', 'SA20', 'CPL', 'THE_HUNDRED', 'MLC'].includes(requestedLeague);
    const hasLevelUnlock = unlockRule?.conditionType === 'career_level' && user.careerLevel >= ruleTarget(unlockRule);
    if (!isStarter && !hasLevelUnlock) {
      throw new Error('STARTING_LEAGUE_LOCKED');
    }

    function ruleTarget(rule: { targetValue: number }) {
      return rule.targetValue;
    }

    const leaguePreset = this.getLeaguePreset(requestedLeague);
    const now = new Date().toISOString();
    const id = `car-${crypto.randomUUID().slice(0, 10)}`;

    const personas = aiPersonalityService.listPersonas(false);
    const aiPool = NEUTRAL_FRANCHISE_POOL.filter(
      (f) => f.name.toLowerCase() !== input.franchiseName.trim().toLowerCase(),
    ).slice(0, 5);

    const aiFranchises: CareerAiFranchiseState[] = aiPool.map((tpl, idx) => {
      const persona = personas[idx % Math.max(1, personas.length)];
      return {
        franchiseKey: `${tpl.code.toLowerCase()}-${idx + 1}`,
        franchiseName: tpl.name,
        city: tpl.city,
        accentHex: tpl.accentHex,
        aiPersonaId: persona?.id ?? `persona-${idx + 1}`,
        aiPersonaName: persona?.name ?? 'Balanced Tactician',
        archetype: persona?.archetype ?? 'Balanced Builder',
        currentPurse: leaguePreset.defaultPurse,
        squadPlayerIds: [],
        championships: 0,
        allTimeWins: 0,
        allTimeLosses: 0,
        strategyNote: persona?.description ?? 'Sustained competitive roster building.',
        decisionLog: [],
      };
    });

    const cleanName = input.franchiseName.trim();
    const cleanCity = input.franchiseCity.trim() || 'Home Ground';
    const shortCode = (input.shortCode?.trim() || cleanName.slice(0, 3)).toUpperCase().slice(0, 4);

    const career: InternalCareerRecord = {
      id,
      userId: user.id,
      careerName: input.careerName.trim() || `${cleanName} Dynasty`,
      status: 'active',
      franchiseIdentity: {
        name: cleanName,
        city: cleanCity,
        shortCode,
        emblem: input.emblem || 'crown',
        accentHex: input.accentHex || '#D4AF37',
        philosophy: input.philosophy || 'Balanced',
        battingApproach: input.battingApproach || 'Balanced',
        bowlingApproach: input.bowlingApproach || 'Balanced',
      },
      leagueCode: leaguePreset.leagueCode,
      leagueName: leaguePreset.leagueName,
      currentSeasonNumber: 1,
      currentStage: 'season_announcement',
      franchiseTier: 'Emerging Franchise',
      reputationScore: 100,
      careerXp: 0,
      financialState: {
        startingPurse: leaguePreset.defaultPurse,
        currentPurse: leaguePreset.defaultPurse,
        totalSpentAllTime: 0,
        totalRewardsAllTime: 0,
        seasonAuctionSpend: 0,
        seasonRetentionSpend: 0,
        currency: leaguePreset.currency,
        ledger: [
          {
            id: crypto.randomUUID(),
            seasonNumber: 1,
            type: 'budget_allocation',
            direction: 'credit',
            amount: leaguePreset.defaultPurse,
            balanceAfter: leaguePreset.defaultPurse,
            currency: leaguePreset.currency,
            description: `Season 1 Inaugural Board Purse for ${leaguePreset.leagueName}.`,
            createdAt: now,
          },
        ],
      },
      squad: [],
      playingXIPlayerIds: [],
      captainPlayerId: null,
      viceCaptainPlayerId: null,
      aiFranchises,
      activeAuctionRoomId: null,
      activeTournamentId: null,
      pendingRetentionDecisions: [],
      seasonSummaries: [],
      stageEvents: [],
      playerStates: {},
      retiredPlayers: [],
      legacy: {
        foundingSeason: 1,
        foundingYear: new Date().getUTCFullYear(),
        totalSeasonsPlayed: 0,
        totalChampionships: 0,
        tournamentAppearances: 0,
        finalsAppearances: 0,
        allTimeWins: 0,
        allTimeLosses: 0,
        allTimeTiesOrNr: 0,
        historicalPositions: [],
        identityHistory: [
          {
            seasonNumber: 1,
            name: cleanName,
            city: cleanCity,
            emblem: input.emblem || 'crown',
            accentHex: input.accentHex || '#D4AF37',
            changedAt: now,
          },
        ],
        trophies: [],
        reputationHistory: [
          {
            id: crypto.randomUUID(),
            seasonNumber: 1,
            delta: 100,
            reputationAfter: 100,
            tierAfter: 'Emerging Franchise',
            reason: 'Franchise Charter Approved',
            createdAt: now,
          },
        ],
        records: emptyRecords(),
        legendaryCaptains: [],
        longestServingPlayers: [],
        mostSuccessfulPlayers: [],
      },
      objectives: [],
      rewards: [],
      unlockedLeagueCodes: [leaguePreset.leagueCode === 'AUS' ? 'AUS' : leaguePreset.leagueCode, 'AUS'].filter(
        (v, i, arr) => arr.indexOf(v) === i,
      ),
      appliedStageKeys: new Set(),
      syncedAuctionIds: new Set(),
      syncedTournamentIds: new Set(),
      consecutiveWinsCurrent: 0,
      droughtCounterCurrent: 0,
      seasonMatchRevenue: 0,
      seasonPrizeRevenue: 0,
      lastAuctionUnsoldIds: [],
      createdAt: now,
      updatedAt: now,
    };

    this.seedSeasonObjectives(career);
    this.pushStageEvent(
      career,
      'Season 1 Charter Announced',
      `${cleanName} (${cleanCity}) enters ${leaguePreset.leagueName}. Build your inaugural franchise legacy.`,
    );

    this.careers.set(id, career);
    return this.toCareerSaveRecord(career, user);
  }

  updateCareerMetadata(
    user: UserProfile,
    careerId: string,
    patch: {
      careerName?: string;
      status?: CareerSaveStatus;
      franchiseIdentity?: Partial<CareerSaveRecord['franchiseIdentity']>;
    },
  ): CareerSaveRecord {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    const now = new Date().toISOString();

    if (typeof patch.careerName === 'string' && patch.careerName.trim().length >= 2) {
      career.careerName = patch.careerName.trim().slice(0, 80);
    }

    if (patch.status && (patch.status === 'active' || patch.status === 'archived')) {
      career.status = patch.status;
    }

    if (patch.franchiseIdentity) {
      const fi = patch.franchiseIdentity;
      const prevName = career.franchiseIdentity.name;
      const prevCity = career.franchiseIdentity.city;
      const prevEmblem = career.franchiseIdentity.emblem;
      const prevAccent = career.franchiseIdentity.accentHex;

      career.franchiseIdentity = {
        ...career.franchiseIdentity,
        name: typeof fi.name === 'string' && fi.name.trim().length >= 2 ? fi.name.trim() : career.franchiseIdentity.name,
        city: typeof fi.city === 'string' && fi.city.trim().length >= 2 ? fi.city.trim() : career.franchiseIdentity.city,
        shortCode: typeof fi.shortCode === 'string' && fi.shortCode.trim() ? fi.shortCode.trim().toUpperCase().slice(0, 4) : career.franchiseIdentity.shortCode,
        emblem: typeof fi.emblem === 'string' ? fi.emblem : career.franchiseIdentity.emblem,
        accentHex: typeof fi.accentHex === 'string' ? fi.accentHex : career.franchiseIdentity.accentHex,
        philosophy: fi.philosophy ?? career.franchiseIdentity.philosophy,
        battingApproach: fi.battingApproach ?? career.franchiseIdentity.battingApproach,
        bowlingApproach: fi.bowlingApproach ?? career.franchiseIdentity.bowlingApproach,
      };

      if (
        prevName !== career.franchiseIdentity.name ||
        prevCity !== career.franchiseIdentity.city ||
        prevEmblem !== career.franchiseIdentity.emblem ||
        prevAccent !== career.franchiseIdentity.accentHex
      ) {
        career.legacy.identityHistory.push({
          seasonNumber: career.currentSeasonNumber,
          name: career.franchiseIdentity.name,
          city: career.franchiseIdentity.city,
          emblem: career.franchiseIdentity.emblem,
          accentHex: career.franchiseIdentity.accentHex,
          changedAt: now,
        });
      }
    }

    career.updatedAt = now;
    return this.toCareerSaveRecord(career, user);
  }

  deleteCareer(userId: string, careerId: string): boolean {
    const career = this.getOwnedCareerOrThrow(userId, careerId);
    this.careers.delete(career.id);
    return true;
  }

  // ---- Stage Operations ----
  private prepareRetentionsForSeason(career: InternalCareerRecord) {
    const rule = this.getRetentionRule(career.leagueCode);
    const activeSquad = career.squad.filter((m) => m.status === 'active');

    if (career.currentSeasonNumber === 1 || activeSquad.length === 0) {
      career.pendingRetentionDecisions = [];
      return;
    }

    // Recompute retention cost per league rule & sort top OVR as suggested retentions
    const sorted = [...activeSquad].sort((a, b) => b.overallRating - a.overallRating);
    career.pendingRetentionDecisions = sorted.map((m, idx) => {
      const feeBase = Math.max(m.purchasePrice, 250000);
      const retentionCost = Math.round((feeBase * rule.retentionFeePct) / 100);
      return {
        playerId: m.playerId,
        playerName: m.playerName,
        role: m.primaryRole,
        ovr: m.overallRating,
        effectiveAge: m.effectiveAge,
        retentionCost,
        retained: idx < Math.min(2, rule.maxRetentions),
        contractExpired: m.contractSeasonsRemaining <= 0,
      };
    });
  }

  saveRetentionDecisions(
    user: UserProfile,
    careerId: string,
    retainedPlayerIds: string[],
  ): CareerSaveRecord {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');
    if (career.currentStage !== 'retention_release') {
      throw new Error('INVALID_STAGE_FOR_RETENTION');
    }

    const rule = this.getRetentionRule(career.leagueCode);
    const uniqueRetained = Array.from(new Set(retainedPlayerIds));
    if (uniqueRetained.length > rule.maxRetentions) {
      throw new Error('RETENTION_CAP_EXCEEDED');
    }

    const retainedSet = new Set(uniqueRetained);
    let totalRetentionCost = 0;

    for (const item of career.pendingRetentionDecisions) {
      item.retained = retainedSet.has(item.playerId);
      if (item.retained) {
        totalRetentionCost += item.retentionCost;
      }
    }

    if (totalRetentionCost > career.financialState.currentPurse) {
      throw new Error('INSUFFICIENT_PURSE_FOR_RETENTION');
    }

    const applyKey = `s${career.currentSeasonNumber}:retentions_applied`;
    if (!career.appliedStageKeys.has(applyKey)) {
      career.appliedStageKeys.add(applyKey);
      const nextSquad: CareerSquadMember[] = [];
      for (const m of career.squad) {
        if (m.status !== 'active') continue;
        if (retainedSet.has(m.playerId)) {
          nextSquad.push({
            ...m,
            contractSeasonsRemaining: rule.baseContractSeasons,
            retainedSeasonsCount: m.retainedSeasonsCount + 1,
          });
        }
      }
      career.squad = nextSquad;
      career.playingXIPlayerIds = career.playingXIPlayerIds.filter((id) => retainedSet.has(id));
      if (career.captainPlayerId && !retainedSet.has(career.captainPlayerId)) {
        career.captainPlayerId = null;
      }
      if (career.viceCaptainPlayerId && !retainedSet.has(career.viceCaptainPlayerId)) {
        career.viceCaptainPlayerId = null;
      }

      if (totalRetentionCost > 0) {
        career.financialState.seasonRetentionSpend += totalRetentionCost;
        this.pushFinancialEntry(career, {
          type: 'retention_fee',
          direction: 'debit',
          amount: totalRetentionCost,
          description: `Season ${career.currentSeasonNumber} retention fee for ${uniqueRetained.length} player(s).`,
        });
      }

      // AI Franchises also run strategic retention/release decisions
      const retiredIds = new Set(career.retiredPlayers.map((r) => r.playerId));
      for (const ai of career.aiFranchises) {
        const eligibleIds = ai.squadPlayerIds.filter((pid) => !retiredIds.has(pid));
        const rated = eligibleIds
          .map((pid) => this.getCareerEffectivePlayerProfile(career, pid))
          .filter((p): p is PublicPlayerProfile => Boolean(p))
          .sort((a, b) => b.ratings.overallRating - a.ratings.overallRating);

        const aiKeepCount = Math.min(
          Math.max(1, Math.min(rule.maxRetentions, 3)),
          rated.length,
        );
        const kept = rated.slice(0, aiKeepCount);
        const released = rated.slice(aiKeepCount);
        const aiCost = kept.reduce(
          (acc, p) => acc + Math.round((Math.max(p.market.basePriceAmount, 250000) * rule.retentionFeePct) / 100),
          0,
        );
        ai.currentPurse = Math.max(500000, ai.currentPurse - aiCost);
        ai.squadPlayerIds = kept.map((p) => p.id);
        ai.decisionLog.unshift({
          seasonNumber: career.currentSeasonNumber,
          action: 'RETENTION_CYCLE',
          summary: `Retained ${kept.map((k) => k.displayName).join(', ') || 'none'}; released ${released.length} into pool (${ai.aiPersonaName}).`,
          createdAt: new Date().toISOString(),
        });
      }

      this.pushStageEvent(
        career,
        'Retentions Locked',
        `Retained ${uniqueRetained.length} core player(s); released players returned to the Season ${career.currentSeasonNumber} auction pool.`,
      );
    }

    career.updatedAt = new Date().toISOString();
    return this.toCareerSaveRecord(career, user);
  }

  launchSeasonAuction(
    user: UserProfile,
    careerId: string,
    opts?: {
      auctionFormat?: AuctionFormat;
      aiDifficulty?: AiDifficulty;
      pacingPreset?: 'Quick' | 'Standard' | 'Extended';
    },
  ): { career: CareerSaveRecord; room: AuctionRoomState } {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');

    // If user is on auction_preparation, seamlessly transition into player_auction
    if (career.currentStage === 'auction_preparation') {
      career.currentStage = 'player_auction';
    }
    if (career.currentStage !== 'player_auction') {
      throw new Error('INVALID_STAGE_FOR_AUCTION');
    }

    // Return existing live or completed room for this season if already created
    if (career.activeAuctionRoomId) {
      const existing = auctionEngine.getRoomStateForUser(career.activeAuctionRoomId, user.id);
      if (existing) {
        return { career: this.toCareerSaveRecord(career, user), room: existing };
      }
    }

    // Auto-apply default retentions if user didn't submit retentions explicitly
    if (
      career.currentSeasonNumber > 1 &&
      !career.appliedStageKeys.has(`s${career.currentSeasonNumber}:retentions_applied`)
    ) {
      const defaultRetained = career.pendingRetentionDecisions
        .filter((r) => r.retained)
        .map((r) => r.playerId);
      career.currentStage = 'retention_release';
      this.saveRetentionDecisions(user, careerId, defaultRetained);
      career.currentStage = 'player_auction';
    }

    const retiredIds = career.retiredPlayers.map((r) => r.playerId);
    const humanRetainedIds = career.squad
      .filter((m) => m.status === 'active')
      .map((m) => m.playerId);
    const aiRetainedIds = career.aiFranchises.flatMap((a) => a.squadPlayerIds);
    const excludedPlayerIds = Array.from(
      new Set([...retiredIds, ...humanRetainedIds, ...aiRetainedIds]),
    );

    const ratingCfg = playerStore.getRatingConfig();
    const published = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 }).items;
    const customPlayerProfiles = published
      .filter((p) => !excludedPlayerIds.includes(p.id))
      .map((p) => {
        const st = career.playerStates[p.id];
        return st ? applyDeltasToPlayerProfile(p, st, ratingCfg) : p;
      });

    const humanPreOverseasCount = career.squad.filter(
      (m) => m.status === 'active' && m.overseasClassification === 'Overseas',
    ).length;
    const humanPreRoleCounts: Partial<Record<PlayerRole, number>> = {};
    for (const m of career.squad) {
      if (m.status === 'active') {
        humanPreRoleCounts[m.primaryRole] = (humanPreRoleCounts[m.primaryRole] ?? 0) + 1;
      }
    }

    const aiSeats = career.aiFranchises.map((ai) => {
      let overseas = 0;
      const roleCounts: Partial<Record<PlayerRole, number>> = {};
      for (const pid of ai.squadPlayerIds) {
        const p = this.getCareerEffectivePlayerProfile(career, pid);
        if (!p) continue;
        if (p.market.overseasClassification === 'Overseas') overseas += 1;
        roleCounts[p.primaryRole] = (roleCounts[p.primaryRole] ?? 0) + 1;
      }
      return {
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        aiPersonaId: ai.aiPersonaId,
        remainingPurse: ai.currentPurse,
        preAcquiredIds: [...ai.squadPlayerIds],
        preOverseasCount: overseas,
        preRoleCounts: roleCounts,
      };
    });

    const leaguePreset = this.getLeaguePreset(career.leagueCode);
    const maxSquad = Math.max(11, career.currentSeasonNumber === 1 ? 12 : 12);

    const room = auctionEngine.createSoloAuction(user, {
      leagueCode: career.leagueCode,
      seasonLabel: `Season ${career.currentSeasonNumber}`,
      franchiseName: career.franchiseIdentity.name,
      franchiseCity: career.franchiseIdentity.city,
      franchiseAccentHex: career.franchiseIdentity.accentHex,
      auctionFormat: opts?.auctionFormat ?? (career.currentSeasonNumber === 1 ? 'mega' : 'mini'),
      playerPoolRule: 'all',
      aiDifficulty: opts?.aiDifficulty ?? 'Normal',
      pacingPreset: opts?.pacingPreset ?? 'Quick',
      customStartingPurse: career.financialState.currentPurse,
      customMinSquad: Math.min(8, Math.max(3, humanRetainedIds.length + 3)),
      customMaxSquad: maxSquad,
      customMaxOverseas: Math.max(4, leaguePreset.defaultOverseasCap),
      customFranchiseCount: 1 + career.aiFranchises.length,
      autoStart: true,
      careerContext: {
        careerId: career.id,
        seasonNumber: career.currentSeasonNumber,
        excludedPlayerIds,
        customPlayerProfiles,
        humanRemainingPurse: career.financialState.currentPurse,
        humanPreAcquiredIds: humanRetainedIds,
        humanPreOverseasCount,
        humanPreRoleCounts,
        aiSeats,
      },
    });

    career.activeAuctionRoomId = room.summary.id;
    career.updatedAt = new Date().toISOString();
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Auction Opened`,
      `${room.lots.length} eligible players entered the ${career.leagueName} auction table (${excludedPlayerIds.length} retained/retired excluded).`,
    );

    return { career: this.toCareerSaveRecord(career, user), room };
  }

  resolveSeasonAuction(user: UserProfile, careerId: string): {
    career: CareerSaveRecord;
    room: AuctionRoomState;
  } {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (!career.activeAuctionRoomId) {
      const launched = this.launchSeasonAuction(user, careerId, { pacingPreset: 'Quick' });
      const resolved = auctionEngine.fastResolveAuctionRoom(launched.room.summary.id, user.id);
      this.syncAuctionRoomIntoCareer(careerId, resolved);
      return { career: this.toCareerSaveRecord(career, user), room: resolved };
    }
    const resolved = auctionEngine.fastResolveAuctionRoom(career.activeAuctionRoomId, user.id);
    this.syncAuctionRoomIntoCareer(careerId, resolved);
    return { career: this.toCareerSaveRecord(career, user), room: resolved };
  }

  syncAuctionRoomIntoCareer(careerId: string, room: AuctionRoomState) {
    const career = this.careers.get(careerId);
    if (!career || room.summary.status !== 'completed') return;
    if (career.syncedAuctionIds.has(room.summary.id)) return;
    career.syncedAuctionIds.add(room.summary.id);

    const rule = this.getRetentionRule(career.leagueCode);
    const humanSeat = room.franchises.find((f) => f.ownerUserId === career.userId) ?? room.franchises[0];

    if (humanSeat) {
      let seasonAuctionSpend = 0;
      const existingIds = new Set(career.squad.map((m) => m.playerId));
      const ratingCfg = playerStore.getRatingConfig();

      for (const lot of room.lots) {
        if (lot.status !== 'sold' || lot.soldToFranchiseId !== humanSeat.id) continue;
        const price = lot.soldPrice ?? lot.basePrice;
        seasonAuctionSpend += price;

        const st = this.ensurePlayerState(career, lot.player);
        if (!st.franchisesRepresented.includes(career.franchiseIdentity.name)) {
          st.franchisesRepresented.push(career.franchiseIdentity.name);
        }
        st.auctionPurchaseHistory.push({
          seasonNumber: career.currentSeasonNumber,
          franchiseName: career.franchiseIdentity.name,
          price,
          currency: room.rules.currency,
        });

        const eff = applyDeltasToPlayerProfile(lot.player, st, ratingCfg);

        // Track Franchise Acquisition Records
        const rec = career.legacy.records;
        if (!rec.mostExpensiveAcquisition || price > rec.mostExpensiveAcquisition.price) {
          rec.mostExpensiveAcquisition = {
            playerName: lot.player.fullName,
            price,
            currency: room.rules.currency,
            seasonNumber: career.currentSeasonNumber,
          };
        }
        const bargainRatio = eff.ratings.overallRating / Math.max(1, price / 100000);
        const prevBargainRatio = rec.bestBargainAcquisition
          ? rec.bestBargainAcquisition.ovr / Math.max(1, rec.bestBargainAcquisition.price / 100000)
          : 0;
        if (!rec.bestBargainAcquisition || bargainRatio > prevBargainRatio) {
          rec.bestBargainAcquisition = {
            playerName: lot.player.fullName,
            price,
            ovr: eff.ratings.overallRating,
            currency: room.rules.currency,
            seasonNumber: career.currentSeasonNumber,
          };
        }

        if (!existingIds.has(lot.playerId)) {
          existingIds.add(lot.playerId);
          career.squad.push({
            playerId: lot.playerId,
            playerName: lot.player.fullName,
            displayName: lot.player.displayName,
            primaryRole: lot.player.primaryRole,
            nationality: lot.player.nationality,
            overseasClassification: lot.player.market.overseasClassification,
            overallRating: eff.ratings.overallRating,
            battingRating: eff.ratings.battingRating,
            bowlingRating: eff.ratings.bowlingRating,
            fieldingRating: eff.ratings.fieldingRating,
            effectiveAge: st.effectiveAge,
            purchasePrice: price,
            currency: room.rules.currency,
            acquiredSeason: career.currentSeasonNumber,
            contractSeasonsRemaining: rule.baseContractSeasons,
            retainedSeasonsCount: 0,
            status: 'active',
            isCaptain: false,
            isViceCaptain: false,
          });
        }
      }

      if (seasonAuctionSpend > 0) {
        career.financialState.seasonAuctionSpend += seasonAuctionSpend;
        this.pushFinancialEntry(career, {
          type: 'auction_purchase',
          direction: 'debit',
          amount: seasonAuctionSpend,
          description: `Season ${career.currentSeasonNumber} Auction total signings (${humanSeat.recentPurchases.length} player(s)).`,
        });
      }
    }

    // Sync AI franchise rosters & purses
    const aiSeats = room.franchises.filter((f) => f.controllerType === 'ai');
    for (let i = 0; i < aiSeats.length && i < career.aiFranchises.length; i += 1) {
      const seat = aiSeats[i];
      const ai = career.aiFranchises[i];
      ai.currentPurse = seat.remainingPurse;
      const mergedIds = Array.from(new Set([...ai.squadPlayerIds, ...seat.acquiredPlayerIds]));
      ai.squadPlayerIds = mergedIds;

      for (const lot of room.lots) {
        if (lot.status === 'sold' && lot.soldToFranchiseId === seat.id) {
          const st = this.ensurePlayerState(career, lot.player);
          if (!st.franchisesRepresented.includes(ai.franchiseName)) {
            st.franchisesRepresented.push(ai.franchiseName);
          }
          st.auctionPurchaseHistory.push({
            seasonNumber: career.currentSeasonNumber,
            franchiseName: ai.franchiseName,
            price: lot.soldPrice ?? lot.basePrice,
            currency: room.rules.currency,
          });
        }
      }
      ai.decisionLog.unshift({
        seasonNumber: career.currentSeasonNumber,
        action: 'AUCTION_SUMMARY',
        summary: `Closed Season ${career.currentSeasonNumber} auction with ${ai.squadPlayerIds.length} squad players and ${seat.remainingPurse.toLocaleString()} remaining purse.`,
        createdAt: new Date().toISOString(),
      });
    }

    career.lastAuctionUnsoldIds = room.lots
      .filter((l) => l.status === 'unsold')
      .map((l) => l.playerId);

    this.autoPickCareerXIInternal(career);
    this.evaluateObjectivesAndRewards(career);
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Auction Completed`,
      `Active squad now stands at ${career.squad.filter((m) => m.status === 'active').length} contracted player(s).`,
    );
    career.updatedAt = new Date().toISOString();
  }

  private autoPickCareerXIInternal(career: InternalCareerRecord) {
    const active = career.squad.filter((m) => m.status === 'active');
    if (active.length === 0) return;

    const sorted = [...active].sort((a, b) => b.overallRating - a.overallRating);
    const picked: CareerSquadMember[] = [];
    const seen = new Set<string>();

    const pickOne = (pred: (m: CareerSquadMember) => boolean) => {
      const found = sorted.find((m) => !seen.has(m.playerId) && pred(m));
      if (found) {
        picked.push(found);
        seen.add(found.playerId);
      }
    };

    pickOne((m) => m.primaryRole === 'Wicketkeeper Batter');
    for (let i = 0; i < 4; i += 1) {
      pickOne((m) => m.primaryRole === 'Fast Bowler' || m.primaryRole === 'Spin Bowler' || m.primaryRole === 'Bowling All-rounder');
    }
    for (const m of sorted) {
      if (picked.length >= 11) break;
      if (!seen.has(m.playerId)) {
        picked.push(m);
        seen.add(m.playerId);
      }
    }

    career.playingXIPlayerIds = picked.map((p) => p.playerId);
    const capId = career.captainPlayerId && seen.has(career.captainPlayerId)
      ? career.captainPlayerId
      : picked[0]?.playerId ?? null;
    const vcId = career.viceCaptainPlayerId && seen.has(career.viceCaptainPlayerId) && career.viceCaptainPlayerId !== capId
      ? career.viceCaptainPlayerId
      : picked[1]?.playerId ?? null;

    career.captainPlayerId = capId;
    career.viceCaptainPlayerId = vcId;
    career.squad = career.squad.map((m) => ({
      ...m,
      isCaptain: m.playerId === capId,
      isViceCaptain: m.playerId === vcId,
    }));
  }

  saveCareerPlayingXI(
    user: UserProfile,
    careerId: string,
    input: {
      playerIds?: string[];
      captainPlayerId?: string | null;
      viceCaptainPlayerId?: string | null;
      autoPick?: boolean;
    },
  ): CareerSaveRecord {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');

    if (input.autoPick) {
      this.autoPickCareerXIInternal(career);
    } else if (Array.isArray(input.playerIds)) {
      const activeIds = new Set(career.squad.filter((m) => m.status === 'active').map((m) => m.playerId));
      const validIds = input.playerIds.filter((id) => activeIds.has(id)).slice(0, 11);
      if (validIds.length === 0 && activeIds.size > 0) {
        throw new Error('EMPTY_LINEUP');
      }
      career.playingXIPlayerIds = validIds;
      const cap = input.captainPlayerId && validIds.includes(input.captainPlayerId)
        ? input.captainPlayerId
        : validIds[0] ?? null;
      const vc = input.viceCaptainPlayerId && validIds.includes(input.viceCaptainPlayerId) && input.viceCaptainPlayerId !== cap
        ? input.viceCaptainPlayerId
        : validIds[1] ?? null;
      career.captainPlayerId = cap;
      career.viceCaptainPlayerId = vc;
      career.squad = career.squad.map((m) => ({
        ...m,
        isCaptain: m.playerId === cap,
        isViceCaptain: m.playerId === vc,
      }));
    }

    career.updatedAt = new Date().toISOString();
    return this.toCareerSaveRecord(career, user);
  }

  launchSeasonTournament(
    user: UserProfile,
    careerId: string,
    opts?: {
      cricketFormat?: CricketFormat;
      tournamentFormat?: TournamentFormat;
    },
  ): { career: CareerSaveRecord; tournament: TournamentRecord } {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');

    if (career.currentStage === 'squad_finalization') {
      if (career.playingXIPlayerIds.length === 0) {
        this.autoPickCareerXIInternal(career);
      }
      career.currentStage = 'tournament_fixtures';
    }
    if (career.currentStage !== 'tournament_fixtures') {
      throw new Error('INVALID_STAGE_FOR_TOURNAMENT');
    }

    if (career.activeTournamentId) {
      const existing = tournamentStore.getTournament(career.activeTournamentId, user.id);
      if (existing) {
        return { career: this.toCareerSaveRecord(career, user), tournament: existing };
      }
    }

    const humanSquadProfiles = career.squad
      .filter((m) => m.status === 'active')
      .map((m) => this.getCareerEffectivePlayerProfile(career, m.playerId))
      .filter((p): p is PublicPlayerProfile => Boolean(p));

    const aiTeams = career.aiFranchises.map((ai) => {
      const aiProfiles = ai.squadPlayerIds
        .map((pid) => this.getCareerEffectivePlayerProfile(career, pid))
        .filter((p): p is PublicPlayerProfile => Boolean(p));
      return {
        franchiseKey: ai.franchiseKey,
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        aiPersonaId: ai.aiPersonaId,
        squadPlayers: aiProfiles,
      };
    });

    const tournament = tournamentStore.createCareerTournament(user, {
      careerId: career.id,
      seasonNumber: career.currentSeasonNumber,
      name: `${career.leagueName} · Season ${career.currentSeasonNumber}`,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      cricketFormat: opts?.cricketFormat ?? (career.leagueCode === 'ENG' ? 'T10' : 'T20'),
      tournamentFormat: opts?.tournamentFormat ?? 'league_playoffs',
      humanTeam: {
        franchiseName: career.franchiseIdentity.name,
        city: career.franchiseIdentity.city,
        accentHex: career.franchiseIdentity.accentHex,
        battingApproach: career.franchiseIdentity.battingApproach,
        bowlingApproach: career.franchiseIdentity.bowlingApproach,
        squadPlayers: humanSquadProfiles,
        playingXIIds: career.playingXIPlayerIds,
        captainId: career.captainPlayerId,
      },
      aiTeams,
    });

    career.activeTournamentId = tournament.id;
    career.updatedAt = new Date().toISOString();
    this.pushStageEvent(
      career,
      `Season ${career.currentSeasonNumber} Fixtures Generated`,
      `${tournament.matches.length} league matches scheduled across ${tournament.teams.length} franchises.`,
    );

    return { career: this.toCareerSaveRecord(career, user), tournament };
  }

  simulateSeasonTournament(
    user: UserProfile,
    careerId: string,
    scope: 'next_match' | 'league_stage' | 'playoffs',
  ): { career: CareerSaveRecord; tournament: TournamentRecord } {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');

    if (!career.activeTournamentId) {
      const launched = this.launchSeasonTournament(user, careerId);
      career.activeTournamentId = launched.tournament.id;
    }

    const tournament = tournamentStore.simulateCareerTournamentStage(
      career.activeTournamentId!,
      user,
      scope,
    );
    this.syncTournamentProgressIntoCareer(career, tournament);
    career.updatedAt = new Date().toISOString();

    return { career: this.toCareerSaveRecord(career, user), tournament };
  }

  private syncTournamentProgressIntoCareer(
    career: InternalCareerRecord,
    tournament: TournamentRecord,
  ) {
    // Sync consecutive wins / match records live as matches complete
    const humanKey = tournament.humanTeamKey;
    if (humanKey) {
      for (const m of tournament.matches) {
        if (m.status !== 'completed') continue;
        const matchKey = `mat_rec:${m.id}`;
        if (career.appliedStageKeys.has(matchKey)) continue;
        career.appliedStageKeys.add(matchKey);

        const isParticipant = m.homeTeamKey === humanKey || m.awayTeamKey === humanKey;
        if (isParticipant) {
          const won = m.winnerTeamKey === humanKey;
          if (won) {
            career.consecutiveWinsCurrent += 1;
            career.seasonMatchRevenue += 60000;
            if (career.consecutiveWinsCurrent > career.legacy.records.mostConsecutiveWins) {
              career.legacy.records.mostConsecutiveWins = career.consecutiveWinsCurrent;
            }
          } else {
            career.consecutiveWinsCurrent = 0;
            career.seasonMatchRevenue += 20000;
          }

          // Inspect detailed match state for individual/team records
          const detail = tournamentStore.getMatchCenterState(m.id, null);
          if (detail) {
            for (const inn of detail.innings) {
              if (inn.battingTeamKey !== humanKey) continue;
              const rec = career.legacy.records;
              const totalRuns = inn.totalRuns;
              const prevTeamHigh = rec.highestTeamTotal
                ? Number(rec.highestTeamTotal.scoreDisplay.split('/')[0]) || 0
                : 0;
              if (totalRuns > prevTeamHigh) {
                const opp = inn.bowlingTeamName;
                rec.highestTeamTotal = {
                  scoreDisplay: `${inn.totalRuns}/${inn.wicketsLost}`,
                  opponent: opp,
                  seasonNumber: career.currentSeasonNumber,
                };
              }
              for (const b of inn.battingCard) {
                if (!rec.highestIndividualScore || b.runs > rec.highestIndividualScore.score) {
                  rec.highestIndividualScore = {
                    playerName: b.playerName,
                    score: b.runs,
                    opponent: inn.bowlingTeamName,
                    seasonNumber: career.currentSeasonNumber,
                  };
                }
              }
            }
            for (const inn of detail.innings) {
              if (inn.bowlingTeamKey !== humanKey) continue;
              const rec = career.legacy.records;
              for (const bw of inn.bowlingCard) {
                const better =
                  !rec.bestBowlingFigures ||
                  bw.wickets > rec.bestBowlingFigures.wickets ||
                  (bw.wickets === rec.bestBowlingFigures.wickets &&
                    bw.runsConceded < rec.bestBowlingFigures.runs);
                if (better && bw.wickets > 0) {
                  rec.bestBowlingFigures = {
                    playerName: bw.playerName,
                    wickets: bw.wickets,
                    runs: bw.runsConceded,
                    opponent: inn.battingTeamName,
                    seasonNumber: career.currentSeasonNumber,
                  };
                }
              }
            }
          }
        }
      }
    }

    this.evaluateObjectivesAndRewards(career);
    career.updatedAt = new Date().toISOString();
  }

  // ---- Stage-by-Stage Progression Engine ----
  advanceStage(user: UserProfile, careerId: string): CareerSaveRecord {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    const guard = this.evaluateStageAdvanceCondition(career);
    if (!guard.canAdvance) {
      throw new Error(`STAGE_BLOCKED:${guard.blockingReasons[0]}`);
    }

    const idx = CAREER_STAGE_ORDER.indexOf(career.currentStage);
    if (idx < 0 || idx >= CAREER_STAGE_ORDER.length - 1) {
      return this.startNextSeason(user, careerId);
    }

    const nextStage = CAREER_STAGE_ORDER[idx + 1];

    // Transition hooks
    if (nextStage === 'retention_release') {
      this.prepareRetentionsForSeason(career);
    }

    if (
      nextStage === 'auction_preparation' &&
      career.currentSeasonNumber > 1 &&
      !career.appliedStageKeys.has(`s${career.currentSeasonNumber}:retentions_applied`)
    ) {
      const defaults = career.pendingRetentionDecisions
        .filter((r) => r.retained)
        .map((r) => r.playerId);
      this.saveRetentionDecisions(user, careerId, defaults);
    }

    career.currentStage = nextStage;

    if (nextStage === 'season_awards') {
      this.executeSeasonAwardsStage(career);
    } else if (nextStage === 'financial_settlement') {
      this.executeFinancialSettlementStage(career, user);
    } else if (nextStage === 'season_review') {
      this.executeSeasonReviewStage(career, user);
    } else if (nextStage === 'off_season') {
      this.executeOffSeasonProgressionStage(career);
    }

    this.evaluateObjectivesAndRewards(career);
    career.updatedAt = new Date().toISOString();
    return this.toCareerSaveRecord(career, user);
  }

  private executeSeasonAwardsStage(career: InternalCareerRecord) {
    const key = `s${career.currentSeasonNumber}:awards`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);

    const tour = career.activeTournamentId
      ? tournamentStore.getTournament(career.activeTournamentId, career.userId)
      : null;
    if (!tour) return;

    const sNum = career.currentSeasonNumber;
    const stats = tour.playerStats;
    const bestBat = [...stats].sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate)[0] ?? null;
    const bestBowl = [...stats].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)[0] ?? null;
    const bestAr =
      [...stats]
        .filter((p) => p.runs > 0 && p.wickets > 0)
        .sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ??
      [...stats].sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ??
      null;

    // Breakthrough player: best MVP under age 24
    const breakthroughCandidate =
      [...stats]
        .filter((st) => {
          const eff = this.getCareerEffectivePlayerProfile(career, st.playerId);
          return eff ? eff.age <= 24 : false;
        })
        .sort((a, b) => b.mvpPoints - a.mvpPoints)[0] ?? bestAr;

    // Update career stats for every player who appeared in the tournament
    const myKey = tour.humanTeamKey;
    const myStanding = myKey ? tour.standings.find((s) => s.teamKey === myKey) : null;
    const isHumanChamp = Boolean(myKey && tour.championTeamKey === myKey);

    for (const row of stats) {
      const base = playerStore.getPublicPlayerById(row.playerId);
      if (!base) continue;
      const st = this.ensurePlayerState(career, base);
      st.seasonsPlayed += 1;
      st.careerMatches += row.matches;
      st.careerRuns += row.runs;
      st.careerBallsFaced += row.ballsFaced;
      st.careerWickets += row.wickets;
      st.careerRunsConceded += row.runsConceded;
      const oversParts = String(row.oversDisplay || '0.0').split('.');
      const wholeOvers = Number(oversParts[0] || 0);
      const remBalls = Number(oversParts[1] || 0);
      const legalBalls = wholeOvers * 6 + remBalls;
      const oversDecimal = Number((wholeOvers + remBalls / 6).toFixed(2));
      st.careerLegalBallsBowled += legalBalls;
      if (row.highestScore > st.highestScore) st.highestScore = row.highestScore;
      if (!st.franchisesRepresented.includes(row.teamName)) {
        st.franchisesRepresented.push(row.teamName);
      }

      const rowAwards: string[] = [];
      if (bestBat?.playerId === row.playerId) rowAwards.push(`S${sNum} Best Batter`);
      if (bestBowl?.playerId === row.playerId) rowAwards.push(`S${sNum} Best Bowler`);
      if (bestAr?.playerId === row.playerId) rowAwards.push(`S${sNum} MVP`);
      st.awards.push(...rowAwards);

      if (row.teamName === tour.championTeamName) {
        st.championshipsWon += 1;
      }

      const seasonEntry: CareerPlayerSeasonEntry = {
        seasonNumber: sNum,
        franchiseName: row.teamName,
        leagueCode: career.leagueCode,
        matches: row.matches,
        runs: row.runs,
        ballsFaced: row.ballsFaced,
        wickets: row.wickets,
        runsConceded: row.runsConceded,
        oversBowled: oversDecimal,
        highestScore: row.highestScore,
        bestBowling: row.bestBowling,
        mvpPoints: row.mvpPoints,
        awards: rowAwards,
      };
      st.seasonHistory.unshift(seasonEntry);

      // Franchise Season Records check (only for human franchise players)
      if (row.teamName === career.franchiseIdentity.name) {
        const rec = career.legacy.records;
        if (!rec.mostRunsInSeason || row.runs > rec.mostRunsInSeason.runs) {
          rec.mostRunsInSeason = {
            playerName: row.playerName,
            runs: row.runs,
            seasonNumber: sNum,
          };
        }
        if (!rec.mostWicketsInSeason || row.wickets > rec.mostWicketsInSeason.wickets) {
          rec.mostWicketsInSeason = {
            playerName: row.playerName,
            wickets: row.wickets,
            seasonNumber: sNum,
          };
        }
      }
    }

    // Update Legacy Aggregates
    career.legacy.totalSeasonsPlayed += 1;
    career.legacy.tournamentAppearances += 1;
    career.legacy.allTimeWins += myStanding?.wins ?? 0;
    career.legacy.allTimeLosses += myStanding?.losses ?? 0;
    career.legacy.allTimeTiesOrNr += myStanding?.tiesOrNr ?? 0;

    const finalMatch = tour.matches.find((m) => m.stageCode === 'FINAL');
    const reachedFinal = Boolean(
      myKey &&
        finalMatch &&
        (finalMatch.homeTeamKey === myKey || finalMatch.awayTeamKey === myKey),
    );
    if (reachedFinal) career.legacy.finalsAppearances += 1;

    if (isHumanChamp && !career.syncedTournamentIds.has(tour.id)) {
      career.syncedTournamentIds.add(tour.id);
      career.legacy.totalChampionships += 1;
      career.droughtCounterCurrent = 0;

      const capName =
        career.squad.find((m) => m.playerId === career.captainPlayerId)?.playerName ??
        career.franchiseIdentity.name;
      const oppName =
        finalMatch && myKey
          ? finalMatch.homeTeamKey === myKey
            ? finalMatch.awayTeamName
            : finalMatch.homeTeamName
          : tour.teams.find((t) => t.teamKey !== myKey)?.franchiseName ?? 'Finalist';

      const trophy: CareerTrophyRecord = {
        id: crypto.randomUUID(),
        tournamentId: tour.id,
        tournamentName: tour.name,
        seasonNumber: sNum,
        leagueCode: career.leagueCode,
        leagueName: career.leagueName,
        cricketFormat: tour.cricketFormat,
        captainName: capName,
        finalOpponent: oppName,
        resultSummary: finalMatch?.resultSummary ?? `${career.franchiseIdentity.name} lifted the title`,
        awardedAt: new Date().toISOString(),
      };
      career.legacy.trophies.unshift(trophy);
      this.grantCareerRewardIdempotent(career, {
        rewardKey: `trophy:${tour.id}`,
        category: 'Trophy Decoration',
        title: `${career.leagueName} S${sNum} Champion`,
        description: `Championship silverware won in ${tour.name}.`,
      });
    } else if (!isHumanChamp) {
      career.droughtCounterCurrent += 1;
      if (career.droughtCounterCurrent > career.legacy.records.longestChampionshipDrought) {
        career.legacy.records.longestChampionshipDrought = career.droughtCounterCurrent;
      }
    }

    // Update AI Franchise W/L & Championships
    for (const ai of career.aiFranchises) {
      const aiTeam = tour.teams.find((tm) => tm.franchiseName === ai.franchiseName);
      if (!aiTeam) continue;
      const aiSt = tour.standings.find((s) => s.teamKey === aiTeam.teamKey);
      if (aiSt) {
        ai.allTimeWins += aiSt.wins;
        ai.allTimeLosses += aiSt.losses;
      }
      if (tour.championTeamKey === aiTeam.teamKey) {
        ai.championships += 1;
      }
    }

    const resultStr = isHumanChamp
      ? 'Champions'
      : reachedFinal
        ? 'Runners-Up'
        : myStanding && myStanding.position <= tour.qualificationSlots
          ? 'Playoffs'
          : `League Pos #${myStanding?.position ?? tour.teams.length}`;

    career.legacy.historicalPositions.push({
      seasonNumber: sNum,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      position: myStanding?.position ?? tour.teams.length,
      totalTeams: tour.teams.length,
      result: resultStr,
    });

    if (
      !career.legacy.records.mostSuccessfulSeason ||
      (myStanding?.wins ?? 0) > career.legacy.records.mostSuccessfulSeason.wins ||
      (isHumanChamp && career.legacy.records.mostSuccessfulSeason.result !== 'Champions')
    ) {
      career.legacy.records.mostSuccessfulSeason = {
        seasonNumber: sNum,
        wins: myStanding?.wins ?? 0,
        result: resultStr,
      };
    }

    // Captain & player club honors
    const capPlayer = career.squad.find((m) => m.playerId === career.captainPlayerId);
    if (capPlayer) {
      const existingCap = career.legacy.legendaryCaptains.find(
        (c) => c.playerName === capPlayer.playerName,
      );
      if (existingCap) {
        existingCap.seasonsAsCaptain += 1;
        if (isHumanChamp) existingCap.titlesWon += 1;
      } else {
        career.legacy.legendaryCaptains.push({
          playerName: capPlayer.playerName,
          seasonsAsCaptain: 1,
          titlesWon: isHumanChamp ? 1 : 0,
        });
      }
    }

    // Rebuild longestServingPlayers & mostSuccessfulPlayers from playerStates
    const clubPlayers = Object.values(career.playerStates).filter((ps) =>
      ps.franchisesRepresented.includes(career.franchiseIdentity.name),
    );
    career.legacy.longestServingPlayers = [...clubPlayers]
      .sort((a, b) => b.seasonsPlayed - a.seasonsPlayed || b.careerMatches - a.careerMatches)
      .slice(0, 5)
      .map((ps) => ({
        playerId: ps.playerId,
        playerName: ps.playerName,
        seasonsWithClub: ps.seasonsPlayed,
        matches: ps.careerMatches,
      }));
    career.legacy.mostSuccessfulPlayers = [...clubPlayers]
      .sort((a, b) => b.careerRuns + b.careerWickets * 24 - (a.careerRuns + a.careerWickets * 24))
      .slice(0, 5)
      .map((ps) => ({
        playerId: ps.playerId,
        playerName: ps.playerName,
        runs: ps.careerRuns,
        wickets: ps.careerWickets,
        awardsCount: ps.awards.length,
      }));

    // Save structured awards temporarily on career.stageEvents / summary builder
    const awards: CareerSeasonAwards = {
      championFranchise: tour.championTeamName,
      runnerUpFranchise:
        finalMatch?.winnerTeamKey === finalMatch?.homeTeamKey
          ? finalMatch?.awayTeamName ?? null
          : finalMatch?.homeTeamName ?? null,
      bestBatter: bestBat
        ? {
            playerId: bestBat.playerId,
            playerName: bestBat.playerName,
            runs: bestBat.runs,
            strikeRate: bestBat.strikeRate,
            teamName: bestBat.teamName,
          }
        : null,
      bestBowler: bestBowl
        ? {
            playerId: bestBowl.playerId,
            playerName: bestBowl.playerName,
            wickets: bestBowl.wickets,
            economy: bestBowl.economy,
            teamName: bestBowl.teamName,
          }
        : null,
      bestAllRounder: bestAr
        ? {
            playerId: bestAr.playerId,
            playerName: bestAr.playerName,
            runs: bestAr.runs,
            wickets: bestAr.wickets,
            mvpPoints: bestAr.mvpPoints,
            teamName: bestAr.teamName,
          }
        : null,
      breakthroughPlayer: breakthroughCandidate
        ? {
            playerId: breakthroughCandidate.playerId,
            playerName: breakthroughCandidate.playerName,
            age: this.getCareerEffectivePlayerProfile(career, breakthroughCandidate.playerId)?.age ?? 21,
            mvpPoints: breakthroughCandidate.mvpPoints,
            summary: `${breakthroughCandidate.runs} runs · ${breakthroughCandidate.wickets} wkts (${breakthroughCandidate.mvpPoints} MVP pts)`,
          }
        : null,
    };

    // Stash preliminary summary to enrich across settlement/review/off-season
    const existingIdx = career.seasonSummaries.findIndex((s) => s.seasonNumber === sNum);
    const draftSummary: CareerSeasonSummary = {
      seasonNumber: sNum,
      leagueCode: career.leagueCode,
      leagueName: career.leagueName,
      tournamentId: tour.id,
      tournamentName: tour.name,
      leaguePosition: myStanding?.position ?? null,
      totalTeams: tour.teams.length,
      matchesPlayed: myStanding?.matchesPlayed ?? 0,
      wins: myStanding?.wins ?? 0,
      losses: myStanding?.losses ?? 0,
      tiesOrNr: myStanding?.tiesOrNr ?? 0,
      netRunRate: myStanding?.netRunRate ?? 0,
      tournamentResult: resultStr,
      isChampion: isHumanChamp,
      qualifiedPlayoffs: Boolean(myStanding && myStanding.position <= tour.qualificationSlots),
      awards,
      developmentHighlights: [],
      retirementsThisSeason: [],
      financialSummary: {
        auctionSpend: career.financialState.seasonAuctionSpend,
        retentionSpend: career.financialState.seasonRetentionSpend,
        prizeRevenue: 0,
        matchRevenue: career.seasonMatchRevenue,
        endingPurse: career.financialState.currentPurse,
        currency: career.financialState.currency,
      },
      reputationDelta: 0,
      reputationAfter: career.reputationScore,
      tierAfter: career.franchiseTier,
      seasonAchievementsUnlocked: [],
      newlyUnlockedLeagues: [],
      completedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) career.seasonSummaries[existingIdx] = draftSummary;
    else career.seasonSummaries.push(draftSummary);

    this.pushStageEvent(
      career,
      `Season ${sNum} Awards Presented`,
      `${tour.championTeamName ?? 'League Leader'} crowned champions; ${bestBat?.playerName ?? 'top performers'} honored.`,
    );
  }

  private executeFinancialSettlementStage(career: InternalCareerRecord, user: UserProfile) {
    const key = `s${career.currentSeasonNumber}:settlement`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);

    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    if (!summary) return;

    const leaguePreset = this.getLeaguePreset(career.leagueCode);
    const prizeMoney = summary.isChampion
      ? Math.round(leaguePreset.defaultPurse * 0.22)
      : summary.qualifiedPlayoffs
        ? Math.round(leaguePreset.defaultPurse * 0.11)
        : Math.round(leaguePreset.defaultPurse * 0.05);

    career.seasonPrizeRevenue = prizeMoney;

    if (career.seasonMatchRevenue > 0) {
      this.pushFinancialEntry(career, {
        type: 'match_revenue',
        direction: 'credit',
        amount: career.seasonMatchRevenue,
        description: `Season ${sNum} gate & broadcast match-day distributions.`,
      });
    }
    this.pushFinancialEntry(career, {
      type: 'prize_money',
      direction: 'credit',
      amount: prizeMoney,
      description: `Season ${sNum} ${summary.tournamentResult} prize purse settlement.`,
    });

    // Reputation & Career XP
    const winsXp = summary.wins * this.adminConfig.seasonMatchXpWin;
    const lossXp = summary.losses * this.adminConfig.seasonMatchXpLoss;
    const totalXp = winsXp + lossXp + (summary.isChampion ? 250 : 0);

    let repDelta = summary.wins * 24;
    if (summary.isChampion) {
      repDelta += this.adminConfig.championshipReputationBonus;
    } else if (summary.qualifiedPlayoffs) {
      repDelta += this.adminConfig.playoffReputationBonus;
    } else if (summary.leaguePosition === summary.totalTeams) {
      repDelta += this.adminConfig.woodenSpoonReputationPenalty;
    }

    career.careerXp += totalXp;
    career.reputationScore = Math.max(0, career.reputationScore + repDelta);
    career.franchiseTier = evaluateFranchiseTier(
      career.reputationScore,
      career.legacy.totalSeasonsPlayed,
      career.legacy.totalChampionships,
      this.adminConfig.franchiseTiers,
    );

    arenaStore.grantPlayerChallengeReward(user.id, totalXp, Math.max(0, repDelta));

    career.legacy.reputationHistory.unshift({
      id: crypto.randomUUID(),
      seasonNumber: sNum,
      delta: repDelta,
      reputationAfter: career.reputationScore,
      tierAfter: career.franchiseTier,
      reason: `Season ${sNum} Finish: ${summary.tournamentResult} (${summary.wins}W-${summary.losses}L)`,
      createdAt: new Date().toISOString(),
    });

    const newlyUnlocked = this.evaluateLeagueUnlocks(career, user);

    summary.financialSummary = {
      auctionSpend: career.financialState.seasonAuctionSpend,
      retentionSpend: career.financialState.seasonRetentionSpend,
      prizeRevenue: prizeMoney,
      matchRevenue: career.seasonMatchRevenue,
      endingPurse: career.financialState.currentPurse,
      currency: career.financialState.currency,
    };
    summary.reputationDelta = repDelta;
    summary.reputationAfter = career.reputationScore;
    summary.tierAfter = career.franchiseTier;
    summary.newlyUnlockedLeagues = newlyUnlocked;

    this.pushStageEvent(
      career,
      `Season ${sNum} Financial Settlement`,
      `Credited ${prizeMoney.toLocaleString()} prize & ${career.seasonMatchRevenue.toLocaleString()} match revenue. Reputation ${repDelta >= 0 ? '+' : ''}${repDelta} (${career.franchiseTier}).`,
    );
  }

  private executeSeasonReviewStage(career: InternalCareerRecord, user: UserProfile) {
    const key = `s${career.currentSeasonNumber}:review`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);

    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    if (!summary) return;

    this.evaluateObjectivesAndRewards(career);
    summary.seasonAchievementsUnlocked = career.objectives
      .filter((o) => o.seasonNumber === sNum && o.completed)
      .map((o) => o.title);
    summary.completedAt = new Date().toISOString();

    gameHubStore.pushNotification({
      userId: user.id,
      category: summary.isChampion ? 'challenge_completed' : 'system',
      title: `Season ${sNum} Review Ready`,
      message: `${career.franchiseIdentity.name} finished ${summary.tournamentResult}. View your Season Review & Off-Season progression.`,
      actionRoute: '/career',
      actionLabel: 'Open Career Hub',
    });
  }

  private executeOffSeasonProgressionStage(career: InternalCareerRecord) {
    const key = `s${career.currentSeasonNumber}:off_season`;
    if (career.appliedStageKeys.has(key)) return;
    career.appliedStageKeys.add(key);

    const sNum = career.currentSeasonNumber;
    const summary = career.seasonSummaries.find((s) => s.seasonNumber === sNum);
    const ratingCfg = playerStore.getRatingConfig();

    const allPublished = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 }).items;
    const devHighlights: CareerPlayerDevelopmentLog[] = [];
    const seasonRetirements: CareerPlayerRetirementRecord[] = [];
    const retiredSet = new Set<string>();

    // Track all players in career squads + published pool so league-wide aging stays consistent
    for (const p of allPublished) {
      const st = this.ensurePlayerState(career, p);
      if (st.isRetired) {
        retiredSet.add(p.id);
        continue;
      }

      const seasonEntry = st.seasonHistory.find((sh) => sh.seasonNumber === sNum) ?? null;
      const { nextState, devLog } = evaluatePlayerSeasonProgression({
        player: p,
        state: st,
        seasonEntry,
        philosophy: career.franchiseIdentity.philosophy,
        config: this.adminConfig,
        ratingConfig: ratingCfg,
        seasonNumber: sNum,
        careerId: career.id,
      });

      const retResult = evaluatePlayerRetirement({
        player: p,
        state: nextState,
        config: this.adminConfig,
        seasonNumber: sNum,
        careerId: career.id,
      });

      career.playerStates[p.id] = retResult.nextState;

      if (retResult.retired && retResult.retirementRecord) {
        retiredSet.add(p.id);
        seasonRetirements.push(retResult.retirementRecord);
        career.retiredPlayers.unshift(retResult.retirementRecord);
      }

      const onHumanOrAi =
        career.squad.some((m) => m.playerId === p.id) ||
        career.aiFranchises.some((ai) => ai.squadPlayerIds.includes(p.id));
      if (onHumanOrAi && (devLog.overallAfter !== devLog.overallBefore || devLog.deltas.length > 0)) {
        devHighlights.push(devLog);
      }
    }

    // Remove retired players from active franchise squads while keeping them in historical career logs
    career.squad = career.squad.map((m) =>
      retiredSet.has(m.playerId)
        ? { ...m, status: 'retired', isCaptain: false, isViceCaptain: false }
        : m,
    );
    career.playingXIPlayerIds = career.playingXIPlayerIds.filter((id) => !retiredSet.has(id));
    if (career.captainPlayerId && retiredSet.has(career.captainPlayerId)) {
      career.captainPlayerId = null;
    }
    if (career.viceCaptainPlayerId && retiredSet.has(career.viceCaptainPlayerId)) {
      career.viceCaptainPlayerId = null;
    }
    for (const ai of career.aiFranchises) {
      ai.squadPlayerIds = ai.squadPlayerIds.filter((pid) => !retiredSet.has(pid));
    }

    this.refreshCareerSquadRatings(career);

    if (summary) {
      summary.developmentHighlights = devHighlights
        .sort((a, b) => Math.abs(b.overallAfter - b.overallBefore) - Math.abs(a.overallAfter - a.overallBefore))
        .slice(0, 10);
      summary.retirementsThisSeason = seasonRetirements;
    }

    this.pushStageEvent(
      career,
      `Season ${sNum} Off-Season Completed`,
      `Evaluated player development curves (${devHighlights.length} notable shifts) and processed ${seasonRetirements.length} career retirement(s).`,
    );
  }

  startNextSeason(
    user: UserProfile,
    careerId: string,
    nextLeagueCode?: string,
  ): CareerSaveRecord {
    const career = this.getOwnedCareerOrThrow(user.id, careerId);
    if (career.status === 'archived') throw new Error('CAREER_ARCHIVED');
    if (career.currentStage !== 'next_season_prep') {
      throw new Error('NOT_READY_FOR_NEXT_SEASON');
    }

    // Pick next league (must be unlocked)
    let chosenLeagueCode = career.leagueCode;
    if (nextLeagueCode && nextLeagueCode !== career.leagueCode) {
      this.evaluateLeagueUnlocks(career, user);
      const isUnlocked =
        career.unlockedLeagueCodes.includes(nextLeagueCode) ||
        Boolean(
          this.adminConfig.leagueUnlockRules.find(
            (r) => r.leagueCode === nextLeagueCode && r.conditionType === 'career_level' && user.careerLevel >= r.targetValue,
          ),
        );
      if (!isUnlocked) {
        throw new Error('TARGET_LEAGUE_LOCKED');
      }
      chosenLeagueCode = nextLeagueCode;
    }

    const leaguePreset = this.getLeaguePreset(chosenLeagueCode);
    const retentionRule = this.getRetentionRule(chosenLeagueCode);
    const nextSeasonNum = career.currentSeasonNumber + 1;

    // Purse Rollover + Fresh League Salary Cap allocation (historical ledger preserved!)
    const rolloverCap = Math.round((leaguePreset.defaultPurse * retentionRule.purseRolloverPct) / 100);
    const rolloverAmt = Math.min(rolloverCap, career.financialState.currentPurse);
    const nextSeasonPurse = leaguePreset.defaultPurse + rolloverAmt;

    career.leagueCode = leaguePreset.leagueCode;
    career.leagueName = leaguePreset.leagueName;
    career.currentSeasonNumber = nextSeasonNum;
    career.currentStage = 'season_announcement';
    career.activeAuctionRoomId = null;
    career.activeTournamentId = null;
    career.seasonMatchRevenue = 0;
    career.seasonPrizeRevenue = 0;
    career.financialState.seasonAuctionSpend = 0;
    career.financialState.seasonRetentionSpend = 0;
    career.financialState.startingPurse = nextSeasonPurse;
    career.financialState.currentPurse = nextSeasonPurse;
    career.financialState.currency = leaguePreset.currency;

    career.financialState.ledger.unshift({
      id: crypto.randomUUID(),
      seasonNumber: nextSeasonNum,
      type: 'budget_allocation',
      direction: 'credit',
      amount: nextSeasonPurse,
      balanceAfter: nextSeasonPurse,
      currency: leaguePreset.currency,
      description: `Season ${nextSeasonNum} purse reset (${leaguePreset.defaultPurse.toLocaleString()} base + ${rolloverAmt.toLocaleString()} rollover).`,
      createdAt: new Date().toISOString(),
    });

    // Age down contract years & prepare retentions
    career.squad = career.squad
      .filter((m) => m.status === 'active')
      .map((m) => ({
        ...m,
        contractSeasonsRemaining: Math.max(0, m.contractSeasonsRemaining - 1),
      }));

    for (const ai of career.aiFranchises) {
      ai.currentPurse = nextSeasonPurse;
    }

    this.prepareRetentionsForSeason(career);
    this.seedSeasonObjectives(career);
    this.pushStageEvent(
      career,
      `Season ${nextSeasonNum} Announced`,
      `${career.franchiseIdentity.name} kicks off Season ${nextSeasonNum} in ${leaguePreset.leagueName} with ${nextSeasonPurse.toLocaleString()} purse.`,
    );

    career.updatedAt = new Date().toISOString();
    return this.toCareerSaveRecord(career, user);
  }
}

export const careerStore = new CareerStoreManager();

registerCareerSummaryProvider((user) => {
  const slots = careerStore.listCareersForUser(user.id);
  const active = slots.find((s) => s.status === 'active') ?? slots[0] ?? null;
  const trophiesCount = slots.reduce((sum, s) => sum + (s.totalChampionships || 0), 0);
  return {
    activeCareerSave: active,
    careerSavesCount: slots.length,
    trophiesCount,
  };
});
