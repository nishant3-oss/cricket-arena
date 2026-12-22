import type {
  AiDifficulty,
  AuctionFormat,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionLotTimelineStage,
  AuctionPacingPreset,
  AuctionPacingStageAllocations,
  AuctionRulesConfig,
  AuctionSpeed,
  BidIncrementTier,
  ChallengeDefinition,
  ChallengeObjectiveResult,
  PlayerRole,
  PublicPlayerProfile,
} from '../types/domain.ts';

export interface FranchiseSeedTemplate {
  code: string;
  name: string;
  city: string;
  accentHex: string;
}

export const NEUTRAL_FRANCHISE_POOL: FranchiseSeedTemplate[] = [
  { code: 'HBL', name: 'Harbour Blues', city: 'Sydney', accentHex: '#1E40AF' },
  { code: 'OBT', name: 'Outback Thunder', city: 'Adelaide', accentHex: '#D4AF37' },
  { code: 'RKN', name: 'Royal Knights', city: 'Mumbai', accentHex: '#0B1B33' },
  { code: 'EMS', name: 'Emerald Strikers', city: 'Melbourne', accentHex: '#16A34A' },
  { code: 'GLN', name: 'Golden Lions', city: 'Johannesburg', accentHex: '#B45309' },
  { code: 'CCAP', name: 'Coastal Capitals', city: 'Chennai', accentHex: '#2563EB' },
  { code: 'HMR', name: 'Highland Mariners', city: 'Auckland', accentHex: '#0F766E' },
  { code: 'CPN', name: 'Crown Pioneers', city: 'Manchester', accentHex: '#7C2D12' },
  { code: 'DLR', name: 'Deccan Lancers', city: 'Hyderabad', accentHex: '#EA580C' },
  { code: 'GRV', name: 'Gujarat Titans XI', city: 'Ahmedabad', accentHex: '#0E7490' },
  { code: 'LGS', name: 'Lucknow Guardians', city: 'Lucknow', accentHex: '#0284C7' },
  { code: 'RJR', name: 'Rajputana Royals', city: 'Jaipur', accentHex: '#BE185D' },
  { code: 'PJK', name: 'Punjab Warriors', city: 'Chandigarh', accentHex: '#DC2626' },
  { code: 'BGC', name: 'Bengal Challengers', city: 'Kolkata', accentHex: '#6D28D9' },
  { code: 'DCR', name: 'Capital Daredevils', city: 'Delhi', accentHex: '#1D4ED8' },
  { code: 'SGB', name: 'Southern Blazers', city: 'Bengaluru', accentHex: '#991B1B' },
];

export const DEFAULT_BID_INCREMENT_TIERS: BidIncrementTier[] = [
  { upToAmount: 500000, increment: 50000 },
  { upToAmount: 1500000, increment: 100000 },
  { upToAmount: 3000000, increment: 200000 },
  { upToAmount: null, increment: 250000 },
];

export const INR_BID_INCREMENT_TIERS: BidIncrementTier[] = [
  { upToAmount: 10000000, increment: 1000000 },
  { upToAmount: 20000000, increment: 2000000 },
  { upToAmount: 50000000, increment: 2500000 },
  { upToAmount: null, increment: 5000000 },
];

export const SUPPORTED_AUCTION_CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'INR (₹ · Crores/Lakhs)', defaultPurse: 1200000000, minReserve: 3000000 },
  { code: 'USD', symbol: '$', label: 'USD ($ · US Dollar)', defaultPurse: 12000000, minReserve: 200000 },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$ · Australian Dollar)', defaultPurse: 4500000, minReserve: 150000 },
  { code: 'GBP', symbol: '£', label: 'GBP (£ · British Pound)', defaultPurse: 4200000, minReserve: 150000 },
  { code: 'EUR', symbol: '€', label: 'EUR (€ · Euro)', defaultPurse: 6000000, minReserve: 150000 },
  { code: 'AED', symbol: 'AED ', label: 'AED (UAE Dirham)', defaultPurse: 7500000, minReserve: 175000 },
  { code: 'ZAR', symbol: 'R', label: 'ZAR (R · South African Rand)', defaultPurse: 5200000, minReserve: 150000 },
  { code: 'PKR', symbol: 'Rs ', label: 'PKR (Rs · Pakistani Rupee)', defaultPurse: 4500000, minReserve: 150000 },
] as const;

export type SupportedCurrencyCode = (typeof SUPPORTED_AUCTION_CURRENCIES)[number]['code'];

export function isSupportedAuctionCurrency(code: unknown): code is SupportedCurrencyCode {
  return (
    typeof code === 'string' &&
    SUPPORTED_AUCTION_CURRENCIES.some((c) => c.code === code.trim().toUpperCase())
  );
}

export function normalizeAuctionCurrency(code?: string | null, fallback: SupportedCurrencyCode = 'USD'): SupportedCurrencyCode {
  if (!code) return fallback;
  const upper = code.trim().toUpperCase();
  return isSupportedAuctionCurrency(upper) ? upper : fallback;
}

export function getCurrencyMeta(currency?: string | null) {
  const code = normalizeAuctionCurrency(currency);
  return SUPPORTED_AUCTION_CURRENCIES.find((c) => c.code === code) ?? SUPPORTED_AUCTION_CURRENCIES[1];
}

export function getDefaultBidIncrementTiers(currency?: string | null): BidIncrementTier[] {
  return normalizeAuctionCurrency(currency) === 'INR'
    ? INR_BID_INCREMENT_TIERS
    : DEFAULT_BID_INCREMENT_TIERS;
}

export function scaleBasePriceForCurrency(
  rawBaseAmount: number,
  sourceCurrency: string | undefined,
  targetCurrency: string,
): number {
  const target = normalizeAuctionCurrency(targetCurrency);
  const source = (sourceCurrency || 'USD').trim().toUpperCase();
  if (target === 'INR' && source !== 'INR') {
    return Math.max(2000000, Math.round(rawBaseAmount * 10));
  }
  if (target !== 'INR' && source === 'INR') {
    return Math.max(100000, Math.round(rawBaseAmount / 10));
  }
  return Math.max(target === 'INR' ? 2000000 : 100000, Math.round(rawBaseAmount));
}

export function getPursePresetsForCurrency(currency?: string | null): Array<{ label: string; amount: number }> {
  if (normalizeAuctionCurrency(currency) === 'INR') {
    return [
      { label: '₹50 Cr', amount: 500000000 },
      { label: '₹80 Cr', amount: 800000000 },
      { label: '₹100 Cr', amount: 1000000000 },
      { label: '₹120 Cr', amount: 1200000000 },
      { label: '₹150 Cr', amount: 1500000000 },
    ];
  }
  const sym = getCurrencyMeta(currency).symbol;
  return [
    { label: `${sym}4M`, amount: 4000000 },
    { label: `${sym}6M`, amount: 6000000 },
    { label: `${sym}10M`, amount: 10000000 },
    { label: `${sym}12M`, amount: 12000000 },
    { label: `${sym}15M`, amount: 15000000 },
  ];
}

export interface PacingPresetTemplate {
  preset: AuctionPacingPreset;
  legacySpeed: AuctionSpeed;
  label: string;
  description: string;
  targetLotSeconds: number;
  stageDurations: AuctionPacingStageAllocations;
  bidResponseSeconds: number;
  finalCallResponseSeconds: number;
  antiSnipingSeconds: number;
  allowEarlyConclusion: boolean;
  acceleratedFactor: number;
  aiDelayScale: number;
}

export const PACING_PRESET_TEMPLATES: Record<AuctionPacingPreset, PacingPresetTemplate> = {
  Quick: {
    preset: 'Quick',
    legacySpeed: 'Fast',
    label: 'Quick Auction (1m / lot)',
    description: 'Brisk tactical tempo for sprint challenges and quick sessions with deliberate multi-second AI pauses.',
    targetLotSeconds: 60,
    stageDurations: {
      introductionSeconds: 4,
      ownerEvaluationSeconds: 6,
      openingBiddingSeconds: 10,
      competitiveBiddingSeconds: 30,
      finalCallStageSeconds: 10,
    },
    bidResponseSeconds: 14,
    finalCallResponseSeconds: 5,
    antiSnipingSeconds: 4,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.7,
    aiDelayScale: 0.35,
  },
  Standard: {
    preset: 'Standard',
    legacySpeed: 'Normal',
    label: 'Standard Auction (5m / lot)',
    description: 'Balanced franchise pacing with generous evaluation windows and measured AI counter-bidding.',
    targetLotSeconds: 300,
    stageDurations: {
      introductionSeconds: 20,
      ownerEvaluationSeconds: 40,
      openingBiddingSeconds: 45,
      competitiveBiddingSeconds: 135,
      finalCallStageSeconds: 60,
    },
    bidResponseSeconds: 30,
    finalCallResponseSeconds: 10,
    antiSnipingSeconds: 8,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 0.85,
  },
  Extended: {
    preset: 'Extended',
    legacySpeed: 'Tactical',
    label: 'Extended Pro Auction (15m / lot)',
    description:
      'Authentic franchise table pacing: 15-minute player lot horizon, 45-second bid response window, and full AI deliberation.',
    targetLotSeconds: 900,
    stageDurations: {
      introductionSeconds: 60,
      ownerEvaluationSeconds: 120,
      openingBiddingSeconds: 120,
      competitiveBiddingSeconds: 420,
      finalCallStageSeconds: 180,
    },
    bidResponseSeconds: 45,
    finalCallResponseSeconds: 15,
    antiSnipingSeconds: 10,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 1.0,
  },
  Custom: {
    preset: 'Custom',
    legacySpeed: 'Tactical',
    label: 'Custom Pacing',
    description: 'Configurable 10–20 minute lot duration, custom stage timing, and custom bid response windows.',
    targetLotSeconds: 720,
    stageDurations: {
      introductionSeconds: 45,
      ownerEvaluationSeconds: 90,
      openingBiddingSeconds: 95,
      competitiveBiddingSeconds: 340,
      finalCallStageSeconds: 150,
    },
    bidResponseSeconds: 40,
    finalCallResponseSeconds: 15,
    antiSnipingSeconds: 10,
    allowEarlyConclusion: true,
    acceleratedFactor: 0.6,
    aiDelayScale: 1.0,
  },
};

export function speedToPacingPreset(speed?: AuctionSpeed | AuctionPacingPreset): AuctionPacingPreset {
  if (!speed) return 'Extended';
  if (speed === 'Quick' || speed === 'Fast') return 'Quick';
  if (speed === 'Standard' || speed === 'Normal') return 'Standard';
  if (speed === 'Custom') return 'Custom';
  return 'Extended';
}

export function pacingPresetToLegacySpeed(preset: AuctionPacingPreset): AuctionSpeed {
  return PACING_PRESET_TEMPLATES[preset]?.legacySpeed ?? 'Tactical';
}

export const TIMELINE_STAGE_LABELS: Record<
  AuctionLotTimelineStage,
  { step: number; label: string; shortLabel: string; description: string }
> = {
  introduction: {
    step: 1,
    label: 'Player Introduction',
    shortLabel: 'Intro',
    description: 'Auctioneer presents the player dossier, base price, and league profile.',
  },
  owner_evaluation: {
    step: 2,
    label: 'Owner Evaluation',
    shortLabel: 'Evaluate',
    description: 'Franchises review stats, squad balance gaps, and maximum purse reserves.',
  },
  opening_bidding: {
    step: 3,
    label: 'Opening Bidding',
    shortLabel: 'Opening',
    description: 'Opening bids accepted at base price with response countdown active.',
  },
  competitive_bidding: {
    step: 4,
    label: 'Competitive Bidding',
    shortLabel: 'Bidding',
    description: 'Multi-franchise offers and deliberate strategic counter-bids.',
  },
  final_call: {
    step: 5,
    label: 'Final Call',
    shortLabel: 'Final Call',
    description: 'Going once, going twice, final call before the auctioneer hammer falls.',
  },
};

export function formatClockDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SPEED_TIMER_PRESETS: Record<
  AuctionSpeed,
  { bidTimerSeconds: number; finalCallSeconds: number; antiSnipingSeconds: number; aiThinkMs: number }
> = {
  Fast: { bidTimerSeconds: 14, finalCallSeconds: 5, antiSnipingSeconds: 4, aiThinkMs: 4200 },
  Normal: { bidTimerSeconds: 30, finalCallSeconds: 10, antiSnipingSeconds: 8, aiThinkMs: 9000 },
  Tactical: { bidTimerSeconds: 45, finalCallSeconds: 15, antiSnipingSeconds: 10, aiThinkMs: 12000 },
};

export interface LeaguePresetTemplate {
  leagueCode: string;
  leagueName: string;
  currency: string;
  defaultPurse: number;
  minReservePerSlot: number;
  defaultOverseasCap: number;
  defaultFranchiseCount: number;
}

export const LEAGUE_AUCTION_PRESETS: Record<string, LeaguePresetTemplate> = {
  IPL: {
    leagueCode: 'IPL',
    leagueName: 'Indian Premier League',
    currency: 'INR',
    defaultPurse: 1200000000,
    minReservePerSlot: 3000000,
    defaultOverseasCap: 8,
    defaultFranchiseCount: 10,
  },
  WPL: {
    leagueCode: 'WPL',
    leagueName: "Women's Premier League",
    currency: 'USD',
    defaultPurse: 6000000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 5,
  },
  PSL: {
    leagueCode: 'PSL',
    leagueName: 'Pakistan Super League',
    currency: 'USD',
    defaultPurse: 4500000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 6,
  },
  BBL: {
    leagueCode: 'BBL',
    leagueName: 'Big Bash League',
    currency: 'AUD',
    defaultPurse: 4500000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 8,
  },
  SA20: {
    leagueCode: 'SA20',
    leagueName: 'SA20 Championship',
    currency: 'USD',
    defaultPurse: 5200000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 7,
    defaultFranchiseCount: 6,
  },
  CPL: {
    leagueCode: 'CPL',
    leagueName: 'Caribbean Premier League',
    currency: 'USD',
    defaultPurse: 3800000,
    minReservePerSlot: 120000,
    defaultOverseasCap: 5,
    defaultFranchiseCount: 6,
  },
  ILT20: {
    leagueCode: 'ILT20',
    leagueName: 'International League T20',
    currency: 'USD',
    defaultPurse: 7500000,
    minReservePerSlot: 175000,
    defaultOverseasCap: 9,
    defaultFranchiseCount: 6,
  },
  THE_HUNDRED: {
    leagueCode: 'THE_HUNDRED',
    leagueName: 'The Hundred',
    currency: 'GBP',
    defaultPurse: 4200000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 8,
  },
  BPL: {
    leagueCode: 'BPL',
    leagueName: 'Bangladesh Premier League',
    currency: 'USD',
    defaultPurse: 3600000,
    minReservePerSlot: 120000,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 7,
  },
  LPL: {
    leagueCode: 'LPL',
    leagueName: 'Lanka Premier League',
    currency: 'USD',
    defaultPurse: 3400000,
    minReservePerSlot: 120000,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 5,
  },
  MLC: {
    leagueCode: 'MLC',
    leagueName: 'Major League Cricket',
    currency: 'USD',
    defaultPurse: 5000000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 6,
    defaultFranchiseCount: 6,
  },
  AUS: {
    leagueCode: 'AUS',
    leagueName: 'Southern Bash Championship',
    currency: 'AUD',
    defaultPurse: 4500000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4,
  },
  IND: {
    leagueCode: 'IND',
    leagueName: 'Premier Heritage League',
    currency: 'USD',
    defaultPurse: 6500000,
    minReservePerSlot: 200000,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 6,
  },
  PAK: {
    leagueCode: 'PAK',
    leagueName: 'Crescent Super League',
    currency: 'USD',
    defaultPurse: 4000000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4,
  },
  ZAF: {
    leagueCode: 'ZAF',
    leagueName: 'Cape Diamond Twenty',
    currency: 'USD',
    defaultPurse: 4800000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 4,
    defaultFranchiseCount: 4,
  },
  WI: {
    leagueCode: 'WI',
    leagueName: 'Caribbean Isles Trophy',
    currency: 'USD',
    defaultPurse: 3600000,
    minReservePerSlot: 120000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4,
  },
  ENG: {
    leagueCode: 'ENG',
    leagueName: 'Albion 100-Ball Series',
    currency: 'GBP',
    defaultPurse: 4200000,
    minReservePerSlot: 150000,
    defaultOverseasCap: 3,
    defaultFranchiseCount: 4,
  },
};

export function buildAuctionRules(params: {
  id?: string;
  name: string;
  leagueCode: string;
  seasonLabel: string;
  auctionFormat: AuctionFormat;
  speedPreset: AuctionSpeed;
  pacingPreset?: AuctionPacingPreset;
  customPacing?: {
    targetLotSeconds?: number;
    bidResponseSeconds?: number;
    finalCallResponseSeconds?: number;
    antiSnipingSeconds?: number;
    allowEarlyConclusion?: boolean;
    stageDurations?: Partial<AuctionPacingStageAllocations>;
  };
  customPurse?: number;
  customCurrency?: string;
  customMinSquad?: number;
  customMaxSquad?: number;
  customMaxOverseas?: number;
  customFranchiseCount?: number;
  customBidTimerSeconds?: number;
  allowUnsoldReentry?: boolean;
  allowAcceleratedRound?: boolean;
  minRoleRequirements?: Partial<Record<PlayerRole, number>>;
}): AuctionRulesConfig {
  const preset = LEAGUE_AUCTION_PRESETS[params.leagueCode] ?? LEAGUE_AUCTION_PRESETS.AUS;
  const resolvedPacingPreset = params.pacingPreset ?? speedToPacingPreset(params.speedPreset);
  const pacingTemplate = PACING_PRESET_TEMPLATES[resolvedPacingPreset] ?? PACING_PRESET_TEMPLATES.Extended;
  const speed = SPEED_TIMER_PRESETS[params.speedPreset] ?? SPEED_TIMER_PRESETS.Tactical;

  const targetLotSeconds = Math.max(
    45,
    Math.min(1800, Math.round(params.customPacing?.targetLotSeconds ?? pacingTemplate.targetLotSeconds)),
  );
  const bidResponseSeconds = Math.max(
    8,
    Math.min(120, Math.round(params.customPacing?.bidResponseSeconds ?? params.customBidTimerSeconds ?? pacingTemplate.bidResponseSeconds)),
  );
  const finalCallResponseSeconds = Math.max(
    4,
    Math.min(45, Math.round(params.customPacing?.finalCallResponseSeconds ?? pacingTemplate.finalCallResponseSeconds)),
  );
  const antiSnipingSeconds = Math.max(
    3,
    Math.min(30, Math.round(params.customPacing?.antiSnipingSeconds ?? pacingTemplate.antiSnipingSeconds)),
  );

  const baseTotal = Math.max(1, pacingTemplate.targetLotSeconds);
  const ratio = targetLotSeconds / baseTotal;
  const stageDurations: AuctionPacingStageAllocations = {
    introductionSeconds: Math.max(
      3,
      Math.round(params.customPacing?.stageDurations?.introductionSeconds ?? pacingTemplate.stageDurations.introductionSeconds * ratio),
    ),
    ownerEvaluationSeconds: Math.max(
      4,
      Math.round(params.customPacing?.stageDurations?.ownerEvaluationSeconds ?? pacingTemplate.stageDurations.ownerEvaluationSeconds * ratio),
    ),
    openingBiddingSeconds: Math.max(
      6,
      Math.round(params.customPacing?.stageDurations?.openingBiddingSeconds ?? pacingTemplate.stageDurations.openingBiddingSeconds * ratio),
    ),
    competitiveBiddingSeconds: Math.max(
      12,
      Math.round(
        params.customPacing?.stageDurations?.competitiveBiddingSeconds ??
          pacingTemplate.stageDurations.competitiveBiddingSeconds * ratio,
      ),
    ),
    finalCallStageSeconds: Math.max(
      6,
      Math.round(params.customPacing?.stageDurations?.finalCallStageSeconds ?? pacingTemplate.stageDurations.finalCallStageSeconds * ratio),
    ),
  };

  const formatDefaults =
    params.auctionFormat === 'mega'
      ? { minSquad: 3, maxSquad: 8, purseFactor: 1.25, franchises: Math.min(20, Math.max(4, preset.defaultFranchiseCount)) }
      : params.auctionFormat === 'mini'
        ? { minSquad: 2, maxSquad: 5, purseFactor: 0.85, franchises: Math.min(20, Math.max(4, preset.defaultFranchiseCount >= 10 ? preset.defaultFranchiseCount : 4)) }
        : { minSquad: 2, maxSquad: 6, purseFactor: 1.0, franchises: preset.defaultFranchiseCount };

  const resolvedCurrency = params.customCurrency
    ? normalizeAuctionCurrency(params.customCurrency, normalizeAuctionCurrency(preset.currency))
    : normalizeAuctionCurrency(preset.currency);
  const currencyMeta = getCurrencyMeta(resolvedCurrency);
  const basePurseForCurrency =
    resolvedCurrency === preset.currency
      ? preset.defaultPurse
      : resolvedCurrency === 'INR'
        ? Math.max(currencyMeta.defaultPurse, Math.round(preset.defaultPurse * 100))
        : preset.currency === 'INR'
          ? Math.max(currencyMeta.defaultPurse, Math.round(preset.defaultPurse / 100))
          : preset.defaultPurse;
  const minReserveForCurrency =
    resolvedCurrency === preset.currency ? preset.minReservePerSlot : currencyMeta.minReserve;

  const startingPurse = Math.max(
    500000,
    Math.min(
      50000000000,
      Math.round(params.customPurse ?? basePurseForCurrency * formatDefaults.purseFactor),
    ),
  );
  const minSquadSize = Math.max(1, Math.min(18, params.customMinSquad ?? formatDefaults.minSquad));
  const maxSquadSize = Math.max(minSquadSize, Math.min(25, params.customMaxSquad ?? formatDefaults.maxSquad));

  return {
    id: params.id ?? `rules-${params.leagueCode.toLowerCase()}-${params.auctionFormat}`,
    name: params.name,
    auctionFormat: params.auctionFormat,
    leagueCode: preset.leagueCode,
    leagueName: preset.leagueName,
    seasonLabel: params.seasonLabel || 'Season I',
    currency: resolvedCurrency,
    startingPurse,
    minReservePerEmptySlot: minReserveForCurrency,
    minSquadSize,
    maxSquadSize,
    maxOverseas: Math.max(1, Math.min(maxSquadSize, params.customMaxOverseas ?? preset.defaultOverseasCap)),
    franchiseCount: Math.max(2, Math.min(20, params.customFranchiseCount ?? formatDefaults.franchises)),
    bidTimerSeconds: bidResponseSeconds || speed.bidTimerSeconds,
    antiSnipingSeconds,
    allowUnsoldReentry: params.allowUnsoldReentry ?? true,
    allowAcceleratedRound: params.allowAcceleratedRound ?? true,
    minRoleRequirements: params.minRoleRequirements ?? {},
    bidIncrementTiers: getDefaultBidIncrementTiers(resolvedCurrency),
    pacingPreset: resolvedPacingPreset,
    pacingConfig: {
      targetLotSeconds,
      stageDurations,
      bidResponseSeconds,
      finalCallResponseSeconds,
      antiSnipingSeconds,
      allowEarlyConclusion: params.customPacing?.allowEarlyConclusion ?? pacingTemplate.allowEarlyConclusion,
      acceleratedFactor: pacingTemplate.acceleratedFactor,
      aiDelayScale: pacingTemplate.aiDelayScale,
    },
  };
}

export function getIncrementForBid(currentBid: number, tiers: BidIncrementTier[]): number {
  for (const tier of tiers) {
    if (tier.upToAmount === null || currentBid < tier.upToAmount) {
      return tier.increment;
    }
  }
  return 250000;
}

export function getNextValidBidAmount(
  lot: Pick<AuctionLotState, 'basePrice' | 'currentBid' | 'highestFranchiseId'>,
  tiers: BidIncrementTier[],
): number {
  if (!lot.highestFranchiseId || lot.currentBid <= 0) {
    return lot.basePrice;
  }
  return lot.currentBid + getIncrementForBid(lot.currentBid, tiers);
}

export function computeMaxAllowedBid(
  franchise: AuctionFranchiseState,
  player: PublicPlayerProfile,
  rules: AuctionRulesConfig,
): { maxBid: number; blockedReason: string | null } {
  if (franchise.squadCount >= rules.maxSquadSize) {
    return {
      maxBid: 0,
      blockedReason: `Squad is already at maximum capacity (${rules.maxSquadSize} players).`,
    };
  }
  if (
    player.market.overseasClassification === 'Overseas' &&
    franchise.overseasCount >= rules.maxOverseas
  ) {
    return {
      maxBid: 0,
      blockedReason: `Overseas quota reached (${franchise.overseasCount}/${rules.maxOverseas}).`,
    };
  }
  if (franchise.acquiredPlayerIds.includes(player.id)) {
    return {
      maxBid: 0,
      blockedReason: 'Player is already assigned to this franchise.',
    };
  }

  const remainingSlotsAfterThis = Math.max(0, rules.minSquadSize - (franchise.squadCount + 1));
  const mandatoryReserve = remainingSlotsAfterThis * rules.minReservePerEmptySlot;
  const maxBid = Math.max(0, franchise.remainingPurse - mandatoryReserve);

  return { maxBid, blockedReason: null };
}

export function evaluateBidValidation(params: {
  franchise: AuctionFranchiseState;
  lot: AuctionLotState;
  bidAmount: number;
  rules: AuctionRulesConfig;
  nowMs: number;
  deadlineMs: number | null;
}): { ok: true } | { ok: false; reason: string } {
  const { franchise, lot, bidAmount, rules, nowMs, deadlineMs } = params;

  if (lot.status !== 'active' && lot.status !== 'final_call') {
    return { ok: false, reason: 'This player lot is no longer accepting bids.' };
  }
  if (deadlineMs !== null && nowMs > deadlineMs) {
    return { ok: false, reason: 'Bidding timer has expired for this lot.' };
  }
  if (lot.highestFranchiseId === franchise.id) {
    return { ok: false, reason: 'Your franchise already holds the highest bid.' };
  }
  if (lot.passedFranchiseIds.includes(franchise.id)) {
    return { ok: false, reason: 'Your franchise has withdrawn from this lot.' };
  }

  const eligibility = computeMaxAllowedBid(franchise, lot.player, rules);
  if (eligibility.blockedReason) {
    return { ok: false, reason: eligibility.blockedReason };
  }

  const minNextBid = getNextValidBidAmount(lot, rules.bidIncrementTiers);
  if (bidAmount < minNextBid) {
    return {
      ok: false,
      reason: `Bid must be at least ${formatAuctionMoney(minNextBid, rules.currency)}.`,
    };
  }
  if (bidAmount > franchise.remainingPurse) {
    return {
      ok: false,
      reason: `Insufficient purse (${formatAuctionMoney(franchise.remainingPurse, rules.currency)} remaining).`,
    };
  }
  if (bidAmount > eligibility.maxBid) {
    return {
      ok: false,
      reason: `Bid exceeds safe purse ceiling (${formatAuctionMoney(eligibility.maxBid, rules.currency)} max while reserving minimum squad slots).`,
    };
  }

  return { ok: true };
}

export function formatAuctionMoney(amount: number, currency = 'USD'): string {
  const code = (currency || 'USD').trim().toUpperCase();
  const meta = getCurrencyMeta(code);
  const symbol = meta.symbol;
  if (code === 'INR') {
    if (amount >= 10000000) {
      const cr = amount / 10000000;
      return `${symbol}${cr.toFixed(2).replace(/\.00$/, '')} Cr`;
    }
    if (amount >= 100000) {
      const lk = amount / 100000;
      return `${symbol}${amount % 100000 === 0 ? lk.toFixed(0) : lk.toFixed(1)} L`;
    }
    return `${symbol}${Math.round(amount).toLocaleString('en-IN')}`;
  }
  if (amount >= 1000000) {
    return `${symbol}${(amount / 1000000).toFixed(2)}M`;
  }
  if (amount >= 1000) {
    return `${symbol}${Math.round(amount / 1000)}K`;
  }
  return `${symbol}${Math.round(amount).toLocaleString()}`;
}

export function evaluateChallengeObjectives(
  challenge: ChallengeDefinition,
  franchise: AuctionFranchiseState,
  purchasedPlayers: PublicPlayerProfile[],
): { passedAll: boolean; results: ChallengeObjectiveResult[] } {
  const results: ChallengeObjectiveResult[] = challenge.objectives.map((obj) => {
    let actualValue = 0;
    let passed = false;

    switch (obj.type) {
      case 'min_squad_size': {
        actualValue = franchise.squadCount;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case 'max_spend_pct': {
        const pct = Math.round((franchise.totalSpent / Math.max(1, franchise.initialPurse)) * 100);
        actualValue = pct;
        passed = franchise.squadCount >= challenge.minSquadSize && pct <= obj.targetValue;
        break;
      }
      case 'min_remaining_purse': {
        actualValue = franchise.remainingPurse;
        passed = franchise.remainingPurse >= obj.targetValue;
        break;
      }
      case 'min_domestic_players': {
        actualValue = purchasedPlayers.filter((p) => p.market.overseasClassification === 'Domestic').length;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case 'min_role_count': {
        const role = obj.roleFilter;
        actualValue = role ? purchasedPlayers.filter((p) => p.primaryRole === role).length : 0;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case 'min_tier_count': {
        const tier = obj.tierFilter;
        actualValue = tier ? purchasedPlayers.filter((p) => p.market.playerTier === tier).length : 0;
        passed = actualValue >= obj.targetValue;
        break;
      }
      case 'elite_under_budget_pct': {
        const cap = Math.round((challenge.startingPurse * obj.targetValue) / 100);
        const eliteUnderCap = purchasedPlayers.filter((p, idx) => {
          if (p.market.playerTier !== 'Elite' && p.market.playerTier !== 'Rare') return false;
          const purchase = franchise.recentPurchases.find((rp) => rp.playerId === p.id);
          return purchase ? purchase.price <= cap : idx >= 0;
        }).length;
        actualValue = eliteUnderCap;
        passed = eliteUnderCap >= 1;
        break;
      }
      case 'min_avg_ovr': {
        if (purchasedPlayers.length === 0) {
          actualValue = 0;
          passed = false;
        } else {
          const sum = purchasedPlayers.reduce((acc, p) => acc + p.ratings.overallRating, 0);
          actualValue = Math.round(sum / purchasedPlayers.length);
          passed = actualValue >= obj.targetValue;
        }
        break;
      }
    }

    return {
      objectiveId: obj.id,
      label: obj.label,
      passed,
      actualValue,
      targetValue: obj.targetValue,
    };
  });

  return {
    passedAll: results.length > 0 && results.every((r) => r.passed),
    results,
  };
}

export const AI_DIFFICULTY_DESCRIPTIONS: Record<AiDifficulty, string> = {
  Easy: 'Conservative valuations; AI franchises avoid prolonged bidding wars.',
  Normal: 'Balanced market pricing with sensible squad-slot and overseas awareness.',
  Hard: 'Disciplined competitive bidding targeting role gaps and marquee prospects.',
  Expert: 'Relentless purse leverage, aggressive value hunting, and tight slot budgeting.',
};
