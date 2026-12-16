import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW } from '../src/data/phase01Catalog.ts';
import {
  calculatePlayerRatings,
  CRICKET_COUNTRIES,
  normalizeAttributes,
  PLAYER_ROLES,
} from '../src/lib/ratingsEngine.ts';
import type {
  AdminUser,
  BattingHand,
  BowlingArm,
  CareerAdminConfig,
  CareerFranchiseTier,
  CareerFranchiseTierRule,
  CareerPlayerAttributeDelta,
  CareerPlayerDevelopmentLog,
  CareerPlayerLifecycleState,
  CareerPlayerRetirementRecord,
  CareerPlayerSeasonEntry,
  PlayerAttributes,
  PlayerRecord,
  PlayerRole,
  PublicPlayerProfile,
  RatingWeightConfig,
  TeamPhilosophy,
} from '../src/types/domain.ts';
import { playerStore } from './playerStore.ts';

export const DEFAULT_CAREER_ADMIN_CONFIG: CareerAdminConfig = {
  seasonMatchXpWin: 140,
  seasonMatchXpLoss: 55,
  championshipReputationBonus: 320,
  playoffReputationBonus: 130,
  woodenSpoonReputationPenalty: -45,
  allowManualSeasonAdvance: true,
  lifecycle: {
    developmentAgeMin: 17,
    developmentAgeMax: 24,
    peakAgeMin: 25,
    peakAgeMax: 30,
    declineAgeMin: 31,
    declineAgeMax: 38,
    retirementAgeMin: 34,
    retirementAgeMax: 41,
    maxAnnualGain: 6,
    maxAnnualDecline: 5,
    trainingImpactWeight: 1.0,
    matchParticipationWeight: 1.0,
    autoRetireOnExtremeAge: true,
  },
  youthIntake: {
    enabled: true,
    prospectsPerIntake: 4,
    minAge: 17,
    maxAge: 21,
    maxStartingOvr: 68,
    minPotential: 76,
    maxPotential: 92,
    requireAdminApproval: true,
  },
  franchiseTiers: [
    {
      tier: 'Emerging Franchise',
      minReputation: 0,
      minSeasonsPlayed: 0,
      minChampionships: 0,
      badgeLabel: 'Tier I · Expansion Charter',
    },
    {
      tier: 'Rising Contender',
      minReputation: 250,
      minSeasonsPlayed: 1,
      minChampionships: 0,
      badgeLabel: 'Tier II · Playoff Challenger',
    },
    {
      tier: 'Established Franchise',
      minReputation: 650,
      minSeasonsPlayed: 2,
      minChampionships: 0,
      badgeLabel: 'Tier III · League Regular',
    },
    {
      tier: 'Elite Franchise',
      minReputation: 1200,
      minSeasonsPlayed: 3,
      minChampionships: 1,
      badgeLabel: 'Tier IV · Title Powerhouse',
    },
    {
      tier: 'Legendary Franchise',
      minReputation: 2100,
      minSeasonsPlayed: 5,
      minChampionships: 2,
      badgeLabel: 'Tier V · Hall of Dynasty',
    },
  ],
  retentionRules: [
    {
      leagueCode: 'AUS',
      leagueName: 'Southern Bash Championship',
      maxRetentions: 4,
      retentionFeePct: 12,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20,
    },
    {
      leagueCode: 'WI',
      leagueName: 'Caribbean Isles Trophy',
      maxRetentions: 3,
      retentionFeePct: 10,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 25,
    },
    {
      leagueCode: 'ZAF',
      leagueName: 'Cape Diamond Twenty',
      maxRetentions: 4,
      retentionFeePct: 11,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20,
    },
    {
      leagueCode: 'PAK',
      leagueName: 'Crescent Super League',
      maxRetentions: 4,
      retentionFeePct: 12,
      baseContractSeasons: 2,
      allowRtm: true,
      purseRolloverPct: 20,
    },
    {
      leagueCode: 'ENG',
      leagueName: 'Albion 100-Ball Series',
      maxRetentions: 3,
      retentionFeePct: 14,
      baseContractSeasons: 2,
      allowRtm: false,
      purseRolloverPct: 15,
    },
    {
      leagueCode: 'IND',
      leagueName: 'Premier Heritage League',
      maxRetentions: 5,
      retentionFeePct: 12,
      baseContractSeasons: 3,
      allowRtm: true,
      purseRolloverPct: 25,
    },
  ],
  leagueUnlockRules: [
    {
      leagueCode: 'AUS',
      leagueName: 'Southern Bash Championship',
      conditionType: 'starter',
      targetValue: 0,
      description: 'Open starter circuit available immediately for new franchise owners.',
      isActive: true,
    },
    {
      leagueCode: 'WI',
      leagueName: 'Caribbean Isles Trophy',
      conditionType: 'season_complete',
      targetValue: 1,
      description: 'Complete at least 1 full Career Season in any circuit.',
      isActive: true,
    },
    {
      leagueCode: 'ZAF',
      leagueName: 'Cape Diamond Twenty',
      conditionType: 'qualify_playoffs',
      targetValue: 1,
      description: 'Qualify for the Playoffs in at least 1 Career Season.',
      isActive: true,
    },
    {
      leagueCode: 'PAK',
      leagueName: 'Crescent Super League',
      conditionType: 'reputation_threshold',
      targetValue: 450,
      description: 'Reach 450 Franchise Reputation within your career.',
      isActive: true,
    },
    {
      leagueCode: 'ENG',
      leagueName: 'Albion 100-Ball Series',
      conditionType: 'win_championship',
      targetValue: 1,
      description: 'Lift at least 1 Career League Championship trophy.',
      isActive: true,
    },
    {
      leagueCode: 'IND',
      leagueName: 'Premier Heritage League',
      conditionType: 'career_level',
      targetValue: 4,
      description: 'Reach Owner Career Level 4 (or win 2 championships) to enter the flagship tier.',
      isActive: true,
    },
  ],
  updatedByEmail: null,
  updatedAt: new Date().toISOString(),
};

function deterministicFloat(seed: string): number {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const intVal = hash.readUInt32BE(0);
  return intVal / 0xffffffff;
}

export function evaluateFranchiseTier(
  reputation: number,
  seasonsPlayed: number,
  championships: number,
  tiers: CareerFranchiseTierRule[],
): CareerFranchiseTier {
  const sorted = [...tiers].sort((a, b) => b.minReputation - a.minReputation);
  for (const rule of sorted) {
    if (
      reputation >= rule.minReputation &&
      seasonsPlayed >= rule.minSeasonsPlayed &&
      championships >= rule.minChampionships
    ) {
      return rule.tier;
    }
  }
  return 'Emerging Franchise';
}

export function createInitialPlayerLifecycleState(
  player: PublicPlayerProfile,
): CareerPlayerLifecycleState {
  return {
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    nationality: player.nationality,
    baseAge: Math.max(17, player.age || 23),
    effectiveAge: Math.max(17, player.age || 23),
    attributeDeltas: {},
    currentOverallRating: player.ratings.overallRating,
    currentBattingRating: player.ratings.battingRating,
    currentBowlingRating: player.ratings.bowlingRating,
    currentFieldingRating: player.ratings.fieldingRating,
    potential: player.form.potential || Math.min(96, player.ratings.overallRating + 8),
    formModifier: 0,
    experienceAdded: 0,
    injuryCount: 0,
    seasonsPlayed: 0,
    franchisesRepresented: [],
    auctionPurchaseHistory: [],
    careerMatches: 0,
    careerRuns: 0,
    careerBallsFaced: 0,
    careerWickets: 0,
    careerRunsConceded: 0,
    careerLegalBallsBowled: 0,
    highestScore: 0,
    bestBowlingWickets: 0,
    bestBowlingRuns: 0,
    championshipsWon: 0,
    awards: [],
    seasonHistory: [],
    developmentLogs: [],
    isRetired: false,
    retiredSeason: null,
    retirementReason: null,
    tributeSummary: null,
  };
}

export function applyDeltasToPlayerProfile(
  player: PublicPlayerProfile,
  state: CareerPlayerLifecycleState | undefined,
  ratingConfig?: RatingWeightConfig,
): PublicPlayerProfile {
  if (!state) return player;
  const mergedAttrs: Partial<PlayerAttributes> = { ...player.attributes };
  for (const [k, delta] of Object.entries(state.attributeDeltas)) {
    const key = k as keyof PlayerAttributes;
    const baseVal = Number(player.attributes[key] ?? 50);
    mergedAttrs[key] = Math.max(5, Math.min(99, Math.round(baseVal + Number(delta ?? 0))));
  }
  const normalized = normalizeAttributes(mergedAttrs, player.primaryRole);
  const ratings = calculatePlayerRatings(player.primaryRole, normalized, ratingConfig);
  return {
    ...player,
    age: state.effectiveAge,
    attributes: normalized,
    ratings,
  };
}

const ATTRIBUTE_LABELS: Partial<Record<keyof PlayerAttributes, string>> = {
  battingSkill: 'Batting Skill',
  powerHitting: 'Power Hitting',
  battingConsistency: 'Batting Consistency',
  timing: 'Shot Timing',
  finishingAbility: 'Finishing Ability',
  bowlingSkill: 'Bowling Skill',
  bowlingAccuracy: 'Bowling Accuracy',
  variations: 'Bowling Variations',
  economyControl: 'Economy Control',
  wicketTakingAbility: 'Strike Wicket Threat',
  fitness: 'Physical Fitness',
  stamina: 'Match Stamina',
  experience: 'Match Experience',
  pressureHandling: 'Pressure Composure',
  leadership: 'On-Field Leadership',
};

export function evaluatePlayerSeasonProgression(params: {
  player: PublicPlayerProfile;
  state: CareerPlayerLifecycleState;
  seasonEntry: CareerPlayerSeasonEntry | null;
  philosophy: TeamPhilosophy;
  config: CareerAdminConfig;
  ratingConfig: RatingWeightConfig;
  seasonNumber: number;
  careerId: string;
}): {
  nextState: CareerPlayerLifecycleState;
  devLog: CareerPlayerDevelopmentLog;
} {
  const { player, state, seasonEntry, philosophy, config, ratingConfig, seasonNumber, careerId } = params;
  const prevProfile = applyDeltasToPlayerProfile(player, state, ratingConfig);
  const ageBefore = state.effectiveAge;
  const ageNext = ageBefore + 1;
  const lc = config.lifecycle;

  const isDev = ageBefore <= lc.developmentAgeMax;
  const isPeak = ageBefore >= lc.peakAgeMin && ageBefore <= lc.peakAgeMax;
  const phaseLabel: CareerPlayerDevelopmentLog['phaseLabel'] = isDev
    ? 'Developing'
    : isPeak
      ? 'Peak'
      : ageBefore >= lc.retirementAgeMin
        ? 'Retiring'
        : 'Declining';

  const matches = seasonEntry?.matches ?? 0;
  const runs = seasonEntry?.runs ?? 0;
  const wickets = seasonEntry?.wickets ?? 0;
  const roll = deterministicFloat(`${careerId}:${seasonNumber}:${player.id}:prog`);
  const potentialGap = Math.max(0, state.potential - prevProfile.ratings.overallRating);

  // Determine key attributes for player's role
  const roleAttrs: Array<keyof PlayerAttributes> =
    player.primaryRole === 'Batter' || player.primaryRole === 'Wicketkeeper Batter'
      ? ['battingSkill', 'timing', 'battingConsistency', 'powerHitting', 'pressureHandling']
      : player.primaryRole === 'Fast Bowler' || player.primaryRole === 'Spin Bowler'
        ? ['bowlingSkill', 'bowlingAccuracy', 'wicketTakingAbility', 'economyControl', 'variations']
        : ['battingSkill', 'bowlingSkill', 'timing', 'economyControl', 'pressureHandling'];

  const nextDeltas: Partial<Record<keyof PlayerAttributes, number>> = { ...state.attributeDeltas };
  const changes: CareerPlayerAttributeDelta[] = [];

  const adjustAttr = (attr: keyof PlayerAttributes, delta: number, reason: string) => {
    if (delta === 0) return;
    const prevAttrVal = prevProfile.attributes[attr];
    const boundedDelta =
      delta > 0
        ? Math.min(lc.maxAnnualGain, delta)
        : -Math.min(lc.maxAnnualDecline, Math.abs(delta));
    const currentShift = Number(nextDeltas[attr] ?? 0);
    const nextAttrVal = Math.max(8, Math.min(98, prevAttrVal + boundedDelta));
    const actualDiff = nextAttrVal - prevAttrVal;
    if (actualDiff === 0) return;
    nextDeltas[attr] = currentShift + actualDiff;
    changes.push({
      attribute: attr,
      label: ATTRIBUTE_LABELS[attr] ?? attr,
      before: prevAttrVal,
      after: nextAttrVal,
      reason,
    });
  };

  // Match experience & tactical composure always edge up with active appearances
  if (matches >= 2) {
    adjustAttr(
      'experience',
      matches >= 5 ? 2 : 1,
      `Gained tactical composure across ${matches} competitive appearances.`,
    );
  }

  const youthBoost = philosophy === 'Youth development' ? 1.25 : 1.0;
  const perfBonus =
    runs >= 180 || wickets >= 8 ? 2 : runs >= 90 || wickets >= 4 ? 1 : 0;

  if (isDev) {
    if (potentialGap <= 1 && roll < 0.45 && perfBonus === 0) {
      // Natural plateau — not everyone blindly improves
      adjustAttr('fitness', roll < 0.2 ? -1 : 1, 'Off-season conditioning cycle with minor variance.');
    } else {
      const baseGain = Math.max(
        1,
        Math.min(
          lc.maxAnnualGain,
          Math.round((1 + (potentialGap >= 10 ? 2 : 1) * youthBoost * lc.trainingImpactWeight + perfBonus * 0.6) * (0.7 + roll * 0.5)),
        ),
      );
      const primary = roleAttrs[0];
      const secondary = roleAttrs[1];
      adjustAttr(primary, Math.min(lc.maxAnnualGain, baseGain), 'Structured youth academy skill progression.');
      if (matches > 0 || roll > 0.35) {
        adjustAttr(
          secondary,
          Math.max(1, Math.round(baseGain * 0.65)),
          matches > 0 ? 'Match-exposure refinement in primary discipline.' : 'Pre-season technical camp.',
        );
      }
      if (perfBonus > 0) {
        adjustAttr('pressureHandling', perfBonus, 'Standout seasonal output under pressure.');
      }
    }
  } else if (isPeak) {
    if (perfBonus > 0) {
      adjustAttr(roleAttrs[0], 1, 'Strong seasonal form honed core execution.');
      adjustAttr('pressureHandling', 1, 'Peak-year match awareness.');
    } else if (roll < 0.28) {
      adjustAttr('fitness', -1, 'Minor workload fatigue during peak schedule.');
    } else {
      adjustAttr('leadership', roll > 0.65 ? 1 : 0, 'Senior squad leadership presence.');
    }
  } else {
    // Decline phase (31+)
    const isFastBowler = player.primaryRole === 'Fast Bowler';
    const wearSeverity = Math.min(
      lc.maxAnnualDecline,
      Math.max(1, Math.round((ageBefore - lc.declineAgeMin + 1) * (isFastBowler ? 0.75 : 0.55) + roll * 1.4)),
    );
    adjustAttr('fitness', -wearSeverity, 'Natural physical wear & recovery slowdown.');
    adjustAttr('stamina', -Math.max(1, Math.round(wearSeverity * 0.85)), 'Reduced endurance across back-to-back fixtures.');
    if (ageBefore >= lc.declineAgeMin + 2 || roll < 0.65) {
      adjustAttr(
        roleAttrs[2],
        -Math.max(1, Math.min(lc.maxAnnualDecline, Math.round(wearSeverity * 0.7))),
        isFastBowler ? 'Pace & workload taper in veteran phase.' : 'Gradual aging adjustment.',
      );
    }
    if (matches >= 3) {
      adjustAttr('experience', 1, 'Veteran craft sharpened through match leadership.');
    }
  }

  const nextStateDraft: CareerPlayerLifecycleState = {
    ...state,
    effectiveAge: ageNext,
    attributeDeltas: nextDeltas,
    experienceAdded: state.experienceAdded + (matches >= 2 ? 1 : 0),
    formModifier: perfBonus > 0 ? 2 : roll < 0.25 ? -2 : 0,
  };

  const nextProfile = applyDeltasToPlayerProfile(player, nextStateDraft, ratingConfig);
  const ovrBefore = prevProfile.ratings.overallRating;
  const ovrAfter = nextProfile.ratings.overallRating;

  const explanation =
    changes.length > 0
      ? changes.map((c) => `${c.label} (${c.after > c.before ? '+' : ''}${c.after - c.before})`).join(' · ')
      : `${player.displayName} maintained steady ${phaseLabel.toLowerCase()} baseline at age ${ageNext}.`;

  const devLog: CareerPlayerDevelopmentLog = {
    id: crypto.randomUUID(),
    seasonNumber,
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    effectiveAge: ageNext,
    phaseLabel,
    overallBefore: ovrBefore,
    overallAfter: ovrAfter,
    deltas: changes,
    explanation,
    createdAt: new Date().toISOString(),
  };

  const nextState: CareerPlayerLifecycleState = {
    ...nextStateDraft,
    currentOverallRating: ovrAfter,
    currentBattingRating: nextProfile.ratings.battingRating,
    currentBowlingRating: nextProfile.ratings.bowlingRating,
    currentFieldingRating: nextProfile.ratings.fieldingRating,
    developmentLogs: [devLog, ...state.developmentLogs].slice(0, 12),
  };

  return { nextState, devLog };
}

export function evaluatePlayerRetirement(params: {
  player: PublicPlayerProfile;
  state: CareerPlayerLifecycleState;
  config: CareerAdminConfig;
  seasonNumber: number;
  careerId: string;
}): {
  retired: boolean;
  retirementRecord?: CareerPlayerRetirementRecord;
  nextState: CareerPlayerLifecycleState;
} {
  const { player, state, config, seasonNumber, careerId } = params;
  if (state.isRetired) {
    return { retired: false, nextState: state };
  }

  const lc = config.lifecycle;
  const age = state.effectiveAge;
  const isFastBowler = player.primaryRole === 'Fast Bowler';
  const effectiveRetirementThreshold = isFastBowler
    ? Math.max(lc.retirementAgeMin - 1, 32)
    : lc.retirementAgeMin;

  let shouldRetire = false;
  let reason = '';

  if (lc.autoRetireOnExtremeAge && age >= lc.retirementAgeMax) {
    shouldRetire = true;
    reason = `Reached mandatory league retirement ceiling at age ${age}.`;
  } else if (age >= effectiveRetirementThreshold) {
    const roll = deterministicFloat(`${careerId}:${seasonNumber}:${player.id}:retire`);
    const overThreshold = age - effectiveRetirementThreshold;
    const fitnessPenalty = state.currentOverallRating < 64 ? 0.18 : 0;
    const roleWearBonus = isFastBowler ? 0.12 : 0;
    const probability = Math.min(0.92, 0.22 + overThreshold * 0.16 + fitnessPenalty + roleWearBonus);
    if (roll <= probability) {
      shouldRetire = true;
      reason = isFastBowler
        ? `Concluded an accomplished pace-bowling career at age ${age} after cumulative fast-bowling workload.`
        : state.championshipsWon > 0
          ? `Stepped away on a high note at age ${age} as a ${state.championshipsWon}-time champion.`
          : `Announced retirement from franchise cricket at age ${age}.`;
    }
  }

  if (!shouldRetire) {
    return { retired: false, nextState: state };
  }

  const bestBowl =
    state.bestBowlingWickets > 0
      ? `${state.bestBowlingWickets}/${state.bestBowlingRuns}`
      : '—';

  const tributeSummary =
    state.careerMatches > 0
      ? `${player.fullName} departs after ${state.seasonsPlayed} career season(s), ${state.careerMatches} matches, ${state.careerRuns} runs, and ${state.careerWickets} wickets across ${state.franchisesRepresented.join(', ') || 'franchise cricket'}.`
      : `${player.fullName} retires from professional franchise competition at age ${age} following a respected multi-circuit career.`;

  const retirementRecord: CareerPlayerRetirementRecord = {
    playerId: player.id,
    playerName: player.fullName,
    primaryRole: player.primaryRole,
    nationality: player.nationality,
    retiredSeason: seasonNumber,
    ageAtRetirement: age,
    seasonsPlayed: state.seasonsPlayed,
    franchisesRepresented: state.franchisesRepresented,
    totalMatches: state.careerMatches,
    totalRuns: state.careerRuns,
    totalWickets: state.careerWickets,
    highestScore: state.highestScore,
    bestBowling: bestBowl,
    championshipsWon: state.championshipsWon,
    reason,
    tributeSummary,
    retiredAt: new Date().toISOString(),
  };

  const nextState: CareerPlayerLifecycleState = {
    ...state,
    isRetired: true,
    retiredSeason: seasonNumber,
    retirementReason: reason,
    tributeSummary,
  };

  return { retired: true, retirementRecord, nextState };
}

const YOUTH_FIRST_NAMES = [
  'Aarav',
  'Callum',
  'Zain',
  'Thabo',
  'Shamar',
  'Ollie',
  'Rohan',
  'Lachie',
  'Kusal',
  'Mehedi',
  'Finn',
  'Devon',
  'Pranav',
  'Hamza',
  'Tristan',
  'Reece',
];

const YOUTH_LAST_NAMES = [
  'Kulkarni',
  'Fraser',
  'Qureshi',
  'Mokoena',
  'Joseph',
  'Pope',
  'Deshmukh',
  'Sutherland',
  'Mendis',
  'Miraz',
  'Allen',
  'Conway',
  'Garg',
  'Sohail',
  'Stubbs',
  'Topley',
];

export function generateYouthIntakeBatch(params: {
  config: CareerAdminConfig;
  actor: AdminUser;
  count?: number;
  targetLeagues?: string[];
}): PlayerRecord[] {
  const { config, actor } = params;
  const count = Math.max(1, Math.min(12, Math.round(params.count ?? config.youthIntake.prospectsPerIntake)));
  const minAge = Math.max(16, Math.min(22, config.youthIntake.minAge));
  const maxAge = Math.max(minAge, Math.min(24, config.youthIntake.maxAge));
  const maxStartingOvr = Math.max(52, Math.min(76, config.youthIntake.maxStartingOvr));
  const minPotential = Math.max(maxStartingOvr + 4, Math.min(95, config.youthIntake.minPotential));
  const maxPotential = Math.max(minPotential, Math.min(98, config.youthIntake.maxPotential));

  const created: PlayerRecord[] = [];
  const leagues =
    params.targetLeagues && params.targetLeagues.length > 0
      ? params.targetLeagues
      : GLOBAL_LEAGUES_PREVIEW.map((l) => l.code);

  const nowYear = new Date().getUTCFullYear();
  const ratingCfg = playerStore.getRatingConfig();

  for (let i = 0; i < count; i += 1) {
    const role: PlayerRole = PLAYER_ROLES[(i + crypto.randomInt(0, PLAYER_ROLES.length)) % PLAYER_ROLES.length];
    const age = minAge + crypto.randomInt(0, maxAge - minAge + 1);
    const dobYear = nowYear - age;
    const dob = `${dobYear}-${String(crypto.randomInt(1, 13)).padStart(2, '0')}-${String(crypto.randomInt(10, 28)).padStart(2, '0')}`;
    const country = CRICKET_COUNTRIES[crypto.randomInt(0, Math.min(8, CRICKET_COUNTRIES.length))];

    let fullName = '';
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const fn = YOUTH_FIRST_NAMES[crypto.randomInt(0, YOUTH_FIRST_NAMES.length)];
      const ln = YOUTH_LAST_NAMES[crypto.randomInt(0, YOUTH_LAST_NAMES.length)];
      const suffix = attempt >= 4 ? ` ${String.fromCharCode(65 + crypto.randomInt(0, 26))}.` : '';
      fullName = `${fn}${suffix} ${ln}`;
      break;
    }

    const battingHand: BattingHand = crypto.randomInt(0, 3) === 0 ? 'Left-handed' : 'Right-handed';
    const isSpin = role === 'Spin Bowler';
    const isPace = role === 'Fast Bowler' || role === 'Bowling All-rounder';
    const bowlingArm: BowlingArm =
      role === 'Wicketkeeper Batter'
        ? 'None'
        : crypto.randomInt(0, 3) === 0
          ? 'Left-arm'
          : 'Right-arm';
    const bowlingStyle =
      role === 'Wicketkeeper Batter'
        ? 'None'
        : isSpin
          ? bowlingArm === 'Left-arm'
            ? 'Left-arm orthodox'
            : 'Right-arm leg-break'
          : isPace
            ? `${bowlingArm} fast-medium`
            : `${bowlingArm} medium`;

    // Scale attributes down so initial OVR stays <= maxStartingOvr
    const scaleTarget = maxStartingOvr - crypto.randomInt(2, 9);
    const baseAttrs = normalizeAttributes(undefined, role);
    const scaled: Partial<PlayerAttributes> = {};
    for (const [k, v] of Object.entries(baseAttrs)) {
      const key = k as keyof PlayerAttributes;
      const num = Number(v);
      const ratio = scaleTarget / 72;
      scaled[key] = Math.max(12, Math.min(82, Math.round(num * ratio + crypto.randomInt(-3, 4))));
    }
    // Keep rookie experience realistic
    scaled.experience = crypto.randomInt(18, 36);
    scaled.fitness = crypto.randomInt(74, 88);
    scaled.stamina = crypto.randomInt(72, 86);

    const checkRatings = calculatePlayerRatings(role, scaled, ratingCfg);
    if (checkRatings.overallRating > maxStartingOvr) {
      const trim = checkRatings.overallRating - maxStartingOvr + 1;
      for (const k of Object.keys(scaled) as Array<keyof PlayerAttributes>) {
        scaled[k] = Math.max(10, Number(scaled[k]) - trim);
      }
    }

    const potential = minPotential + crypto.randomInt(0, maxPotential - minPotential + 1);
    const pubStatus = config.youthIntake.requireAdminApproval ? 'pending_review' : 'published';

    try {
      const rec = playerStore.createPlayer(
        {
          fullName,
          displayName: fullName,
          dateOfBirth: dob,
          nationality: country,
          countryOfOrigin: country,
          primaryRole: role,
          secondaryRole: age <= 19 ? 'Academy Graduate' : 'Emerging Talent',
          battingHand,
          bowlingArm,
          bowlingStyle,
          description: `Youth academy intake prospect (${age} yrs) with ${potential} ceiling rating.`,
          biography: `Promoted via the Arena Youth Intake scouting pipeline at age ${age}.`,
          isActive: true,
          publicationStatus: pubStatus,
          adminNotes: `Generated by Youth Intake pipeline (${new Date().toISOString().slice(0, 10)}).`,
          attributes: scaled,
          market: {
            basePriceAmount: 100000,
            basePriceCurrency: 'USD',
            estimatedMarketValue: 220000,
            expectedAuctionDemand: 'Moderate',
            playerTier: 'Standard',
            auctionAvailable: !config.youthIntake.requireAdminApproval,
            preferredFormats: ['T20', 'ODI'],
            overseasClassification: country === 'Australia' || country === 'India' ? 'Domestic' : 'Overseas',
            contractEligibilityNote: 'Youth academy rookie contract eligible.',
          },
          form: {
            currentForm: crypto.randomInt(58, 72),
            recentPerformance: crypto.randomInt(56, 70),
            potential,
            fitnessCondition: 'Match Fit',
            injuryRisk: 'Low',
          },
          eligibleLeagues: leagues,
        },
        actor,
      );
      created.push(rec);
    } catch {
      // ignore rare duplicate identity collision in random generation
    }
  }

  return created;
}
