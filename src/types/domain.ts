export type AccountStatus = 'active' | 'suspended' | 'pending';

export type AdminRoleSlug =
  | 'super_admin'
  | 'admin'
  | 'player_manager'
  | 'league_manager'
  | 'auction_manager'
  | 'tournament_manager'
  | 'analyst';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  franchiseName: string | null;
  franchiseCity: string | null;
  preferredRegion: string;
  bio: string;
  careerLevel: number;
  careerXp: number;
  reputationPoints: number;
  accountStatus: AccountStatus;
  notificationsEnabled: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  savedCareerAuctionId: string | null;
  franchiseEmblem: string;
  franchiseTagline: string;
  competitiveProfile?: CompetitiveRankProfile;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AdminRole {
  id: string;
  slug: AdminRoleSlug;
  name: string;
  description: string;
  hierarchyLevel: number;
  isActive: boolean;
  permissions: string[];
}

export interface AdminPermission {
  id: string;
  code: string;
  category: string;
  label: string;
  description: string;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  roleSlug: AdminRoleSlug;
  roleName: string;
  isActive: boolean;
  permissions: string[];
  createdAt: string;
  lastLoginAt: string | null;
}

export type SettingCategory = 'general' | 'security' | 'game_defaults' | 'maintenance';
export type SettingValueType = 'boolean' | 'number' | 'string';

export interface SystemSetting {
  id: string;
  key: string;
  category: SettingCategory;
  label: string;
  description: string;
  valueType: SettingValueType;
  value: boolean | number | string;
  isPublic: boolean;
  updatedByEmail: string | null;
  updatedAt: string;
}

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditLogEntry {
  id: string;
  actorAdminId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  severity: AuditSeverity;
  summary: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface AdminDashboardSummary {
  persistenceMode: 'supabase' | 'development';
  metrics: {
    totalRegisteredUsers: number;
    activeUsers: number;
    totalAdmins: number;
    auditEventsCount: number;
    totalLeaguesPreview: number;
    totalPlayers: number;
    publishedPlayers: number;
    draftPlayers: number;
    pendingReviewPlayers: number;
    rejectedPlayers: number;
    archivedPlayers: number;
    totalDraftBatches: number;
    totalFranchisesPreview: number;
    activeSeasonsPreview: number;
    upcomingAuctionsPreview: number;
    activeAuctions: number;
    completedAuctions: number;
    totalChallenges: number;
    ongoingTournamentsPreview: number;
  };
  platformActivitySeries: Array<{
    label: string;
    registrations: number;
    sessions: number;
  }>;
  recentAuditLogs: AuditLogEntry[];
  recentPlayers: Array<{
    id: string;
    playerCode: string;
    displayName: string;
    primaryRole: PlayerRole;
    nationality: string;
    overallRating: number;
    publicationStatus: PlayerPublicationStatus;
    updatedAt: string;
    isDemoSample: boolean;
  }>;
  recentDraftActivity: Array<{
    id: string;
    playerId: string;
    playerName: string;
    action: string;
    actorEmail: string;
    summary: string;
    createdAt: string;
  }>;
  systemHealth: {
    authService: string;
    databaseEngine: string;
    maintenanceMode: boolean;
    registrationOpen: boolean;
  };
}

export interface AuthAdminStatus {
  initialized: boolean;
  requiresFirstRunClaim: boolean;
  envPasscodeConfigured: boolean;
  lockedEmailConfigured?: boolean;
  persistenceMode: 'supabase' | 'development';
}

export interface LeaguePreview {
  id: string;
  code: string;
  name: string;
  country: string;
  tier: string;
  purseLabel: string;
  squadRule: string;
  unlockedAtLevel: number;
  status: 'Starter' | 'Locked';
  accentHex: string;
}

// ============================================================================
// PHASE 02 — PLAYER DATABASE & PLAYER DRAFT MANAGEMENT TYPES
// ============================================================================

export type PlayerRole =
  | 'Batter'
  | 'Wicketkeeper Batter'
  | 'Batting All-rounder'
  | 'Bowling All-rounder'
  | 'Fast Bowler'
  | 'Spin Bowler';

export type BattingHand = 'Right-handed' | 'Left-handed';
export type BowlingArm = 'Right-arm' | 'Left-arm' | 'None';

export type PlayerTier = 'Standard' | 'Uncommon' | 'Rare' | 'Elite';
export type ExpectedAuctionDemand = 'Low' | 'Moderate' | 'High' | 'Marquee';
export type OverseasClassification = 'Domestic' | 'Overseas';

export type PlayerPublicationStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'published'
  | 'archived';

export type DraftBatchStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'archived';

export interface PlayerAttributes {
  // Batting (0-100)
  battingSkill: number;
  powerHitting: number;
  battingConsistency: number;
  timing: number;
  againstPace: number;
  againstSpin: number;
  finishingAbility: number;
  runningBetweenWickets: number;
  // Bowling (0-100)
  bowlingSkill: number;
  paceOrSpinQuality: number;
  bowlingAccuracy: number;
  swing: number;
  seam: number;
  variations: number;
  yorkerAbility: number;
  deathBowling: number;
  powerplayBowling: number;
  economyControl: number;
  wicketTakingAbility: number;
  // Fielding (0-100)
  fieldingSkill: number;
  catching: number;
  groundFielding: number;
  throwingAccuracy: number;
  wicketkeepingSkill: number;
  // Physical & Mental (0-100)
  fitness: number;
  stamina: number;
  experience: number;
  pressureHandling: number;
  leadership: number;
}

export interface PlayerMarketProfile {
  basePriceAmount: number;
  basePriceCurrency: string;
  estimatedMarketValue: number;
  reservePrice: number | null;
  expectedAuctionDemand: ExpectedAuctionDemand;
  playerTier: PlayerTier;
  auctionAvailable: boolean;
  preferredFormats: string[];
  overseasClassification: OverseasClassification;
  contractEligibilityNote: string;
}

export interface PlayerSeasonOverride {
  leagueCode: string;
  seasonLabel: string;
  basePriceAmount: number;
  basePriceCurrency: string;
  auctionAvailable: boolean;
  overseasForLeague: boolean;
  notes: string;
}

export interface PlayerFormProfile {
  currentForm: number;
  recentPerformance: number;
  potential: number;
  injuryRisk: 'Low' | 'Moderate' | 'Elevated';
  fitnessCondition: 'Match Fit' | 'Managed Workload' | 'Recovering';
  ageCategory: string;
  experienceLevel: string;
  developmentTrajectory: string;
  careerMatches: number;
  careerRuns: number;
  careerWickets: number;
  careerStrikeRate: number;
  careerEconomy: number;
}

export interface PlayerRatingsSummary {
  overallRating: number;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  fitnessRating: number;
  ratingVersion: string;
  warnings: string[];
}

export interface PlayerRecord {
  id: string;
  playerCode: string;
  fullName: string;
  displayName: string;
  photoUrl: string | null;
  dateOfBirth: string;
  age: number;
  nationality: string;
  countryOfOrigin: string;
  primaryRole: PlayerRole;
  secondaryRole: string | null;
  battingHand: BattingHand;
  bowlingArm: BowlingArm;
  bowlingStyle: string;
  description: string;
  biography: string;
  isActive: boolean;
  publicationStatus: PlayerPublicationStatus;
  isDemoSample: boolean;
  adminNotes: string;
  ratings: PlayerRatingsSummary;
  attributes: PlayerAttributes;
  market: PlayerMarketProfile;
  form: PlayerFormProfile;
  eligibleLeagues: string[];
  seasonOverrides: PlayerSeasonOverride[];
  createdByEmail: string | null;
  updatedByEmail: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPlayerProfile {
  id: string;
  playerCode: string;
  fullName: string;
  displayName: string;
  photoUrl: string | null;
  dateOfBirth: string;
  age: number;
  nationality: string;
  countryOfOrigin: string;
  primaryRole: PlayerRole;
  secondaryRole: string | null;
  battingHand: BattingHand;
  bowlingArm: BowlingArm;
  bowlingStyle: string;
  description: string;
  biography: string;
  isDemoSample: boolean;
  ratings: PlayerRatingsSummary;
  attributes: PlayerAttributes;
  market: Omit<PlayerMarketProfile, 'reservePrice' | 'contractEligibilityNote'>;
  form: PlayerFormProfile;
  eligibleLeagues: string[];
  publishedAt: string | null;
}

export interface RoleRatingWeights {
  batting: number;
  bowling: number;
  fielding: number;
  wicketkeeping: number;
  fitnessAndMental: number;
}

export interface RatingWeightConfig {
  versionTag: string;
  roleWeights: Record<PlayerRole, RoleRatingWeights>;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface PlayerDraftEntry {
  id: string;
  batchId: string;
  playerId: string;
  draftStatus: PlayerPublicationStatus;
  rejectionReason: string;
  adminNotes: string;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  player?: PlayerRecord;
}

export interface PlayerDraftBatch {
  id: string;
  batchCode: string;
  batchName: string;
  description: string;
  associatedLeague: string;
  associatedSeason: string;
  status: DraftBatchStatus;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
  counts: {
    total: number;
    draft: number;
    pendingReview: number;
    approved: number;
    rejected: number;
    published: number;
    archived: number;
  };
}

export interface PlayerRevisionEntry {
  id: string;
  playerId: string;
  batchId: string | null;
  actorEmail: string;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  summary: string;
  createdAt: string;
}

export interface CsvImportPreviewRow {
  rowNumber: number;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
  duplicateReason?: string;
  mapped: {
    fullName: string;
    displayName: string;
    dateOfBirth: string;
    nationality: string;
    countryOfOrigin: string;
    primaryRole: PlayerRole;
    secondaryRole: string | null;
    battingHand: BattingHand;
    bowlingArm: BowlingArm;
    bowlingStyle: string;
    basePriceAmount: number;
    basePriceCurrency: string;
    playerTier: PlayerTier;
    overseasClassification: OverseasClassification;
    potential: number;
    currentForm: number;
    attributes: Partial<PlayerAttributes>;
  };
}

export interface CsvImportJobRecord {
  id: string;
  actorEmail: string;
  batchId: string | null;
  fileName: string;
  totalRows: number;
  createdCount: number;
  duplicateCount: number;
  errorCount: number;
  createdAt: string;
}

// ============================================================================
// PHASE 03 — AUCTION ENGINE, SOLO, MULTIPLAYER & CHALLENGE ARENA TYPES
// ============================================================================

export type AuctionMode = 'solo' | 'multiplayer' | 'challenge';
export type AuctionFormat = 'mini' | 'mega' | 'custom';
export type AiDifficulty = 'Easy' | 'Normal' | 'Hard' | 'Expert';
export type AuctionSpeed = 'Fast' | 'Normal' | 'Tactical';
export type AuctionStatus = 'lobby' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
export type AuctionPhase =
  | 'lobby'
  | 'introducing'
  | 'bidding'
  | 'final_call'
  | 'lot_settled'
  | 'accelerated'
  | 'completed';

export type AuctionLotStatus = 'queued' | 'active' | 'final_call' | 'sold' | 'unsold';
export type CompetitionMode = 'online_ranked' | 'online_casual' | 'offline_practice';
export type RoomVisibility = 'public' | 'private' | 'friends';
export type ParticipantControllerType = 'human_solo' | 'human_multiplayer' | 'ai';
export type ParticipantState =
  | 'joined'
  | 'selecting_franchise'
  | 'ready'
  | 'not_ready'
  | 'disconnected'
  | 'reconnected'
  | 'left';

export type ChallengeStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'expired'
  | 'reward_claimed';

export interface BidIncrementTier {
  upToAmount: number | null; // null = infinity
  increment: number;
}

export type AuctionPacingPreset = 'Quick' | 'Standard' | 'Extended' | 'Custom';

export type AuctionLotTimelineStage =
  | 'introduction'
  | 'owner_evaluation'
  | 'opening_bidding'
  | 'competitive_bidding'
  | 'final_call';

export interface AuctionPacingStageAllocations {
  introductionSeconds: number;
  ownerEvaluationSeconds: number;
  openingBiddingSeconds: number;
  competitiveBiddingSeconds: number;
  finalCallStageSeconds: number;
}

export interface AiThinkingDelayBounds {
  minMs: number;
  maxMs: number;
  observeWaitChance: number; // 0..0.85 chance AI waits/observes first before bidding
}

export interface AuctionPacingConfig {
  id: string;
  preset: AuctionPacingPreset;
  name: string;
  description: string;
  targetLotSeconds: number; // 600..1200 (default 900 = 15m in Extended)
  stageDurations: AuctionPacingStageAllocations;
  bidResponseSeconds: number; // 30..60 default in Extended
  finalCallResponseSeconds: number;
  antiSnipingSeconds: number;
  allowEarlyConclusion: boolean;
  acceleratedFactor: number;
  aiDelayScale: number;
  aiThinkingByDifficulty: Record<AiDifficulty, AiThinkingDelayBounds>;
  auctioneerCallsEnabled: boolean;
  soundEffectsEnabledByDefault: boolean;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AuctionRulesConfig {
  id: string;
  name: string;
  auctionFormat: AuctionFormat;
  leagueCode: string;
  leagueName: string;
  seasonLabel: string;
  currency: string;
  startingPurse: number;
  minReservePerEmptySlot: number;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
  franchiseCount: number;
  bidTimerSeconds: number;
  antiSnipingSeconds: number;
  allowUnsoldReentry: boolean;
  allowAcceleratedRound: boolean;
  minRoleRequirements: Partial<Record<PlayerRole, number>>;
  bidIncrementTiers: BidIncrementTier[];
  pacingPreset?: AuctionPacingPreset;
  pacingConfig?: {
    targetLotSeconds: number;
    stageDurations: AuctionPacingStageAllocations;
    bidResponseSeconds: number;
    finalCallResponseSeconds: number;
    antiSnipingSeconds: number;
    allowEarlyConclusion: boolean;
    acceleratedFactor: number;
    aiDelayScale: number;
  };
}

export interface AuctionFranchiseState {
  id: string;
  franchiseCode: string;
  franchiseName: string;
  city: string;
  accentHex: string;
  controllerType: ParticipantControllerType;
  ownerUserId: string | null;
  ownerDisplayName: string;
  aiPersonaId?: string | null;
  aiPersonaName?: string | null;
  aiArchetypeLabel?: string | null;
  initialPurse: number;
  remainingPurse: number;
  totalSpent: number;
  squadCount: number;
  overseasCount: number;
  roleCounts: Record<PlayerRole, number>;
  acquiredPlayerIds: string[];
  recentPurchases: Array<{
    playerId: string;
    playerName: string;
    role: PlayerRole;
    price: number;
  }>;
}

export interface AuctionParticipant {
  userId: string;
  displayName: string;
  franchiseId: string | null;
  state: ParticipantState;
  isReady: boolean;
  isHost: boolean;
  lastSeenAt: string;
}

export interface AuctionLotState {
  id: string;
  playerId: string;
  lotOrder: number;
  roundNumber: number;
  isAccelerated: boolean;
  basePrice: number;
  currentBid: number;
  highestFranchiseId: string | null;
  highestBidderName: string | null;
  status: AuctionLotStatus;
  soldPrice: number | null;
  soldToFranchiseId: string | null;
  passedFranchiseIds: string[];
  player: PublicPlayerProfile;
}

export interface AuctionBidRecord {
  id: string;
  lotId: string;
  playerId: string;
  playerName: string;
  franchiseId: string;
  franchiseName: string;
  controllerType: ParticipantControllerType;
  amount: number;
  isAutoBid: boolean;
  createdAt: string;
}

export interface AuctionEventRecord {
  id: string;
  type:
    | 'ROOM_CREATED'
    | 'AUCTION_STARTED'
    | 'LOT_INTRODUCED'
    | 'BID_PLACED'
    | 'FINAL_CALL'
    | 'PLAYER_SOLD'
    | 'PLAYER_UNSOLD'
    | 'ACCELERATED_ROUND'
    | 'AUCTION_PAUSED'
    | 'AUCTION_RESUMED'
    | 'AUCTION_COMPLETED'
    | 'PARTICIPANT_JOINED'
    | 'PARTICIPANT_LEFT'
    | 'PARTICIPANT_RECONNECTED'
    | 'ADMIN_ECONOMY_UPDATED'
    | 'FRANCHISE_UPDATED';
  message: string;
  createdAt: string;
}

export interface AutoBidConfig {
  lotId: string;
  franchiseId: string;
  userId: string;
  maxAmount: number;
  isActive: boolean;
}

export interface AuctionRoomSummary {
  id: string;
  roomCode: string;
  title: string;
  mode: AuctionMode;
  competitionMode?: CompetitionMode;
  onlineLeagueSeasonId?: string | null;
  visibility: RoomVisibility;
  status: AuctionStatus;
  phase: AuctionPhase;
  leagueCode: string;
  leagueName: string;
  seasonLabel: string;
  auctionFormat: AuctionFormat;
  aiDifficulty: AiDifficulty;
  speedPreset: AuctionSpeed;
  pacingPreset?: AuctionPacingPreset;
  hostUserId: string | null;
  hostDisplayName: string;
  challengeId: string | null;
  maxHumanPlayers: number;
  humanCount: number;
  franchiseCount: number;
  totalLots: number;
  completedLots: number;
  allowAiBackfill: boolean;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface AuctionRoomState {
  summary: AuctionRoomSummary;
  rules: AuctionRulesConfig;
  playerPoolMode: string;
  franchises: AuctionFranchiseState[];
  participants: AuctionParticipant[];
  lots: AuctionLotState[];
  currentLotIndex: number;
  currentRound: number;
  lotDeadlineAt: string | null;
  lotTargetDeadlineAt?: string | null;
  stageDeadlineAt?: string | null;
  responseDeadlineAt?: string | null;
  timelineStage?: AuctionLotTimelineStage | null;
  auctioneerCall?: string | null;
  aiThinkingCount?: number;
  pacingPreset?: AuctionPacingPreset;
  serverTimeAt: string;
  bids: AuctionBidRecord[];
  events: AuctionEventRecord[];
  shortlistedPlayerIds: string[];
  myAutoBid: AutoBidConfig | null;
  savedAt: string | null;
  challengeEvaluation?: ChallengeAttemptRecord | null;
}

export type ChallengeObjectiveType =
  | 'min_squad_size'
  | 'max_spend_pct'
  | 'min_remaining_purse'
  | 'min_domestic_players'
  | 'min_role_count'
  | 'min_tier_count'
  | 'elite_under_budget_pct'
  | 'min_avg_ovr';

export interface ChallengeObjective {
  id: string;
  label: string;
  type: ChallengeObjectiveType;
  targetValue: number;
  roleFilter?: PlayerRole;
  tierFilter?: PlayerTier;
}

export interface ChallengeObjectiveResult {
  objectiveId: string;
  label: string;
  passed: boolean;
  actualValue: number;
  targetValue: number;
}

export interface ChallengeDefinition {
  id: string;
  code: string;
  name: string;
  description: string;
  coverTheme: 'navy-gold' | 'royal-blue' | 'emerald' | 'crimson' | 'slate';
  difficulty: AiDifficulty;
  auctionFormat: AuctionFormat;
  leagueCode: string;
  leagueName: string;
  startingPurse: number;
  currency: string;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
  franchiseCount: number;
  bidTimerSeconds: number;
  aiDifficulty: AiDifficulty;
  playerPoolRule: 'all' | 'marquee_only' | 'bowling_heavy' | 'balanced';
  tierRestrictions: PlayerTier[];
  minRoleRequirements: Partial<Record<PlayerRole, number>>;
  objectives: ChallengeObjective[];
  rewardXp: number;
  rewardReputation: number;
  rewardTitle: string;
  isActive: boolean;
  isReplayable: boolean;
  availableFrom: string | null;
  availableUntil: string | null;
}

export interface ChallengeAttemptRecord {
  id: string;
  challengeId: string;
  userId: string;
  auctionId: string;
  status: ChallengeStatus;
  objectiveResults: ChallengeObjectiveResult[];
  rewardXpGranted: number;
  rewardReputationGranted: number;
  rewardClaimedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedSoloDraftConfig {
  leagueCode: string;
  seasonLabel: string;
  franchiseName: string;
  franchiseCity: string;
  franchiseAccentHex: string;
  auctionFormat: AuctionFormat;
  playerPoolRule: 'all' | 'elite_rare' | 'balanced';
  aiDifficulty: AiDifficulty;
  speedPreset: AuctionSpeed;
  customCurrency?: string;
  customStartingPurse?: number;
  customMaxSquad?: number;
  customMaxOverseas?: number;
  savedAt: string;
}

// ============================================================================
// PHASE 04 — AI FRANCHISE INTELLIGENCE & GAME HUB TYPES
// ============================================================================

export type AiPersonalityCode =
  | 'AGGRESSIVE_OWNER'
  | 'TACTICAL_MANAGER'
  | 'BOWLING_SPECIALIST'
  | 'FUTURE_BUILDER'
  | 'BUDGET_CONTROLLER';

export type AuctionLifecyclePhase = 'Early' | 'Middle' | 'Late';

export interface AiRoleWeights {
  Batter: number;
  'Wicketkeeper Batter': number;
  'Batting All-rounder': number;
  'Bowling All-rounder': number;
  'Fast Bowler': number;
  'Spin Bowler': number;
}

export interface AiPersonaConfig {
  id: string;
  code: string;
  name: string;
  archetype: string;
  description: string;
  riskTolerance: number; // 0..1
  biddingAggression: number; // 0..1
  budgetDiscipline: number; // 0..1
  biddingWarPropensity: number; // 0..1
  overpayLimitPct: number; // e.g., 25 = up to +25% over fair value
  shortTermVsLongTerm: number; // 0 = youth/future, 1 = win-now
  preferredAgeMin: number;
  preferredAgeMax: number;
  preferredTiers: PlayerTier[];
  roleWeights: AiRoleWeights;
  overseasWeight: number;
  potentialWeight: number;
  formWeight: number;
  experienceWeight: number;
  isActive: boolean;
  updatedAt: string;
}

export interface AiDifficultyConfig {
  difficulty: AiDifficulty;
  valuationAccuracy: number; // 0.65..1.0
  valuationNoisePct: number; // 0.02..0.18
  maxPurseShareSinglePlayer: number; // 0.25..0.65
  reserveSafetyMultiplier: number; // 0.85..1.4
  adaptationSpeed: number; // 0..1
  latePhaseBargainHunter: boolean;
  pivotAfterOutbidCount: number;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AiValuationWeightsConfig {
  overallRatingWeight: number;
  roleRatingWeight: number;
  potentialWeight: number;
  formWeight: number;
  experienceFitnessWeight: number;
  scarcityMultiplier: number;
  squadNeedBoost: number;
  competitionInflationFactor: number;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AiStrategyConfig {
  earlyPhasePurseCapPct: number;
  latePhaseBargainThresholdPct: number;
  heavyEarlySpendThresholdPct: number;
  heavyEarlySpendBrakeFactor: number;
  paceDepthTarget: number;
  spinDepthTarget: number;
  battingDepthTarget: number;
  wicketkeeperTarget: number;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AiFranchiseProfile {
  franchiseId: string;
  franchiseName: string;
  personaId: string;
  personaName: string;
  archetype: string;
  difficulty: AiDifficulty;
  pursuedPlayerIds: string[];
  outbidPlayerIds: string[];
  failedPursuitCount: number;
  bidsPlacedCount: number;
  lotsWonCount: number;
  heavyEarlySpendTriggered: boolean;
  pivotedRoles: PlayerRole[];
}

export interface AiSquadAnalysis {
  remainingSlotsToMin: number;
  remainingSlotsToMax: number;
  overseasSlotsRemaining: number;
  battingDepthCount: number;
  paceBowlingCount: number;
  spinBowlingCount: number;
  wicketkeeperCount: number;
  allRounderCount: number;
  minimumReserveCash: number;
  disposablePurse: number;
  criticalMissingRoles: PlayerRole[];
  roleNeedScore: number; // 0.5..2.0
  remainingPoolSupplyForRole: number;
  scarcityScore: number; // 0.9..1.5
  balanceScore: number; // 0..100
}

export interface AiValuationBreakdown {
  baseMarketEstimate: number;
  skillScoreComponent: number;
  roleWeightMultiplier: number;
  needMultiplier: number;
  scarcityMultiplier: number;
  personalityFactor: number;
  ageAndFormFactor: number;
  competitionFactor: number;
  phaseAdaptationFactor: number;
  difficultyMultiplier: number;
  rawEstimatedValue: number;
  finalMaxValuation: number;
  maxAllowedBid: number;
  blockedReason: string | null;
}

export type AiDecisionAction = 'BID' | 'PASS' | 'WITHDRAW' | 'PIVOT' | 'WAIT';

export interface AiBidDecision {
  shouldBid: boolean;
  action: AiDecisionAction;
  bidAmount: number | null;
  reasonCode: string;
  publicExplanation: string | null; // Safe for room feed (never leaks exact ceilings)
  adminExplanation: string; // Detailed admin diagnostic explanation
  valuation: AiValuationBreakdown;
  squadAnalysis: AiSquadAnalysis;
  auctionPhase: AuctionLifecyclePhase;
  urgencyScore: number;
}

export interface AiDecisionLogEntry {
  id: string;
  auctionId: string;
  roomCode: string;
  lotId: string;
  playerId: string;
  playerName: string;
  playerRole: PlayerRole;
  franchiseId: string;
  franchiseName: string;
  personaId: string;
  personaName: string;
  difficulty: AiDifficulty;
  auctionPhase: AuctionLifecyclePhase;
  action: AiDecisionAction;
  bidAmount: number | null;
  estimatedValuation: number;
  maxAllowedBid: number;
  needScore: number;
  reasonCode: string;
  explanation: string;
  createdAt: string;
}

export interface AiPerformanceMetric {
  personaId: string;
  personaName: string;
  archetype: string;
  auctionsParticipated: number;
  totalBidsPlaced: number;
  lotsWon: number;
  avgPurchasePrice: number;
  avgPurseUtilizationPct: number;
  avgRoleBalanceScore: number;
  winRatePct: number;
}

export type GameEventType =
  | 'daily_challenge'
  | 'weekly_challenge'
  | 'featured_challenge'
  | 'limited_event'
  | 'multiplayer_spotlight';

export interface GameEventRecord {
  id: string;
  code: string;
  eventType: GameEventType;
  title: string;
  subtitle: string;
  description: string;
  rewardSummary: string;
  targetRoute: string;
  challengeId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  priority: number;
  updatedAt: string;
}

export type GameNotificationCategory =
  | 'auction_invite'
  | 'challenge_completed'
  | 'reward_claimed'
  | 'league_unlocked'
  | 'event'
  | 'system';

export interface GameNotificationRecord {
  id: string;
  userId: string | null;
  category: GameNotificationCategory;
  title: string;
  message: string;
  actionRoute: string | null;
  actionLabel: string | null;
  isRead: boolean;
  createdAt: string;
}

export type QuickPlayModeKey = 'solo' | 'multiplayer' | 'challenge' | 'quick' | 'custom';

export type LobbyModeId =
  | 'career'
  | 'auction'
  | 'tournament'
  | 'multiplayer'
  | 'challenge'
  | 'custom'
  | 'franchise'
  | 'records';

export interface GameHomeConfig {
  heroHeadline: string;
  heroSubheadline: string;
  announcementTitle: string;
  announcementBody: string;
  promoBannerText: string;
  promoBannerCtaLabel: string;
  promoBannerCtaRoute: string;
  featuredModes: QuickPlayModeKey[];
  visibleLobbyModes?: LobbyModeId[];
  featuredPlayerIds?: string[];
  heroBackdropUrl?: string;
  featuredChallengeId: string | null;
  visibleLeagueCodes: string[];
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AchievementRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  category: 'Ownership' | 'Auctions' | 'Challenges' | 'Progression';
  xpReward: number;
  reputationReward: number;
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
}

export interface GameHubDashboardData {
  homeConfig: GameHomeConfig;
  activeEvents: GameEventRecord[];
  notifications: GameNotificationRecord[];
  unreadNotificationsCount: number;
  achievements: AchievementRecord[];
  careerSummary: {
    level: number;
    xp: number;
    xpGoal: number;
    xpProgressPct: number;
    reputation: number;
    auctionsPlayed: number;
    auctionsCompleted: number;
    playersAcquiredTotal: number;
    challengesCompleted: number;
    unlockedLeaguesCount: number;
    totalLeaguesCount: number;
  };
  activeCareerSave?: CareerSaveSlotSummary | null;
  careerSavesCount?: number;
  trophiesCount?: number;
  continueAuction: AuctionRoomSummary | null;
  recentAuctions: AuctionRoomSummary[];
  recentActivity: Array<{
    id: string;
    title: string;
    detail: string;
    timestamp: string;
    route: string;
    category: 'auction' | 'challenge' | 'franchise' | 'career';
  }>;
  publicMultiplayerRoomsCount: number;
  featuredChallenge: ChallengeDefinition | null;
  challengeCount: number;
  activeChallengesPreview: ChallengeDefinition[];
  availableLeaguesCount: number;
  starterLeagueName: string;
  achievementsUnlockedCount: number;
  featuredPlayers: PublicPlayerProfile[];
  franchiseOverviewSummary: {
    squadCount: number;
    maxSquadSize: number;
    overallStrength: number;
    chemistryScore: number;
    remainingPurse: number;
    currency: string;
    hasPlayingXI: boolean;
  };
  activeTournamentsList: Array<{
    id: string;
    name: string;
    leagueName: string;
    cricketFormat: CricketFormat;
    status: TournamentStatus;
    stageLabel: string;
    progressPct: number;
    humanPosition: number | null;
    nextMatchId: string | null;
    nextMatchLabel: string | null;
  }>;
  activeTournament?: {
    id: string;
    name: string;
    cricketFormat: CricketFormat;
    status: TournamentStatus;
    humanPosition: number | null;
    humanPoints: number | null;
    nextMatchId: string | null;
    nextMatchLabel: string | null;
  } | null;
  competitiveProfile?: CompetitiveRankProfile;
  onlinePresenceSummary?: {
    onlineOwnersCount: number;
    friendsOnlineCount: number;
    pendingFriendRequestsCount: number;
    pendingInvitesCount: number;
    unreadSocialCount: number;
  };
  onlineLeaguesPreview?: OfficialLeagueSeason[];
  upcomingOnlineMatches?: Array<{
    matchId: string;
    tournamentId: string;
    tournamentName: string;
    leagueCode: string;
    opponentName: string;
    cricketFormat: CricketFormat;
    stageLabel: string;
    competitionMode: CompetitionMode;
  }>;
  activeMatchmakingTicket?: MatchmakingTicket | null;
}

export interface FranchiseHeadquartersData {
  profile: UserProfile;
  activeAuction: AuctionRoomSummary | null;
  latestCompletedAuction: AuctionRoomSummary | null;
  squadRoster: Array<{
    player: PublicPlayerProfile;
    purchasePrice: number;
    currency: string;
    auctionTitle: string;
    auctionId: string;
    acquiredAt: string;
  }>;
  financialSummary: {
    totalInitialPurse: number;
    totalSpent: number;
    totalRemaining: number;
    currency: string;
    avgSigningCost: number;
    highestSigningName: string | null;
    highestSigningPrice: number;
    purseUtilizationPct: number;
  };
  roleBreakdown: Record<PlayerRole, number>;
  recentTransactions: Array<{
    id: string;
    playerName: string;
    role: PlayerRole;
    amount: number;
    currency: string;
    auctionTitle: string;
    timestamp: string;
  }>;
}

export interface AdminGameAnalytics {
  auctionStats: {
    totalRooms: number;
    activeRooms: number;
    completedRooms: number;
    completionRatePct: number;
    totalBidsPlaced: number;
    aiBidsPlaced: number;
    humanBidsPlaced: number;
    totalLotsSold: number;
    totalLotsUnsold: number;
    averageWinningBid: number;
  };
  modeBreakdown: Array<{
    mode: AuctionMode;
    roomsCount: number;
    completedCount: number;
  }>;
  challengeMetrics: {
    totalChallenges: number;
    activeChallenges: number;
    totalAttempts: number;
    completedAttempts: number;
    rewardsClaimed: number;
  };
  mostContestedPlayers: Array<{
    playerId: string;
    playerName: string;
    role: PlayerRole;
    bidCount: number;
    highestPrice: number;
  }>;
  aiMetrics: AiPerformanceMetric[];
  recentAiDecisions: AiDecisionLogEntry[];
}

// ============================================================================
// PHASE 05 — FRANCHISE HEADQUARTERS, SQUAD MANAGEMENT & PACING TYPES
// ============================================================================

export type BattingApproach = 'Aggressive' | 'Balanced' | 'Conservative';
export type BowlingApproach = 'Pace-focused' | 'Spin-focused' | 'Balanced';
export type TeamPhilosophy = 'Youth development' | 'Experienced' | 'Balanced' | 'Star-driven';

export interface LeagueSquadRuleConfig {
  leagueCode: string;
  leagueName: string;
  seasonLabel: string;
  currency: string;
  startingPurse: number;
  minReservePerSlot: number;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
  playingXISize: number;
  minWicketkeepers: number;
  minBowlers: number;
  maxSubstitutes: number;
  allowImpactPlayer: boolean;
  allowPlayerRelease: boolean;
  releaseRefundPct: number;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface FranchisePlayerAssignment {
  id: string;
  userId: string;
  franchiseId: string;
  player: PublicPlayerProfile;
  leagueCode: string;
  seasonLabel: string;
  auctionId: string;
  auctionTitle: string;
  purchasePrice: number;
  currency: string;
  status: 'active' | 'released';
  acquiredAt: string;
  releasedAt: string | null;
  releaseReason: string | null;
  refundAmount: number;
}

export interface FranchiseFinancialTransaction {
  id: string;
  userId: string;
  type: 'acquisition' | 'release_refund' | 'purse_allocation' | 'retention_adjustment';
  direction: 'debit' | 'credit';
  amount: number;
  balanceAfter: number;
  currency: string;
  playerId: string | null;
  playerName: string | null;
  role: PlayerRole | null;
  auctionId: string | null;
  auctionTitle: string | null;
  notes: string;
  createdAt: string;
}

export interface FranchisePlayerReleaseRecord {
  id: string;
  assignmentId: string;
  userId: string;
  playerId: string;
  playerName: string;
  role: PlayerRole;
  leagueCode: string;
  purchasePrice: number;
  refundAmount: number;
  currency: string;
  reason: string;
  releasedAt: string;
}

export interface FranchisePlayingXISlot {
  order: number; // 1..11
  assignmentId: string;
  playerId: string;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isWicketkeeper: boolean;
  isBowlingOption: boolean;
}

export interface FranchisePlayingXI {
  id: string;
  userId: string;
  name: string;
  leagueCode: string;
  isDefault: boolean;
  slots: FranchisePlayingXISlot[];
  substituteAssignmentIds: string[];
  impactAssignmentId: string | null;
  validationErrors: string[];
  updatedAt: string;
}

export interface FranchiseStrategyConfig {
  userId: string;
  leagueCode: string;
  battingApproach: BattingApproach;
  bowlingApproach: BowlingApproach;
  teamPhilosophy: TeamPhilosophy;
  powerplayNote: string;
  deathOversNote: string;
  updatedAt: string;
}

export interface FranchiseChemistryFactor {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  explanation: string;
}

export interface FranchiseChemistryReport {
  overallScore: number; // 0..100
  ratingModifier: number; // modest +/- modifier (-3.0 to +4.0)
  label: string;
  factors: FranchiseChemistryFactor[];
  simulationNotice: string;
}

export interface SquadBalanceAlert {
  severity: 'critical' | 'warning' | 'info' | 'good';
  code: string;
  message: string;
}

export interface SquadBalanceReport {
  leagueCode: string;
  squadCount: number;
  minSquadSize: number;
  maxSquadSize: number;
  overseasCount: number;
  maxOverseas: number;
  domesticCount: number;
  completionPct: number;
  overallStrength: number;
  battingStrength: number;
  bowlingStrength: number;
  fieldingStrength: number;
  roleCounts: Record<PlayerRole, number>;
  depthCounts: {
    topOrder: number;
    middleOrder: number;
    finishers: number;
    wicketkeepers: number;
    allRounders: number;
    paceBowlers: number;
    spinBowlers: number;
    powerplayBowlers: number;
    deathBowlers: number;
  };
  alerts: SquadBalanceAlert[];
  missingRoles: PlayerRole[];
}

export interface FranchiseHqOverviewData {
  profile: UserProfile;
  leagueRules: LeagueSquadRuleConfig;
  activeAssignments: FranchisePlayerAssignment[];
  releasedHistory: FranchisePlayerReleaseRecord[];
  balanceReport: SquadBalanceReport;
  chemistryReport: FranchiseChemistryReport;
  strategy: FranchiseStrategyConfig;
  lineups: FranchisePlayingXI[];
  activeLineup: FranchisePlayingXI | null;
  financialSummary: {
    startingPurse: number;
    spentAmount: number;
    refundedAmount: number;
    remainingPurse: number;
    currency: string;
    avgSigningCost: number;
    highestSigningName: string | null;
    highestSigningPrice: number;
    purseUtilizationPct: number;
  };
  transactions: FranchiseFinancialTransaction[];
  seasonObjectives: Array<{
    id: string;
    label: string;
    completed: boolean;
    progressLabel: string;
  }>;
  recentAuctions: AuctionRoomSummary[];
}

export interface AdminFranchiseSummaryRecord {
  userId: string;
  ownerDisplayName: string;
  ownerEmail: string;
  franchiseName: string;
  franchiseCity: string;
  franchiseEmblem: string;
  leagueCode: string;
  squadCount: number;
  overseasCount: number;
  startingPurse: number;
  remainingPurse: number;
  totalSpent: number;
  currency: string;
  overallStrength: number;
  chemistryScore: number;
  lineupReady: boolean;
  alertsCount: number;
  updatedAt: string;
}

export interface AuctionLotTimingRecord {
  id: string;
  auctionId: string;
  roomCode: string;
  lotId: string;
  playerId: string;
  playerName: string;
  pacingPreset: AuctionPacingPreset;
  targetLotSeconds: number;
  actualDurationMs: number;
  bidCount: number;
  aiWithdrawalsCount: number;
  outcome: 'sold' | 'unsold';
  basePrice: number;
  finalPrice: number;
  createdAt: string;
}

export interface AuctionPacingAnalytics {
  totalLotsTracked: number;
  avgLotDurationSeconds: number;
  avgBidResponseSeconds: number;
  avgAiDecisionSeconds: number;
  avgBidsPerPlayer: number;
  aiWithdrawalRatePct: number;
  unsoldRatePct: number;
  avgPriceVsBaseMultiplier: number;
  avgAuctionCompletionMinutes: number;
  presetComparison: Array<{
    preset: AuctionPacingPreset;
    lotsCount: number;
    avgLotDurationSeconds: number;
    avgBidsPerPlayer: number;
    unsoldRatePct: number;
    avgPriceVsBaseMultiplier: number;
  }>;
  recentLotTimings: AuctionLotTimingRecord[];
}

// ============================================================================
// PHASE 06 — TOURNAMENT ECOSYSTEM & BALL-BY-BALL MATCH SIMULATION ENGINE
// ============================================================================

export type CricketFormat = 'T20' | 'T10' | 'ODI' | 'Test';

export type TournamentFormat =
  | 'round_robin'
  | 'double_round_robin'
  | 'group_stage'
  | 'playoffs'
  | 'semi_final_final'
  | 'league_playoffs'
  | 'custom';

export type TournamentStatus = 'upcoming' | 'league_stage' | 'playoffs' | 'completed' | 'archived';

export type PitchType = 'Batting Paradise' | 'Green Seam' | 'Turning Track' | 'Balanced Deck';

export type WeatherCondition = 'Clear Skies' | 'Overcast & Swing' | 'Humid Evening' | 'Dry Heat';

export type MatchPresentationMode = 'instant' | 'over_by_over' | 'ball_by_ball';

export type MatchStatus = 'scheduled' | 'toss' | 'in_progress' | 'completed';

export type TournamentTieBreaker = 'nrr' | 'head_to_head' | 'wins';

export interface VenueProfile {
  id: string;
  code: string;
  name: string;
  city: string;
  country: string;
  pitchType: PitchType;
  defaultWeather: WeatherCondition;
  paceAssist: number;
  spinAssist: number;
  battingEase: number;
  boundaryFactor: number;
  dewLikelihood: number;
  isActive: boolean;
  updatedAt: string;
}

export interface FormatSimulationRule {
  format: CricketFormat;
  label: string;
  maxOversPerInnings: number | null;
  maxMatchOvers: number | null;
  maxInnings: number;
  maxOversPerBowler: number | null;
  powerplayOvers: number;
  allowSuperOverTieBreak: boolean;
  allowDraw: boolean;
  followOnMinimumLead: number | null;
}

export interface CommentaryTemplateConfig {
  dot: string[];
  single: string[];
  double: string[];
  four: string[];
  six: string[];
  wicket: string[];
  extra: string[];
}

export interface SimulationGlobalConfig {
  runRateScale: number;
  wicketFrequencyScale: number;
  pacePitchBias: number;
  spinPitchBias: number;
  weatherSwingFactor: number;
  dewChaseFactor: number;
  chemistryImpactWeight: number;
  formatRules: Record<CricketFormat, FormatSimulationRule>;
  commentaryTemplates: CommentaryTemplateConfig;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface MatchLineupPlayer {
  playerId: string;
  fullName: string;
  displayName: string;
  primaryRole: PlayerRole;
  battingHand: string;
  bowlingStyle: string;
  nationality: string;
  isWicketkeeper: boolean;
  isCaptain: boolean;
  isBowlingOption: boolean;
  battingOrder: number;
  overallRating: number;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  currentForm: number;
  fitnessCondition: string;
  attributes: {
    battingSkill: number;
    powerHitting: number;
    battingConsistency: number;
    timing: number;
    againstPace: number;
    againstSpin: number;
    finishingAbility: number;
    runningBetweenWickets: number;
    bowlingSkill: number;
    paceOrSpinQuality: number;
    bowlingAccuracy: number;
    swing: number;
    seam: number;
    variations: number;
    yorkerAbility: number;
    deathBowling: number;
    powerplayBowling: number;
    economyControl: number;
    wicketTakingAbility: number;
    catching: number;
    wicketkeeping: number;
    pressureHandling: number;
    matchAwareness: number;
  };
}

export interface TournamentTeamEntry {
  teamKey: string;
  franchiseName: string;
  city: string;
  accentHex: string;
  controllerType: 'human' | 'ai';
  ownerUserId: string | null;
  aiPersonaId: string | null;
  groupName: string;
  chemistryScore: number;
  chemistryModifier: number;
  battingApproach: BattingApproach;
  bowlingApproach: BowlingApproach;
  overallRating: number;
  battingStrength: number;
  bowlingStrength: number;
  playingXI: MatchLineupPlayer[];
  usingLoanFillersCount: number;
}

export interface MatchDeliveryEvent {
  sequenceIndex: number;
  inningsNumber: number;
  overNumber: number;
  ballInOver: number;
  strikerId: string;
  strikerName: string;
  nonStrikerId: string;
  nonStrikerName: string;
  bowlerId: string;
  bowlerName: string;
  runsBatter: number;
  runsExtras: number;
  extraType: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
  isLegalDelivery: boolean;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  isWicket: boolean;
  dismissalType: 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | null;
  dismissedPlayerId: string | null;
  dismissedPlayerName: string | null;
  fielderName: string | null;
  commentary: string;
  cumulativeRuns: number;
  cumulativeWickets: number;
  overBallLabel: string;
}

export interface MatchOverSummary {
  overNumber: number;
  inningsNumber: number;
  bowlerId: string;
  bowlerName: string;
  runsInOver: number;
  wicketsInOver: number;
  scoreAfterOver: string;
  ballLabels: string[];
  deliveries: MatchDeliveryEvent[];
}

export interface MatchBatterInnings {
  battingOrder: number;
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
}

export interface MatchBowlerFigures {
  playerId: string;
  playerName: string;
  bowlingStyle: string;
  legalBalls: number;
  oversDisplay: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface MatchFallOfWicket {
  wicketNumber: number;
  scoreAtFall: number;
  oversDisplay: string;
  playerId: string;
  playerName: string;
  dismissalText: string;
}

export interface MatchPartnership {
  wicketNumber: number;
  batter1Name: string;
  batter2Name: string;
  runs: number;
  balls: number;
}

export interface MatchInningsState {
  inningsNumber: number;
  battingTeamKey: string;
  battingTeamName: string;
  bowlingTeamKey: string;
  bowlingTeamName: string;
  totalRuns: number;
  wicketsLost: number;
  legalBalls: number;
  oversDisplay: string;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  targetRuns: number | null;
  runRate: number;
  requiredRunRate: number | null;
  allOut: boolean;
  declared: boolean;
  battingCard: MatchBatterInnings[];
  bowlingCard: MatchBowlerFigures[];
  fallOfWickets: MatchFallOfWicket[];
  partnerships: MatchPartnership[];
  overs: MatchOverSummary[];
  deliveries: MatchDeliveryEvent[];
}

export interface MatchTacticalOverride {
  battingApproach: BattingApproach;
  bowlingApproach: BowlingApproach;
  preferredNextBowlerId: string | null;
}

export interface MatchCenterState {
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
  status: MatchStatus;
  presentationMode: MatchPresentationMode;
  deterministicSeed: number;
  tossWinnerKey: string | null;
  tossWinnerName: string | null;
  tossDecision: 'bat' | 'bowl' | null;
  currentInningsNumber: number;
  revealedBallIndex: number;
  totalComputedDeliveries: number;
  isResultLocked: boolean;
  winnerTeamKey: string | null;
  winnerTeamName: string | null;
  isTie: boolean;
  isDraw: boolean;
  superOverPlayed: boolean;
  superOverSummary: string | null;
  resultSummary: string | null;
  playerOfMatch: {
    playerId: string;
    playerName: string;
    teamKey: string;
    teamName: string;
    summary: string;
  } | null;
  userTactics: MatchTacticalOverride | null;
  canAdjustTacticsNow: boolean;
  liveSnapshot: {
    inningsNumber: number;
    battingTeamKey: string;
    battingTeamName: string;
    bowlingTeamKey: string;
    bowlingTeamName: string;
    scoreDisplay: string;
    oversDisplay: string;
    runRate: number;
    targetRuns: number | null;
    requiredRunRate: number | null;
    runsNeeded: number | null;
    ballsRemaining: number | null;
    striker: MatchBatterInnings | null;
    nonStriker: MatchBatterInnings | null;
    currentBowler: MatchBowlerFigures | null;
    currentPartnership: MatchPartnership | null;
    recentBalls: MatchDeliveryEvent[];
    latestEvent: MatchDeliveryEvent | null;
  } | null;
  innings: MatchInningsState[];
  simulationLog: string[];
  completedAt: string | null;
  updatedAt: string;
}

export interface TournamentMatchSummary {
  id: string;
  tournamentId: string;
  stageCode: string;
  stageLabel: string;
  matchNumber: number;
  cricketFormat: CricketFormat;
  homeTeamKey: string;
  homeTeamName: string;
  homeAccentHex: string;
  awayTeamKey: string;
  awayTeamName: string;
  awayAccentHex: string;
  venueName: string;
  venueCity: string;
  pitchType: PitchType;
  weatherCondition: WeatherCondition;
  status: MatchStatus;
  homeScoreDisplay: string | null;
  awayScoreDisplay: string | null;
  winnerTeamKey: string | null;
  resultSummary: string | null;
  playerOfMatchName: string | null;
  involvesHuman: boolean;
  isPlayoffMatch: boolean;
  completedAt: string | null;
}

export interface TournamentStandingRow {
  position: number;
  teamKey: string;
  franchiseName: string;
  accentHex: string;
  controllerType: 'human' | 'ai';
  groupName: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  tiesOrNr: number;
  draws: number;
  points: number;
  runsFor: number;
  oversForDisplay: string;
  runsAgainst: number;
  oversAgainstDisplay: string;
  netRunRate: number;
  qualified: boolean;
  recentForm: Array<'W' | 'L' | 'T' | 'D'>;
}

export interface TournamentPlayerStatRow {
  playerId: string;
  playerName: string;
  teamKey: string;
  teamName: string;
  primaryRole: PlayerRole;
  matches: number;
  runs: number;
  ballsFaced: number;
  strikeRate: number;
  battingAverage: number;
  highestScore: number;
  fifties: number;
  hundreds: number;
  fours: number;
  sixes: number;
  wickets: number;
  oversDisplay: string;
  runsConceded: number;
  economy: number;
  bestBowling: string;
  mvpPoints: number;
}

export interface TournamentRecord {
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
  standings: TournamentStandingRow[];
  matches: TournamentMatchSummary[];
  playerStats: TournamentPlayerStatRow[];
  leaderboards: {
    leadingRunScorers: TournamentPlayerStatRow[];
    leadingWicketTakers: TournamentPlayerStatRow[];
    mvpLeaders: TournamentPlayerStatRow[];
    highestTeamTotals: Array<{
      matchId: string;
      teamName: string;
      scoreDisplay: string;
      opponentName: string;
    }>;
  };
  championTeamKey: string | null;
  championTeamName: string | null;
  playerOfTournament: {
    playerId: string;
    playerName: string;
    teamName: string;
    mvpPoints: number;
  } | null;
  humanTeamKey: string | null;
  nextHumanMatchId: string | null;
  nextPendingMatchId: string | null;
  competitionMode?: CompetitionMode;
  onlineLeagueSeasonId?: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentRewardSummary {
  xpGranted: number;
  reputationGranted: number;
  reason: string;
  alreadyClaimed: boolean;
}

// ============================================================================
// PHASE 08 — MULTI-SEASON CAREER MODE, PLAYER LIFECYCLE & FRANCHISE LEGACY
// ============================================================================

export type CareerSeasonStage =
  | 'season_announcement'
  | 'pre_season_prep'
  | 'retention_release'
  | 'auction_preparation'
  | 'player_auction'
  | 'squad_finalization'
  | 'tournament_fixtures'
  | 'league_competition'
  | 'playoffs'
  | 'championship_final'
  | 'season_awards'
  | 'financial_settlement'
  | 'season_review'
  | 'off_season'
  | 'next_season_prep';

export type CareerSaveStatus = 'active' | 'archived' | 'completed';

export type CareerFranchiseTier =
  | 'Emerging Franchise'
  | 'Rising Contender'
  | 'Established Franchise'
  | 'Elite Franchise'
  | 'Legendary Franchise';

export type CareerObjectiveHorizon = 'short_term' | 'seasonal' | 'long_term';

export type LeagueUnlockConditionType =
  | 'starter'
  | 'season_complete'
  | 'qualify_playoffs'
  | 'win_championship'
  | 'reputation_threshold'
  | 'career_level';

export interface LeagueUnlockConditionRule {
  leagueCode: string;
  leagueName: string;
  conditionType: LeagueUnlockConditionType;
  targetValue: number;
  description: string;
  isActive: boolean;
}

export interface CareerRetentionRuleConfig {
  leagueCode: string;
  leagueName: string;
  maxRetentions: number;
  retentionFeePct: number;
  baseContractSeasons: number;
  allowRtm: boolean;
  purseRolloverPct: number;
}

export interface CareerFranchiseTierRule {
  tier: CareerFranchiseTier;
  minReputation: number;
  minSeasonsPlayed: number;
  minChampionships: number;
  badgeLabel: string;
}

export interface CareerPlayerLifecycleConfig {
  developmentAgeMin: number;
  developmentAgeMax: number;
  peakAgeMin: number;
  peakAgeMax: number;
  declineAgeMin: number;
  declineAgeMax: number;
  retirementAgeMin: number;
  retirementAgeMax: number;
  maxAnnualGain: number;
  maxAnnualDecline: number;
  trainingImpactWeight: number;
  matchParticipationWeight: number;
  autoRetireOnExtremeAge: boolean;
}

export interface YouthIntakeConfig {
  enabled: boolean;
  prospectsPerIntake: number;
  minAge: number;
  maxAge: number;
  maxStartingOvr: number;
  minPotential: number;
  maxPotential: number;
  requireAdminApproval: boolean;
}

export interface CareerAdminConfig {
  seasonMatchXpWin: number;
  seasonMatchXpLoss: number;
  championshipReputationBonus: number;
  playoffReputationBonus: number;
  woodenSpoonReputationPenalty: number;
  allowManualSeasonAdvance: boolean;
  lifecycle: CareerPlayerLifecycleConfig;
  youthIntake: YouthIntakeConfig;
  franchiseTiers: CareerFranchiseTierRule[];
  retentionRules: CareerRetentionRuleConfig[];
  leagueUnlockRules: LeagueUnlockConditionRule[];
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface CareerSquadMember {
  playerId: string;
  playerName: string;
  displayName: string;
  primaryRole: PlayerRole;
  nationality: string;
  overseasClassification: 'Domestic' | 'Overseas';
  overallRating: number;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  effectiveAge: number;
  purchasePrice: number;
  currency: string;
  acquiredSeason: number;
  contractSeasonsRemaining: number;
  retainedSeasonsCount: number;
  status: 'active' | 'released' | 'retired';
  isCaptain: boolean;
  isViceCaptain: boolean;
}

export interface CareerPlayerAttributeDelta {
  attribute: string;
  label: string;
  before: number;
  after: number;
  reason: string;
}

export interface CareerPlayerDevelopmentLog {
  id: string;
  seasonNumber: number;
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  effectiveAge: number;
  phaseLabel: 'Developing' | 'Peak' | 'Declining' | 'Retiring';
  overallBefore: number;
  overallAfter: number;
  deltas: CareerPlayerAttributeDelta[];
  explanation: string;
  createdAt: string;
}

export interface CareerPlayerSeasonEntry {
  seasonNumber: number;
  franchiseName: string;
  leagueCode: string;
  matches: number;
  runs: number;
  ballsFaced: number;
  wickets: number;
  runsConceded: number;
  oversBowled: number;
  highestScore: number;
  bestBowling: string;
  mvpPoints: number;
  awards: string[];
}

export interface CareerPlayerRetirementRecord {
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  nationality: string;
  retiredSeason: number;
  ageAtRetirement: number;
  seasonsPlayed: number;
  franchisesRepresented: string[];
  totalMatches: number;
  totalRuns: number;
  totalWickets: number;
  highestScore: number;
  bestBowling: string;
  championshipsWon: number;
  reason: string;
  tributeSummary: string;
  retiredAt: string;
}

export interface CareerPlayerLifecycleState {
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  nationality: string;
  baseAge: number;
  effectiveAge: number;
  attributeDeltas: Partial<Record<keyof PlayerAttributes, number>>;
  currentOverallRating: number;
  currentBattingRating: number;
  currentBowlingRating: number;
  currentFieldingRating: number;
  potential: number;
  formModifier: number;
  experienceAdded: number;
  injuryCount: number;
  seasonsPlayed: number;
  franchisesRepresented: string[];
  auctionPurchaseHistory: Array<{
    seasonNumber: number;
    franchiseName: string;
    price: number;
    currency: string;
  }>;
  careerMatches: number;
  careerRuns: number;
  careerBallsFaced: number;
  careerWickets: number;
  careerRunsConceded: number;
  careerLegalBallsBowled: number;
  highestScore: number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
  championshipsWon: number;
  awards: string[];
  seasonHistory: CareerPlayerSeasonEntry[];
  developmentLogs: CareerPlayerDevelopmentLog[];
  isRetired: boolean;
  retiredSeason: number | null;
  retirementReason: string | null;
  tributeSummary: string | null;
}

export interface CareerTrophyRecord {
  id: string;
  tournamentId: string;
  tournamentName: string;
  seasonNumber: number;
  leagueCode: string;
  leagueName: string;
  cricketFormat: CricketFormat;
  captainName: string;
  finalOpponent: string;
  resultSummary: string;
  awardedAt: string;
}

export interface CareerReputationLog {
  id: string;
  seasonNumber: number;
  delta: number;
  reputationAfter: number;
  tierAfter: CareerFranchiseTier;
  reason: string;
  createdAt: string;
}

export interface CareerSeasonAwards {
  championFranchise: string | null;
  runnerUpFranchise: string | null;
  bestBatter: { playerId: string; playerName: string; runs: number; strikeRate: number; teamName: string } | null;
  bestBowler: { playerId: string; playerName: string; wickets: number; economy: number; teamName: string } | null;
  bestAllRounder: { playerId: string; playerName: string; runs: number; wickets: number; mvpPoints: number; teamName: string } | null;
  breakthroughPlayer: { playerId: string; playerName: string; age: number; mvpPoints: number; summary: string } | null;
}

export interface CareerSeasonSummary {
  seasonNumber: number;
  leagueCode: string;
  leagueName: string;
  tournamentId: string | null;
  tournamentName: string | null;
  leaguePosition: number | null;
  totalTeams: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  tiesOrNr: number;
  netRunRate: number;
  tournamentResult: string;
  isChampion: boolean;
  qualifiedPlayoffs: boolean;
  awards: CareerSeasonAwards;
  developmentHighlights: CareerPlayerDevelopmentLog[];
  retirementsThisSeason: CareerPlayerRetirementRecord[];
  financialSummary: {
    auctionSpend: number;
    retentionSpend: number;
    prizeRevenue: number;
    matchRevenue: number;
    endingPurse: number;
    currency: string;
  };
  reputationDelta: number;
  reputationAfter: number;
  tierAfter: CareerFranchiseTier;
  seasonAchievementsUnlocked: string[];
  newlyUnlockedLeagues: string[];
  completedAt: string;
}

export interface CareerFranchiseRecords {
  mostRunsInSeason: { playerName: string; runs: number; seasonNumber: number } | null;
  mostWicketsInSeason: { playerName: string; wickets: number; seasonNumber: number } | null;
  highestIndividualScore: { playerName: string; score: number; opponent: string; seasonNumber: number } | null;
  bestBowlingFigures: { playerName: string; wickets: number; runs: number; opponent: string; seasonNumber: number } | null;
  highestPartnership: { batters: string; runs: number; seasonNumber: number } | null;
  highestTeamTotal: { scoreDisplay: string; opponent: string; seasonNumber: number } | null;
  biggestVictory: { summary: string; marginValue: number; seasonNumber: number } | null;
  mostConsecutiveWins: number;
  longestChampionshipDrought: number;
  mostSuccessfulSeason: { seasonNumber: number; wins: number; result: string } | null;
  mostExpensiveAcquisition: { playerName: string; price: number; currency: string; seasonNumber: number } | null;
  bestBargainAcquisition: { playerName: string; price: number; ovr: number; currency: string; seasonNumber: number } | null;
}

export interface CareerFranchiseLegacy {
  foundingSeason: number;
  foundingYear: number;
  totalSeasonsPlayed: number;
  totalChampionships: number;
  tournamentAppearances: number;
  finalsAppearances: number;
  allTimeWins: number;
  allTimeLosses: number;
  allTimeTiesOrNr: number;
  historicalPositions: Array<{
    seasonNumber: number;
    leagueCode: string;
    leagueName: string;
    position: number;
    totalTeams: number;
    result: string;
  }>;
  identityHistory: Array<{
    seasonNumber: number;
    name: string;
    city: string;
    emblem: string;
    accentHex: string;
    changedAt: string;
  }>;
  trophies: CareerTrophyRecord[];
  reputationHistory: CareerReputationLog[];
  records: CareerFranchiseRecords;
  legendaryCaptains: Array<{ playerName: string; seasonsAsCaptain: number; titlesWon: number }>;
  longestServingPlayers: Array<{ playerId: string; playerName: string; seasonsWithClub: number; matches: number }>;
  mostSuccessfulPlayers: Array<{ playerId: string; playerName: string; runs: number; wickets: number; awardsCount: number }>;
}

export interface CareerObjectiveRecord {
  id: string;
  code: string;
  seasonNumber: number;
  horizon: CareerObjectiveHorizon;
  title: string;
  description: string;
  targetValue: number;
  currentValue: number;
  completed: boolean;
  rewardClaimed: boolean;
  rewardXp: number;
  rewardReputation: number;
}

export interface CareerRewardRecord {
  id: string;
  rewardKey: string;
  category: 'Cosmetic Theme' | 'Trophy Decoration' | 'Profile Badge' | 'League Unlock' | 'Career Honor';
  title: string;
  description: string;
  seasonNumber: number;
  claimedAt: string;
}

export interface CareerAiFranchiseState {
  franchiseKey: string;
  franchiseName: string;
  city: string;
  accentHex: string;
  aiPersonaId: string;
  aiPersonaName: string;
  archetype: string;
  currentPurse: number;
  squadPlayerIds: string[];
  championships: number;
  allTimeWins: number;
  allTimeLosses: number;
  strategyNote: string;
  decisionLog: Array<{
    seasonNumber: number;
    action: string;
    summary: string;
    createdAt: string;
  }>;
}

export interface CareerFinancialEntry {
  id: string;
  seasonNumber: number;
  type: 'budget_allocation' | 'retention_fee' | 'auction_purchase' | 'release_refund' | 'match_revenue' | 'prize_money';
  direction: 'credit' | 'debit';
  amount: number;
  balanceAfter: number;
  currency: string;
  description: string;
  createdAt: string;
}

export interface CareerSeasonStageEvent {
  id: string;
  seasonNumber: number;
  stage: CareerSeasonStage;
  title: string;
  detail: string;
  createdAt: string;
}

export interface CareerSaveSlotSummary {
  id: string;
  userId: string;
  careerName: string;
  status: CareerSaveStatus;
  franchiseName: string;
  franchiseCity: string;
  franchiseEmblem: string;
  franchiseAccentHex: string;
  leagueCode: string;
  leagueName: string;
  currentSeasonNumber: number;
  currentStage: CareerSeasonStage;
  franchiseTier: CareerFranchiseTier;
  reputationScore: number;
  careerXp: number;
  totalChampionships: number;
  squadCount: number;
  remainingPurse: number;
  currency: string;
  updatedAt: string;
  createdAt: string;
}

export interface CareerSaveRecord {
  id: string;
  userId: string;
  careerName: string;
  status: CareerSaveStatus;
  franchiseIdentity: {
    name: string;
    city: string;
    shortCode: string;
    emblem: string;
    accentHex: string;
    philosophy: TeamPhilosophy;
    battingApproach: BattingApproach;
    bowlingApproach: BowlingApproach;
  };
  leagueCode: string;
  leagueName: string;
  currentSeasonNumber: number;
  currentStage: CareerSeasonStage;
  currentStageCondition: {
    canAdvance: boolean;
    blockingReasons: string[];
    recommendedActionLabel: string;
  };
  franchiseTier: CareerFranchiseTier;
  reputationScore: number;
  careerXp: number;
  financialState: {
    startingPurse: number;
    currentPurse: number;
    totalSpentAllTime: number;
    totalRewardsAllTime: number;
    seasonAuctionSpend: number;
    seasonRetentionSpend: number;
    currency: string;
    ledger: CareerFinancialEntry[];
  };
  squad: CareerSquadMember[];
  playingXIPlayerIds: string[];
  captainPlayerId: string | null;
  viceCaptainPlayerId: string | null;
  aiFranchises: CareerAiFranchiseState[];
  activeAuctionRoomId: string | null;
  activeTournamentId: string | null;
  pendingRetentionDecisions: Array<{
    playerId: string;
    playerName: string;
    role: PlayerRole;
    ovr: number;
    effectiveAge: number;
    retentionCost: number;
    retained: boolean;
    contractExpired: boolean;
  }>;
  seasonSummaries: CareerSeasonSummary[];
  stageEvents: CareerSeasonStageEvent[];
  playerStates: Record<string, CareerPlayerLifecycleState>;
  retiredPlayers: CareerPlayerRetirementRecord[];
  legacy: CareerFranchiseLegacy;
  objectives: CareerObjectiveRecord[];
  rewards: CareerRewardRecord[];
  unlockedLeagueCodes: string[];
  leagueUnlockStatus: Array<{
    leagueCode: string;
    leagueName: string;
    unlocked: boolean;
    conditionType: LeagueUnlockConditionType;
    targetValue: number;
    description: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PHASE 09 — SCOUTING, TRAINING, INJURIES, CONTRACTS, FACILITIES, ANALYTICS & SETTINGS
// ============================================================================

export interface PurseSnapshot {
  startingPurse: number;
  remainingPurse: number;
  currency: string;
}

export type FranchiseFacilityKey =
  | 'training'
  | 'scouting'
  | 'medical'
  | 'youth_academy'
  | 'analytics';

export interface FranchiseFacilityState {
  key: FranchiseFacilityKey;
  name: string;
  department: string;
  level: number;
  maxLevel: number;
  upgradeCost: number;
  currency: string;
  totalInvested: number;
  effectSummary: string;
  nextLevelEffectSummary: string | null;
  bonusMetrics: {
    trainingGainBonusPct?: number;
    fatigueReductionPct?: number;
    scoutingAccuracyPct?: number;
    maxActiveShortlist?: number;
    injuryRiskReductionPct?: number;
    rehabSpeedMultiplier?: number;
    academyMinPotential?: number;
    analyticsDepthTier?: number;
  };
  lastUpgradedAt: string | null;
}

export type ScoutingAccuracyTier = 'Unscouted' | 'Basic' | 'Detailed' | 'Full Dossier';

export interface ScoutedPlayerView {
  player: PublicPlayerProfile;
  scoutingTier: number; // 0..5
  accuracyPct: number;
  accuracyLabel: ScoutingAccuracyTier;
  shortlisted: boolean;
  watchlisted: boolean;
  targetMaxBid: number | null;
  scoutNotes: string;
  expectedDemandLabel: 'Low' | 'Moderate' | 'High' | 'Marquee Bidding War';
  estimatedPriceMin: number;
  estimatedPriceMax: number;
  revealedPotential: number | null;
  revealedTrueOvrRange: string;
  revealedAttributes: Partial<PlayerAttributes>;
  hiddenAttributesCount: number;
  scoutedAt: string | null;
}

export interface ScoutingOverviewData {
  scoutingLevel: number;
  accuracyCapPct: number;
  scoutingPointsRemaining: number;
  scoutingPointsMax: number;
  shortlistCount: number;
  watchlistCount: number;
  maxShortlist: number;
  reports: ScoutedPlayerView[];
}

export type TrainingFocusKey =
  | 'batting_technique'
  | 'power_hitting'
  | 'batting_consistency'
  | 'pace_bowling'
  | 'spin_bowling'
  | 'bowling_accuracy'
  | 'fielding_agility'
  | 'fitness_conditioning'
  | 'all_round_skills';

export type TrainingIntensity = 'Light' | 'Standard' | 'Intense';

export interface TrainingLogEntry {
  id: string;
  playerId: string;
  playerName: string;
  focusKey: TrainingFocusKey;
  focusLabel: string;
  intensity: TrainingIntensity;
  facilityLevel: number;
  costAmount: number;
  currency: string;
  succeeded: boolean;
  fatigueDelta: number;
  fitnessDelta: number;
  deltas: Array<{
    attribute: string;
    label: string;
    before: number;
    after: number;
  }>;
  summary: string;
  createdAt: string;
}

export type PlayerInjuryStatus = 'Fit' | 'Minor Knock' | 'Strained' | 'Injured' | 'Rehab';
export type InjurySeverity = 'Minor' | 'Moderate' | 'Severe';

export interface PlayerMedicalState {
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  fitnessScore: number; // 0..100
  fatigueScore: number; // 0..100
  injuryStatus: PlayerInjuryStatus;
  injuryName: string | null;
  severity: InjurySeverity | null;
  recoveryMatchesRemaining: number;
  recoveryTotalMatches: number;
  eligibleForXI: boolean;
  eligibleForTraining: boolean;
  matchPerformanceModifier: number; // 0.78..1.04
  lastEventNote: string;
  updatedAt: string;
}

export type ContractStatus = 'Active' | 'Expiring' | 'Renewed' | 'Released' | 'Expired';

export interface PlayerContractRecord {
  id: string;
  assignmentId: string;
  playerId: string;
  playerName: string;
  primaryRole: PlayerRole;
  overallRating: number;
  leagueCode: string;
  auctionPurchasePrice: number;
  annualSalary: number;
  currency: string;
  totalSeasons: number;
  seasonsRemaining: number;
  retentionEligible: boolean;
  renewalCost: number;
  status: ContractStatus;
  signedAt: string;
  updatedAt: string;
}

export interface ContractRuleConfig {
  leagueCode: string;
  leagueName: string;
  defaultContractSeasons: number;
  maxContractSeasons: number;
  salaryPctOfPurchase: number;
  renewalMarkupPct: number;
  earlyReleasePenaltyPct: number;
  allowMidSeasonRenewal: boolean;
}

export type AnimationLevel = 'full' | 'reduced' | 'minimal';
export type InterfaceScale = 'compact' | 'standard' | 'comfortable';

export interface GameSettingsRecord {
  userId: string;
  musicVolume: number; // 0..100
  sfxVolume: number; // 0..100
  soundMuted: boolean;
  commentaryEnabled: boolean;
  animationLevel: AnimationLevel;
  reducedMotion: boolean;
  interfaceScale: InterfaceScale;
  highContrastHud: boolean;
  language: 'en' | 'en-GB' | 'en-AU' | 'hi-LATN';
  notifyAuctionAlerts: boolean;
  notifyMatchResults: boolean;
  notifyMedicalReports: boolean;
  notifyContractExpiry: boolean;
  updatedAt: string;
}

export interface GamePauseStateRecord {
  id: string;
  userId: string;
  mode: 'auction' | 'match' | 'tournament' | 'career';
  entityId: string;
  title: string;
  route: string;
  snapshot: Record<string, unknown>;
  pausedAt: string;
}

export interface NotificationTemplateConfig {
  key: string;
  label: string;
  category: GameNotificationCategory;
  titleTemplate: string;
  messageTemplate: string;
  enabled: boolean;
}

export interface AdminGameplaySystemsConfig {
  scouting: {
    enabled: boolean;
    basePointsPerCycle: number;
    baseReportCost: number;
    deepReportPointsCost: number;
    accuracyByFacilityLevel: number[]; // len 5
  };
  training: {
    enabled: boolean;
    baseDrillCost: number;
    intenseCostMultiplier: number;
    baseSuccessChancePct: number;
    maxSessionsPerCycle: number;
    fatigueGainPerStandardDrill: number;
  };
  injuries: {
    enabled: boolean;
    baseMatchInjuryRiskPct: number;
    intenseTrainingInjuryRiskPct: number;
    fatigueThresholdForRisk: number;
    rehabCostPerMatch: number;
    restFatigueRecovery: number;
  };
  facilities: {
    enabled: boolean;
    maxLevel: number;
    baseUpgradeCost: number;
    costMultiplierPerLevel: number;
  };
  contracts: {
    enabled: boolean;
    rulesByLeague: ContractRuleConfig[];
  };
  defaultSettings: Omit<GameSettingsRecord, 'userId' | 'updatedAt'>;
  notificationTemplates: NotificationTemplateConfig[];
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface AdvancedAnalyticsReport {
  analyticsLevel: number;
  squadSummary: {
    totalPlayers: number;
    avgOverall: number;
    avgAge: number;
    avgFitness: number;
    injuredCount: number;
    expiringContracts: number;
  };
  roleBalanceChart: Array<{
    role: string;
    count: number;
    avgRating: number;
    spendSharePct: number;
  }>;
  expenditureBreakdown: {
    totalAuctionSpend: number;
    totalTrainingSpend: number;
    totalFacilityInvested: number;
    totalAnnualSalaries: number;
    currency: string;
    topPurchases: Array<{
      playerId: string;
      playerName: string;
      role: PlayerRole;
      price: number;
      ovr: number;
      valueIndex: number;
    }>;
  };
  teamMatchTrends: Array<{
    matchId: string;
    label: string;
    format: CricketFormat;
    result: 'W' | 'L' | 'T' | 'D';
    runsScored: number;
    runsConceded: number;
    runRate: number;
  }>;
  playerConsistencyMetrics: Array<{
    playerId: string;
    playerName: string;
    role: PlayerRole;
    matches: number;
    runs: number;
    strikeRate: number;
    wickets: number;
    economy: number;
    consistencyIndex: number;
    efficiencyIndex: number;
    fitnessScore: number;
  }>;
  seasonComparisons: Array<{
    seasonNumber: number;
    leagueCode: string;
    wins: number;
    losses: number;
    netRunRate: number;
    position: number | null;
    result: string;
    spend: number;
  }>;
}// ============================================================================
// ONLINE-FIRST MULTIPLAYER, COMPETITIVE RANK, OFFICIAL LEAGUES & SOCIAL TYPES
// ============================================================================

export type CompetitiveRankTier =
  | 'Bronze'
  | 'Silver'
  | 'Gold'
  | 'Platinum'
  | 'Diamond'
  | 'Master'
  | 'Grandmaster'
  | 'Legend';

export interface SeasonalRankHistoryEntry {
  seasonCode: string;
  seasonNumber: number;
  finalRating: number;
  peakRating: number;
  finalTier: CompetitiveRankTier;
  rankedMatchesPlayed: number;
  rankedWins: number;
  rankedLosses: number;
  rankedAuctionsCompleted: number;
  championshipsWon: number;
  leaderboardPeakRank: number | null;
  rewardTitle: string | null;
  endedAt: string;
}

export interface CompetitiveRankProfile {
  userId: string;
  seasonCode: string;
  seasonNumber: number;
  rankedRating: number;
  peakRating: number;
  rankTier: CompetitiveRankTier;
  division: 'I' | 'II' | 'III';
  rankedWins: number;
  rankedLosses: number;
  rankedTies: number;
  rankedAuctionsCompleted: number;
  rankedTournamentsPlayed: number;
  rankedChampionships: number;
  winStreak: number;
  bestWinStreak: number;
  ratingDeltaLastMatch: number;
  recentForm: Array<'W' | 'L' | 'T'>;
  seasonalRewardsUnlocked: string[];
  seasonHistory: SeasonalRankHistoryEntry[];
  updatedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  franchiseName: string;
  franchiseCity: string;
  franchiseEmblem: string;
  ownerLevel: number;
  rankedRating: number;
  rankTier: CompetitiveRankTier;
  division: 'I' | 'II' | 'III';
  rankedWins: number;
  rankedLosses: number;
  winRatePct: number;
  rankedChampionships: number;
  isOnline: boolean;
}

export type OfficialLeagueCode =
  | 'IPL'
  | 'WPL'
  | 'PSL'
  | 'BBL'
  | 'SA20'
  | 'CPL'
  | 'ILT20'
  | 'THE_HUNDRED'
  | 'BPL'
  | 'LPL'
  | 'MLC'
  | string;

export type OnlineLeagueStatus =
  | 'registration_open'
  | 'active'
  | 'playoffs'
  | 'scheduled'
  | 'unavailable';

export interface OfficialLeagueSeason {
  id: string;
  code: OfficialLeagueCode;
  name: string;
  shortName: string;
  countryOrRegion: string;
  cricketFormat: CricketFormat;
  tierLabel: string;
  accentHex: string;
  seasonCode: string;
  seasonLabel: string;
  status: OnlineLeagueStatus;
  isRanked: boolean;
  requiresOnline: boolean;
  minHumanOwners: number;
  maxFranchises: number;
  registeredUserIds: string[];
  registeredOwners: Array<{
    userId: string;
    displayName: string;
    franchiseName: string;
    franchiseCity: string;
    franchiseEmblem: string;
    registeredAt: string;
  }>;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  seasonStartsAt: string | null;
  purseAmount: number;
  currency: string;
  minSquadSize: number;
  maxSquadSize: number;
  maxOverseas: number;
  activeAuctionRoomId: string | null;
  activeTournamentId: string | null;
  unavailableReason: string | null;
  description: string;
  updatedAt: string;
}

export type OnlinePresenceState = 'online' | 'in_lobby' | 'in_auction' | 'in_match' | 'in_career' | 'offline';

export interface OwnerPresenceRecord {
  userId: string;
  displayName: string;
  franchiseName: string;
  franchiseCity: string;
  franchiseEmblem: string;
  ownerLevel: number;
  rankedRating: number;
  rankTier: CompetitiveRankTier;
  status: OnlinePresenceState;
  activityLabel: string;
  roomId: string | null;
  lastSeenAt: string;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'declined';

export interface FriendRelationRecord {
  id: string;
  requesterUserId: string;
  recipientUserId: string;
  status: FriendRequestStatus;
  peerUserId: string;
  peerDisplayName: string;
  peerFranchiseName: string;
  peerFranchiseEmblem: string;
  peerOwnerLevel: number;
  peerRankTier: CompetitiveRankTier;
  peerRankedRating: number;
  peerOnlineStatus: OnlinePresenceState;
  peerActivityLabel: string;
  direction: 'incoming' | 'outgoing' | 'friend';
  createdAt: string;
  updatedAt: string;
}

export type MultiplayerInviteType = 'auction_room' | 'online_league' | 'tournament';
export type MultiplayerInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface MultiplayerInviteRecord {
  id: string;
  type: MultiplayerInviteType;
  senderUserId: string;
  senderDisplayName: string;
  senderFranchiseName: string;
  recipientUserId: string;
  targetId: string;
  targetCode: string | null;
  targetTitle: string;
  leagueCode: string;
  competitionMode: CompetitionMode;
  message: string;
  status: MultiplayerInviteStatus;
  createdAt: string;
  respondedAt: string | null;
}

export interface MatchmakingTicket {
  id: string;
  userId: string;
  displayName: string;
  queueType: 'ranked_auction' | 'casual_auction' | 'ranked_league';
  leagueCode: string;
  auctionFormat: AuctionFormat;
  rankedRating: number;
  status: 'searching' | 'matched' | 'cancelled';
  matchedRoomId: string | null;
  matchedRoomCode: string | null;
  joinedAt: string;
  updatedAt: string;
}

export type PlayerReportCategory = 'collusion' | 'harassment' | 'match_manipulation' | 'impersonation' | 'bug_abuse';
export type PlayerReportStatus = 'open' | 'under_review' | 'resolved' | 'dismissed';

export interface PlayerReportRecord {
  id: string;
  reporterUserId: string;
  reporterDisplayName: string;
  reportedUserId: string;
  reportedDisplayName: string;
  category: PlayerReportCategory;
  contextType: 'auction' | 'tournament' | 'lobby' | 'profile';
  contextId: string | null;
  reason: string;
  status: PlayerReportStatus;
  adminResolutionNote: string | null;
  reviewedByEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

