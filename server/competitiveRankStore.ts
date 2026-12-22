import type {
  CompetitiveRankProfile,
  CompetitiveRankTier,
  CompetitionMode,
  LeaderboardEntry,
  SeasonalRankHistoryEntry,
  UserProfile,
} from '../src/types/domain.ts';

function computeTierAndDivision(rating: number): {
  rankTier: CompetitiveRankTier;
  division: 'I' | 'II' | 'III';
} {
  const tiers: Array<{ tier: CompetitiveRankTier; min: number; max: number }> = [
    { tier: 'Bronze', min: 0, max: 1099 },
    { tier: 'Silver', min: 1100, max: 1249 },
    { tier: 'Gold', min: 1250, max: 1399 },
    { tier: 'Platinum', min: 1400, max: 1549 },
    { tier: 'Diamond', min: 1550, max: 1699 },
    { tier: 'Master', min: 1700, max: 1849 },
    { tier: 'Grandmaster', min: 1850, max: 1999 },
    { tier: 'Legend', min: 2000, max: 9999 },
  ];

  const found = tiers.find((t) => rating >= t.min && rating <= t.max) ?? tiers[0];
  if (found.tier === 'Legend') {
    return { rankTier: 'Legend', division: 'I' };
  }
  const span = Math.max(1, found.max - found.min + 1);
  const progress = (rating - found.min) / span;
  const division: 'I' | 'II' | 'III' = progress >= 0.67 ? 'I' : progress >= 0.34 ? 'II' : 'III';
  return { rankTier: found.tier, division };
}

class CompetitiveRankStore {
  private profiles = new Map<string, CompetitiveRankProfile>();
  private processedOutcomeIds = new Set<string>();
  // Anti-farming: pairKey -> timestamps within rolling 60m window
  private pairMatchTimestamps = new Map<string, number[]>();
  private currentSeasonNumber = 1;
  private currentSeasonCode = 'RANK-S01';

  getCurrentSeasonInfo() {
    return {
      seasonNumber: this.currentSeasonNumber,
      seasonCode: this.currentSeasonCode,
    };
  }

  getOrCreateProfile(userId: string): CompetitiveRankProfile {
    const existing = this.profiles.get(userId);
    if (existing) {
      return existing;
    }
    const { rankTier, division } = computeTierAndDivision(1000);
    const created: CompetitiveRankProfile = {
      userId,
      seasonCode: this.currentSeasonCode,
      seasonNumber: this.currentSeasonNumber,
      rankedRating: 1000,
      peakRating: 1000,
      rankTier,
      division,
      rankedWins: 0,
      rankedLosses: 0,
      rankedTies: 0,
      rankedAuctionsCompleted: 0,
      rankedTournamentsPlayed: 0,
      rankedChampionships: 0,
      winStreak: 0,
      bestWinStreak: 0,
      ratingDeltaLastMatch: 0,
      recentForm: [],
      seasonalRewardsUnlocked: [],
      seasonHistory: [],
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(userId, created);
    return created;
  }

  getSnapshot(userId: string): CompetitiveRankProfile {
    const p = this.getOrCreateProfile(userId);
    return JSON.parse(JSON.stringify(p)) as CompetitiveRankProfile;
  }

  private getAntiFarmScale(userA: string, userB: string, nowMs: number): number {
    if (!userA || !userB || userA === userB) return 0;
    const key = userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
    const windowMs = 60 * 60 * 1000;
    const recent = (this.pairMatchTimestamps.get(key) ?? []).filter((ts) => nowMs - ts < windowMs);
    this.pairMatchTimestamps.set(key, recent);
    if (recent.length >= 5) return 0; // Block farming beyond 5 identical matches/hour
    if (recent.length >= 3) return 0.25; // Diminishing returns
    return 1;
  }

  private recordPairEncounter(userA: string, userB: string, nowMs: number) {
    if (!userA || !userB || userA === userB) return;
    const key = userA < userB ? `${userA}:${userB}` : `${userB}:${userA}`;
    const windowMs = 60 * 60 * 1000;
    const recent = (this.pairMatchTimestamps.get(key) ?? []).filter((ts) => nowMs - ts < windowMs);
    recent.push(nowMs);
    this.pairMatchTimestamps.set(key, recent);
  }

  private unlockTierRewardIfEligible(profile: CompetitiveRankProfile) {
    const label = `${profile.seasonCode} ${profile.rankTier} Contender`;
    if (profile.rankedRating >= 1250 && !profile.seasonalRewardsUnlocked.includes(label)) {
      profile.seasonalRewardsUnlocked.push(label);
    }
    if (profile.rankedChampionships >= 1) {
      const champLabel = `${profile.seasonCode} Online Champion`;
      if (!profile.seasonalRewardsUnlocked.includes(champLabel)) {
        profile.seasonalRewardsUnlocked.push(champLabel);
      }
    }
  }

  recordCompetitiveMatchResult(params: {
    outcomeId: string;
    competitionMode?: CompetitionMode | null;
    results: Array<{
      userId: string;
      opponentUserId: string | null; // must be another human for ranked ELO!
      outcome: 'win' | 'loss' | 'tie';
    }>;
  }): boolean {
    if (params.competitionMode !== 'online_ranked') {
      return false;
    }
    if (this.processedOutcomeIds.has(`match:${params.outcomeId}`)) {
      return false;
    }

    // Strict multiplayer guard: only matches between two real human franchise owners affect Competitive Rank
    const validPairs = params.results.filter((r) => r.userId && r.opponentUserId && r.userId !== r.opponentUserId);
    if (validPairs.length < 2) {
      return false;
    }

    this.processedOutcomeIds.add(`match:${params.outcomeId}`);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (const entry of validPairs) {
      const player = this.getOrCreateProfile(entry.userId);
      const opponent = this.getOrCreateProfile(entry.opponentUserId!);
      const scale = this.getAntiFarmScale(entry.userId, entry.opponentUserId!, nowMs);

      const expected = 1 / (1 + Math.pow(10, (opponent.rankedRating - player.rankedRating) / 400));
      const actual = entry.outcome === 'win' ? 1 : entry.outcome === 'tie' ? 0.5 : 0;
      const kFactor = 28;
      const rawDelta = Math.round(kFactor * (actual - expected) * scale);
      const delta = scale === 0 ? 0 : entry.outcome === 'win' ? Math.max(4, rawDelta) : entry.outcome === 'loss' ? Math.min(-3, rawDelta) : rawDelta;

      player.rankedRating = Math.max(400, player.rankedRating + delta);
      player.peakRating = Math.max(player.peakRating, player.rankedRating);
      player.ratingDeltaLastMatch = delta;

      if (entry.outcome === 'win') {
        player.rankedWins += 1;
        player.winStreak += 1;
        player.bestWinStreak = Math.max(player.bestWinStreak, player.winStreak);
        player.recentForm = (['W', ...player.recentForm] as Array<'W' | 'L' | 'T'>).slice(0, 8);
      } else if (entry.outcome === 'loss') {
        player.rankedLosses += 1;
        player.winStreak = 0;
        player.recentForm = (['L', ...player.recentForm] as Array<'W' | 'L' | 'T'>).slice(0, 8);
      } else {
        player.rankedTies += 1;
        player.recentForm = (['T', ...player.recentForm] as Array<'W' | 'L' | 'T'>).slice(0, 8);
      }

      const nextTier = computeTierAndDivision(player.rankedRating);
      player.rankTier = nextTier.rankTier;
      player.division = nextTier.division;
      player.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(player);
    }

    if (validPairs.length >= 2) {
      this.recordPairEncounter(validPairs[0].userId, validPairs[0].opponentUserId!, nowMs);
    }

    return true;
  }

  recordCompetitiveAuctionResult(params: {
    outcomeId: string;
    competitionMode?: CompetitionMode | null;
    placements: Array<{
      userId: string;
      rankPosition: number; // 1 = best squad/value finish
      totalHumans: number;
    }>;
  }): boolean {
    if (params.competitionMode !== 'online_ranked') {
      return false;
    }
    if (params.placements.length < 2) {
      return false; // Solo/AI auctions never mutate competitive rank
    }
    if (this.processedOutcomeIds.has(`auction:${params.outcomeId}`)) {
      return false;
    }
    this.processedOutcomeIds.add(`auction:${params.outcomeId}`);
    const nowIso = new Date().toISOString();

    for (const p of params.placements) {
      const profile = this.getOrCreateProfile(p.userId);
      profile.rankedAuctionsCompleted += 1;
      const mid = (p.totalHumans + 1) / 2;
      const delta = Math.round((mid - p.rankPosition) * 6);
      profile.rankedRating = Math.max(400, profile.rankedRating + delta);
      profile.peakRating = Math.max(profile.peakRating, profile.rankedRating);
      profile.ratingDeltaLastMatch = delta;
      const nextTier = computeTierAndDivision(profile.rankedRating);
      profile.rankTier = nextTier.rankTier;
      profile.division = nextTier.division;
      profile.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(profile);
    }
    return true;
  }

  recordCompetitiveTournamentCompletion(params: {
    outcomeId: string;
    competitionMode?: CompetitionMode | null;
    championUserId: string | null;
    participantUserIds: string[];
  }): boolean {
    if (params.competitionMode !== 'online_ranked') {
      return false;
    }
    const uniqueHumans = Array.from(new Set(params.participantUserIds.filter(Boolean)));
    if (uniqueHumans.length < 2) {
      return false;
    }
    if (this.processedOutcomeIds.has(`tour:${params.outcomeId}`)) {
      return false;
    }
    this.processedOutcomeIds.add(`tour:${params.outcomeId}`);
    const nowIso = new Date().toISOString();

    for (const userId of uniqueHumans) {
      const profile = this.getOrCreateProfile(userId);
      profile.rankedTournamentsPlayed += 1;
      const isChamp = params.championUserId === userId;
      const delta = isChamp ? 36 : 8;
      if (isChamp) {
        profile.rankedChampionships += 1;
      }
      profile.rankedRating = Math.max(400, profile.rankedRating + delta);
      profile.peakRating = Math.max(profile.peakRating, profile.rankedRating);
      profile.ratingDeltaLastMatch = delta;
      const nextTier = computeTierAndDivision(profile.rankedRating);
      profile.rankTier = nextTier.rankTier;
      profile.division = nextTier.division;
      profile.updatedAt = nowIso;
      this.unlockTierRewardIfEligible(profile);
    }
    return true;
  }

  /**
   * Seasonal Rank Reset: Archives ranked standings & soft-resets MMR.
   * NEVER touches Owner Profile Level or Career Franchise Legacy!
   */
  startNewRankedSeason(nextSeasonLabel?: string): {
    previousSeasonCode: string;
    newSeasonCode: string;
    seasonNumber: number;
    archivedProfilesCount: number;
  } {
    const prevCode = this.currentSeasonCode;
    const prevNum = this.currentSeasonNumber;
    const sorted = Array.from(this.profiles.values()).sort((a, b) => b.rankedRating - a.rankedRating);
    const rankByUser = new Map<string, number>();
    sorted.forEach((p, idx) => rankByUser.set(p.userId, idx + 1));

    const nextNum = prevNum + 1;
    const nextCode = nextSeasonLabel?.trim() || `RANK-S${String(nextNum).padStart(2, '0')}`;
    const now = new Date().toISOString();

    for (const profile of this.profiles.values()) {
      const rank = rankByUser.get(profile.userId) ?? null;
      const archived: SeasonalRankHistoryEntry = {
        seasonCode: prevCode,
        seasonNumber: prevNum,
        finalRating: profile.rankedRating,
        peakRating: profile.peakRating,
        finalTier: profile.rankTier,
        rankedMatchesPlayed: profile.rankedWins + profile.rankedLosses + profile.rankedTies,
        rankedWins: profile.rankedWins,
        rankedLosses: profile.rankedLosses,
        rankedAuctionsCompleted: profile.rankedAuctionsCompleted,
        championshipsWon: profile.rankedChampionships,
        leaderboardPeakRank: rank,
        rewardTitle:
          rank && rank <= 3
            ? `${prevCode} Top ${rank} Finisher`
            : `${prevCode} ${profile.rankTier} Tier`,
        endedAt: now,
      };
      profile.seasonHistory.unshift(archived);
      if (archived.rewardTitle && !profile.seasonalRewardsUnlocked.includes(archived.rewardTitle)) {
        profile.seasonalRewardsUnlocked.push(archived.rewardTitle);
      }

      // Soft MMR compression toward 1000
      const softResetRating = Math.round(1000 + (profile.rankedRating - 1000) * 0.45);
      const tier = computeTierAndDivision(softResetRating);
      profile.seasonCode = nextCode;
      profile.seasonNumber = nextNum;
      profile.rankedRating = Math.max(850, softResetRating);
      profile.peakRating = profile.rankedRating;
      profile.rankTier = tier.rankTier;
      profile.division = tier.division;
      profile.rankedWins = 0;
      profile.rankedLosses = 0;
      profile.rankedTies = 0;
      profile.rankedAuctionsCompleted = 0;
      profile.rankedTournamentsPlayed = 0;
      profile.winStreak = 0;
      profile.ratingDeltaLastMatch = 0;
      profile.recentForm = [];
      profile.updatedAt = now;
    }

    this.currentSeasonNumber = nextNum;
    this.currentSeasonCode = nextCode;

    return {
      previousSeasonCode: prevCode,
      newSeasonCode: nextCode,
      seasonNumber: nextNum,
      archivedProfilesCount: this.profiles.size,
    };
  }

  getLeaderboard(params: {
    users: UserProfile[];
    onlineUserIds: Set<string>;
    limit?: number;
  }): LeaderboardEntry[] {
    const entries: LeaderboardEntry[] = params.users
      .filter((u) => u.accountStatus === 'active')
      .map((u) => {
        const rankProfile = this.getOrCreateProfile(u.id);
        const total = rankProfile.rankedWins + rankProfile.rankedLosses + rankProfile.rankedTies;
        const winRatePct = total > 0 ? Math.round((rankProfile.rankedWins / total) * 100) : 0;
        return {
          rank: 0,
          userId: u.id,
          displayName: u.displayName,
          franchiseName: u.franchiseName || `${u.displayName} XI`,
          franchiseCity: u.franchiseCity || u.preferredRegion || 'Global',
          franchiseEmblem: u.franchiseEmblem || 'CREST',
          ownerLevel: u.careerLevel,
          rankedRating: rankProfile.rankedRating,
          rankTier: rankProfile.rankTier,
          division: rankProfile.division,
          rankedWins: rankProfile.rankedWins,
          rankedLosses: rankProfile.rankedLosses,
          winRatePct,
          rankedChampionships: rankProfile.rankedChampionships,
          isOnline: params.onlineUserIds.has(u.id),
        };
      })
      .sort(
        (a, b) =>
          b.rankedRating - a.rankedRating ||
          b.rankedChampionships - a.rankedChampionships ||
          b.rankedWins - a.rankedWins ||
          b.ownerLevel - a.ownerLevel,
      );

    entries.forEach((entry, idx) => {
      entry.rank = idx + 1;
    });

    return entries.slice(0, Math.max(1, Math.min(200, params.limit ?? 50)));
  }
}

export const competitiveRankStore = new CompetitiveRankStore();
