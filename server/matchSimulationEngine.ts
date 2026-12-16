import crypto from 'node:crypto';
import type {
  BattingApproach,
  BowlingApproach,
  CommentaryTemplateConfig,
  CricketFormat,
  FormatSimulationRule,
  MatchBatterInnings,
  MatchBowlerFigures,
  MatchCenterState,
  MatchDeliveryEvent,
  MatchFallOfWicket,
  MatchInningsState,
  MatchLineupPlayer,
  MatchOverSummary,
  MatchPartnership,
  MatchPresentationMode,
  MatchTacticalOverride,
  PitchType,
  SimulationGlobalConfig,
  TournamentTeamEntry,
  VenueProfile,
  WeatherCondition,
} from '../src/types/domain.ts';

// ----------------------------------------------------------------------------
// DETERMINISTIC SEEDED PRNG (Mulberry32)
// ----------------------------------------------------------------------------
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1337;
}

export function ballsToOversDisplay(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${overs}.${balls}`;
}

export function ballsToFloatOvers(legalBalls: number): number {
  const safe = Math.max(0, Math.floor(legalBalls));
  return Math.floor(safe / 6) + (safe % 6) / 6;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pickTemplate(templates: string[], rng: () => number, vars: Record<string, string>): string {
  const raw = templates[Math.floor(rng() * templates.length)] ?? '{bowler} to {batter}.';
  return raw
    .replace(/\{bowler\}/g, vars.bowler ?? 'Bowler')
    .replace(/\{batter\}/g, vars.batter ?? 'Batter')
    .replace(/\{fielder\}/g, vars.fielder ?? 'fielder')
    .replace(/\{dismissal\}/g, vars.dismissal ?? 'out');
}

function isSpinBowler(p: MatchLineupPlayer): boolean {
  const st = p.bowlingStyle.toLowerCase();
  return (
    p.primaryRole === 'Spin Bowler' ||
    st.includes('spin') ||
    st.includes('orthodox') ||
    st.includes('leg') ||
    st.includes('chinaman')
  );
}

// ----------------------------------------------------------------------------
// VENUES & GLOBAL SIMULATION CONFIGURATION STORE
// ----------------------------------------------------------------------------
class MatchSimulationEngine {
  private venues = new Map<string, VenueProfile>();
  private config: SimulationGlobalConfig;

  constructor() {
    const now = new Date().toISOString();
    const defaultVenues: VenueProfile[] = [
      {
        id: 'ven-syd',
        code: 'SYD',
        name: 'Sydney Harbour Oval',
        city: 'Sydney',
        country: 'Australia',
        pitchType: 'Balanced Deck',
        defaultWeather: 'Clear Skies',
        paceAssist: 1.04,
        spinAssist: 0.98,
        battingEase: 1.04,
        boundaryFactor: 1.02,
        dewLikelihood: 0.25,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'ven-mum',
        code: 'MUM',
        name: 'Mumbai Marine Stadium',
        city: 'Mumbai',
        country: 'India',
        pitchType: 'Batting Paradise',
        defaultWeather: 'Humid Evening',
        paceAssist: 0.96,
        spinAssist: 0.97,
        battingEase: 1.12,
        boundaryFactor: 1.12,
        dewLikelihood: 0.65,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'ven-cpt',
        code: 'CPT',
        name: 'Cape Tablelands Ground',
        city: 'Cape Town',
        country: 'South Africa',
        pitchType: 'Green Seam',
        defaultWeather: 'Overcast & Swing',
        paceAssist: 1.14,
        spinAssist: 0.9,
        battingEase: 0.93,
        boundaryFactor: 0.98,
        dewLikelihood: 0.2,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'ven-che',
        code: 'CHE',
        name: 'Marina Chepauk Bowl',
        city: 'Chennai',
        country: 'India',
        pitchType: 'Turning Track',
        defaultWeather: 'Dry Heat',
        paceAssist: 0.92,
        spinAssist: 1.16,
        battingEase: 0.94,
        boundaryFactor: 0.94,
        dewLikelihood: 0.3,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'ven-lon',
        code: 'LON',
        name: 'Albion Pavilion Grounds',
        city: 'London',
        country: 'England',
        pitchType: 'Green Seam',
        defaultWeather: 'Overcast & Swing',
        paceAssist: 1.12,
        spinAssist: 0.95,
        battingEase: 0.96,
        boundaryFactor: 0.96,
        dewLikelihood: 0.15,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'ven-brb',
        code: 'BRB',
        name: 'Bridgetown Tradewind Park',
        city: 'Bridgetown',
        country: 'West Indies',
        pitchType: 'Balanced Deck',
        defaultWeather: 'Clear Skies',
        paceAssist: 1.02,
        spinAssist: 1.04,
        battingEase: 1.02,
        boundaryFactor: 1.05,
        dewLikelihood: 0.35,
        isActive: true,
        updatedAt: now,
      },
    ];

    for (const v of defaultVenues) {
      this.venues.set(v.id, v);
    }

    this.config = {
      runRateScale: 1.0,
      wicketFrequencyScale: 1.0,
      pacePitchBias: 1.0,
      spinPitchBias: 1.0,
      weatherSwingFactor: 1.0,
      dewChaseFactor: 1.0,
      chemistryImpactWeight: 1.0,
      formatRules: {
        T20: {
          format: 'T20',
          label: 'Twenty20 (20 Overs)',
          maxOversPerInnings: 20,
          maxMatchOvers: 40,
          maxInnings: 2,
          maxOversPerBowler: 4,
          powerplayOvers: 6,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null,
        },
        T10: {
          format: 'T10',
          label: 'Ten10 Sprint (10 Overs)',
          maxOversPerInnings: 10,
          maxMatchOvers: 20,
          maxInnings: 2,
          maxOversPerBowler: 2,
          powerplayOvers: 3,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null,
        },
        ODI: {
          format: 'ODI',
          label: 'One-Day International (50 Overs)',
          maxOversPerInnings: 50,
          maxMatchOvers: 100,
          maxInnings: 2,
          maxOversPerBowler: 10,
          powerplayOvers: 10,
          allowSuperOverTieBreak: true,
          allowDraw: false,
          followOnMinimumLead: null,
        },
        Test: {
          format: 'Test',
          label: 'First-Class / Test (4 Innings)',
          maxOversPerInnings: null,
          maxMatchOvers: 450,
          maxInnings: 4,
          maxOversPerBowler: null,
          powerplayOvers: 0,
          allowSuperOverTieBreak: false,
          allowDraw: true,
          followOnMinimumLead: 200,
        },
      },
      commentaryTemplates: {
        dot: [
          '{bowler} hits a tight length; {batter} defends solidly to cover.',
          'Sharp delivery from {bowler}, beaten outside off by {batter}.',
          '{batter} punches crisply straight to mid-off, no run.',
        ],
        single: [
          '{batter} nudges {bowler} into the leg-side pocket for a quick single.',
          'Driven firmly through mid-on by {batter}, rotating the strike.',
          '{batter} opens the bat face and steers past point for one.',
        ],
        double: [
          'Placed into the deep gap by {batter}; hard running brings two.',
          '{batter} flicks {bowler} through midwicket and races back for a brace.',
        ],
        four: [
          'FOUR! {batter} leans into the drive and threads cover cleanly to the fence.',
          'CRACKED FOR FOUR! {batter} punishes {bowler} wide of mid-off.',
          'FOUR! Timed to perfection off the pads by {batter}.',
        ],
        six: [
          'SIX! {batter} launches {bowler} high over long-on into the upper tier!',
          'MAXIMUM! Clean swing of the bat from {batter} clears deep midwicket.',
          'HUGE SIX! {batter} steps down and deposits {bowler} straight down the ground!',
        ],
        wicket: [
          'OUT! {bowler} strikes — {batter} is {dismissal}! Major breakthrough.',
          'GONE! {dismissal} off {bowler} ({fielder} involved) — {batter} departs.',
          'WICKET! {bowler} outfoxes {batter}, {dismissal}!',
        ],
        extra: [
          'Straying down leg from {bowler}, called an extra.',
          'Overpitched and drifting wide — extra run added to the total.',
        ],
      },
      updatedByEmail: null,
      updatedAt: now,
    };
  }

  // ---- Venues & Admin Config Queries ----
  listVenues(includeInactive = false): VenueProfile[] {
    return Array.from(this.venues.values()).filter((v) => includeInactive || v.isActive);
  }

  getVenueById(id: string): VenueProfile | null {
    return this.venues.get(id) ?? null;
  }

  createVenue(input: Omit<VenueProfile, 'id' | 'updatedAt'>): VenueProfile {
    const created: VenueProfile = {
      ...input,
      id: `ven-${crypto.randomUUID().slice(0, 8)}`,
      updatedAt: new Date().toISOString(),
    };
    this.venues.set(created.id, created);
    return created;
  }

  updateVenue(id: string, patch: Partial<VenueProfile>): VenueProfile | null {
    const existing = this.venues.get(id);
    if (!existing) return null;
    const updated: VenueProfile = {
      ...existing,
      ...patch,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    this.venues.set(id, updated);
    return updated;
  }

  getConfig(): SimulationGlobalConfig {
    return this.config;
  }

  updateGlobalConfig(
    patch: Partial<Omit<SimulationGlobalConfig, 'formatRules' | 'commentaryTemplates'>>,
    actorEmail: string,
  ): SimulationGlobalConfig {
    this.config = {
      ...this.config,
      runRateScale: clamp(Number(patch.runRateScale ?? this.config.runRateScale), 0.7, 1.35),
      wicketFrequencyScale: clamp(Number(patch.wicketFrequencyScale ?? this.config.wicketFrequencyScale), 0.7, 1.35),
      pacePitchBias: clamp(Number(patch.pacePitchBias ?? this.config.pacePitchBias), 0.75, 1.3),
      spinPitchBias: clamp(Number(patch.spinPitchBias ?? this.config.spinPitchBias), 0.75, 1.3),
      weatherSwingFactor: clamp(Number(patch.weatherSwingFactor ?? this.config.weatherSwingFactor), 0.75, 1.35),
      dewChaseFactor: clamp(Number(patch.dewChaseFactor ?? this.config.dewChaseFactor), 0.75, 1.35),
      chemistryImpactWeight: clamp(Number(patch.chemistryImpactWeight ?? this.config.chemistryImpactWeight), 0.0, 2.0),
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    return this.config;
  }

  updateFormatRule(
    format: CricketFormat,
    patch: Partial<FormatSimulationRule>,
    actorEmail: string,
  ): FormatSimulationRule {
    const existing = this.config.formatRules[format];
    const updated: FormatSimulationRule = {
      ...existing,
      ...patch,
      format,
    };
    this.config.formatRules[format] = updated;
    this.config.updatedByEmail = actorEmail;
    this.config.updatedAt = new Date().toISOString();
    return updated;
  }

  updateCommentaryTemplates(
    patch: Partial<CommentaryTemplateConfig>,
    actorEmail: string,
  ): CommentaryTemplateConfig {
    const next = { ...this.config.commentaryTemplates };
    for (const key of ['dot', 'single', 'double', 'four', 'six', 'wicket', 'extra'] as const) {
      if (Array.isArray(patch[key]) && patch[key]!.length > 0) {
        next[key] = patch[key]!.map((s) => String(s).trim()).filter(Boolean);
      }
    }
    this.config.commentaryTemplates = next;
    this.config.updatedByEmail = actorEmail;
    this.config.updatedAt = new Date().toISOString();
    return next;
  }

  // ---- Bowling Pool Selection ----
  private selectBowlingPool(team: TournamentTeamEntry): MatchLineupPlayer[] {
    const flagged = team.playingXI.filter(
      (p) =>
        p.isBowlingOption ||
        p.primaryRole === 'Fast Bowler' ||
        p.primaryRole === 'Spin Bowler' ||
        p.primaryRole === 'Bowling All-rounder',
    );
    const ordered = [...flagged].sort((a, b) => b.bowlingRating - a.bowlingRating);
    if (ordered.length >= 5) return ordered.slice(0, 6);

    const others = team.playingXI
      .filter((p) => !ordered.some((o) => o.playerId === p.playerId))
      .sort((a, b) => b.bowlingRating - a.bowlingRating);
    return [...ordered, ...others].slice(0, 5);
  }

  private pickBowlerForOver(params: {
    bowlingPool: MatchLineupPlayer[];
    oversBowledBy: Map<string, number>;
    lastBowlerId: string | null;
    maxOversPerBowler: number | null;
    overNumber: number;
    maxInningsOvers: number | null;
    pitchType: PitchType;
    bowlingApproach: BowlingApproach;
    preferredNextBowlerId: string | null;
    rng: () => number;
  }): MatchLineupPlayer {
    const {
      bowlingPool,
      oversBowledBy,
      lastBowlerId,
      maxOversPerBowler,
      overNumber,
      maxInningsOvers,
      pitchType,
      bowlingApproach,
      preferredNextBowlerId,
      rng,
    } = params;

    const eligible = bowlingPool.filter((b) => {
      if (b.playerId === lastBowlerId && bowlingPool.length > 1) return false;
      if (maxOversPerBowler !== null && (oversBowledBy.get(b.playerId) ?? 0) >= maxOversPerBowler) {
        return false;
      }
      return true;
    });

    const candidates = eligible.length > 0 ? eligible : bowlingPool;
    if (preferredNextBowlerId) {
      const pref = candidates.find((c) => c.playerId === preferredNextBowlerId);
      if (pref) return pref;
    }

    const isPowerplay = maxInningsOvers !== null && overNumber <= Math.max(2, Math.round(maxInningsOvers * 0.3));
    const isDeath = maxInningsOvers !== null && overNumber >= Math.max(1, Math.round(maxInningsOvers * 0.75));

    const scored = candidates.map((b) => {
      const spin = isSpinBowler(b);
      let score = b.bowlingRating;
      if (isPowerplay) {
        score += (b.attributes.powerplayBowling - 65) * 0.45 + (spin ? -6 : 6);
      } else if (isDeath) {
        score += (b.attributes.deathBowling - 65) * 0.55 + (b.attributes.yorkerAbility - 65) * 0.25;
      } else {
        score += (b.attributes.economyControl - 65) * 0.35 + (spin ? 5 : 0);
      }
      if (pitchType === 'Green Seam' && !spin) score += 8;
      if (pitchType === 'Turning Track' && spin) score += 10;
      if (bowlingApproach === 'Pace-focused' && !spin) score += 7;
      if (bowlingApproach === 'Spin-focused' && spin) score += 8;
      // Avoid burning out one bowler too fast
      score -= (oversBowledBy.get(b.playerId) ?? 0) * 1.4;
      score += (rng() - 0.5) * 6;
      return { bowler: b, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0].bowler;
  }

  // ---- Simulate Full Match Deterministically ----
  simulateFullMatch(params: {
    seed: number;
    cricketFormat: CricketFormat;
    homeTeam: TournamentTeamEntry;
    awayTeam: TournamentTeamEntry;
    venue: VenueProfile;
    pitchType: PitchType;
    weatherCondition: WeatherCondition;
    existingInnings?: MatchInningsState[];
    tossWinnerKey?: string;
    tossDecision?: 'bat' | 'bowl';
    userTeamKey?: string | null;
    userTactics?: MatchTacticalOverride | null;
    resumeFromSnapshot?: {
      inningsNumber: number;
      revealedBallIndexInMatch: number;
    };
  }): {
    tossWinnerKey: string;
    tossWinnerName: string;
    tossDecision: 'bat' | 'bowl';
    innings: MatchInningsState[];
    winnerTeamKey: string | null;
    winnerTeamName: string | null;
    isTie: boolean;
    isDraw: boolean;
    superOverPlayed: boolean;
    superOverSummary: string | null;
    resultSummary: string;
    playerOfMatch: MatchCenterState['playerOfMatch'];
    simulationLog: string[];
  } {
    const rng = createSeededRng(params.seed);
    const rules = this.config.formatRules[params.cricketFormat];
    const log: string[] = [];

    const tossWinner =
      params.tossWinnerKey === params.homeTeam.teamKey
        ? params.homeTeam
        : params.tossWinnerKey === params.awayTeam.teamKey
          ? params.awayTeam
          : rng() < 0.5
            ? params.homeTeam
            : params.awayTeam;

    let tossDecision: 'bat' | 'bowl' = params.tossDecision ?? 'bat';
    if (!params.tossDecision) {
      if (params.cricketFormat === 'Test') {
        tossDecision = params.pitchType === 'Green Seam' && rng() < 0.65 ? 'bowl' : 'bat';
      } else {
        const chaseBias =
          params.weatherCondition === 'Humid Evening' || params.venue.dewLikelihood > 0.45 ? 0.68 : 0.48;
        tossDecision = rng() < chaseBias ? 'bowl' : 'bat';
      }
    }

    const firstBatTeam =
      (tossWinner.teamKey === params.homeTeam.teamKey && tossDecision === 'bat') ||
      (tossWinner.teamKey === params.awayTeam.teamKey && tossDecision === 'bowl')
        ? params.homeTeam
        : params.awayTeam;
    const secondBatTeam =
      firstBatTeam.teamKey === params.homeTeam.teamKey ? params.awayTeam : params.homeTeam;

    log.push(
      `Toss: ${tossWinner.franchiseName} won the toss and elected to ${tossDecision} first at ${params.venue.name} (${params.pitchType}, ${params.weatherCondition}).`,
    );

    const inningsList: MatchInningsState[] = [];
    let totalMatchBallsUsed = 0;

    // Preserve already-revealed prefix if mid-match tactical override was submitted
    let lockedDeliveriesRemaining = params.resumeFromSnapshot?.revealedBallIndexInMatch ?? 0;
    const existingByInnings = new Map<number, MatchInningsState>();
    for (const inn of params.existingInnings ?? []) {
      existingByInnings.set(inn.inningsNumber, inn);
    }

    const simSingleInnings = (cfg: {
      inningsNumber: number;
      battingTeam: TournamentTeamEntry;
      bowlingTeam: TournamentTeamEntry;
      targetRuns: number | null;
      maxOversForInnings: number | null;
      declareScoreLimit?: number | null;
    }): MatchInningsState => {
      const battingXI = [...cfg.battingTeam.playingXI].sort((a, b) => a.battingOrder - b.battingOrder);
      const bowlingPool = this.selectBowlingPool(cfg.bowlingTeam);
      const keeper =
        cfg.bowlingTeam.playingXI.find((p) => p.isWicketkeeper) ??
        cfg.bowlingTeam.playingXI[0];

      const batOrder = battingXI;
      const batCards = new Map<string, MatchBatterInnings>();
      for (const p of batOrder) {
        batCards.set(p.playerId, {
          battingOrder: p.battingOrder,
          playerId: p.playerId,
          playerName: p.fullName,
          primaryRole: p.primaryRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissalText: 'did not bat',
        });
      }

      const bowlCards = new Map<string, MatchBowlerFigures>();
      for (const b of cfg.bowlingTeam.playingXI) {
        bowlCards.set(b.playerId, {
          playerId: b.playerId,
          playerName: b.fullName,
          bowlingStyle: b.bowlingStyle,
          legalBalls: 0,
          oversDisplay: '0.0',
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          economy: 0,
          wides: 0,
          noBalls: 0,
        });
      }

      const deliveries: MatchDeliveryEvent[] = [];
      const overs: MatchOverSummary[] = [];
      const fallOfWickets: MatchFallOfWicket[] = [];
      const partnerships: MatchPartnership[] = [];

      let totalRuns = 0;
      let wicketsLost = 0;
      let legalBalls = 0;
      let extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
      let strikerIdx = 0;
      let nonStrikerIdx = 1;
      let nextBatterIdx = 2;

      batCards.get(batOrder[strikerIdx].playerId)!.dismissalText = 'not out';
      batCards.get(batOrder[nonStrikerIdx].playerId)!.dismissalText = 'not out';

      let currentPartnership: MatchPartnership = {
        wicketNumber: 1,
        batter1Name: batOrder[strikerIdx].fullName,
        batter2Name: batOrder[nonStrikerIdx].fullName,
        runs: 0,
        balls: 0,
      };

      const oversBowledBy = new Map<string, number>();
      let lastBowlerId: string | null = null;
      let sequenceIndex = 0;
      let declared = false;

      // Apply user tactical overrides if this match involves the human player
      const batApproach: BattingApproach =
        params.userTeamKey === cfg.battingTeam.teamKey && params.userTactics
          ? params.userTactics.battingApproach
          : cfg.battingTeam.battingApproach;
      const bowlApproach: BowlingApproach =
        params.userTeamKey === cfg.bowlingTeam.teamKey && params.userTactics
          ? params.userTactics.bowlingApproach
          : cfg.bowlingTeam.bowlingApproach;

      const prefixInnings = existingByInnings.get(cfg.inningsNumber);
      const lockedForThisInnings =
        prefixInnings && lockedDeliveriesRemaining > 0
          ? Math.min(prefixInnings.deliveries.length, lockedDeliveriesRemaining)
          : 0;
      lockedDeliveriesRemaining = Math.max(0, lockedDeliveriesRemaining - lockedForThisInnings);

      // Replay locked prefix deliveries deterministically so past overs never mutate
      if (prefixInnings && lockedForThisInnings > 0) {
        const prefixSlice = prefixInnings.deliveries.slice(0, lockedForThisInnings);
        const byOver = new Map<number, MatchDeliveryEvent[]>();
        for (const ev of prefixSlice) {
          deliveries.push(ev);
          sequenceIndex += 1;
          totalRuns += ev.runsBatter + ev.runsExtras;
          if (ev.isLegalDelivery) {
            legalBalls += 1;
            totalMatchBallsUsed += 1;
          }
          if (ev.extraType === 'wide') {
            extras.wides += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === 'no_ball') {
            extras.noBalls += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === 'bye') {
            extras.byes += ev.runsExtras;
            extras.total += ev.runsExtras;
          } else if (ev.extraType === 'leg_bye') {
            extras.legByes += ev.runsExtras;
            extras.total += ev.runsExtras;
          }

          const sc = batCards.get(ev.strikerId);
          if (sc) {
            if (ev.extraType !== 'wide') sc.balls += 1;
            sc.runs += ev.runsBatter;
            if (ev.isBoundaryFour) sc.fours += 1;
            if (ev.isBoundarySix) sc.sixes += 1;
            sc.dismissalText = 'not out';
          }
          const nsc = batCards.get(ev.nonStrikerId);
          if (nsc && nsc.dismissalText === 'did not bat') {
            nsc.dismissalText = 'not out';
          }
          const bc = bowlCards.get(ev.bowlerId);
          if (bc) {
            if (ev.isLegalDelivery) bc.legalBalls += 1;
            bc.runsConceded += ev.runsBatter + (ev.extraType === 'wide' || ev.extraType === 'no_ball' ? ev.runsExtras : 0);
            if (ev.extraType === 'wide') bc.wides += 1;
            if (ev.extraType === 'no_ball') bc.noBalls += 1;
            if (ev.isWicket && ev.dismissalType !== 'run_out') bc.wickets += 1;
          }

          currentPartnership.runs += ev.runsBatter + ev.runsExtras;
          if (ev.isLegalDelivery) currentPartnership.balls += 1;

          if (ev.isWicket) {
            wicketsLost += 1;
            const outId = ev.dismissedPlayerId ?? ev.strikerId;
            const outCard = batCards.get(outId);
            if (outCard) {
              outCard.isOut = true;
              outCard.dismissalText =
                ev.dismissalType === 'caught'
                  ? `c ${ev.fielderName ?? 'sub'} b ${ev.bowlerName}`
                  : ev.dismissalType === 'bowled'
                    ? `b ${ev.bowlerName}`
                    : ev.dismissalType === 'lbw'
                      ? `lbw b ${ev.bowlerName}`
                      : ev.dismissalType === 'stumped'
                        ? `st ${keeper.displayName} b ${ev.bowlerName}`
                        : `run out (${ev.fielderName ?? 'sub'})`;
            }
            fallOfWickets.push({
              wicketNumber: wicketsLost,
              scoreAtFall: totalRuns,
              oversDisplay: ballsToOversDisplay(legalBalls),
              playerId: outId,
              playerName: ev.dismissedPlayerName ?? ev.strikerName,
              dismissalText: outCard?.dismissalText ?? 'out',
            });
            partnerships.push(currentPartnership);
            if (nextBatterIdx < batOrder.length) {
              if (outId === batOrder[strikerIdx].playerId) {
                strikerIdx = nextBatterIdx;
              } else {
                nonStrikerIdx = nextBatterIdx;
              }
              nextBatterIdx += 1;
              batCards.get(batOrder[strikerIdx].playerId)!.dismissalText = 'not out';
              batCards.get(batOrder[nonStrikerIdx].playerId)!.dismissalText = 'not out';
              currentPartnership = {
                wicketNumber: wicketsLost + 1,
                batter1Name: batOrder[strikerIdx].fullName,
                batter2Name: batOrder[nonStrikerIdx].fullName,
                runs: 0,
                balls: 0,
              };
            }
          }

          // Update strike at end of prefix ball
          if ((ev.runsBatter + (ev.extraType === 'bye' || ev.extraType === 'leg_bye' ? ev.runsExtras : 0)) % 2 === 1) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
          if (ev.isLegalDelivery && ev.ballInOver === 6) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }

          const arr = byOver.get(ev.overNumber) ?? [];
          arr.push(ev);
          byOver.set(ev.overNumber, arr);
        }

        for (const [overNum, arr] of byOver.entries()) {
          const legalCount = arr.filter((d) => d.isLegalDelivery).length;
          const bId = arr[0].bowlerId;
          const bName = arr[0].bowlerName;
          const runsInOver = arr.reduce((acc, d) => acc + d.runsBatter + d.runsExtras, 0);
          const wicketsInOver = arr.filter((d) => d.isWicket).length;
          if (legalCount === 6) {
            oversBowledBy.set(bId, (oversBowledBy.get(bId) ?? 0) + 1);
            lastBowlerId = bId;
            if (runsInOver === 0) {
              const bc = bowlCards.get(bId);
              if (bc) bc.maidens += 1;
            }
          }
          const lastEv = arr[arr.length - 1];
          overs.push({
            overNumber: overNum,
            inningsNumber: cfg.inningsNumber,
            bowlerId: bId,
            bowlerName: bName,
            runsInOver,
            wicketsInOver,
            scoreAfterOver: `${lastEv.cumulativeRuns}/${lastEv.cumulativeWickets}`,
            ballLabels: arr.map((d) => d.overBallLabel),
            deliveries: arr,
          });
        }
      }

      const maxOversAllowed = cfg.maxOversForInnings ?? 150;
      const maxLegalBalls = maxOversAllowed * 6;
      const matchOversCapBalls = rules.maxMatchOvers ? rules.maxMatchOvers * 6 : 99999;

      while (
        wicketsLost < 10 &&
        legalBalls < maxLegalBalls &&
        totalMatchBallsUsed < matchOversCapBalls &&
        (cfg.targetRuns === null || totalRuns < cfg.targetRuns)
      ) {
        if (
          params.cricketFormat === 'Test' &&
          cfg.declareScoreLimit &&
          totalRuns >= cfg.declareScoreLimit &&
          legalBalls >= 180
        ) {
          declared = true;
          log.push(`${cfg.battingTeam.franchiseName} declared their innings at ${totalRuns}/${wicketsLost}.`);
          break;
        }

        const currentOverNumber = Math.floor(legalBalls / 6) + 1;
        const existingIncompleteOver = overs.find((o) => o.overNumber === currentOverNumber);
        let bowler = existingIncompleteOver
          ? bowlingPool.find((b) => b.playerId === existingIncompleteOver.bowlerId) ?? bowlingPool[0]
          : this.pickBowlerForOver({
              bowlingPool,
              oversBowledBy,
              lastBowlerId,
              maxOversPerBowler: rules.maxOversPerBowler,
              overNumber: currentOverNumber,
              maxInningsOvers: cfg.maxOversForInnings,
              pitchType: params.pitchType,
              bowlingApproach: bowlApproach,
              preferredNextBowlerId:
                params.userTeamKey === cfg.bowlingTeam.teamKey
                  ? (params.userTactics?.preferredNextBowlerId ?? null)
                  : null,
              rng,
            });

        const overDeliveries: MatchDeliveryEvent[] = existingIncompleteOver
          ? [...existingIncompleteOver.deliveries]
          : [];
        let overRuns = existingIncompleteOver ? existingIncompleteOver.runsInOver : 0;
        let overWickets = existingIncompleteOver ? existingIncompleteOver.wicketsInOver : 0;
        let legalInThisOver = overDeliveries.filter((d) => d.isLegalDelivery).length;
        let safetyLoop = 0;

        while (
          legalInThisOver < 6 &&
          wicketsLost < 10 &&
          totalMatchBallsUsed < matchOversCapBalls &&
          (cfg.targetRuns === null || totalRuns < cfg.targetRuns) &&
          safetyLoop < 14
        ) {
          safetyLoop += 1;
          const striker = batOrder[strikerIdx];
          const nonStriker = batOrder[nonStrikerIdx];
          const fielder =
            cfg.bowlingTeam.playingXI[Math.floor(rng() * cfg.bowlingTeam.playingXI.length)] ?? keeper;

          const spin = isSpinBowler(bowler);
          const isPowerplay = rules.powerplayOvers > 0 && currentOverNumber <= rules.powerplayOvers;
          const isDeath =
            cfg.maxOversForInnings !== null &&
            currentOverNumber >= Math.max(1, cfg.maxOversForInnings - Math.max(2, Math.round(cfg.maxOversForInnings * 0.2)));

          const strikerFitnessAdj =
            striker.fitnessCondition === 'Recovering'
              ? -4.5
              : striker.fitnessCondition === 'Managed Workload'
                ? -1.5
                : 0.8;
          const bowlerFitnessAdj =
            bowler.fitnessCondition === 'Recovering'
              ? -4.5
              : bowler.fitnessCondition === 'Managed Workload'
                ? -1.5
                : 0.8;

          // Compute matchup quality
          const batMatchSkill = spin ? striker.attributes.againstSpin : striker.attributes.againstPace;
          const batScore =
            striker.battingRating * 0.42 +
            batMatchSkill * 0.25 +
            striker.attributes.timing * 0.18 +
            striker.currentForm * 0.15 +
            strikerFitnessAdj;

          const bowlPhaseBonus = isPowerplay
            ? bowler.attributes.powerplayBowling
            : isDeath
              ? bowler.attributes.deathBowling
              : bowler.attributes.economyControl;
          const bowlScore =
            bowler.bowlingRating * 0.44 +
            bowlPhaseBonus * 0.24 +
            bowler.attributes.wicketTakingAbility * 0.18 +
            bowler.currentForm * 0.14 +
            bowlerFitnessAdj;

          const chemDiff =
            ((cfg.battingTeam.chemistryModifier - cfg.bowlingTeam.chemistryModifier) *
              this.config.chemistryImpactWeight) *
            0.8;

          const pitchBatMult =
            params.venue.battingEase *
            (params.pitchType === 'Batting Paradise'
              ? 1.1
              : params.pitchType === 'Green Seam'
                ? spin
                  ? 0.98
                  : 0.9 * (1 / this.config.pacePitchBias)
                : params.pitchType === 'Turning Track'
                  ? spin
                    ? 0.88 * (1 / this.config.spinPitchBias)
                    : 0.99
                  : 1.0);

          const pitchWktMult =
            (params.pitchType === 'Green Seam' && !spin ? 1.14 * this.config.pacePitchBias : 1.0) *
            (params.pitchType === 'Turning Track' && spin ? 1.15 * this.config.spinPitchBias : 1.0) *
            (params.pitchType === 'Batting Paradise' ? 0.85 : 1.0);

          const weatherSwingMult =
            params.weatherCondition === 'Overcast & Swing' && !spin
              ? 1.1 * this.config.weatherSwingFactor
              : 1.0;

          const dewMult =
            cfg.inningsNumber === 2 &&
            (params.weatherCondition === 'Humid Evening' || params.venue.dewLikelihood > 0.45)
              ? 1.07 * this.config.dewChaseFactor
              : 1.0;

          const formatRateBase =
            params.cricketFormat === 'T10'
              ? 1.48
              : params.cricketFormat === 'T20'
                ? 1.24
                : params.cricketFormat === 'ODI'
                  ? 0.86
                  : 0.56;

          const approachBatMult =
            batApproach === 'Aggressive' ? 1.16 : batApproach === 'Conservative' ? 0.86 : 1.0;
          const approachWktMult =
            batApproach === 'Aggressive' ? 1.22 : batApproach === 'Conservative' ? 0.78 : 1.0;

          let chasePressureMult = 1.0;
          let chaseWktMult = 1.0;
          if (cfg.targetRuns !== null && cfg.maxOversForInnings !== null) {
            const ballsLeft = Math.max(1, maxLegalBalls - legalBalls);
            const rrr = ((cfg.targetRuns - totalRuns) * 6) / ballsLeft;
            if (rrr > 10.5) {
              chasePressureMult = 1.18;
              chaseWktMult = 1.18 - (striker.attributes.pressureHandling - 70) * 0.004;
            }
          }

          const phaseScoringMult =
            params.cricketFormat === 'Test'
              ? 1.0
              : isPowerplay
                ? 1.12
                : isDeath
                  ? 1.26
                  : 0.94;

          const skillEdge = clamp((batScore - bowlScore + chemDiff) / 85, -0.32, 0.32);

          // Probabilities for this delivery
          const wideProb = clamp(0.028 - (bowler.attributes.bowlingAccuracy - 70) * 0.0005, 0.01, 0.045);
          const noBallProb = 0.007;
          const roll = rng();

          // Handle wide / no-ball extras
          if (roll < wideProb + noBallProb) {
            const isWide = roll < wideProb;
            const extraType = isWide ? 'wide' : 'no_ball';
            const extraRuns = 1;
            totalRuns += extraRuns;
            overRuns += extraRuns;
            currentPartnership.runs += extraRuns;
            if (isWide) extras.wides += 1;
            else extras.noBalls += 1;
            extras.total += 1;

            const bc = bowlCards.get(bowler.playerId)!;
            bc.runsConceded += 1;
            if (isWide) bc.wides += 1;
            else bc.noBalls += 1;

            const ev: MatchDeliveryEvent = {
              sequenceIndex: sequenceIndex++,
              inningsNumber: cfg.inningsNumber,
              overNumber: currentOverNumber,
              ballInOver: legalInThisOver + 1,
              strikerId: striker.playerId,
              strikerName: striker.fullName,
              nonStrikerId: nonStriker.playerId,
              nonStrikerName: nonStriker.fullName,
              bowlerId: bowler.playerId,
              bowlerName: bowler.fullName,
              runsBatter: 0,
              runsExtras: 1,
              extraType,
              isLegalDelivery: false,
              isBoundaryFour: false,
              isBoundarySix: false,
              isWicket: false,
              dismissalType: null,
              dismissedPlayerId: null,
              dismissedPlayerName: null,
              fielderName: null,
              commentary: pickTemplate(this.config.commentaryTemplates.extra, rng, {
                bowler: bowler.displayName,
                batter: striker.displayName,
              }),
              cumulativeRuns: totalRuns,
              cumulativeWickets: wicketsLost,
              overBallLabel: isWide ? '1wd' : '1nb',
            };
            deliveries.push(ev);
            overDeliveries.push(ev);
            continue;
          }

          // Legal delivery
          legalInThisOver += 1;
          legalBalls += 1;
          totalMatchBallsUsed += 1;
          currentPartnership.balls += 1;

          const baseWicketProb =
            params.cricketFormat === 'Test'
              ? 0.025
              : params.cricketFormat === 'ODI'
                ? 0.032
                : params.cricketFormat === 'T20'
                  ? 0.045
                  : 0.056;

          const wicketProb = clamp(
            baseWicketProb *
              this.config.wicketFrequencyScale *
              pitchWktMult *
              weatherSwingMult *
              approachWktMult *
              chaseWktMult *
              (1 - skillEdge * 0.55) *
              (isDeath && params.cricketFormat !== 'Test' ? 1.24 : 1.0),
            0.012,
            0.14,
          );

          const scoringScale = clamp(
            formatRateBase *
              this.config.runRateScale *
              pitchBatMult *
              dewMult *
              phaseScoringMult *
              approachBatMult *
              chasePressureMult *
              (1 + skillEdge * 0.65),
            0.35,
            2.15,
          );

          const sixProb = clamp(
            0.032 *
              scoringScale *
              params.venue.boundaryFactor *
              (0.75 + (striker.attributes.powerHitting / 100) * 0.65) *
              (params.cricketFormat === 'Test' ? 0.25 : 1.0),
            0.004,
            0.18,
          );
          const fourProb = clamp(
            0.088 *
              scoringScale *
              params.venue.boundaryFactor *
              (0.78 + (striker.attributes.timing / 100) * 0.55),
            0.03,
            0.25,
          );
          const twoProb = clamp(
            0.075 * scoringScale * (0.85 + (striker.attributes.runningBetweenWickets / 100) * 0.4),
            0.03,
            0.16,
          );
          const singleProb = clamp(0.32 * Math.pow(scoringScale, 0.45), 0.16, 0.46);

          const outcomeRoll = rng();
          const sc = batCards.get(striker.playerId)!;
          const bc = bowlCards.get(bowler.playerId)!;
          sc.balls += 1;
          bc.legalBalls += 1;

          let runsBatter = 0;
          let runsExtras = 0;
          let extraType: MatchDeliveryEvent['extraType'] = 'none';
          let isWicket = false;
          let dismissalType: MatchDeliveryEvent['dismissalType'] = null;
          let dismissedPlayerId: string | null = null;
          let dismissedPlayerName: string | null = null;
          let fielderName: string | null = null;
          let commentary = '';
          let overBallLabel = '0';

          if (outcomeRoll < wicketProb) {
            isWicket = true;
            wicketsLost += 1;
            overWickets += 1;
            const dRoll = rng();
            if (dRoll < 0.46) {
              dismissalType = 'caught';
              fielderName = fielder.displayName;
              sc.dismissalText = `c ${fielderName} b ${bowler.displayName}`;
            } else if (dRoll < 0.72) {
              dismissalType = 'bowled';
              sc.dismissalText = `b ${bowler.displayName}`;
            } else if (dRoll < 0.88) {
              dismissalType = 'lbw';
              sc.dismissalText = `lbw b ${bowler.displayName}`;
            } else if (spin && dRoll < 0.94) {
              dismissalType = 'stumped';
              fielderName = keeper.displayName;
              sc.dismissalText = `st ${keeper.displayName} b ${bowler.displayName}`;
            } else {
              dismissalType = 'run_out';
              fielderName = fielder.displayName;
              sc.dismissalText = `run out (${fielderName})`;
            }
            sc.isOut = true;
            if (dismissalType !== 'run_out') {
              bc.wickets += 1;
            }
            dismissedPlayerId = striker.playerId;
            dismissedPlayerName = striker.fullName;
            overBallLabel = 'W';
            commentary = pickTemplate(this.config.commentaryTemplates.wicket, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
              fielder: fielderName ?? keeper.displayName,
              dismissal: sc.dismissalText,
            });
            fallOfWickets.push({
              wicketNumber: wicketsLost,
              scoreAtFall: totalRuns,
              oversDisplay: ballsToOversDisplay(legalBalls),
              playerId: striker.playerId,
              playerName: striker.fullName,
              dismissalText: sc.dismissalText,
            });
            partnerships.push({ ...currentPartnership });
          } else if (outcomeRoll < wicketProb + sixProb) {
            runsBatter = 6;
            sc.runs += 6;
            sc.sixes += 1;
            bc.runsConceded += 6;
            overBallLabel = '6';
            commentary = pickTemplate(this.config.commentaryTemplates.six, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb) {
            runsBatter = 4;
            sc.runs += 4;
            sc.fours += 1;
            bc.runsConceded += 4;
            overBallLabel = '4';
            commentary = pickTemplate(this.config.commentaryTemplates.four, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb + twoProb) {
            runsBatter = rng() < 0.08 ? 3 : 2;
            sc.runs += runsBatter;
            bc.runsConceded += runsBatter;
            overBallLabel = String(runsBatter);
            commentary = pickTemplate(this.config.commentaryTemplates.double, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
            });
          } else if (outcomeRoll < wicketProb + sixProb + fourProb + twoProb + singleProb) {
            runsBatter = 1;
            sc.runs += 1;
            bc.runsConceded += 1;
            overBallLabel = '1';
            commentary = pickTemplate(this.config.commentaryTemplates.single, rng, {
              bowler: bowler.displayName,
              batter: striker.displayName,
            });
          } else {
            // Dot ball (tiny chance of leg-bye)
            if (rng() < 0.04) {
              runsExtras = 1;
              extraType = 'leg_bye';
              extras.legByes += 1;
              extras.total += 1;
              overBallLabel = '1lb';
              commentary = 'Deflected off the thigh pad for a leg bye.';
            } else {
              overBallLabel = '0';
              commentary = pickTemplate(this.config.commentaryTemplates.dot, rng, {
                bowler: bowler.displayName,
                batter: striker.displayName,
              });
            }
          }

          totalRuns += runsBatter + runsExtras;
          overRuns += runsBatter + runsExtras;
          currentPartnership.runs += runsBatter + runsExtras;

          const ev: MatchDeliveryEvent = {
            sequenceIndex: sequenceIndex++,
            inningsNumber: cfg.inningsNumber,
            overNumber: currentOverNumber,
            ballInOver: legalInThisOver,
            strikerId: striker.playerId,
            strikerName: striker.fullName,
            nonStrikerId: nonStriker.playerId,
            nonStrikerName: nonStriker.fullName,
            bowlerId: bowler.playerId,
            bowlerName: bowler.fullName,
            runsBatter,
            runsExtras,
            extraType,
            isLegalDelivery: true,
            isBoundaryFour: runsBatter === 4,
            isBoundarySix: runsBatter === 6,
            isWicket,
            dismissalType,
            dismissedPlayerId,
            dismissedPlayerName,
            fielderName,
            commentary,
            cumulativeRuns: totalRuns,
            cumulativeWickets: wicketsLost,
            overBallLabel,
          };
          deliveries.push(ev);
          overDeliveries.push(ev);

          if (isWicket && nextBatterIdx < batOrder.length) {
            strikerIdx = nextBatterIdx;
            nextBatterIdx += 1;
            batCards.get(batOrder[strikerIdx].playerId)!.dismissalText = 'not out';
            currentPartnership = {
              wicketNumber: wicketsLost + 1,
              batter1Name: batOrder[strikerIdx].fullName,
              batter2Name: batOrder[nonStrikerIdx].fullName,
              runs: 0,
              balls: 0,
            };
          } else if (!isWicket && (runsBatter + runsExtras) % 2 === 1) {
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }
        }

        // Record over summary
        if (overDeliveries.length > 0) {
          if (legalInThisOver === 6) {
            oversBowledBy.set(bowler.playerId, (oversBowledBy.get(bowler.playerId) ?? 0) + 1);
            lastBowlerId = bowler.playerId;
            if (overRuns === 0) {
              bowlCards.get(bowler.playerId)!.maidens += 1;
            }
            const tmp = strikerIdx;
            strikerIdx = nonStrikerIdx;
            nonStrikerIdx = tmp;
          }

          const summary: MatchOverSummary = {
            overNumber: currentOverNumber,
            inningsNumber: cfg.inningsNumber,
            bowlerId: bowler.playerId,
            bowlerName: bowler.fullName,
            runsInOver: overRuns,
            wicketsInOver: overWickets,
            scoreAfterOver: `${totalRuns}/${wicketsLost}`,
            ballLabels: overDeliveries.map((d) => d.overBallLabel),
            deliveries: overDeliveries,
          };

          const existingIdx = overs.findIndex((o) => o.overNumber === currentOverNumber);
          if (existingIdx >= 0) overs[existingIdx] = summary;
          else overs.push(summary);
        }
      }

      if (wicketsLost < 10 && currentPartnership.balls > 0) {
        partnerships.push(currentPartnership);
      }

      const battingCard = Array.from(batCards.values()).map((c) => ({
        ...c,
        strikeRate: c.balls > 0 ? Math.round((c.runs / c.balls) * 1000) / 10 : 0,
      }));
      const bowlingCard = Array.from(bowlCards.values())
        .filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0)
        .map((b) => ({
          ...b,
          oversDisplay: ballsToOversDisplay(b.legalBalls),
          economy:
            b.legalBalls > 0 ? Math.round((b.runsConceded / (b.legalBalls / 6)) * 100) / 100 : 0,
        }));

      const floatOvers = Math.max(0.166, ballsToFloatOvers(legalBalls));
      const runRate = Math.round((totalRuns / floatOvers) * 100) / 100;
      let requiredRunRate: number | null = null;
      if (cfg.targetRuns !== null && cfg.maxOversForInnings !== null) {
        const ballsRem = Math.max(1, maxLegalBalls - legalBalls);
        requiredRunRate =
          totalRuns >= cfg.targetRuns
            ? 0
            : Math.round((((cfg.targetRuns - totalRuns) * 6) / ballsRem) * 100) / 100;
      }

      return {
        inningsNumber: cfg.inningsNumber,
        battingTeamKey: cfg.battingTeam.teamKey,
        battingTeamName: cfg.battingTeam.franchiseName,
        bowlingTeamKey: cfg.bowlingTeam.teamKey,
        bowlingTeamName: cfg.bowlingTeam.franchiseName,
        totalRuns,
        wicketsLost,
        legalBalls,
        oversDisplay: ballsToOversDisplay(legalBalls),
        extras,
        targetRuns: cfg.targetRuns,
        runRate,
        requiredRunRate,
        allOut: wicketsLost >= 10,
        declared,
        battingCard,
        bowlingCard,
        fallOfWickets,
        partnerships,
        overs,
        deliveries,
      };
    };

    let winnerTeamKey: string | null = null;
    let winnerTeamName: string | null = null;
    let isTie = false;
    let isDraw = false;
    let superOverPlayed = false;
    let superOverSummary: string | null = null;
    let resultSummary = '';

    if (params.cricketFormat !== 'Test') {
      // White-Ball 2-Innings (T20 / T10 / ODI)
      const inn1 = simSingleInnings({
        inningsNumber: 1,
        battingTeam: firstBatTeam,
        bowlingTeam: secondBatTeam,
        targetRuns: null,
        maxOversForInnings: rules.maxOversPerInnings ?? 20,
      });
      inningsList.push(inn1);
      log.push(
        `1st Innings Complete: ${firstBatTeam.franchiseName} posted ${inn1.totalRuns}/${inn1.wicketsLost} in ${inn1.oversDisplay} overs (Target: ${inn1.totalRuns + 1}).`,
      );

      const inn2 = simSingleInnings({
        inningsNumber: 2,
        battingTeam: secondBatTeam,
        bowlingTeam: firstBatTeam,
        targetRuns: inn1.totalRuns + 1,
        maxOversForInnings: rules.maxOversPerInnings ?? 20,
      });
      inningsList.push(inn2);
      log.push(
        `2nd Innings Complete: ${secondBatTeam.franchiseName} finished on ${inn2.totalRuns}/${inn2.wicketsLost} in ${inn2.oversDisplay} overs.`,
      );

      if (inn2.totalRuns > inn1.totalRuns) {
        const wktsLeft = 10 - inn2.wicketsLost;
        winnerTeamKey = secondBatTeam.teamKey;
        winnerTeamName = secondBatTeam.franchiseName;
        resultSummary = `${secondBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
      } else if (inn1.totalRuns > inn2.totalRuns) {
        const runMargin = inn1.totalRuns - inn2.totalRuns;
        winnerTeamKey = firstBatTeam.teamKey;
        winnerTeamName = firstBatTeam.franchiseName;
        resultSummary = `${firstBatTeam.franchiseName} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
      } else if (rules.allowSuperOverTieBreak) {
        // Deterministic Super Over tie-break
        superOverPlayed = true;
        const so1 = Math.max(4, Math.min(24, Math.round(7 + rng() * 11 + (secondBatTeam.battingStrength - firstBatTeam.bowlingStrength) * 0.08)));
        let so2 = Math.max(4, Math.min(24, Math.round(7 + rng() * 11 + (firstBatTeam.battingStrength - secondBatTeam.bowlingStrength) * 0.08)));
        if (so1 === so2) {
          so2 = so1 + (rng() < 0.5 ? 1 : -1);
        }
        if (so2 > so1) {
          winnerTeamKey = firstBatTeam.teamKey;
          winnerTeamName = firstBatTeam.franchiseName;
        } else {
          winnerTeamKey = secondBatTeam.teamKey;
          winnerTeamName = secondBatTeam.franchiseName;
        }
        superOverSummary = `Super Over: ${secondBatTeam.franchiseName} ${so1}/1 vs ${firstBatTeam.franchiseName} ${so2}/0`;
        resultSummary = `Match tied — ${winnerTeamName} won via Super Over (${so2} vs ${so1})`;
        log.push(superOverSummary);
      } else {
        isTie = true;
        resultSummary = `Match tied at ${inn1.totalRuns} runs apiece`;
      }
    } else {
      // Test Match (Up to 4 Innings, Follow-On & Draw Logic)
      const inn1 = simSingleInnings({
        inningsNumber: 1,
        battingTeam: firstBatTeam,
        bowlingTeam: secondBatTeam,
        targetRuns: null,
        maxOversForInnings: 135,
        declareScoreLimit: 430,
      });
      inningsList.push(inn1);

      const inn2 = simSingleInnings({
        inningsNumber: 2,
        battingTeam: secondBatTeam,
        bowlingTeam: firstBatTeam,
        targetRuns: null,
        maxOversForInnings: 130,
        declareScoreLimit: 420,
      });
      inningsList.push(inn2);

      const leadAfterTwo = inn1.totalRuns - inn2.totalRuns;
      const followOnMin = rules.followOnMinimumLead ?? 200;
      const enforceFollowOn = leadAfterTwo >= followOnMin && rng() < 0.72;

      if (enforceFollowOn) {
        log.push(`${firstBatTeam.franchiseName} enforced the follow-on with a ${leadAfterTwo}-run lead.`);
        const inn3 = simSingleInnings({
          inningsNumber: 3,
          battingTeam: secondBatTeam,
          bowlingTeam: firstBatTeam,
          targetRuns: null,
          maxOversForInnings: 115,
        });
        inningsList.push(inn3);

        const secondTotal = inn2.totalRuns + inn3.totalRuns;
        if (secondTotal < inn1.totalRuns) {
          const margin = inn1.totalRuns - secondTotal;
          winnerTeamKey = firstBatTeam.teamKey;
          winnerTeamName = firstBatTeam.franchiseName;
          resultSummary = `${firstBatTeam.franchiseName} won by an innings and ${margin} runs`;
        } else {
          const target = secondTotal - inn1.totalRuns + 1;
          const inn4 = simSingleInnings({
            inningsNumber: 4,
            battingTeam: firstBatTeam,
            bowlingTeam: secondBatTeam,
            targetRuns: target,
            maxOversForInnings: 95,
          });
          inningsList.push(inn4);

          if (inn4.totalRuns >= target) {
            const wktsLeft = 10 - inn4.wicketsLost;
            winnerTeamKey = firstBatTeam.teamKey;
            winnerTeamName = firstBatTeam.franchiseName;
            resultSummary = `${firstBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
          } else if (inn4.allOut && inn4.totalRuns === target - 1) {
            isTie = true;
            resultSummary = 'Historic Test Match Tied';
          } else if (inn4.allOut) {
            const margin = target - 1 - inn4.totalRuns;
            winnerTeamKey = secondBatTeam.teamKey;
            winnerTeamName = secondBatTeam.franchiseName;
            resultSummary = `${secondBatTeam.franchiseName} won by ${margin} run${margin === 1 ? '' : 's'}`;
          } else {
            isDraw = true;
            resultSummary = 'Test Match Drawn — overs expired';
          }
        }
      } else {
        const inn3 = simSingleInnings({
          inningsNumber: 3,
          battingTeam: firstBatTeam,
          bowlingTeam: secondBatTeam,
          targetRuns: null,
          maxOversForInnings: 105,
          declareScoreLimit: Math.max(220, 380 - leadAfterTwo),
        });
        inningsList.push(inn3);

        const target = inn1.totalRuns + inn3.totalRuns - inn2.totalRuns + 1;
        if (target <= 0) {
          // Rare case where inn2 lead was huge and inn3 bowled out cheaply? No, target <= 0 means 2nd batting team already ahead!
          const margin = Math.abs(target - 1);
          winnerTeamKey = secondBatTeam.teamKey;
          winnerTeamName = secondBatTeam.franchiseName;
          resultSummary = `${secondBatTeam.franchiseName} won by an innings and ${margin} runs`;
        } else {
          const inn4 = simSingleInnings({
            inningsNumber: 4,
            battingTeam: secondBatTeam,
            bowlingTeam: firstBatTeam,
            targetRuns: target,
            maxOversForInnings: 95,
          });
          inningsList.push(inn4);

          if (inn4.totalRuns >= target) {
            const wktsLeft = 10 - inn4.wicketsLost;
            winnerTeamKey = secondBatTeam.teamKey;
            winnerTeamName = secondBatTeam.franchiseName;
            resultSummary = `${secondBatTeam.franchiseName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
          } else if (inn4.allOut && inn4.totalRuns === target - 1) {
            isTie = true;
            resultSummary = 'Historic Test Match Tied';
          } else if (inn4.allOut) {
            const margin = target - 1 - inn4.totalRuns;
            winnerTeamKey = firstBatTeam.teamKey;
            winnerTeamName = firstBatTeam.franchiseName;
            resultSummary = `${firstBatTeam.franchiseName} won by ${margin} run${margin === 1 ? '' : 's'}`;
          } else {
            isDraw = true;
            resultSummary = 'Test Match Drawn — time expired';
          }
        }
      }
    }

    log.push(`Result: ${resultSummary}.`);

    // Compute Player of the Match
    const playerImpact = new Map<
      string,
      { playerId: string; playerName: string; teamKey: string; teamName: string; runs: number; balls: number; wickets: number; conceded: number; score: number }
    >();

    for (const inn of inningsList) {
      for (const b of inn.battingCard) {
        if (b.balls === 0 && b.runs === 0) continue;
        const cur = playerImpact.get(b.playerId) ?? {
          playerId: b.playerId,
          playerName: b.playerName,
          teamKey: inn.battingTeamKey,
          teamName: inn.battingTeamName,
          runs: 0,
          balls: 0,
          wickets: 0,
          conceded: 0,
          score: 0,
        };
        cur.runs += b.runs;
        cur.balls += b.balls;
        cur.score += b.runs * 1.15 + b.sixes * 3 + b.fours * 1.5 + (b.runs >= 50 ? 15 : 0) + (b.runs >= 100 ? 25 : 0);
        if (winnerTeamKey === inn.battingTeamKey) cur.score += 12;
        playerImpact.set(b.playerId, cur);
      }
      for (const bw of inn.bowlingCard) {
        const cur = playerImpact.get(bw.playerId) ?? {
          playerId: bw.playerId,
          playerName: bw.playerName,
          teamKey: inn.bowlingTeamKey,
          teamName: inn.bowlingTeamName,
          runs: 0,
          balls: 0,
          wickets: 0,
          conceded: 0,
          score: 0,
        };
        cur.wickets += bw.wickets;
        cur.conceded += bw.runsConceded;
        cur.score += bw.wickets * 24 + (bw.wickets >= 3 ? 16 : 0) + Math.max(0, 7 - bw.economy) * 2.5;
        if (winnerTeamKey === inn.bowlingTeamKey) cur.score += 12;
        playerImpact.set(bw.playerId, cur);
      }
    }

    const sortedImpact = Array.from(playerImpact.values()).sort((a, b) => b.score - a.score);
    const top = sortedImpact[0];
    const playerOfMatch = top
      ? {
          playerId: top.playerId,
          playerName: top.playerName,
          teamKey: top.teamKey,
          teamName: top.teamName,
          summary: [
            top.runs > 0 ? `${top.runs} (${top.balls})` : null,
            top.wickets > 0 ? `${top.wickets}/${top.conceded}` : null,
          ]
            .filter(Boolean)
            .join(' & ') || 'Match Impact',
        }
      : null;

    return {
      tossWinnerKey: tossWinner.teamKey,
      tossWinnerName: tossWinner.franchiseName,
      tossDecision,
      innings: inningsList,
      winnerTeamKey,
      winnerTeamName,
      isTie,
      isDraw,
      superOverPlayed,
      superOverSummary,
      resultSummary,
      playerOfMatch,
      simulationLog: log,
    };
  }

  // ---- Project Visible Slice Based on revealedBallIndex ----
  projectMatchState(params: {
    id: string;
    tournamentId: string;
    tournamentName: string;
    stageCode: string;
    stageLabel: string;
    matchNumber: number;
    cricketFormat: CricketFormat;
    homeTeam: TournamentTeamEntry;
    awayTeam: TournamentTeamEntry;
    venue: VenueProfile;
    pitchType: PitchType;
    weatherCondition: WeatherCondition;
    status: 'scheduled' | 'toss' | 'in_progress' | 'completed';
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
  }): MatchCenterState {
    const rules = this.config.formatRules[params.cricketFormat];
    const totalDeliveries = params.computedInnings.reduce((acc, i) => acc + i.deliveries.length, 0);
    const revealed = clamp(params.revealedBallIndex, 0, totalDeliveries);

    if (params.status === 'scheduled' || params.computedInnings.length === 0) {
      return {
        id: params.id,
        tournamentId: params.tournamentId,
        tournamentName: params.tournamentName,
        stageCode: params.stageCode,
        stageLabel: params.stageLabel,
        matchNumber: params.matchNumber,
        cricketFormat: params.cricketFormat,
        homeTeam: params.homeTeam,
        awayTeam: params.awayTeam,
        venue: params.venue,
        pitchType: params.pitchType,
        weatherCondition: params.weatherCondition,
        status: params.status,
        presentationMode: params.presentationMode,
        deterministicSeed: params.deterministicSeed,
        tossWinnerKey: params.tossWinnerKey,
        tossWinnerName: params.tossWinnerName,
        tossDecision: params.tossDecision,
        currentInningsNumber: 1,
        revealedBallIndex: 0,
        totalComputedDeliveries: totalDeliveries,
        isResultLocked: params.isResultLocked,
        winnerTeamKey: null,
        winnerTeamName: null,
        isTie: false,
        isDraw: false,
        superOverPlayed: false,
        superOverSummary: null,
        resultSummary: null,
        playerOfMatch: null,
        userTactics: params.userTactics,
        canAdjustTacticsNow: true,
        liveSnapshot: null,
        innings: [],
        simulationLog: params.simulationLog,
        completedAt: null,
        updatedAt: params.updatedAt,
      };
    }

    // If fully completed & revealed, return full authoritative innings directly
    let remaining = revealed;
    const visibleInnings: MatchInningsState[] = [];
    let currentInningsNumber = 1;
    let liveSnapshot: MatchCenterState['liveSnapshot'] = null;
    let canAdjustTacticsNow = params.status !== 'completed';

    for (const fullInn of params.computedInnings) {
      if (remaining <= 0 && visibleInnings.length > 0) break;
      const takeCount = Math.min(fullInn.deliveries.length, Math.max(0, remaining));
      remaining -= takeCount;
      currentInningsNumber = fullInn.inningsNumber;

      if (takeCount === fullInn.deliveries.length && (revealed >= totalDeliveries || remaining > 0 || takeCount > 0)) {
        // Reconstruct partial or complete innings cleanly
      }

      const slice = fullInn.deliveries.slice(0, takeCount);
      if (takeCount === fullInn.deliveries.length) {
        visibleInnings.push(fullInn);
        if (slice.length > 0) {
          const last = slice[slice.length - 1];
          liveSnapshot = {
            inningsNumber: fullInn.inningsNumber,
            battingTeamKey: fullInn.battingTeamKey,
            battingTeamName: fullInn.battingTeamName,
            bowlingTeamKey: fullInn.bowlingTeamKey,
            bowlingTeamName: fullInn.bowlingTeamName,
            scoreDisplay: `${fullInn.totalRuns}/${fullInn.wicketsLost}`,
            oversDisplay: fullInn.oversDisplay,
            runRate: fullInn.runRate,
            targetRuns: fullInn.targetRuns,
            requiredRunRate: fullInn.requiredRunRate,
            runsNeeded:
              fullInn.targetRuns !== null ? Math.max(0, fullInn.targetRuns - fullInn.totalRuns) : null,
            ballsRemaining:
              rules.maxOversPerInnings !== null
                ? Math.max(0, rules.maxOversPerInnings * 6 - fullInn.legalBalls)
                : null,
            striker: fullInn.battingCard.find((b) => b.playerId === last.strikerId) ?? null,
            nonStriker: fullInn.battingCard.find((b) => b.playerId === last.nonStrikerId) ?? null,
            currentBowler: fullInn.bowlingCard.find((b) => b.playerId === last.bowlerId) ?? null,
            currentPartnership:
              fullInn.partnerships[fullInn.partnerships.length - 1] ?? null,
            recentBalls: slice.slice(-12),
            latestEvent: last,
          };
        }
        continue;
      }

      // Partial innings slice reconstruction
      const battingTeam =
        fullInn.battingTeamKey === params.homeTeam.teamKey ? params.homeTeam : params.awayTeam;
      const bowlingTeam =
        fullInn.bowlingTeamKey === params.homeTeam.teamKey ? params.homeTeam : params.awayTeam;

      const batCards = new Map<string, MatchBatterInnings>();
      for (const p of [...battingTeam.playingXI].sort((a, b) => a.battingOrder - b.battingOrder)) {
        batCards.set(p.playerId, {
          battingOrder: p.battingOrder,
          playerId: p.playerId,
          playerName: p.fullName,
          primaryRole: p.primaryRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: false,
          dismissalText: 'did not bat',
        });
      }
      const bowlCards = new Map<string, MatchBowlerFigures>();
      for (const b of bowlingTeam.playingXI) {
        bowlCards.set(b.playerId, {
          playerId: b.playerId,
          playerName: b.fullName,
          bowlingStyle: b.bowlingStyle,
          legalBalls: 0,
          oversDisplay: '0.0',
          maidens: 0,
          runsConceded: 0,
          wickets: 0,
          economy: 0,
          wides: 0,
          noBalls: 0,
        });
      }

      let runs = 0;
      let wkts = 0;
      let legal = 0;
      const extras = { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 };
      const fow: MatchFallOfWicket[] = [];
      const oversMap = new Map<number, MatchDeliveryEvent[]>();
      const partnerships: MatchPartnership[] = [];
      let curP: MatchPartnership | null = null;

      for (const ev of slice) {
        runs += ev.runsBatter + ev.runsExtras;
        if (ev.isLegalDelivery) legal += 1;
        if (ev.extraType === 'wide') {
          extras.wides += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === 'no_ball') {
          extras.noBalls += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === 'bye') {
          extras.byes += ev.runsExtras;
          extras.total += ev.runsExtras;
        } else if (ev.extraType === 'leg_bye') {
          extras.legByes += ev.runsExtras;
          extras.total += ev.runsExtras;
        }

        const sc = batCards.get(ev.strikerId);
        if (sc) {
          if (ev.extraType !== 'wide') sc.balls += 1;
          sc.runs += ev.runsBatter;
          if (ev.isBoundaryFour) sc.fours += 1;
          if (ev.isBoundarySix) sc.sixes += 1;
          sc.dismissalText = 'not out';
        }
        const nsc = batCards.get(ev.nonStrikerId);
        if (nsc && nsc.dismissalText === 'did not bat') nsc.dismissalText = 'not out';

        const bc = bowlCards.get(ev.bowlerId);
        if (bc) {
          if (ev.isLegalDelivery) bc.legalBalls += 1;
          bc.runsConceded +=
            ev.runsBatter + (ev.extraType === 'wide' || ev.extraType === 'no_ball' ? ev.runsExtras : 0);
          if (ev.extraType === 'wide') bc.wides += 1;
          if (ev.extraType === 'no_ball') bc.noBalls += 1;
          if (ev.isWicket && ev.dismissalType !== 'run_out') bc.wickets += 1;
        }

        if (!curP) {
          curP = {
            wicketNumber: wkts + 1,
            batter1Name: ev.strikerName,
            batter2Name: ev.nonStrikerName,
            runs: 0,
            balls: 0,
          };
        }
        curP.runs += ev.runsBatter + ev.runsExtras;
        if (ev.isLegalDelivery) curP.balls += 1;

        if (ev.isWicket) {
          wkts += 1;
          const fullBat = fullInn.battingCard.find((b) => b.playerId === (ev.dismissedPlayerId ?? ev.strikerId));
          const card = batCards.get(ev.dismissedPlayerId ?? ev.strikerId);
          if (card) {
            card.isOut = true;
            card.dismissalText = fullBat?.dismissalText ?? 'out';
          }
          fow.push({
            wicketNumber: wkts,
            scoreAtFall: runs,
            oversDisplay: ballsToOversDisplay(legal),
            playerId: ev.dismissedPlayerId ?? ev.strikerId,
            playerName: ev.dismissedPlayerName ?? ev.strikerName,
            dismissalText: card?.dismissalText ?? 'out',
          });
          partnerships.push(curP);
          curP = null;
        }

        const arr = oversMap.get(ev.overNumber) ?? [];
        arr.push(ev);
        oversMap.set(ev.overNumber, arr);
      }

      if (curP) partnerships.push(curP);

      const overs: MatchOverSummary[] = Array.from(oversMap.entries()).map(([oNum, list]) => {
        const lastEv = list[list.length - 1];
        const oRuns = list.reduce((acc, d) => acc + d.runsBatter + d.runsExtras, 0);
        const oWkts = list.filter((d) => d.isWicket).length;
        const legalInO = list.filter((d) => d.isLegalDelivery).length;
        if (legalInO === 6 && oRuns === 0) {
          const bc = bowlCards.get(list[0].bowlerId);
          if (bc) bc.maidens += 1;
        }
        return {
          overNumber: oNum,
          inningsNumber: fullInn.inningsNumber,
          bowlerId: list[0].bowlerId,
          bowlerName: list[0].bowlerName,
          runsInOver: oRuns,
          wicketsInOver: oWkts,
          scoreAfterOver: `${lastEv.cumulativeRuns}/${lastEv.cumulativeWickets}`,
          ballLabels: list.map((d) => d.overBallLabel),
          deliveries: list,
        };
      });

      const battingCard = Array.from(batCards.values()).map((c) => ({
        ...c,
        strikeRate: c.balls > 0 ? Math.round((c.runs / c.balls) * 1000) / 10 : 0,
      }));
      const bowlingCard = Array.from(bowlCards.values())
        .filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0)
        .map((b) => ({
          ...b,
          oversDisplay: ballsToOversDisplay(b.legalBalls),
          economy:
            b.legalBalls > 0 ? Math.round((b.runsConceded / (b.legalBalls / 6)) * 100) / 100 : 0,
        }));

      const floatOvers = Math.max(0.166, ballsToFloatOvers(legal));
      const runRate = Math.round((runs / floatOvers) * 100) / 100;
      let requiredRunRate: number | null = null;
      let ballsRemaining: number | null = null;
      if (fullInn.targetRuns !== null && rules.maxOversPerInnings !== null) {
        ballsRemaining = Math.max(0, rules.maxOversPerInnings * 6 - legal);
        requiredRunRate =
          runs >= fullInn.targetRuns
            ? 0
            : Math.round((((fullInn.targetRuns - runs) * 6) / Math.max(1, ballsRemaining)) * 100) / 100;
      } else if (rules.maxOversPerInnings !== null) {
        ballsRemaining = Math.max(0, rules.maxOversPerInnings * 6 - legal);
      }

      const partialInn: MatchInningsState = {
        inningsNumber: fullInn.inningsNumber,
        battingTeamKey: fullInn.battingTeamKey,
        battingTeamName: fullInn.battingTeamName,
        bowlingTeamKey: fullInn.bowlingTeamKey,
        bowlingTeamName: fullInn.bowlingTeamName,
        totalRuns: runs,
        wicketsLost: wkts,
        legalBalls: legal,
        oversDisplay: ballsToOversDisplay(legal),
        extras,
        targetRuns: fullInn.targetRuns,
        runRate,
        requiredRunRate,
        allOut: wkts >= 10,
        declared: false,
        battingCard,
        bowlingCard,
        fallOfWickets: fow,
        partnerships,
        overs,
        deliveries: slice,
      };
      visibleInnings.push(partialInn);

      const lastEv = slice[slice.length - 1] ?? null;
      canAdjustTacticsNow = params.status !== 'completed' && (legal % 6 === 0);
      liveSnapshot = {
        inningsNumber: partialInn.inningsNumber,
        battingTeamKey: partialInn.battingTeamKey,
        battingTeamName: partialInn.battingTeamName,
        bowlingTeamKey: partialInn.bowlingTeamKey,
        bowlingTeamName: partialInn.bowlingTeamName,
        scoreDisplay: `${runs}/${wkts}`,
        oversDisplay: partialInn.oversDisplay,
        runRate,
        targetRuns: partialInn.targetRuns,
        requiredRunRate,
        runsNeeded: partialInn.targetRuns !== null ? Math.max(0, partialInn.targetRuns - runs) : null,
        ballsRemaining,
        striker: lastEv ? battingCard.find((b) => b.playerId === lastEv.strikerId) ?? null : battingCard[0] ?? null,
        nonStriker:
          lastEv ? battingCard.find((b) => b.playerId === lastEv.nonStrikerId) ?? null : battingCard[1] ?? null,
        currentBowler: lastEv ? bowlingCard.find((b) => b.playerId === lastEv.bowlerId) ?? null : null,
        currentPartnership: partnerships[partnerships.length - 1] ?? null,
        recentBalls: slice.slice(-12),
        latestEvent: lastEv,
      };
    }

    const isCompleted = params.status === 'completed';

    return {
      id: params.id,
      tournamentId: params.tournamentId,
      tournamentName: params.tournamentName,
      stageCode: params.stageCode,
      stageLabel: params.stageLabel,
      matchNumber: params.matchNumber,
      cricketFormat: params.cricketFormat,
      homeTeam: params.homeTeam,
      awayTeam: params.awayTeam,
      venue: params.venue,
      pitchType: params.pitchType,
      weatherCondition: params.weatherCondition,
      status: params.status,
      presentationMode: params.presentationMode,
      deterministicSeed: params.deterministicSeed,
      tossWinnerKey: params.tossWinnerKey,
      tossWinnerName: params.tossWinnerName,
      tossDecision: params.tossDecision,
      currentInningsNumber,
      revealedBallIndex: revealed,
      totalComputedDeliveries: totalDeliveries,
      isResultLocked: params.isResultLocked,
      winnerTeamKey: isCompleted ? params.winnerTeamKey : null,
      winnerTeamName: isCompleted ? params.winnerTeamName : null,
      isTie: isCompleted ? params.isTie : false,
      isDraw: isCompleted ? params.isDraw : false,
      superOverPlayed: isCompleted ? params.superOverPlayed : false,
      superOverSummary: isCompleted ? params.superOverSummary : null,
      resultSummary: isCompleted ? params.resultSummary : null,
      playerOfMatch: isCompleted ? params.playerOfMatch : null,
      userTactics: params.userTactics,
      canAdjustTacticsNow,
      liveSnapshot,
      innings: visibleInnings,
      simulationLog: isCompleted ? params.simulationLog : params.simulationLog.slice(0, 1),
      completedAt: params.completedAt,
      updatedAt: params.updatedAt,
    };
  }
}

export const matchSimulationEngine = new MatchSimulationEngine();
