import type {
  BattingHand,
  BowlingArm,
  PlayerAttributes,
  PlayerRatingsSummary,
  PlayerRole,
  PlayerTier,
  RatingWeightConfig,
  RoleRatingWeights,
} from '../types/domain.ts';

export const PLAYER_ROLES: PlayerRole[] = [
  'Batter',
  'Wicketkeeper Batter',
  'Batting All-rounder',
  'Bowling All-rounder',
  'Fast Bowler',
  'Spin Bowler',
];

export const SECONDARY_ROLES: string[] = [
  'Top-Order Anchor',
  'Explosive Opener',
  'Middle-Order Enforcer',
  'Finisher',
  'Part-Time Spin',
  'Part-Time Seam',
  'Powerplay Enforcer',
  'Death-Over Specialist',
  'Wrist-Spin Attacker',
  'Finger-Spin Controller',
  'Backup Wicketkeeper',
];

export const BATTING_HANDS: BattingHand[] = ['Right-handed', 'Left-handed'];
export const BOWLING_ARMS: BowlingArm[] = ['Right-arm', 'Left-arm', 'None'];

export const BOWLING_STYLES: string[] = [
  'None',
  'Right-arm fast',
  'Right-arm fast-medium',
  'Right-arm medium',
  'Left-arm fast',
  'Left-arm fast-medium',
  'Left-arm medium',
  'Right-arm off-break',
  'Right-arm leg-break',
  'Left-arm orthodox',
  'Left-arm wrist spin',
];

export const PLAYER_TIERS: Array<{ value: PlayerTier; label: string; subtitle: string }> = [
  { value: 'Standard', label: 'Standard', subtitle: 'Domestic Prospect' },
  { value: 'Uncommon', label: 'Uncommon', subtitle: 'Established Player' },
  { value: 'Rare', label: 'Rare', subtitle: 'Star Player' },
  { value: 'Elite', label: 'Elite', subtitle: 'Marquee Player' },
];

export const CRICKET_COUNTRIES: string[] = [
  'India',
  'Australia',
  'England',
  'Pakistan',
  'South Africa',
  'New Zealand',
  'West Indies',
  'Sri Lanka',
  'Bangladesh',
  'Afghanistan',
  'Ireland',
  'Zimbabwe',
  'Netherlands',
  'Scotland',
  'Namibia',
  'Nepal',
  'United States',
  'UAE',
];

export const CRICKET_FORMATS: string[] = ['T20', 'ODI', 'First-Class', '100-Ball'];

export const DEFAULT_ROLE_WEIGHTS: Record<PlayerRole, RoleRatingWeights> = {
  Batter: {
    batting: 0.78,
    bowling: 0.04,
    fielding: 0.09,
    wicketkeeping: 0.0,
    fitnessAndMental: 0.09,
  },
  'Wicketkeeper Batter': {
    batting: 0.62,
    bowling: 0.0,
    fielding: 0.06,
    wicketkeeping: 0.24,
    fitnessAndMental: 0.08,
  },
  'Batting All-rounder': {
    batting: 0.54,
    bowling: 0.30,
    fielding: 0.08,
    wicketkeeping: 0.0,
    fitnessAndMental: 0.08,
  },
  'Bowling All-rounder': {
    batting: 0.32,
    bowling: 0.52,
    fielding: 0.08,
    wicketkeeping: 0.0,
    fitnessAndMental: 0.08,
  },
  'Fast Bowler': {
    batting: 0.07,
    bowling: 0.77,
    fielding: 0.07,
    wicketkeeping: 0.0,
    fitnessAndMental: 0.09,
  },
  'Spin Bowler': {
    batting: 0.08,
    bowling: 0.76,
    fielding: 0.07,
    wicketkeeping: 0.0,
    fitnessAndMental: 0.09,
  },
};

export function clampRating(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || Number.isNaN(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function calculateAge(dateOfBirth: string): number {
  const parsed = new Date(dateOfBirth);
  if (Number.isNaN(parsed.getTime())) return 0;
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < parsed.getUTCDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

export function computeAgeCategory(age: number): string {
  if (age <= 21) return 'Emerging Prospect';
  if (age <= 25) return 'Developing';
  if (age <= 31) return 'Prime';
  if (age <= 35) return 'Veteran';
  return 'Senior Campaigner';
}

export function computeDefaultAttributesForRole(role: PlayerRole): PlayerAttributes {
  const isBatter = role === 'Batter' || role === 'Wicketkeeper Batter';
  const isKeeper = role === 'Wicketkeeper Batter';
  const isPace = role === 'Fast Bowler' || role === 'Bowling All-rounder';
  const isSpin = role === 'Spin Bowler';

  return {
    battingSkill: isBatter ? 72 : role === 'Batting All-rounder' ? 68 : role === 'Bowling All-rounder' ? 52 : 28,
    powerHitting: isBatter ? 68 : role.includes('All-rounder') ? 64 : 30,
    battingConsistency: isBatter ? 70 : role.includes('All-rounder') ? 60 : 28,
    timing: isBatter ? 72 : role.includes('All-rounder') ? 62 : 28,
    againstPace: isBatter ? 70 : role.includes('All-rounder') ? 60 : 28,
    againstSpin: isBatter ? 68 : role.includes('All-rounder') ? 58 : 26,
    finishingAbility: isBatter ? 65 : role.includes('All-rounder') ? 62 : 30,
    runningBetweenWickets: 66,

    bowlingSkill: isPace || isSpin ? 74 : role === 'Batting All-rounder' ? 58 : 20,
    paceOrSpinQuality: isPace || isSpin ? 72 : role.includes('All-rounder') ? 60 : 20,
    bowlingAccuracy: isPace || isSpin ? 70 : role.includes('All-rounder') ? 60 : 22,
    swing: isPace ? 64 : 18,
    seam: isPace ? 65 : 18,
    variations: isSpin ? 74 : isPace ? 60 : role.includes('All-rounder') ? 56 : 20,
    yorkerAbility: isPace ? 64 : 22,
    deathBowling: isPace ? 64 : isSpin ? 58 : 20,
    powerplayBowling: isPace ? 66 : isSpin ? 56 : 20,
    economyControl: isPace || isSpin ? 68 : role.includes('All-rounder') ? 58 : 24,
    wicketTakingAbility: isPace || isSpin ? 72 : role.includes('All-rounder') ? 60 : 20,

    fieldingSkill: 65,
    catching: 66,
    groundFielding: 65,
    throwingAccuracy: 64,
    wicketkeepingSkill: isKeeper ? 76 : 15,

    fitness: 72,
    stamina: 70,
    experience: 55,
    pressureHandling: 62,
    leadership: 50,
  };
}

export function normalizeAttributes(
  input: Partial<PlayerAttributes> | undefined,
  role: PlayerRole,
): PlayerAttributes {
  const defaults = computeDefaultAttributesForRole(role);
  const src = input ?? {};
  return {
    battingSkill: clampRating(src.battingSkill, defaults.battingSkill),
    powerHitting: clampRating(src.powerHitting, defaults.powerHitting),
    battingConsistency: clampRating(src.battingConsistency, defaults.battingConsistency),
    timing: clampRating(src.timing, defaults.timing),
    againstPace: clampRating(src.againstPace, defaults.againstPace),
    againstSpin: clampRating(src.againstSpin, defaults.againstSpin),
    finishingAbility: clampRating(src.finishingAbility, defaults.finishingAbility),
    runningBetweenWickets: clampRating(src.runningBetweenWickets, defaults.runningBetweenWickets),

    bowlingSkill: clampRating(src.bowlingSkill, defaults.bowlingSkill),
    paceOrSpinQuality: clampRating(src.paceOrSpinQuality, defaults.paceOrSpinQuality),
    bowlingAccuracy: clampRating(src.bowlingAccuracy, defaults.bowlingAccuracy),
    swing: clampRating(src.swing, defaults.swing),
    seam: clampRating(src.seam, defaults.seam),
    variations: clampRating(src.variations, defaults.variations),
    yorkerAbility: clampRating(src.yorkerAbility, defaults.yorkerAbility),
    deathBowling: clampRating(src.deathBowling, defaults.deathBowling),
    powerplayBowling: clampRating(src.powerplayBowling, defaults.powerplayBowling),
    economyControl: clampRating(src.economyControl, defaults.economyControl),
    wicketTakingAbility: clampRating(src.wicketTakingAbility, defaults.wicketTakingAbility),

    fieldingSkill: clampRating(src.fieldingSkill, defaults.fieldingSkill),
    catching: clampRating(src.catching, defaults.catching),
    groundFielding: clampRating(src.groundFielding, defaults.groundFielding),
    throwingAccuracy: clampRating(src.throwingAccuracy, defaults.throwingAccuracy),
    wicketkeepingSkill: clampRating(src.wicketkeepingSkill, defaults.wicketkeepingSkill),

    fitness: clampRating(src.fitness, defaults.fitness),
    stamina: clampRating(src.stamina, defaults.stamina),
    experience: clampRating(src.experience, defaults.experience),
    pressureHandling: clampRating(src.pressureHandling, defaults.pressureHandling),
    leadership: clampRating(src.leadership, defaults.leadership),
  };
}

export function calculatePlayerRatings(
  role: PlayerRole,
  rawAttrs: Partial<PlayerAttributes>,
  config?: RatingWeightConfig,
): PlayerRatingsSummary {
  const warnings: string[] = [];
  const version = config?.versionTag ?? 'v1.0';
  const weights = config?.roleWeights?.[role] ?? DEFAULT_ROLE_WEIGHTS[role];

  const attrs = normalizeAttributes(rawAttrs, role);

  // Check for missing critical role attributes in the raw payload
  if (role === 'Batter' || role === 'Wicketkeeper Batter' || role === 'Batting All-rounder') {
    const coreBatKeys: Array<keyof PlayerAttributes> = [
      'battingSkill',
      'battingConsistency',
      'powerHitting',
      'timing',
      'againstPace',
      'againstSpin',
    ];
    const missing = coreBatKeys.filter((k) => typeof rawAttrs[k] !== 'number' || (rawAttrs[k] as number) <= 0);
    if (missing.length > 0) {
      warnings.push(`Missing or zeroed batting attributes: ${missing.join(', ')}`);
    }
  }

  if (role === 'Fast Bowler' || role === 'Spin Bowler' || role === 'Bowling All-rounder') {
    const coreBowlKeys: Array<keyof PlayerAttributes> = [
      'bowlingSkill',
      'paceOrSpinQuality',
      'bowlingAccuracy',
      'economyControl',
      'wicketTakingAbility',
    ];
    const missing = coreBowlKeys.filter((k) => typeof rawAttrs[k] !== 'number' || (rawAttrs[k] as number) <= 0);
    if (missing.length > 0) {
      warnings.push(`Missing or zeroed bowling attributes: ${missing.join(', ')}`);
    }
  }

  if (role === 'Wicketkeeper Batter' && (typeof rawAttrs.wicketkeepingSkill !== 'number' || rawAttrs.wicketkeepingSkill <= 0)) {
    warnings.push('Wicketkeeping skill is missing or zeroed for a Wicketkeeper Batter.');
  }

  // Sub-ratings (weighted inside each discipline)
  const battingRating = clampRating(
    attrs.battingSkill * 0.24 +
      attrs.battingConsistency * 0.17 +
      attrs.timing * 0.16 +
      attrs.powerHitting * 0.14 +
      attrs.againstPace * 0.11 +
      attrs.againstSpin * 0.10 +
      attrs.finishingAbility * 0.05 +
      attrs.runningBetweenWickets * 0.03,
  );

  // Discipline-aware bowling rating (fast bowlers emphasize seam/swing/yorker; spinners emphasize variations)
  let bowlingScore: number;
  if (role === 'Spin Bowler') {
    bowlingScore =
      attrs.bowlingSkill * 0.24 +
      attrs.paceOrSpinQuality * 0.18 +
      attrs.bowlingAccuracy * 0.18 +
      attrs.variations * 0.16 +
      attrs.wicketTakingAbility * 0.12 +
      attrs.economyControl * 0.12;
  } else {
    bowlingScore =
      attrs.bowlingSkill * 0.22 +
      attrs.paceOrSpinQuality * 0.16 +
      attrs.bowlingAccuracy * 0.16 +
      attrs.wicketTakingAbility * 0.13 +
      attrs.economyControl * 0.11 +
      attrs.swing * 0.06 +
      attrs.seam * 0.06 +
      attrs.yorkerAbility * 0.05 +
      attrs.deathBowling * 0.03 +
      attrs.powerplayBowling * 0.02;
  }
  const bowlingRating = clampRating(bowlingScore);

  const fieldingRating = clampRating(
    attrs.fieldingSkill * 0.34 +
      attrs.catching * 0.28 +
      attrs.groundFielding * 0.22 +
      attrs.throwingAccuracy * 0.16,
  );

  const fitnessRating = clampRating(
    attrs.fitness * 0.55 + attrs.stamina * 0.45,
  );

  const mentalScore =
    attrs.pressureHandling * 0.45 + attrs.experience * 0.35 + attrs.leadership * 0.20;
  const fitnessAndMental = fitnessRating * 0.55 + mentalScore * 0.45;

  const weightSum =
    weights.batting +
    weights.bowling +
    weights.fielding +
    weights.wicketkeeping +
    weights.fitnessAndMental;

  const normFactor = weightSum > 0 ? 1 / weightSum : 1;

  const overallRaw =
    (battingRating * weights.batting +
      bowlingRating * weights.bowling +
      fieldingRating * weights.fielding +
      attrs.wicketkeepingSkill * weights.wicketkeeping +
      fitnessAndMental * weights.fitnessAndMental) *
    normFactor;

  const overallRating = clampRating(overallRaw);

  return {
    overallRating,
    battingRating,
    bowlingRating,
    fieldingRating,
    fitnessRating,
    ratingVersion: version,
    warnings,
  };
}
