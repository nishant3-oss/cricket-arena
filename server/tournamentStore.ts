import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW, OFFICIAL_LEAGUES_CATALOG } from '../src/data/phase01Catalog.ts';
import { NEUTRAL_FRANCHISE_POOL } from '../src/lib/auctionRules.ts';
import type {
  BattingApproach,
  BowlingApproach,
  CompetitionMode,
  CricketFormat,
  MatchCenterState,
  MatchInningsState,
  MatchLineupPlayer,
  MatchPresentationMode,
  MatchStatus,
  MatchTacticalOverride,
  PitchType,
  PublicPlayerProfile,
  TournamentFormat,
  TournamentMatchSummary,
  TournamentPlayerStatRow,
  TournamentRecord,
  TournamentRewardSummary,
  TournamentStandingRow,
  TournamentStatus,
  TournamentTeamEntry,
  TournamentTieBreaker,
  UserProfile,
  VenueProfile,
  WeatherCondition,
} from '../src/types/domain.ts';
import { aiPersonalityService } from './ai/aiPersonalityService.ts';
import { competitiveRankStore } from './competitiveRankStore.ts';
import { franchiseHqStore } from './franchiseHqStore.ts';
import { gameHubStore, registerActiveTournamentProvider, registerTournamentListProvider } from './gameHubStore.ts';
import { ballsToOversDisplay, hashSeed, matchSimulationEngine } from './matchSimulationEngine.ts';
import { playerStore } from './playerStore.ts';
import { arenaStore, registerActiveTournamentCountProvider } from './store.ts';

function isSpinPlayer(p: PublicPlayerProfile): boolean {
  const st = p.bowlingStyle.toLowerCase();
  return (
    p.primaryRole === 'Spin Bowler' ||
    st.includes('spin') ||
    st.includes('orthodox') ||
    st.includes('leg') ||
    st.includes('chinaman')
  );
}

function isBowlingCapable(p: PublicPlayerProfile): boolean {
  return (
    p.primaryRole === 'Fast Bowler' ||
    p.primaryRole === 'Spin Bowler' ||
    p.primaryRole === 'Bowling All-rounder' ||
    p.primaryRole === 'Batting All-rounder' ||
    p.ratings.bowlingRating >= 58
  );
}

function toMatchLineupPlayer(
  p: PublicPlayerProfile,
  battingOrder: number,
  opts?: { isCaptain?: boolean; isWicketkeeper?: boolean; isBowlingOption?: boolean },
): MatchLineupPlayer {
  const spin = isSpinPlayer(p);
  return {
    playerId: p.id,
    fullName: p.fullName,
    displayName: p.displayName,
    primaryRole: p.primaryRole,
    battingHand: p.battingHand,
    bowlingStyle: p.bowlingStyle,
    nationality: p.nationality,
    isWicketkeeper:
      opts?.isWicketkeeper ??
      (p.primaryRole === 'Wicketkeeper Batter' || p.secondaryRole === 'Wicketkeeper Batter'),
    isCaptain: Boolean(opts?.isCaptain),
    isBowlingOption: opts?.isBowlingOption ?? isBowlingCapable(p),
    battingOrder,
    overallRating: p.ratings.overallRating,
    battingRating: p.ratings.battingRating,
    bowlingRating: p.ratings.bowlingRating,
    fieldingRating: p.ratings.fieldingRating,
    currentForm: p.form.currentForm,
    fitnessCondition: p.form.fitnessCondition,
    attributes: {
      battingSkill: p.attributes.battingSkill,
      powerHitting: p.attributes.powerHitting,
      battingConsistency: p.attributes.battingConsistency,
      timing: p.attributes.timing,
      againstPace: p.attributes.againstPace,
      againstSpin: p.attributes.againstSpin,
      finishingAbility: p.attributes.finishingAbility,
      runningBetweenWickets: p.attributes.runningBetweenWickets,
      bowlingSkill: p.attributes.bowlingSkill,
      paceOrSpinQuality: p.attributes.paceOrSpinQuality,
      bowlingAccuracy: p.attributes.bowlingAccuracy,
      swing: p.attributes.swing,
      seam: p.attributes.seam,
      variations: p.attributes.variations,
      yorkerAbility: p.attributes.yorkerAbility,
      deathBowling: p.attributes.deathBowling,
      powerplayBowling: p.attributes.powerplayBowling,
      economyControl: p.attributes.economyControl,
      wicketTakingAbility: p.attributes.wicketTakingAbility,
      catching: p.attributes.catching,
      wicketkeeping: p.attributes.wicketkeepingSkill,
      pressureHandling: p.attributes.pressureHandling,
      matchAwareness: Math.round((p.attributes.experience + p.attributes.leadership) / 2),
    },
  };
}

function orderXiIntelligently(players: MatchLineupPlayer[]): MatchLineupPlayer[] {
  const scoreForTop = (p: MatchLineupPlayer) => {
    if (p.primaryRole === 'Batter' || p.primaryRole === 'Wicketkeeper Batter') {
      return p.battingRating * 1.25 + p.attributes.timing * 0.4;
    }
    if (p.primaryRole === 'Batting All-rounder') return p.battingRating * 1.1;
    if (p.primaryRole === 'Bowling All-rounder') return p.battingRating * 0.9;
    return p.battingRating * 0.65;
  };
  const sorted = [...players].sort((a, b) => scoreForTop(b) - scoreForTop(a));
  return sorted.map((p, idx) => ({ ...p, battingOrder: idx + 1 }));
}

function summarizeTeamRatings(xi: MatchLineupPlayer[]) {
  const n = Math.max(1, xi.length);
  const ovr = Math.round(xi.reduce((acc, p) => acc + p.overallRating, 0) / n);
  const bat = Math.round(
    xi
      .slice(0, 7)
      .reduce((acc, p) => acc + p.battingRating, 0) / Math.max(1, Math.min(7, xi.length)),
  );
  const bowlers = xi.filter((p) => p.isBowlingOption);
  const bowlPool = bowlers.length >= 4 ? bowlers : [...xi].sort((a, b) => b.bowlingRating - a.bowlingRating).slice(0, 5);
  const bowl = Math.round(bowlPool.reduce((acc, p) => acc + p.bowlingRating, 0) / Math.max(1, bowlPool.length));
  return { overallRating: ovr, battingStrength: bat, bowlingStrength: bowl };
}

interface InternalMatchRecord {
  id: string;
  tournamentId: string;
  stageCode: string;
  stageLabel: string;
  matchNumber: number;
  isPlayoffMatch: boolean;
  cricketFormat: CricketFormat;
  homeTeamKey: string;
  awayTeamKey: string;
  venueId: string;
  pitchType: PitchType;
  weatherCondition: WeatherCondition;
  status: MatchStatus;
  presentationMode: MatchPresentationMode;
  deterministicSeed: number;
  tossWinnerKey: string | null;
  tossWinnerName: string | null;
  tossDecision: 'bat' | 'bowl' | null;
  computedInnings: MatchInningsState[];
  revealedBallIndex: number;
  isResultLocked: boolean;
  winnerTeamKey: string | null;
  winnerTeamName: string | null;
  isTie: boolean;
  isDraw: boolean;
  superOverPlayed: boolean;
  superOverSummary: string | null;
  resultSummary: string | null;
  playerOfMatch: MatchCenterState['playerOfMatch'];
  userTactics: MatchTacticalOverride | null;
  simulationLog: string[];
  completedAt: string | null;
  updatedAt: string;
}

interface InternalTournamentRecord {
  id: string;
  code: string;
  name: string;
  seasonLabel: string;
  leagueCode: string;
  leagueName: string;
  cricketFormat: CricketFormat;
  tournamentFormat: TournamentFormat;
  status: TournamentStatus;
  pointsConfig: {
    win: number;
    tie: number;
    nr: number;
    loss: number;
  };
  tieBreakerOrder: TournamentTieBreaker[];
  qualificationSlots: number;
  teams: TournamentTeamEntry[];
  matches: InternalMatchRecord[];
  championTeamKey: string | null;
  championTeamName: string | null;
  playerOfTournament: TournamentRecord['playerOfTournament'];
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  competitionMode?: CompetitionMode;
  onlineLeagueSeasonId?: string | null;
  isCareerLocked?: boolean;
  careerId?: string | null;
}

class TournamentStore {
  private tournaments = new Map<string, InternalTournamentRecord>();
  private matchesIndex = new Map<string, string>(); // matchId -> tournamentId
  private rewardedKeys = new Set<string>();
  private tournamentListeners = new Set<(tournament: TournamentRecord) => void>();
  private matchCompletedListeners = new Set<
    (payload: { tournament: InternalTournamentRecord; match: InternalMatchRecord }) => void
  >();

  constructor() {
    this.seedInitialTournaments();
  }

  onTournamentUpdated(listener: (tournament: TournamentRecord) => void): () => void {
    this.tournamentListeners.add(listener);
    return () => this.tournamentListeners.delete(listener);
  }

  onMatchCompleted(
    listener: (payload: { tournament: InternalTournamentRecord; match: InternalMatchRecord }) => void,
  ): () => void {
    this.matchCompletedListeners.add(listener);
    return () => this.matchCompletedListeners.delete(listener);
  }

  private emitTournamentUpdated(t: InternalTournamentRecord) {
    const projected = this.toTournamentRecord(t, t.createdByUserId);
    for (const listener of this.tournamentListeners) {
      try {
        listener(projected);
      } catch {
        // ignore listener failure
      }
    }
  }

  private getPublishedPool(): PublicPlayerProfile[] {
    return playerStore.queryPublicPlayers({ page: 1, pageSize: 36 }).items.concat(
      playerStore.queryPublicPlayers({ page: 2, pageSize: 36 }).items,
      playerStore.queryPublicPlayers({ page: 3, pageSize: 36 }).items,
    );
  }

  private buildAiTeamEntries(
    count: number,
    excludedTeamNames: Set<string>,
    usedPlayerIds: Set<string>,
    groupSplit: boolean,
  ): TournamentTeamEntry[] {
    const pool = this.getPublishedPool();
    const personas = aiPersonalityService.listPersonas(false);
    const availableFranchises = NEUTRAL_FRANCHISE_POOL.filter(
      (f) => !excludedTeamNames.has(f.name.toLowerCase()),
    );
    const teams: TournamentTeamEntry[] = [];

    for (let i = 0; i < count; i += 1) {
      const template = availableFranchises[i % availableFranchises.length] ?? {
        code: `AI${i + 1}`,
        name: `Metro Challengers ${i + 1}`,
        city: 'Global',
        accentHex: '#1E40AF',
      };
      const persona = personas[i % Math.max(1, personas.length)];
      const teamUsed = new Set<string>();
      const picked: PublicPlayerProfile[] = [];

      const pickByPredicate = (pred: (p: PublicPlayerProfile) => boolean, targetCount: number) => {
        // Prefer players not yet assigned to other teams in this tournament
        for (const pass of [0, 1]) {
          for (const p of pool) {
            if (picked.length >= 11 || targetCount <= 0) break;
            if (teamUsed.has(p.id)) continue;
            if (pass === 0 && usedPlayerIds.has(p.id)) continue;
            if (pred(p)) {
              picked.push(p);
              teamUsed.add(p.id);
              usedPlayerIds.add(p.id);
              targetCount -= 1;
            }
          }
        }
      };

      // Balanced cricket XI composition: 1 WK, 4 Bat/All-round, 4 Bowlers, 2 Flex
      pickByPredicate((p) => p.primaryRole === 'Wicketkeeper Batter', 1);
      pickByPredicate((p) => p.primaryRole === 'Batter', 3);
      pickByPredicate(
        (p) => p.primaryRole === 'Batting All-rounder' || p.primaryRole === 'Bowling All-rounder',
        2,
      );
      pickByPredicate((p) => p.primaryRole === 'Fast Bowler', 3);
      pickByPredicate((p) => p.primaryRole === 'Spin Bowler', 1);
      pickByPredicate(() => true, 11 - picked.length);

      let lineup = picked.map((p, idx) =>
        toMatchLineupPlayer(p, idx + 1, {
          isCaptain: idx === 0,
        }),
      );
      lineup = orderXiIntelligently(lineup);
      if (lineup.length > 0 && !lineup.some((l) => l.isCaptain)) {
        lineup[0].isCaptain = true;
      }

      const ratings = summarizeTeamRatings(lineup);
      const batApproach: BattingApproach =
        persona?.code === 'AGGRESSIVE_OWNER'
          ? 'Aggressive'
          : persona?.code === 'BUDGET_CONTROLLER'
            ? 'Conservative'
            : 'Balanced';
      const bowlApproach: BowlingApproach =
        persona?.code === 'BOWLING_SPECIALIST' ? 'Pace-focused' : 'Balanced';

      teams.push({
        teamKey: `ai-${template.code.toLowerCase()}-${i + 1}`,
        franchiseName: template.name,
        city: template.city,
        accentHex: template.accentHex,
        controllerType: 'ai',
        ownerUserId: null,
        aiPersonaId: persona?.id ?? null,
        groupName: groupSplit ? (i % 2 === 0 ? 'Group A' : 'Group B') : 'League',
        chemistryScore: 72 + ((i * 5) % 15),
        chemistryModifier: 0.7 + ((i % 4) * 0.4),
        battingApproach: batApproach,
        bowlingApproach: bowlApproach,
        overallRating: ratings.overallRating,
        battingStrength: ratings.battingStrength,
        bowlingStrength: ratings.bowlingStrength,
        playingXI: lineup,
        usingLoanFillersCount: 0,
      });
    }

    return teams;
  }

  private buildHumanTeamEntry(user: UserProfile, groupName = 'Group A'): {
    team: TournamentTeamEntry;
    usedPlayerIds: Set<string>;
  } {
    const overview = franchiseHqStore.getOverviewData(user);
    const pool = this.getPublishedPool();
    const usedIds = new Set<string>();
    const lineup: MatchLineupPlayer[] = [];

    if (overview.activeLineup && overview.activeLineup.slots.length > 0) {
      const byAssignId = new Map(overview.activeAssignments.map((a) => [a.id, a]));
      for (const slot of [...overview.activeLineup.slots].sort((a, b) => a.order - b.order)) {
        const assign = byAssignId.get(slot.assignmentId);
        if (!assign) continue;
        usedIds.add(assign.player.id);
        lineup.push(
          toMatchLineupPlayer(assign.player, lineup.length + 1, {
            isCaptain: slot.isCaptain,
            isWicketkeeper: slot.isWicketkeeper,
            isBowlingOption: slot.isBowlingOption,
          }),
        );
      }
    } else {
      for (const assign of overview.activeAssignments.slice(0, 11)) {
        usedIds.add(assign.player.id);
        lineup.push(
          toMatchLineupPlayer(assign.player, lineup.length + 1, {
            isCaptain: lineup.length === 0,
          }),
        );
      }
    }

    const realCount = lineup.length;
    const fillerNeeded = Math.max(0, 11 - lineup.length);

    if (fillerNeeded > 0) {
      const hasKeeper = lineup.some((l) => l.isWicketkeeper);
      let bowlingCount = lineup.filter((l) => l.isBowlingOption).length;

      if (!hasKeeper) {
        const wk = pool.find((p) => !usedIds.has(p.id) && p.primaryRole === 'Wicketkeeper Batter');
        if (wk) {
          usedIds.add(wk.id);
          lineup.push(toMatchLineupPlayer(wk, lineup.length + 1, { isWicketkeeper: true }));
        }
      }

      while (lineup.length < 11 && bowlingCount < 5) {
        const bwl = pool.find(
          (p) =>
            !usedIds.has(p.id) &&
            (p.primaryRole === 'Fast Bowler' ||
              p.primaryRole === 'Spin Bowler' ||
              p.primaryRole === 'Bowling All-rounder'),
        );
        if (!bwl) break;
        usedIds.add(bwl.id);
        lineup.push(toMatchLineupPlayer(bwl, lineup.length + 1, { isBowlingOption: true }));
        bowlingCount += 1;
      }

      for (const p of pool) {
        if (lineup.length >= 11) break;
        if (usedIds.has(p.id)) continue;
        usedIds.add(p.id);
        lineup.push(toMatchLineupPlayer(p, lineup.length + 1));
      }

      const ordered = orderXiIntelligently(lineup);
      if (!ordered.some((l) => l.isCaptain) && ordered.length > 0) {
        ordered[0].isCaptain = true;
      }
      lineup.splice(0, lineup.length, ...ordered);
    }

    const ratings = summarizeTeamRatings(lineup);

    return {
      team: {
        teamKey: `user-${user.id}`,
        franchiseName: user.franchiseName || `${user.displayName} XI`,
        city: user.franchiseCity || 'Home Ground',
        accentHex: '#D4AF37',
        controllerType: 'human',
        ownerUserId: user.id,
        aiPersonaId: null,
        groupName,
        chemistryScore: overview.chemistryReport.overallScore,
        chemistryModifier: overview.chemistryReport.ratingModifier,
        battingApproach: overview.strategy.battingApproach,
        bowlingApproach: overview.strategy.bowlingApproach,
        overallRating: ratings.overallRating,
        battingStrength: ratings.battingStrength,
        bowlingStrength: ratings.bowlingStrength,
        playingXI: lineup,
        usingLoanFillersCount: Math.max(0, 11 - realCount),
      },
      usedPlayerIds: usedIds,
    };
  }

  private generateRoundRobinPairs(teamKeys: string[], doubleRound: boolean): Array<[string, string]> {
    const list = [...teamKeys];
    if (list.length % 2 === 1) list.push('__BYE__');
    const n = list.length;
    const rounds = n - 1;
    const pairs: Array<[string, string]> = [];

    const working = [...list];
    for (let r = 0; r < rounds; r += 1) {
      for (let i = 0; i < n / 2; i += 1) {
        const t1 = working[i];
        const t2 = working[n - 1 - i];
        if (t1 !== '__BYE__' && t2 !== '__BYE__') {
          pairs.push(r % 2 === 0 ? [t1, t2] : [t2, t1]);
        }
      }
      const fixed = working[0];
      const rotated = [working[n - 1], ...working.slice(1, n - 1)];
      working.splice(0, working.length, fixed, ...rotated);
    }

    if (doubleRound) {
      const returnLegs: Array<[string, string]> = pairs.map(([h, a]) => [a, h]);
      return [...pairs, ...returnLegs];
    }
    return pairs;
  }

  private createMatchRecord(params: {
    tournamentId: string;
    stageCode: string;
    stageLabel: string;
    matchNumber: number;
    isPlayoffMatch: boolean;
    cricketFormat: CricketFormat;
    homeTeamKey: string;
    awayTeamKey: string;
    venue: VenueProfile;
    pitchOverride?: PitchType;
    weatherOverride?: WeatherCondition;
  }): InternalMatchRecord {
    const id = `mat-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const record: InternalMatchRecord = {
      id,
      tournamentId: params.tournamentId,
      stageCode: params.stageCode,
      stageLabel: params.stageLabel,
      matchNumber: params.matchNumber,
      isPlayoffMatch: params.isPlayoffMatch,
      cricketFormat: params.cricketFormat,
      homeTeamKey: params.homeTeamKey,
      awayTeamKey: params.awayTeamKey,
      venueId: params.venue.id,
      pitchType: params.pitchOverride ?? params.venue.pitchType,
      weatherCondition: params.weatherOverride ?? params.venue.defaultWeather,
      status: 'scheduled',
      presentationMode: 'over_by_over',
      deterministicSeed: hashSeed(`${params.tournamentId}:${params.stageCode}:${params.matchNumber}:${id}`),
      tossWinnerKey: null,
      tossWinnerName: null,
      tossDecision: null,
      computedInnings: [],
      revealedBallIndex: 0,
      isResultLocked: false,
      winnerTeamKey: null,
      winnerTeamName: null,
      isTie: false,
      isDraw: false,
      superOverPlayed: false,
      superOverSummary: null,
      resultSummary: null,
      playerOfMatch: null,
      userTactics: null,
      simulationLog: [],
      completedAt: null,
      updatedAt: now,
    };
    this.matchesIndex.set(id, params.tournamentId);
    return record;
  }

  private generateInitialFixtures(t: InternalTournamentRecord): InternalMatchRecord[] {
    const venues = matchSimulationEngine.listVenues(false);
    const keys = t.teams.map((tm) => tm.teamKey);
    const fixtures: InternalMatchRecord[] = [];
    let matchNumber = 1;

    const pushPair = (
      pair: [string, string],
      stageCode: string,
      stageLabel: string,
      isPlayoff: boolean,
    ) => {
      const venue = venues[(matchNumber - 1) % venues.length];
      fixtures.push(
        this.createMatchRecord({
          tournamentId: t.id,
          stageCode,
          stageLabel,
          matchNumber: matchNumber++,
          isPlayoffMatch: isPlayoff,
          cricketFormat: t.cricketFormat,
          homeTeamKey: pair[0],
          awayTeamKey: pair[1],
          venue,
        }),
      );
    };

    if (t.tournamentFormat === 'playoffs' || t.tournamentFormat === 'semi_final_final') {
      if (keys.length >= 4) {
        pushPair([keys[0], keys[3]], 'SF1', 'Semi-Final 1', true);
        pushPair([keys[1], keys[2]], 'SF2', 'Semi-Final 2', true);
      } else if (keys.length >= 2) {
        pushPair([keys[0], keys[1]], 'FINAL', 'Championship Final', true);
      }
      t.status = 'playoffs';
      return fixtures;
    }

    if (t.tournamentFormat === 'group_stage' && keys.length >= 4) {
      const groupA = t.teams.filter((tm) => tm.groupName === 'Group A').map((tm) => tm.teamKey);
      const groupB = t.teams.filter((tm) => tm.groupName !== 'Group A').map((tm) => tm.teamKey);
      const pairsA = this.generateRoundRobinPairs(groupA, false);
      const pairsB = this.generateRoundRobinPairs(groupB, false);
      const maxLen = Math.max(pairsA.length, pairsB.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (pairsA[i]) pushPair(pairsA[i], 'GRP_A', 'Group A', false);
        if (pairsB[i]) pushPair(pairsB[i], 'GRP_B', 'Group B', false);
      }
      t.status = 'league_stage';
      return fixtures;
    }

    const doubleRound = t.tournamentFormat === 'double_round_robin';
    const pairs = this.generateRoundRobinPairs(keys, doubleRound);
    for (const pair of pairs) {
      pushPair(pair, 'LEAGUE', 'League Stage', false);
    }
    t.status = 'league_stage';
    return fixtures;
  }

  private seedInitialTournaments() {
    const now = new Date().toISOString();

    const makeSeedTournament = (cfg: {
      id: string;
      code: string;
      name: string;
      seasonLabel: string;
      leagueCode: string;
      cricketFormat: CricketFormat;
      tournamentFormat: TournamentFormat;
      teamCount: number;
      qualificationSlots: number;
    }) => {
      const league = GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === cfg.leagueCode) ?? GLOBAL_LEAGUES_PREVIEW[2];
      const usedIds = new Set<string>();
      const teams = this.buildAiTeamEntries(
        cfg.teamCount,
        new Set(),
        usedIds,
        cfg.tournamentFormat === 'group_stage',
      );
      const t: InternalTournamentRecord = {
        id: cfg.id,
        code: cfg.code,
        name: cfg.name,
        seasonLabel: cfg.seasonLabel,
        leagueCode: league.code,
        leagueName: league.name,
        cricketFormat: cfg.cricketFormat,
        tournamentFormat: cfg.tournamentFormat,
        status: 'upcoming',
        pointsConfig: { win: 2, tie: 1, nr: 1, loss: 0 },
        tieBreakerOrder: ['nrr', 'wins', 'head_to_head'],
        qualificationSlots: cfg.qualificationSlots,
        teams,
        matches: [],
        championTeamKey: null,
        championTeamName: null,
        playerOfTournament: null,
        createdByUserId: null,
        competitionMode: 'online_casual',
        onlineLeagueSeasonId: null,
        createdAt: now,
        updatedAt: now,
      };
      t.matches = this.generateInitialFixtures(t);
      this.tournaments.set(t.id, t);
    };

    makeSeedTournament({
      id: 'tour-southern-t20',
      code: 'SB-T20-S1',
      name: 'Southern Bash T20 Championship',
      seasonLabel: 'Season I',
      leagueCode: 'AUS',
      cricketFormat: 'T20',
      tournamentFormat: 'league_playoffs',
      teamCount: 4,
      qualificationSlots: 4,
    });

    makeSeedTournament({
      id: 'tour-sprint-t10',
      code: 'GC-T10-S1',
      name: 'Global Challengers T10 Cup',
      seasonLabel: 'Season I',
      leagueCode: 'WI',
      cricketFormat: 'T10',
      tournamentFormat: 'double_round_robin',
      teamCount: 4,
      qualificationSlots: 2,
    });

    makeSeedTournament({
      id: 'tour-heritage-odi',
      code: 'PH-ODI-S1',
      name: 'Premier Heritage ODI Trophy',
      seasonLabel: 'Season I',
      leagueCode: 'IND',
      cricketFormat: 'ODI',
      tournamentFormat: 'round_robin',
      teamCount: 4,
      qualificationSlots: 2,
    });
  }

  // ---- Standings, NRR & Tie-Breakers ----
  private computeStandings(t: InternalTournamentRecord): TournamentStandingRow[] {
    const rules = matchSimulationEngine.getConfig().formatRules[t.cricketFormat];
    const maxBallsPerInnings = rules.maxOversPerInnings ? rules.maxOversPerInnings * 6 : null;

    const accMap = new Map<
      string,
      {
        team: TournamentTeamEntry;
        matchesPlayed: number;
        wins: number;
        losses: number;
        tiesOrNr: number;
        draws: number;
        points: number;
        runsFor: number;
        ballsFor: number;
        runsAgainst: number;
        ballsAgainst: number;
        recentForm: Array<'W' | 'L' | 'T' | 'D'>;
      }
    >();

    for (const tm of t.teams) {
      accMap.set(tm.teamKey, {
        team: tm,
        matchesPlayed: 0,
        wins: 0,
        losses: 0,
        tiesOrNr: 0,
        draws: 0,
        points: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0,
        recentForm: [],
      });
    }

    const leagueMatches = t.matches.filter((m) => m.status === 'completed' && !m.isPlayoffMatch);
    for (const m of leagueMatches) {
      const homeAcc = accMap.get(m.homeTeamKey);
      const awayAcc = accMap.get(m.awayTeamKey);
      if (!homeAcc || !awayAcc) continue;

      homeAcc.matchesPlayed += 1;
      awayAcc.matchesPlayed += 1;

      if (m.winnerTeamKey === m.homeTeamKey) {
        homeAcc.wins += 1;
        homeAcc.points += t.pointsConfig.win;
        homeAcc.recentForm.push('W');
        awayAcc.losses += 1;
        awayAcc.points += t.pointsConfig.loss;
        awayAcc.recentForm.push('L');
      } else if (m.winnerTeamKey === m.awayTeamKey) {
        awayAcc.wins += 1;
        awayAcc.points += t.pointsConfig.win;
        awayAcc.recentForm.push('W');
        homeAcc.losses += 1;
        homeAcc.points += t.pointsConfig.loss;
        homeAcc.recentForm.push('L');
      } else if (m.isDraw) {
        homeAcc.draws += 1;
        awayAcc.draws += 1;
        homeAcc.points += t.pointsConfig.tie;
        awayAcc.points += t.pointsConfig.tie;
        homeAcc.recentForm.push('D');
        awayAcc.recentForm.push('D');
      } else {
        homeAcc.tiesOrNr += 1;
        awayAcc.tiesOrNr += 1;
        homeAcc.points += t.pointsConfig.tie;
        awayAcc.points += t.pointsConfig.tie;
        homeAcc.recentForm.push('T');
        awayAcc.recentForm.push('T');
      }

      // Accumulate NRR runs & balls using ICC standard (all-out counts full allotted overs)
      for (const inn of m.computedInnings) {
        const batAcc = accMap.get(inn.battingTeamKey);
        const bowlAcc = accMap.get(inn.bowlingTeamKey);
        if (!batAcc || !bowlAcc) continue;
        const effectiveBalls =
          inn.allOut && maxBallsPerInnings !== null ? maxBallsPerInnings : Math.max(1, inn.legalBalls);
        batAcc.runsFor += inn.totalRuns;
        batAcc.ballsFor += effectiveBalls;
        bowlAcc.runsAgainst += inn.totalRuns;
        bowlAcc.ballsAgainst += effectiveBalls;
      }
    }

    const headToHeadEdge = (keyA: string, keyB: string): number => {
      let diff = 0;
      for (const m of leagueMatches) {
        if (
          (m.homeTeamKey === keyA && m.awayTeamKey === keyB) ||
          (m.homeTeamKey === keyB && m.awayTeamKey === keyA)
        ) {
          if (m.winnerTeamKey === keyA) diff += 1;
          else if (m.winnerTeamKey === keyB) diff -= 1;
        }
      }
      return diff;
    };

    const rows = Array.from(accMap.values()).map((a) => {
      const rateFor = a.ballsFor > 0 ? a.runsFor / (a.ballsFor / 6) : 0;
      const rateAgainst = a.ballsAgainst > 0 ? a.runsAgainst / (a.ballsAgainst / 6) : 0;
      const nrr = a.ballsFor > 0 || a.ballsAgainst > 0 ? Math.round((rateFor - rateAgainst) * 1000) / 1000 : 0;
      return {
        team: a.team,
        matchesPlayed: a.matchesPlayed,
        wins: a.wins,
        losses: a.losses,
        tiesOrNr: a.tiesOrNr,
        draws: a.draws,
        points: a.points,
        runsFor: a.runsFor,
        oversForDisplay: ballsToOversDisplay(a.ballsFor),
        runsAgainst: a.runsAgainst,
        oversAgainstDisplay: ballsToOversDisplay(a.ballsAgainst),
        netRunRate: nrr,
        recentForm: a.recentForm.slice(-5),
      };
    });

    rows.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      for (const tb of t.tieBreakerOrder) {
        if (tb === 'wins' && b.wins !== a.wins) return b.wins - a.wins;
        if (tb === 'nrr' && b.netRunRate !== a.netRunRate) return b.netRunRate - a.netRunRate;
        if (tb === 'head_to_head') {
          const h2h = headToHeadEdge(b.team.teamKey, a.team.teamKey);
          if (h2h !== 0) return h2h;
        }
      }
      if (b.netRunRate !== a.netRunRate) return b.netRunRate - a.netRunRate;
      return b.team.overallRating - a.team.overallRating;
    });

    return rows.map((r, idx) => ({
      position: idx + 1,
      teamKey: r.team.teamKey,
      franchiseName: r.team.franchiseName,
      accentHex: r.team.accentHex,
      controllerType: r.team.controllerType,
      groupName: r.team.groupName,
      matchesPlayed: r.matchesPlayed,
      wins: r.wins,
      losses: r.losses,
      tiesOrNr: r.tiesOrNr,
      draws: r.draws,
      points: r.points,
      runsFor: r.runsFor,
      oversForDisplay: r.oversForDisplay,
      runsAgainst: r.runsAgainst,
      oversAgainstDisplay: r.oversAgainstDisplay,
      netRunRate: r.netRunRate,
      qualified: idx + 1 <= t.qualificationSlots,
      recentForm: r.recentForm,
    }));
  }

  // ---- Player Tournament Stats & Leaderboards ----
  private computePlayerStats(t: InternalTournamentRecord): TournamentPlayerStatRow[] {
    const teamByKey = new Map(t.teams.map((tm) => [tm.teamKey, tm]));
    const stats = new Map<
      string,
      TournamentPlayerStatRow & { dismissals: number; legalBallsBowled: number; bestW: number; bestR: number }
    >();

    const ensureRow = (
      playerId: string,
      playerName: string,
      teamKey: string,
      primaryRole: MatchLineupPlayer['primaryRole'],
    ) => {
      let row = stats.get(playerId);
      if (!row) {
        const tm = teamByKey.get(teamKey);
        row = {
          playerId,
          playerName,
          teamKey,
          teamName: tm?.franchiseName ?? 'Franchise',
          primaryRole,
          matches: 0,
          runs: 0,
          ballsFaced: 0,
          strikeRate: 0,
          battingAverage: 0,
          highestScore: 0,
          fifties: 0,
          hundreds: 0,
          fours: 0,
          sixes: 0,
          wickets: 0,
          oversDisplay: '0.0',
          runsConceded: 0,
          economy: 0,
          bestBowling: '-',
          mvpPoints: 0,
          dismissals: 0,
          legalBallsBowled: 0,
          bestW: -1,
          bestR: 999,
        };
        stats.set(playerId, row);
      }
      return row;
    };

    for (const m of t.matches) {
      if (m.status !== 'completed') continue;
      const appearedInMatch = new Set<string>();
      const roleByPlayer = new Map<string, MatchLineupPlayer['primaryRole']>();
      for (const tm of [teamByKey.get(m.homeTeamKey), teamByKey.get(m.awayTeamKey)]) {
        if (!tm) continue;
        for (const p of tm.playingXI) roleByPlayer.set(p.playerId, p.primaryRole);
      }

      for (const inn of m.computedInnings) {
        for (const b of inn.battingCard) {
          if (b.balls === 0 && b.runs === 0 && !b.isOut) continue;
          const r = ensureRow(b.playerId, b.playerName, inn.battingTeamKey, b.primaryRole);
          appearedInMatch.add(b.playerId);
          r.runs += b.runs;
          r.ballsFaced += b.balls;
          r.fours += b.fours;
          r.sixes += b.sixes;
          if (b.isOut) r.dismissals += 1;
          if (b.runs > r.highestScore) r.highestScore = b.runs;
          if (b.runs >= 100) r.hundreds += 1;
          else if (b.runs >= 50) r.fifties += 1;
        }

        for (const bw of inn.bowlingCard) {
          const r = ensureRow(
            bw.playerId,
            bw.playerName,
            inn.bowlingTeamKey,
            roleByPlayer.get(bw.playerId) ?? 'Fast Bowler',
          );
          appearedInMatch.add(bw.playerId);
          r.wickets += bw.wickets;
          r.legalBallsBowled += bw.legalBalls;
          r.runsConceded += bw.runsConceded;
          if (bw.wickets > r.bestW || (bw.wickets === r.bestW && bw.runsConceded < r.bestR)) {
            r.bestW = bw.wickets;
            r.bestR = bw.runsConceded;
            r.bestBowling = `${bw.wickets}/${bw.runsConceded}`;
          }
        }
      }

      for (const pid of appearedInMatch) {
        const r = stats.get(pid);
        if (r) r.matches += 1;
      }
    }

    return Array.from(stats.values()).map((r) => {
      const strikeRate = r.ballsFaced > 0 ? Math.round((r.runs / r.ballsFaced) * 1000) / 10 : 0;
      const battingAverage =
        r.dismissals > 0 ? Math.round((r.runs / r.dismissals) * 100) / 100 : r.runs;
      const economy =
        r.legalBallsBowled > 0
          ? Math.round((r.runsConceded / (r.legalBallsBowled / 6)) * 100) / 100
          : 0;
      const mvpPoints = Math.round(
        r.runs * 1.0 + r.fours * 1.5 + r.sixes * 3 + r.wickets * 24 + r.fifties * 10 + r.hundreds * 20,
      );
      return {
        playerId: r.playerId,
        playerName: r.playerName,
        teamKey: r.teamKey,
        teamName: r.teamName,
        primaryRole: r.primaryRole,
        matches: r.matches,
        runs: r.runs,
        ballsFaced: r.ballsFaced,
        strikeRate,
        battingAverage,
        highestScore: r.highestScore,
        fifties: r.fifties,
        hundreds: r.hundreds,
        fours: r.fours,
        sixes: r.sixes,
        wickets: r.wickets,
        oversDisplay: ballsToOversDisplay(r.legalBallsBowled),
        runsConceded: r.runsConceded,
        economy,
        bestBowling: r.bestBowling,
        mvpPoints,
      };
    });
  }

  private toTournamentRecord(t: InternalTournamentRecord, requestingUserId?: string | null): TournamentRecord {
    const teamByKey = new Map(t.teams.map((tm) => [tm.teamKey, tm]));
    const standings = this.computeStandings(t);
    const playerStats = this.computePlayerStats(t);
    const venues = new Map(matchSimulationEngine.listVenues(true).map((v) => [v.id, v]));

    const humanTeam = requestingUserId
      ? t.teams.find((tm) => tm.ownerUserId === requestingUserId) ?? null
      : null;

    const matches: TournamentMatchSummary[] = t.matches.map((m) => {
      const home = teamByKey.get(m.homeTeamKey)!;
      const away = teamByKey.get(m.awayTeamKey)!;
      const venue = venues.get(m.venueId);

      const getScoreStr = (teamKey: string): string | null => {
        if (m.status !== 'completed' && m.revealedBallIndex === 0) return null;
        const proj = matchSimulationEngine.projectMatchState({
          id: m.id,
          tournamentId: t.id,
          tournamentName: t.name,
          stageCode: m.stageCode,
          stageLabel: m.stageLabel,
          matchNumber: m.matchNumber,
          cricketFormat: m.cricketFormat,
          homeTeam: home,
          awayTeam: away,
          venue: venue ?? matchSimulationEngine.listVenues(true)[0],
          pitchType: m.pitchType,
          weatherCondition: m.weatherCondition,
          status: m.status,
          presentationMode: m.presentationMode,
          deterministicSeed: m.deterministicSeed,
          tossWinnerKey: m.tossWinnerKey,
          tossWinnerName: m.tossWinnerName,
          tossDecision: m.tossDecision,
          computedInnings: m.computedInnings,
          revealedBallIndex: m.revealedBallIndex,
          isResultLocked: m.isResultLocked,
          winnerTeamKey: m.winnerTeamKey,
          winnerTeamName: m.winnerTeamName,
          isTie: m.isTie,
          isDraw: m.isDraw,
          superOverPlayed: m.superOverPlayed,
          superOverSummary: m.superOverSummary,
          resultSummary: m.resultSummary,
          playerOfMatch: m.playerOfMatch,
          userTactics: m.userTactics,
          simulationLog: m.simulationLog,
          completedAt: m.completedAt,
          updatedAt: m.updatedAt,
        });
        const inns = proj.innings.filter((i) => i.battingTeamKey === teamKey);
        if (inns.length === 0) return null;
        return inns.map((i) => `${i.totalRuns}/${i.wicketsLost} (${i.oversDisplay})`).join(' & ');
      };

      return {
        id: m.id,
        tournamentId: t.id,
        stageCode: m.stageCode,
        stageLabel: m.stageLabel,
        matchNumber: m.matchNumber,
        cricketFormat: m.cricketFormat,
        homeTeamKey: home.teamKey,
        homeTeamName: home.franchiseName,
        homeAccentHex: home.accentHex,
        awayTeamKey: away.teamKey,
        awayTeamName: away.franchiseName,
        awayAccentHex: away.accentHex,
        venueName: venue?.name ?? 'International Stadium',
        venueCity: venue?.city ?? 'Global',
        pitchType: m.pitchType,
        weatherCondition: m.weatherCondition,
        status: m.status,
        homeScoreDisplay: getScoreStr(home.teamKey),
        awayScoreDisplay: getScoreStr(away.teamKey),
        winnerTeamKey: m.status === 'completed' ? m.winnerTeamKey : null,
        resultSummary: m.status === 'completed' ? m.resultSummary : null,
        playerOfMatchName: m.status === 'completed' ? (m.playerOfMatch?.playerName ?? null) : null,
        involvesHuman:
          Boolean(humanTeam && (home.teamKey === humanTeam.teamKey || away.teamKey === humanTeam.teamKey)),
        isPlayoffMatch: m.isPlayoffMatch,
        completedAt: m.completedAt,
      };
    });

    const highestTeamTotals: TournamentRecord['leaderboards']['highestTeamTotals'] = [];
    for (const m of t.matches) {
      if (m.status !== 'completed') continue;
      for (const inn of m.computedInnings) {
        highestTeamTotals.push({
          matchId: m.id,
          teamName: inn.battingTeamName,
          scoreDisplay: `${inn.totalRuns}/${inn.wicketsLost} (${inn.oversDisplay})`,
          opponentName: inn.bowlingTeamName,
        });
      }
    }
    highestTeamTotals.sort((a, b) => {
      const ra = Number.parseInt(a.scoreDisplay.split('/')[0] || '0', 10);
      const rb = Number.parseInt(b.scoreDisplay.split('/')[0] || '0', 10);
      return rb - ra;
    });

    const nextPending = t.matches.find((m) => m.status !== 'completed') ?? null;
    const nextHuman =
      humanTeam
        ? t.matches.find(
            (m) =>
              m.status !== 'completed' &&
              (m.homeTeamKey === humanTeam.teamKey || m.awayTeamKey === humanTeam.teamKey),
          ) ?? null
        : null;

    return {
      id: t.id,
      code: t.code,
      name: t.name,
      seasonLabel: t.seasonLabel,
      leagueCode: t.leagueCode,
      leagueName: t.leagueName,
      cricketFormat: t.cricketFormat,
      tournamentFormat: t.tournamentFormat,
      status: t.status,
      pointsConfig: t.pointsConfig,
      tieBreakerOrder: t.tieBreakerOrder,
      qualificationSlots: t.qualificationSlots,
      teams: t.teams,
      standings,
      matches,
      playerStats,
      leaderboards: {
        leadingRunScorers: [...playerStats].sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate).slice(0, 8),
        leadingWicketTakers: [...playerStats].sort((a, b) => b.wickets - a.wickets || a.economy - b.economy).slice(0, 8),
        mvpLeaders: [...playerStats].sort((a, b) => b.mvpPoints - a.mvpPoints).slice(0, 8),
        highestTeamTotals: highestTeamTotals.slice(0, 5),
      },
      championTeamKey: t.championTeamKey,
      championTeamName: t.championTeamName,
      playerOfTournament: t.playerOfTournament,
      humanTeamKey: humanTeam?.teamKey ?? null,
      nextHumanMatchId: nextHuman?.id ?? null,
      nextPendingMatchId: nextPending?.id ?? null,
      competitionMode: t.competitionMode ?? 'online_casual',
      onlineLeagueSeasonId: t.onlineLeagueSeasonId ?? null,
      createdByUserId: t.createdByUserId,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    };
  }

  // ---- Progression & Idempotent Rewards ----
  private finalizeCompletedMatch(t: InternalTournamentRecord, m: InternalMatchRecord): TournamentRewardSummary | null {
    let rewardSummary: TournamentRewardSummary | null = null;
    const now = new Date().toISOString();
    m.status = 'completed';
    m.isResultLocked = true;
    m.completedAt = m.completedAt ?? now;
    m.updatedAt = now;
    t.updatedAt = now;

    // Grant match XP & Reputation idempotently to any participating human owner
    const homeTeam = t.teams.find((tm) => tm.teamKey === m.homeTeamKey);
    const awayTeam = t.teams.find((tm) => tm.teamKey === m.awayTeamKey);

    // Online Ranked ELO update ONLY when competitionMode === 'online_ranked' and both teams are real human owners
    if (
      t.competitionMode === 'online_ranked' &&
      homeTeam?.controllerType === 'human' &&
      homeTeam.ownerUserId &&
      awayTeam?.controllerType === 'human' &&
      awayTeam.ownerUserId &&
      homeTeam.ownerUserId !== awayTeam.ownerUserId
    ) {
      competitiveRankStore.recordCompetitiveMatchResult({
        outcomeId: m.id,
        competitionMode: t.competitionMode,
        results: [
          {
            userId: homeTeam.ownerUserId,
            opponentUserId: awayTeam.ownerUserId,
            outcome: m.isTie ? 'tie' : m.winnerTeamKey === homeTeam.teamKey ? 'win' : 'loss',
          },
          {
            userId: awayTeam.ownerUserId,
            opponentUserId: homeTeam.ownerUserId,
            outcome: m.isTie ? 'tie' : m.winnerTeamKey === awayTeam.teamKey ? 'win' : 'loss',
          },
        ],
      });
    }

    for (const participant of [homeTeam, awayTeam]) {
      if (!participant || participant.controllerType !== 'human' || !participant.ownerUserId) continue;
      const userId = participant.ownerUserId;
      const rewardKey = `match:${m.id}:${userId}`;
      if (!this.rewardedKeys.has(rewardKey)) {
        this.rewardedKeys.add(rewardKey);
        const won = m.winnerTeamKey === participant.teamKey;
        const xp = won ? 180 : 90;
        const rep = won ? 75 : 30;
        arenaStore.grantPlayerChallengeReward(userId, xp, rep);
        gameHubStore.pushNotification({
          userId,
          category: 'system',
          title: won ? `Match Victory: ${t.name}` : `Match Concluded: ${t.name}`,
          message: `${m.resultSummary ?? 'Match complete'}. +${xp} XP & +${rep} Reputation earned.`,
          actionRoute: `/matches/${m.id}`,
          actionLabel: 'View Scorecard',
        });
        rewardSummary = {
          xpGranted: xp,
          reputationGranted: rep,
          reason: won ? 'Match Victory Bonus' : 'Match Participation XP',
          alreadyClaimed: false,
        };
      } else {
        rewardSummary = {
          xpGranted: 0,
          reputationGranted: 0,
          reason: 'Match rewards already granted',
          alreadyClaimed: true,
        };
      }
    }

    // Check Playoff progression or Tournament completion
    const standings = this.computeStandings(t);
    const venues = matchSimulationEngine.listVenues(false);
    const nextMatchNumber = t.matches.reduce((max, x) => Math.max(max, x.matchNumber), 0) + 1;

    const leagueMatches = t.matches.filter((x) => !x.isPlayoffMatch);
    const allLeagueDone = leagueMatches.length === 0 || leagueMatches.every((x) => x.status === 'completed');
    const semiMatches = t.matches.filter((x) => x.stageCode === 'SF1' || x.stageCode === 'SF2');
    const finalMatch = t.matches.find((x) => x.stageCode === 'FINAL');

    const wantsPlayoffs =
      t.tournamentFormat === 'league_playoffs' ||
      t.tournamentFormat === 'group_stage' ||
      t.tournamentFormat === 'playoffs' ||
      t.tournamentFormat === 'semi_final_final' ||
      (t.tournamentFormat === 'custom' && t.qualificationSlots >= 2 && t.teams.length >= 4);

    if (allLeagueDone && wantsPlayoffs && semiMatches.length === 0 && !finalMatch) {
      if (t.teams.length >= 4 && t.qualificationSlots >= 4) {
        const s1 = standings[0];
        const s2 = standings[1];
        const s3 = standings[2];
        const s4 = standings[3];
        t.matches.push(
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: 'SF1',
            stageLabel: 'Semi-Final 1',
            matchNumber: nextMatchNumber,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: s1.teamKey,
            awayTeamKey: s4.teamKey,
            venue: venues[0],
          }),
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: 'SF2',
            stageLabel: 'Semi-Final 2',
            matchNumber: nextMatchNumber + 1,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: s2.teamKey,
            awayTeamKey: s3.teamKey,
            venue: venues[1 % venues.length],
          }),
        );
        t.status = 'playoffs';
      } else if (standings.length >= 2) {
        t.matches.push(
          this.createMatchRecord({
            tournamentId: t.id,
            stageCode: 'FINAL',
            stageLabel: 'Championship Final',
            matchNumber: nextMatchNumber,
            isPlayoffMatch: true,
            cricketFormat: t.cricketFormat,
            homeTeamKey: standings[0].teamKey,
            awayTeamKey: standings[1].teamKey,
            venue: venues[0],
          }),
        );
        t.status = 'playoffs';
      }
    } else if (semiMatches.length > 0 && semiMatches.every((s) => s.status === 'completed') && !finalMatch) {
      const winnerOf = (sf: InternalMatchRecord) => sf.winnerTeamKey ?? sf.homeTeamKey;
      const f1 = winnerOf(semiMatches[0]);
      const f2 = semiMatches[1] ? winnerOf(semiMatches[1]) : standings[1]?.teamKey ?? semiMatches[0].awayTeamKey;
      t.matches.push(
        this.createMatchRecord({
          tournamentId: t.id,
          stageCode: 'FINAL',
          stageLabel: 'Championship Final',
          matchNumber: nextMatchNumber,
          isPlayoffMatch: true,
          cricketFormat: t.cricketFormat,
          homeTeamKey: f1,
          awayTeamKey: f2,
          venue: venues[venues.length - 1],
        }),
      );
      t.status = 'playoffs';
    }

    // Check if tournament is completely finished
    const allDoneNow = t.matches.every((x) => x.status === 'completed');
    if (allDoneNow && t.status !== 'completed') {
      const finalRef = t.matches.find((x) => x.stageCode === 'FINAL');
      const champKey = finalRef?.winnerTeamKey ?? standings[0]?.teamKey ?? null;
      const champTeam = t.teams.find((tm) => tm.teamKey === champKey) ?? null;

      t.status = 'completed';
      t.championTeamKey = champTeam?.teamKey ?? null;
      t.championTeamName = champTeam?.franchiseName ?? null;

      const stats = this.computePlayerStats(t);
      const topMvp = [...stats].sort((a, b) => b.mvpPoints - a.mvpPoints)[0];
      t.playerOfTournament = topMvp
        ? {
            playerId: topMvp.playerId,
            playerName: topMvp.playerName,
            teamName: topMvp.teamName,
            mvpPoints: topMvp.mvpPoints,
          }
        : null;

      for (const tm of t.teams) {
        if (tm.controllerType !== 'human' || !tm.ownerUserId) continue;
        const champKeyReward = `tournament_champ:${t.id}:${tm.ownerUserId}`;
        if (!this.rewardedKeys.has(champKeyReward)) {
          this.rewardedKeys.add(champKeyReward);
          const isChamp = tm.teamKey === t.championTeamKey;
          const xp = isChamp ? 500 : 200;
          const rep = isChamp ? 220 : 80;
          arenaStore.grantPlayerChallengeReward(tm.ownerUserId, xp, rep);
          gameHubStore.pushNotification({
            userId: tm.ownerUserId,
            category: isChamp ? 'challenge_completed' : 'system',
            title: isChamp ? `CHAMPIONS: ${t.name}` : `Season Finished: ${t.name}`,
            message: isChamp
              ? `${tm.franchiseName} lifted the ${t.name} trophy! +${xp} XP & +${rep} Reputation.`
              : `${t.championTeamName} claimed the ${t.name} title. +${xp} XP & +${rep} Reputation.`,
            actionRoute: `/tournaments/${t.id}`,
            actionLabel: 'View Trophy & Awards',
          });
        }
      }

      if (t.competitionMode === 'online_ranked') {
        const humanIds = t.teams
          .filter((tm) => tm.controllerType === 'human' && tm.ownerUserId)
          .map((tm) => tm.ownerUserId!);
        const champTeamObj = t.teams.find((tm) => tm.teamKey === t.championTeamKey);
        competitiveRankStore.recordCompetitiveTournamentCompletion({
          outcomeId: t.id,
          competitionMode: t.competitionMode,
          championUserId:
            champTeamObj?.controllerType === 'human' ? champTeamObj.ownerUserId : null,
          participantUserIds: humanIds,
        });
      }
    }

    for (const listener of this.matchCompletedListeners) {
      try {
        listener({ tournament: t, match: m });
      } catch {
        // ignore medical/analytics listener failure
      }
    }

    return rewardSummary;
  }

  listCompletedMatchesForAnalytics(userId: string): Array<{
    matchId: string;
    label: string;
    format: CricketFormat;
    result: 'W' | 'L' | 'T' | 'D';
    runsScored: number;
    runsConceded: number;
    runRate: number;
  }> {
    const out: Array<{
      matchId: string;
      label: string;
      format: CricketFormat;
      result: 'W' | 'L' | 'T' | 'D';
      runsScored: number;
      runsConceded: number;
      runRate: number;
    }> = [];
    for (const t of this.tournaments.values()) {
      const humanTeam = t.teams.find((tm) => tm.ownerUserId === userId);
      if (!humanTeam) continue;
      for (const m of t.matches) {
        if (m.status !== 'completed') continue;
        if (m.homeTeamKey !== humanTeam.teamKey && m.awayTeamKey !== humanTeam.teamKey) continue;
        const oppKey = m.homeTeamKey === humanTeam.teamKey ? m.awayTeamKey : m.homeTeamKey;
        const opp = t.teams.find((tm) => tm.teamKey === oppKey);
        const myInn = m.computedInnings.filter((inn) => inn.battingTeamKey === humanTeam.teamKey);
        const oppInn = m.computedInnings.filter((inn) => inn.battingTeamKey === oppKey);
        const runsScored = myInn.reduce((a, i) => a + i.totalRuns, 0);
        const runsConceded = oppInn.reduce((a, i) => a + i.totalRuns, 0);
        const balls = Math.max(1, myInn.reduce((a, i) => a + i.legalBalls, 0));
        const runRate = Math.round(((runsScored * 6) / balls) * 100) / 100;
        const result: 'W' | 'L' | 'T' | 'D' = m.isDraw
          ? 'D'
          : m.isTie
            ? 'T'
            : m.winnerTeamKey === humanTeam.teamKey
              ? 'W'
              : 'L';
        out.push({
          matchId: m.id,
          label: `vs ${opp?.franchiseName?.split(' ')[0] || 'Rival'}`,
          format: m.cricketFormat,
          result,
          runsScored,
          runsConceded,
          runRate,
        });
      }
    }
    return out.slice(-12);
  }

  // ---- Public API Operations ----
  countActiveTournaments(): number {
    let c = 0;
    for (const t of this.tournaments.values()) {
      if (t.status === 'upcoming' || t.status === 'league_stage' || t.status === 'playoffs') {
        c += 1;
      }
    }
    return c;
  }

  private canUserAccessTournament(t: InternalTournamentRecord, userId?: string | null): boolean {
    if (!t.createdByUserId && !t.careerId) return true;
    if (!userId) return false;
    return t.createdByUserId === userId || t.teams.some((tm) => tm.ownerUserId === userId);
  }

  private canUserControlTournament(t: InternalTournamentRecord, userId: string): boolean {
    if (!t.createdByUserId && !t.careerId) return true;
    return t.createdByUserId === userId || t.teams.some((tm) => tm.ownerUserId === userId);
  }

  listTournamentsForUser(user: UserProfile): TournamentRecord[] {
    return Array.from(this.tournaments.values())
      .filter((t) => t.status !== 'archived' && this.canUserAccessTournament(t, user.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => this.toTournamentRecord(t, user.id));
  }

  getActiveTournamentSummaryForHub(user: UserProfile): {
    id: string;
    name: string;
    cricketFormat: CricketFormat;
    status: TournamentStatus;
    humanPosition: number | null;
    humanPoints: number | null;
    nextMatchId: string | null;
    nextMatchLabel: string | null;
  } | null {
    const all = this.listTournamentsForUser(user);
    const preferred =
      all.find((t) => t.humanTeamKey && t.status !== 'completed') ??
      all.find((t) => t.status !== 'completed') ??
      all[0] ??
      null;
    if (!preferred) return null;

    const myStanding = preferred.humanTeamKey
      ? preferred.standings.find((s) => s.teamKey === preferred.humanTeamKey) ?? null
      : null;
    const nextMatchId = preferred.nextHumanMatchId ?? preferred.nextPendingMatchId;
    const nextMatch = nextMatchId
      ? preferred.matches.find((m) => m.id === nextMatchId) ?? null
      : null;

    return {
      id: preferred.id,
      name: preferred.name,
      cricketFormat: preferred.cricketFormat,
      status: preferred.status,
      humanPosition: myStanding?.position ?? null,
      humanPoints: myStanding?.points ?? null,
      nextMatchId,
      nextMatchLabel: nextMatch
        ? `${nextMatch.homeTeamName} vs ${nextMatch.awayTeamName} (${nextMatch.stageLabel})`
        : null,
    };
  }

  getActiveTournamentsListForHub(user: UserProfile) {
    const all = this.listTournamentsForUser(user);
    return all.slice(0, 6).map((t) => {
      const completed = t.matches.filter((m) => m.status === 'completed').length;
      const total = Math.max(1, t.matches.length);
      const progressPct = Math.round((completed / total) * 100);
      const myStanding = t.humanTeamKey
        ? t.standings.find((s) => s.teamKey === t.humanTeamKey) ?? null
        : null;
      const nextMatchId = t.nextHumanMatchId ?? t.nextPendingMatchId;
      const nextMatch = nextMatchId
        ? t.matches.find((m) => m.id === nextMatchId) ?? null
        : null;
      const stageLabel =
        t.status === 'completed'
          ? t.championTeamName
            ? `Champion: ${t.championTeamName}`
            : 'Completed'
          : t.status === 'playoffs'
          ? 'Playoffs Stage'
          : t.status === 'league_stage'
          ? 'League Stage'
          : 'Open Enrollment';
      return {
        id: t.id,
        name: t.name,
        leagueName: t.leagueName,
        cricketFormat: t.cricketFormat,
        status: t.status,
        stageLabel,
        progressPct,
        humanPosition: myStanding?.position ?? null,
        nextMatchId,
        nextMatchLabel: nextMatch
          ? `${nextMatch.homeTeamName} vs ${nextMatch.awayTeamName}`
          : null,
      };
    });
  }

  getTournament(id: string, userId?: string | null): TournamentRecord | null {
    const t = this.tournaments.get(id);
    if (!t) return null;
    if (userId && !this.canUserAccessTournament(t, userId)) {
      throw new Error('TOURNAMENT_FORBIDDEN');
    }
    return this.toTournamentRecord(t, userId);
  }

  enrollUserInTournament(tournamentId: string, user: UserProfile): TournamentRecord {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error('TOURNAMENT_NOT_FOUND');
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error('TOURNAMENT_FORBIDDEN');
    }

    const existing = t.teams.find((tm) => tm.ownerUserId === user.id);
    if (existing) {
      return this.toTournamentRecord(t, user.id);
    }

    const { team: humanTeam } = this.buildHumanTeamEntry(user, t.teams[0]?.groupName ?? 'League');
    // Replace the last AI slot if no match has been played yet, or replace an AI slot with 0 played matches cleanly
    const anyPlayed = t.matches.some((m) => m.status !== 'scheduled');
    if (anyPlayed) {
      throw new Error('TOURNAMENT_ALREADY_STARTED');
    }

    const aiIdx = t.teams.findIndex((tm) => tm.controllerType === 'ai');
    if (aiIdx >= 0) {
      const replacedKey = t.teams[aiIdx].teamKey;
      humanTeam.groupName = t.teams[aiIdx].groupName;
      t.teams[aiIdx] = humanTeam;
      for (const m of t.matches) {
        if (m.homeTeamKey === replacedKey) m.homeTeamKey = humanTeam.teamKey;
        if (m.awayTeamKey === replacedKey) m.awayTeamKey = humanTeam.teamKey;
      }
    } else {
      t.teams.push(humanTeam);
      t.matches = this.generateInitialFixtures(t);
    }

    t.updatedAt = new Date().toISOString();
    return this.toTournamentRecord(t, user.id);
  }

  createTournamentByUser(
    user: UserProfile,
    input: {
      name: string;
      leagueCode?: string;
      cricketFormat: CricketFormat;
      tournamentFormat: TournamentFormat;
      teamCount?: number;
      qualificationSlots?: number;
      winPoints?: number;
      tiePoints?: number;
      tieBreakerOrder?: TournamentTieBreaker[];
      competitionMode?: CompetitionMode;
      onlineLeagueSeasonId?: string | null;
    },
  ): TournamentRecord {
    const now = new Date().toISOString();
    const reqCode = (input.leagueCode || 'BBL').toUpperCase();
    const officialMatch = OFFICIAL_LEAGUES_CATALOG.find((l) => l.code === reqCode);
    const previewMatch = GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === reqCode);
    const leagueCode = officialMatch?.code ?? previewMatch?.code ?? 'BBL';
    const leagueName = officialMatch?.name ?? previewMatch?.name ?? 'Big Bash League';

    const teamCount = Math.max(2, Math.min(20, Math.round(input.teamCount ?? 4)));
    const { team: humanTeam, usedPlayerIds } = this.buildHumanTeamEntry(user, 'Group A');
    const excluded = new Set([humanTeam.franchiseName.toLowerCase()]);
    const aiTeams = this.buildAiTeamEntries(
      teamCount - 1,
      excluded,
      usedPlayerIds,
      input.tournamentFormat === 'group_stage',
    );
    const teams = [humanTeam, ...aiTeams];
    const id = `tour-${crypto.randomUUID().slice(0, 8)}`;

    const t: InternalTournamentRecord = {
      id,
      code: `${leagueCode}-${input.cricketFormat}-${Date.now().toString().slice(-4)}`,
      name: input.name.trim() || `${leagueName} ${input.cricketFormat}`,
      seasonLabel: 'Season I',
      leagueCode,
      leagueName,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: 'upcoming',
      pointsConfig: {
        win: Math.max(1, Math.round(input.winPoints ?? 2)),
        tie: Math.max(0, Math.round(input.tiePoints ?? 1)),
        nr: Math.max(0, Math.round(input.tiePoints ?? 1)),
        loss: 0,
      },
      tieBreakerOrder:
        input.tieBreakerOrder && input.tieBreakerOrder.length > 0
          ? input.tieBreakerOrder
          : ['nrr', 'wins', 'head_to_head'],
      qualificationSlots: Math.max(
        2,
        Math.min(teamCount, Math.round(input.qualificationSlots ?? (teamCount >= 4 ? 4 : 2))),
      ),
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: user.id,
      competitionMode: input.competitionMode ?? 'online_casual',
      onlineLeagueSeasonId: input.onlineLeagueSeasonId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, user.id);
  }

  createCareerTournament(
    user: UserProfile,
    input: {
      careerId: string;
      seasonNumber: number;
      name: string;
      leagueCode: string;
      leagueName: string;
      cricketFormat: CricketFormat;
      tournamentFormat: TournamentFormat;
      humanTeam: {
        franchiseName: string;
        city: string;
        accentHex: string;
        battingApproach: BattingApproach;
        bowlingApproach: BowlingApproach;
        squadPlayers: PublicPlayerProfile[];
        playingXIIds: string[];
        captainId: string | null;
      };
      aiTeams: Array<{
        franchiseKey: string;
        franchiseName: string;
        city: string;
        accentHex: string;
        aiPersonaId: string;
        squadPlayers: PublicPlayerProfile[];
      }>;
    },
  ): TournamentRecord {
    const now = new Date().toISOString();
    const pool = this.getPublishedPool();

    // Build Human Career XI using Career Squad + evolved ratings (fill up to 11 from free pool if short)
    const squadById = new Map(input.humanTeam.squadPlayers.map((p) => [p.id, p]));
    const pickedHuman: PublicPlayerProfile[] = [];
    const pickedIds = new Set<string>();

    for (const pid of input.humanTeam.playingXIIds) {
      const p = squadById.get(pid);
      if (p && !pickedIds.has(p.id) && pickedHuman.length < 11) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }
    for (const p of input.humanTeam.squadPlayers) {
      if (pickedHuman.length >= 11) break;
      if (!pickedIds.has(p.id)) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }
    const realHumanCount = pickedHuman.length;
    for (const p of pool) {
      if (pickedHuman.length >= 11) break;
      if (!pickedIds.has(p.id)) {
        pickedHuman.push(p);
        pickedIds.add(p.id);
      }
    }

    let humanLineup = pickedHuman.map((p, idx) =>
      toMatchLineupPlayer(p, idx + 1, {
        isCaptain: input.humanTeam.captainId ? p.id === input.humanTeam.captainId : idx === 0,
      }),
    );
    humanLineup = orderXiIntelligently(humanLineup);
    if (humanLineup.length > 0 && !humanLineup.some((l) => l.isCaptain)) {
      humanLineup[0].isCaptain = true;
    }
    const humanRatings = summarizeTeamRatings(humanLineup);

    const humanEntry: TournamentTeamEntry = {
      teamKey: `career-human-${input.careerId.slice(0, 8)}`,
      franchiseName: input.humanTeam.franchiseName,
      city: input.humanTeam.city,
      accentHex: input.humanTeam.accentHex,
      controllerType: 'human',
      ownerUserId: user.id,
      aiPersonaId: null,
      groupName: input.tournamentFormat === 'group_stage' ? 'Group A' : 'League',
      chemistryScore: 80,
      chemistryModifier: 1.2,
      battingApproach: input.humanTeam.battingApproach,
      bowlingApproach: input.humanTeam.bowlingApproach,
      overallRating: humanRatings.overallRating,
      battingStrength: humanRatings.battingStrength,
      bowlingStrength: humanRatings.bowlingStrength,
      playingXI: humanLineup,
      usingLoanFillersCount: Math.max(0, 11 - realHumanCount),
    };

    const usedAcrossTeams = new Set(pickedIds);
    const aiEntries: TournamentTeamEntry[] = input.aiTeams.map((ai, i) => {
      const pickedAi: PublicPlayerProfile[] = [];
      const localUsed = new Set<string>();
      for (const p of ai.squadPlayers) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
          usedAcrossTeams.add(p.id);
        }
      }
      for (const p of pool) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id) && !usedAcrossTeams.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
          usedAcrossTeams.add(p.id);
        }
      }
      for (const p of pool) {
        if (pickedAi.length >= 11) break;
        if (!localUsed.has(p.id)) {
          pickedAi.push(p);
          localUsed.add(p.id);
        }
      }
      let aiLineup = pickedAi.map((p, idx) =>
        toMatchLineupPlayer(p, idx + 1, { isCaptain: idx === 0 }),
      );
      aiLineup = orderXiIntelligently(aiLineup);
      if (aiLineup.length > 0 && !aiLineup.some((l) => l.isCaptain)) {
        aiLineup[0].isCaptain = true;
      }
      const aiRatings = summarizeTeamRatings(aiLineup);
      return {
        teamKey: `career-ai-${ai.franchiseKey}`,
        franchiseName: ai.franchiseName,
        city: ai.city,
        accentHex: ai.accentHex,
        controllerType: 'ai',
        ownerUserId: null,
        aiPersonaId: ai.aiPersonaId,
        groupName: input.tournamentFormat === 'group_stage' ? (i % 2 === 0 ? 'Group B' : 'Group A') : 'League',
        chemistryScore: 76 + ((i * 3) % 12),
        chemistryModifier: 0.9,
        battingApproach: i % 2 === 0 ? 'Balanced' : 'Aggressive',
        bowlingApproach: i % 3 === 0 ? 'Pace-focused' : 'Balanced',
        overallRating: aiRatings.overallRating,
        battingStrength: aiRatings.battingStrength,
        bowlingStrength: aiRatings.bowlingStrength,
        playingXI: aiLineup,
        usingLoanFillersCount: Math.max(0, 11 - ai.squadPlayers.length),
      };
    });

    const teams = [humanEntry, ...aiEntries];
    const id = `tour-car-${crypto.randomUUID().slice(0, 8)}`;

    const t: InternalTournamentRecord = {
      id,
      code: `${input.leagueCode}-S${input.seasonNumber}`,
      name: input.name,
      seasonLabel: `Season ${input.seasonNumber}`,
      leagueCode: input.leagueCode,
      leagueName: input.leagueName,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: 'upcoming',
      pointsConfig: { win: 2, tie: 1, nr: 1, loss: 0 },
      tieBreakerOrder: ['nrr', 'wins', 'head_to_head'],
      qualificationSlots: teams.length >= 4 ? 4 : 2,
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: user.id,
      competitionMode: 'online_casual',
      onlineLeagueSeasonId: null,
      createdAt: now,
      updatedAt: now,
      isCareerLocked: true,
      careerId: input.careerId,
    };

    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, user.id);
  }

  simulateCareerTournamentStage(
    tournamentId: string,
    user: UserProfile,
    scope: 'next_match' | 'league_stage' | 'playoffs',
  ): TournamentRecord {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error('TOURNAMENT_NOT_FOUND');

    if (scope === 'next_match') {
      const next = t.matches.find((m) => m.status !== 'completed');
      if (next) {
        this.runMatchAction(next.id, user, { action: 'instant', mode: 'instant' });
      }
      return this.toTournamentRecord(t, user.id);
    }

    if (scope === 'league_stage') {
      const pendingLeague = t.matches.filter((m) => !m.isPlayoffMatch && m.status !== 'completed');
      for (const m of pendingLeague) {
        this.runMatchAction(m.id, user, { action: 'instant', mode: 'instant' });
      }
      return this.toTournamentRecord(t, user.id);
    }

    // playoffs: simulate all remaining matches including newly generated semis/final
    let guard = 0;
    while (guard < 40) {
      guard += 1;
      const next = t.matches.find((m) => m.status !== 'completed');
      if (!next) break;
      this.runMatchAction(next.id, user, { action: 'instant', mode: 'instant' });
    }
    return this.toTournamentRecord(t, user.id);
  }

  // ---- Match Center & Simulation Actions ----
  private findMatch(matchId: string): { tournament: InternalTournamentRecord; match: InternalMatchRecord } | null {
    const tid = this.matchesIndex.get(matchId);
    if (!tid) return null;
    const t = this.tournaments.get(tid);
    if (!t) return null;
    const m = t.matches.find((x) => x.id === matchId);
    if (!m) return null;
    return { tournament: t, match: m };
  }

  private refreshHumanTeamBeforeMatchStart(t: InternalTournamentRecord, m: InternalMatchRecord, user: UserProfile) {
    if (t.isCareerLocked) return;
    if (m.status !== 'scheduled' || m.computedInnings.length > 0) return;
    for (let i = 0; i < t.teams.length; i += 1) {
      if (t.teams[i].ownerUserId === user.id) {
        const refreshed = this.buildHumanTeamEntry(user, t.teams[i].groupName).team;
        refreshed.teamKey = t.teams[i].teamKey;
        t.teams[i] = refreshed;
      }
    }
  }

  getMatchCenterState(matchId: string, user?: UserProfile | null): MatchCenterState | null {
    const found = this.findMatch(matchId);
    if (!found) return null;
    const { tournament: t, match: m } = found;
    if (user && !this.canUserAccessTournament(t, user.id)) {
      throw new Error('MATCH_FORBIDDEN');
    }
    const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey)!;
    const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey)!;
    const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];

    return matchSimulationEngine.projectMatchState({
      id: m.id,
      tournamentId: t.id,
      tournamentName: t.name,
      stageCode: m.stageCode,
      stageLabel: m.stageLabel,
      matchNumber: m.matchNumber,
      cricketFormat: m.cricketFormat,
      homeTeam: home,
      awayTeam: away,
      venue,
      pitchType: m.pitchType,
      weatherCondition: m.weatherCondition,
      status: m.status,
      presentationMode: m.presentationMode,
      deterministicSeed: m.deterministicSeed,
      tossWinnerKey: m.tossWinnerKey,
      tossWinnerName: m.tossWinnerName,
      tossDecision: m.tossDecision,
      computedInnings: m.computedInnings,
      revealedBallIndex: m.revealedBallIndex,
      isResultLocked: m.isResultLocked,
      winnerTeamKey: m.winnerTeamKey,
      winnerTeamName: m.winnerTeamName,
      isTie: m.isTie,
      isDraw: m.isDraw,
      superOverPlayed: m.superOverPlayed,
      superOverSummary: m.superOverSummary,
      resultSummary: m.resultSummary,
      playerOfMatch: m.playerOfMatch,
      userTactics: m.userTactics,
      simulationLog: m.simulationLog,
      completedAt: m.completedAt,
      updatedAt: m.updatedAt,
    });
  }

  private ensureMatchComputed(t: InternalTournamentRecord, m: InternalMatchRecord, user?: UserProfile | null) {
    if (m.computedInnings.length > 0) return;
    if (user) this.refreshHumanTeamBeforeMatchStart(t, m, user);

    const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey)!;
    const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey)!;
    const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];
    const humanKey = user ? t.teams.find((tm) => tm.ownerUserId === user.id)?.teamKey ?? null : null;

    const sim = matchSimulationEngine.simulateFullMatch({
      seed: m.deterministicSeed,
      cricketFormat: m.cricketFormat,
      homeTeam: home,
      awayTeam: away,
      venue,
      pitchType: m.pitchType,
      weatherCondition: m.weatherCondition,
      userTeamKey: humanKey,
      userTactics: m.userTactics,
    });

    m.tossWinnerKey = sim.tossWinnerKey;
    m.tossWinnerName = sim.tossWinnerName;
    m.tossDecision = sim.tossDecision;
    m.computedInnings = sim.innings;
    m.winnerTeamKey = sim.winnerTeamKey;
    m.winnerTeamName = sim.winnerTeamName;
    m.isTie = sim.isTie;
    m.isDraw = sim.isDraw;
    m.superOverPlayed = sim.superOverPlayed;
    m.superOverSummary = sim.superOverSummary;
    m.resultSummary = sim.resultSummary;
    m.playerOfMatch = sim.playerOfMatch;
    m.simulationLog = sim.simulationLog;
    m.status = 'in_progress';
  }

  runMatchAction(
    matchId: string,
    user: UserProfile,
    payload: {
      action: 'instant' | 'step_ball' | 'step_over' | 'step_innings' | 'set_mode' | 'set_tactics' | 'skip_to_end';
      mode?: MatchPresentationMode;
      tactics?: MatchTacticalOverride;
    },
  ): {
    match: MatchCenterState;
    tournament: TournamentRecord;
    rewardSummary: TournamentRewardSummary | null;
  } {
    const found = this.findMatch(matchId);
    if (!found) throw new Error('MATCH_NOT_FOUND');
    const { tournament: t, match: m } = found;
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error('MATCH_FORBIDDEN');
    }
    const now = new Date().toISOString();

    if (payload.mode && ['instant', 'over_by_over', 'ball_by_ball'].includes(payload.mode)) {
      m.presentationMode = payload.mode;
    }

    if (m.status === 'completed' || m.isResultLocked) {
      if (payload.action === 'set_mode') {
        m.updatedAt = now;
        return {
          match: this.getMatchCenterState(matchId, user)!,
          tournament: this.toTournamentRecord(t, user.id),
          rewardSummary: null,
        };
      }
      if (payload.action === 'set_tactics') {
        throw new Error('MATCH_ALREADY_LOCKED');
      }
      return {
        match: this.getMatchCenterState(matchId, user)!,
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null,
      };
    }

    if (payload.action === 'set_mode') {
      m.updatedAt = now;
      return {
        match: this.getMatchCenterState(matchId, user)!,
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null,
      };
    }

    if (payload.action === 'set_tactics' && payload.tactics) {
      const currentState = this.getMatchCenterState(matchId, user)!;
      if (!currentState.canAdjustTacticsNow) {
        throw new Error('TACTICS_ONLY_BETWEEN_OVERS');
      }
      m.userTactics = {
        battingApproach: payload.tactics.battingApproach,
        bowlingApproach: payload.tactics.bowlingApproach,
        preferredNextBowlerId: payload.tactics.preferredNextBowlerId ?? null,
      };

      if (m.computedInnings.length > 0) {
        const home = t.teams.find((tm) => tm.teamKey === m.homeTeamKey)!;
        const away = t.teams.find((tm) => tm.teamKey === m.awayTeamKey)!;
        const venue = matchSimulationEngine.getVenueById(m.venueId) ?? matchSimulationEngine.listVenues(true)[0];
        const humanKey = t.teams.find((tm) => tm.ownerUserId === user.id)?.teamKey ?? null;

        const sim = matchSimulationEngine.simulateFullMatch({
          seed: m.deterministicSeed,
          cricketFormat: m.cricketFormat,
          homeTeam: home,
          awayTeam: away,
          venue,
          pitchType: m.pitchType,
          weatherCondition: m.weatherCondition,
          existingInnings: m.computedInnings,
          tossWinnerKey: m.tossWinnerKey ?? undefined,
          tossDecision: m.tossDecision ?? undefined,
          userTeamKey: humanKey,
          userTactics: m.userTactics,
          resumeFromSnapshot: {
            inningsNumber: currentState.currentInningsNumber,
            revealedBallIndexInMatch: m.revealedBallIndex,
          },
        });
        m.computedInnings = sim.innings;
        m.winnerTeamKey = sim.winnerTeamKey;
        m.winnerTeamName = sim.winnerTeamName;
        m.isTie = sim.isTie;
        m.isDraw = sim.isDraw;
        m.superOverPlayed = sim.superOverPlayed;
        m.superOverSummary = sim.superOverSummary;
        m.resultSummary = sim.resultSummary;
        m.playerOfMatch = sim.playerOfMatch;
        m.simulationLog = sim.simulationLog;
      }

      m.updatedAt = now;
      return {
        match: this.getMatchCenterState(matchId, user)!,
        tournament: this.toTournamentRecord(t, user.id),
        rewardSummary: null,
      };
    }

    // Initialize deterministic simulation if not yet computed
    this.ensureMatchComputed(t, m, user);

    const allDeliveries = m.computedInnings.flatMap((inn) => inn.deliveries);
    const totalDeliveries = allDeliveries.length;

    if (payload.action === 'instant' || payload.action === 'skip_to_end') {
      if (payload.action === 'instant') m.presentationMode = 'instant';
      m.revealedBallIndex = totalDeliveries;
    } else if (payload.action === 'step_ball') {
      m.presentationMode = 'ball_by_ball';
      m.revealedBallIndex = Math.min(totalDeliveries, m.revealedBallIndex + 1);
    } else if (payload.action === 'step_over') {
      m.presentationMode = 'over_by_over';
      if (m.revealedBallIndex < totalDeliveries) {
        const curDelivery = allDeliveries[m.revealedBallIndex];
        const targetInn = curDelivery.inningsNumber;
        const targetOver = curDelivery.overNumber;
        let nextIdx = m.revealedBallIndex + 1;
        while (
          nextIdx < totalDeliveries &&
          allDeliveries[nextIdx].inningsNumber === targetInn &&
          allDeliveries[nextIdx].overNumber === targetOver
        ) {
          nextIdx += 1;
        }
        m.revealedBallIndex = nextIdx;
      }
    } else if (payload.action === 'step_innings') {
      if (m.revealedBallIndex < totalDeliveries) {
        const targetInn = allDeliveries[m.revealedBallIndex].inningsNumber;
        let nextIdx = m.revealedBallIndex + 1;
        while (nextIdx < totalDeliveries && allDeliveries[nextIdx].inningsNumber === targetInn) {
          nextIdx += 1;
        }
        m.revealedBallIndex = nextIdx;
      }
    }

    m.updatedAt = now;

    let rewardSummary: TournamentRewardSummary | null = null;
    if (m.revealedBallIndex >= totalDeliveries) {
      rewardSummary = this.finalizeCompletedMatch(t, m);
      this.emitTournamentUpdated(t);
    }

    return {
      match: this.getMatchCenterState(matchId, user)!,
      tournament: this.toTournamentRecord(t, user.id),
      rewardSummary,
    };
  }

  simulateNextPendingMatch(tournamentId: string, user: UserProfile): {
    match: MatchCenterState;
    tournament: TournamentRecord;
    rewardSummary: TournamentRewardSummary | null;
  } {
    const t = this.tournaments.get(tournamentId);
    if (!t) throw new Error('TOURNAMENT_NOT_FOUND');
    if (!this.canUserControlTournament(t, user.id)) {
      throw new Error('TOURNAMENT_FORBIDDEN');
    }

    const nextMatch =
      t.matches.find((m) => m.status !== 'completed') ?? null;
    if (!nextMatch) throw new Error('NO_PENDING_MATCHES');

    return this.runMatchAction(nextMatch.id, user, { action: 'instant', mode: 'instant' });
  }

  // ---- Admin Tournament Governance ----
  listTournamentsForAdmin(): TournamentRecord[] {
    return Array.from(this.tournaments.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((t) => this.toTournamentRecord(t, null));
  }

  createTournamentByAdmin(input: {
    name: string;
    seasonLabel?: string;
    leagueCode?: string;
    cricketFormat: CricketFormat;
    tournamentFormat: TournamentFormat;
    teamCount?: number;
    qualificationSlots?: number;
    winPoints?: number;
    tiePoints?: number;
    tieBreakerOrder?: TournamentTieBreaker[];
  }): TournamentRecord {
    const now = new Date().toISOString();
    const league =
      GLOBAL_LEAGUES_PREVIEW.find((l) => l.code === (input.leagueCode || 'AUS')) ??
      GLOBAL_LEAGUES_PREVIEW[2];
    const teamCount = Math.max(2, Math.min(20, Math.round(input.teamCount ?? 4)));
    const usedIds = new Set<string>();
    const teams = this.buildAiTeamEntries(
      teamCount,
      new Set(),
      usedIds,
      input.tournamentFormat === 'group_stage',
    );
    const id = `tour-${crypto.randomUUID().slice(0, 8)}`;

    const t: InternalTournamentRecord = {
      id,
      code: `${league.code}-${input.cricketFormat}-${Date.now().toString().slice(-4)}`,
      name: input.name.trim(),
      seasonLabel: input.seasonLabel?.trim() || 'Season I',
      leagueCode: league.code,
      leagueName: league.name,
      cricketFormat: input.cricketFormat,
      tournamentFormat: input.tournamentFormat,
      status: 'upcoming',
      pointsConfig: {
        win: Math.max(1, Math.round(input.winPoints ?? 2)),
        tie: Math.max(0, Math.round(input.tiePoints ?? 1)),
        nr: Math.max(0, Math.round(input.tiePoints ?? 1)),
        loss: 0,
      },
      tieBreakerOrder:
        input.tieBreakerOrder && input.tieBreakerOrder.length > 0
          ? input.tieBreakerOrder
          : ['nrr', 'wins', 'head_to_head'],
      qualificationSlots: Math.max(
        2,
        Math.min(teamCount, Math.round(input.qualificationSlots ?? (teamCount >= 4 ? 4 : 2))),
      ),
      teams,
      matches: [],
      championTeamKey: null,
      championTeamName: null,
      playerOfTournament: null,
      createdByUserId: null,
      competitionMode: 'online_casual',
      onlineLeagueSeasonId: null,
      createdAt: now,
      updatedAt: now,
    };
    t.matches = this.generateInitialFixtures(t);
    this.tournaments.set(id, t);
    return this.toTournamentRecord(t, null);
  }

  updateTournamentByAdmin(
    id: string,
    patch: {
      name?: string;
      seasonLabel?: string;
      qualificationSlots?: number;
      pointsConfig?: Partial<InternalTournamentRecord['pointsConfig']>;
      tieBreakerOrder?: TournamentTieBreaker[];
    },
  ): TournamentRecord | null {
    const t = this.tournaments.get(id);
    if (!t) return null;
    if (typeof patch.name === 'string' && patch.name.trim().length >= 3) t.name = patch.name.trim();
    if (typeof patch.seasonLabel === 'string' && patch.seasonLabel.trim()) {
      t.seasonLabel = patch.seasonLabel.trim();
    }
    if (typeof patch.qualificationSlots === 'number') {
      t.qualificationSlots = Math.max(1, Math.min(t.teams.length, Math.round(patch.qualificationSlots)));
    }
    if (patch.pointsConfig) {
      t.pointsConfig = { ...t.pointsConfig, ...patch.pointsConfig };
    }
    if (Array.isArray(patch.tieBreakerOrder) && patch.tieBreakerOrder.length > 0) {
      t.tieBreakerOrder = patch.tieBreakerOrder;
    }
    t.updatedAt = new Date().toISOString();
    return this.toTournamentRecord(t, null);
  }

  regenerateFixturesByAdmin(id: string): TournamentRecord {
    const t = this.tournaments.get(id);
    if (!t) throw new Error('TOURNAMENT_NOT_FOUND');
    const anyCompletedOrLive = t.matches.some((m) => m.status !== 'scheduled');
    if (anyCompletedOrLive) {
      throw new Error('CANNOT_REGENERATE_AFTER_PLAY');
    }
    for (const old of t.matches) this.matchesIndex.delete(old.id);
    t.matches = this.generateInitialFixtures(t);
    t.updatedAt = new Date().toISOString();
    return this.toTournamentRecord(t, null);
  }

  archiveTournamentByAdmin(id: string): TournamentRecord | null {
    const t = this.tournaments.get(id);
    if (!t) return null;
    t.status = 'archived';
    t.updatedAt = new Date().toISOString();
    return this.toTournamentRecord(t, null);
  }

  getAdminMatchAuditDetail(matchId: string): MatchCenterState | null {
    return this.getMatchCenterState(matchId, null);
  }

  assertMatchNotLockedForAdminEdit(matchId: string): void {
    const found = this.findMatch(matchId);
    if (!found) throw new Error('MATCH_NOT_FOUND');
    if (found.match.isResultLocked || found.match.status === 'completed') {
      throw new Error('MATCH_RESULT_LOCKED');
    }
  }
}

export const tournamentStore = new TournamentStore();

registerActiveTournamentProvider((user) => tournamentStore.getActiveTournamentSummaryForHub(user));
registerTournamentListProvider((user) => tournamentStore.getActiveTournamentsListForHub(user));
registerActiveTournamentCountProvider(() => tournamentStore.countActiveTournaments());
