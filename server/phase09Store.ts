import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW } from '../src/data/phase01Catalog.ts';
import type {
  AdminGameplaySystemsConfig,
  AdvancedAnalyticsReport,
  ContractRuleConfig,
  FranchiseFacilityKey,
  FranchiseFacilityState,
  GamePauseStateRecord,
  GameSettingsRecord,
  InjurySeverity,
  NotificationTemplateConfig,
  PlayerAttributes,
  PlayerContractRecord,
  PlayerInjuryStatus,
  PlayerMedicalState,
  PublicPlayerProfile,
  ScoutedPlayerView,
  ScoutingAccuracyTier,
  ScoutingOverviewData,
  TrainingFocusKey,
  TrainingIntensity,
  TrainingLogEntry,
  UserProfile,
} from '../src/types/domain.ts';
import { careerStore } from './careerStore.ts';
import { franchiseHqStore, registerXiPlayerEligibilityProvider } from './franchiseHqStore.ts';
import { gameHubStore } from './gameHubStore.ts';
import { playerStore } from './playerStore.ts';
import { tournamentStore } from './tournamentStore.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const FACILITY_META: Record<
  FranchiseFacilityKey,
  { name: string; department: string; description: string }
> = {
  training: {
    name: 'High-Performance Training Center',
    department: 'Skill & Conditioning',
    description: 'Increases training attribute gain probability and reduces drill fatigue accumulation.',
  },
  scouting: {
    name: 'Global Scouting Network',
    department: 'Talent Intelligence',
    description: 'Unlocks higher scouting accuracy tiers, deeper hidden attributes, and larger shortlists.',
  },
  medical: {
    name: 'Sports Medicine & Rehab Clinic',
    department: 'Player Welfare',
    description: 'Reduces match and training injury risk while accelerating recovery and rehab speed.',
  },
  youth_academy: {
    name: 'Franchise Youth Academy',
    department: 'Emerging Prospects',
    description: 'Raises academy prospect quality and provides bonus emerging-talent scouting coverage.',
  },
  analytics: {
    name: 'Performance Analytics Lab',
    department: 'Valuation & Strategy',
    description: 'Sharpens auction valuation ranges and unlocks multi-season statistical insights.',
  },
};

const ALL_ATTR_KEYS: Array<keyof PlayerAttributes> = [
  'battingSkill',
  'powerHitting',
  'battingConsistency',
  'timing',
  'againstPace',
  'againstSpin',
  'finishingAbility',
  'runningBetweenWickets',
  'bowlingSkill',
  'paceOrSpinQuality',
  'bowlingAccuracy',
  'swing',
  'seam',
  'variations',
  'yorkerAbility',
  'deathBowling',
  'powerplayBowling',
  'economyControl',
  'wicketTakingAbility',
  'fieldingSkill',
  'catching',
  'groundFielding',
  'throwingAccuracy',
  'wicketkeepingSkill',
  'fitness',
  'stamina',
  'leadership',
  'experience',
  'pressureHandling',
];

const BASIC_PUBLIC_ATTRS: Array<keyof PlayerAttributes> = [
  'battingSkill',
  'bowlingSkill',
  'fieldingSkill',
  'experience',
  'fitness',
];

const DETAILED_EXTRA_ATTRS: Array<keyof PlayerAttributes> = [
  'powerHitting',
  'battingConsistency',
  'timing',
  'againstPace',
  'againstSpin',
  'bowlingAccuracy',
  'economyControl',
  'wicketTakingAbility',
  'catching',
  'leadership',
];

const TRAINING_PROGRAMS: Record<
  TrainingFocusKey,
  { label: string; attrs: Array<{ key: keyof PlayerAttributes; label: string }> }
> = {
  batting_technique: {
    label: 'Batting Technique & Timing',
    attrs: [
      { key: 'battingSkill', label: 'Batting Skill' },
      { key: 'timing', label: 'Shot Timing' },
      { key: 'againstPace', label: 'Against Pace' },
      { key: 'againstSpin', label: 'Against Spin' },
    ],
  },
  power_hitting: {
    label: 'Power Hitting & Death Finishing',
    attrs: [
      { key: 'powerHitting', label: 'Power Hitting' },
      { key: 'finishingAbility', label: 'Finishing Ability' },
    ],
  },
  batting_consistency: {
    label: 'Temperament & Consistency',
    attrs: [
      { key: 'battingConsistency', label: 'Consistency' },
      { key: 'pressureHandling', label: 'Pressure Handling' },
      { key: 'runningBetweenWickets', label: 'Running Between Wickets' },
    ],
  },
  pace_bowling: {
    label: 'Pace, Seam & Swing Mechanics',
    attrs: [
      { key: 'paceOrSpinQuality', label: 'Pace / Spin Quality' },
      { key: 'swing', label: 'Swing' },
      { key: 'seam', label: 'Seam Movement' },
      { key: 'yorkerAbility', label: 'Yorker Execution' },
    ],
  },
  spin_bowling: {
    label: 'Spin Craft & Variations',
    attrs: [
      { key: 'paceOrSpinQuality', label: 'Spin Quality' },
      { key: 'variations', label: 'Variations' },
      { key: 'wicketTakingAbility', label: 'Wicket Taking' },
    ],
  },
  bowling_accuracy: {
    label: 'Death Control & Bowling Accuracy',
    attrs: [
      { key: 'bowlingAccuracy', label: 'Bowling Accuracy' },
      { key: 'economyControl', label: 'Economy Control' },
      { key: 'deathBowling', label: 'Death Bowling' },
      { key: 'powerplayBowling', label: 'Powerplay Bowling' },
    ],
  },
  fielding_agility: {
    label: 'Fielding, Catching & Keeper Reflexes',
    attrs: [
      { key: 'fieldingSkill', label: 'Fielding Skill' },
      { key: 'catching', label: 'Catching' },
      { key: 'throwingAccuracy', label: 'Throwing Accuracy' },
      { key: 'groundFielding', label: 'Ground Fielding' },
    ],
  },
  fitness_conditioning: {
    label: 'Recovery & Match Conditioning',
    attrs: [
      { key: 'fitness', label: 'Match Fitness' },
      { key: 'stamina', label: 'Stamina' },
    ],
  },
  all_round_skills: {
    label: 'All-Round Tactical Integration',
    attrs: [
      { key: 'battingSkill', label: 'Batting Skill' },
      { key: 'bowlingSkill', label: 'Bowling Skill' },
      { key: 'pressureHandling', label: 'Match Temperament' },
    ],
  },
};

const INJURY_CATALOG: Array<{ name: string; severity: InjurySeverity; matches: number }> = [
  { name: 'Hamstring Tightness', severity: 'Minor', matches: 1 },
  { name: 'Side Strain', severity: 'Moderate', matches: 2 },
  { name: 'Shoulder Impingement', severity: 'Moderate', matches: 2 },
  { name: 'Ankle Sprain', severity: 'Minor', matches: 1 },
  { name: 'Stress Back Reaction', severity: 'Severe', matches: 3 },
];

interface UserScoutingRow {
  playerId: string;
  scoutingTier: number;
  accuracyPct: number;
  shortlisted: boolean;
  watchlisted: boolean;
  targetMaxBid: number | null;
  scoutNotes: string;
  scoutedAt: string | null;
}

class Phase09Store {
  private adminConfig: AdminGameplaySystemsConfig;
  private facilitiesByUser = new Map<string, Map<FranchiseFacilityKey, FranchiseFacilityState>>();
  private scoutingByUser = new Map<string, Map<string, UserScoutingRow>>();
  private scoutingPointsByUser = new Map<string, number>();
  private trainingLogsByUser = new Map<string, TrainingLogEntry[]>();
  private trainingSessionsCountByUser = new Map<string, number>();
  private medicalByUser = new Map<string, Map<string, PlayerMedicalState>>();
  private contractsByUser = new Map<string, Map<string, PlayerContractRecord>>();
  private settingsByUser = new Map<string, GameSettingsRecord>();
  private pauseStatesByUser = new Map<string, Map<string, GamePauseStateRecord>>();

  constructor() {
    const now = new Date().toISOString();
    const defaultContractRules: ContractRuleConfig[] = GLOBAL_LEAGUES_PREVIEW.map((lg) => ({
      leagueCode: lg.code,
      leagueName: lg.name,
      defaultContractSeasons: lg.code === 'IND' ? 3 : 2,
      maxContractSeasons: 4,
      salaryPctOfPurchase: 22,
      renewalMarkupPct: 12,
      earlyReleasePenaltyPct: 15,
      allowMidSeasonRenewal: true,
    }));

    const defaultTemplates: NotificationTemplateConfig[] = [
      {
        key: 'medical_injury',
        label: 'Player Injury Alert',
        category: 'system',
        titleTemplate: 'Medical Alert: {playerName} ({injuryName})',
        messageTemplate:
          '{playerName} sustained a {severity} {injuryName} and is projected out for {matches} match(es).',
        enabled: true,
      },
      {
        key: 'medical_cleared',
        label: 'Medical Clearance',
        category: 'system',
        titleTemplate: 'Fit for Selection: {playerName}',
        messageTemplate: '{playerName} has completed rehabilitation and is cleared for Playing XI selection.',
        enabled: true,
      },
      {
        key: 'contract_expiring',
        label: 'Contract Expiry Notice',
        category: 'system',
        titleTemplate: 'Contract Expiring: {playerName}',
        messageTemplate: '{playerName} enters the final season of their franchise agreement. Review renewal options.',
        enabled: true,
      },
      {
        key: 'facility_upgraded',
        label: 'Facility Upgrade Complete',
        category: 'system',
        titleTemplate: '{facilityName} Upgraded to Lv.{level}',
        messageTemplate: 'Your franchise {facilityName} has reached Level {level} ({effect}).',
        enabled: true,
      },
    ];

    this.adminConfig = {
      scouting: {
        enabled: true,
        basePointsPerCycle: 14,
        baseReportCost: 35000,
        deepReportPointsCost: 3,
        accuracyByFacilityLevel: [55, 68, 80, 92, 100],
      },
      training: {
        enabled: true,
        baseDrillCost: 45000,
        intenseCostMultiplier: 1.75,
        baseSuccessChancePct: 62,
        maxSessionsPerCycle: 8,
        fatigueGainPerStandardDrill: 11,
      },
      injuries: {
        enabled: true,
        baseMatchInjuryRiskPct: 5,
        intenseTrainingInjuryRiskPct: 14,
        fatigueThresholdForRisk: 68,
        rehabCostPerMatch: 65000,
        restFatigueRecovery: 20,
      },
      facilities: {
        enabled: true,
        maxLevel: 5,
        baseUpgradeCost: 320000,
        costMultiplierPerLevel: 1.55,
      },
      contracts: {
        enabled: true,
        rulesByLeague: defaultContractRules,
      },
      defaultSettings: {
        musicVolume: 35,
        sfxVolume: 75,
        soundMuted: false,
        commentaryEnabled: true,
        animationLevel: 'full',
        reducedMotion: false,
        interfaceScale: 'standard',
        highContrastHud: false,
        language: 'en',
        notifyAuctionAlerts: true,
        notifyMatchResults: true,
        notifyMedicalReports: true,
        notifyContractExpiry: true,
      },
      notificationTemplates: defaultTemplates,
      updatedByEmail: null,
      updatedAt: now,
    };

    // Hook Playing XI medical eligibility check
    registerXiPlayerEligibilityProvider((userId, playerId) => {
      const med = this.getOrCreateMedicalMap(userId).get(playerId);
      if (!med) return { eligible: true };
      if (!med.eligibleForXI) {
        return {
          eligible: false,
          reason: `${med.injuryName || med.injuryStatus} (${med.recoveryMatchesRemaining} match recovery left)`,
        };
      }
      return { eligible: true };
    });

    // Hook match completion to advance recovery, apply fatigue & roll injury risk
    tournamentStore.onMatchCompleted(({ match }) => {
      for (const team of [match.homeTeamKey, match.awayTeamKey]) {
        const t = tournamentStore.getTournament(match.tournamentId);
        const teamEntry = t?.teams.find((tm) => tm.teamKey === team);
        if (!teamEntry || teamEntry.controllerType !== 'human' || !teamEntry.ownerUserId) continue;
        this.processMatchMedicalTick(teamEntry.ownerUserId, teamEntry.playingXI.map((p) => p.playerId));
      }
    });
  }

  // --------------------------------------------------------------------------
  // FACILITIES
  // --------------------------------------------------------------------------
  private buildFacilityState(
    key: FranchiseFacilityKey,
    level: number,
    totalInvested: number,
    lastUpgradedAt: string | null,
    currency: string,
  ): FranchiseFacilityState {
    const meta = FACILITY_META[key];
    const maxLevel = this.adminConfig.facilities.maxLevel;
    const upgradeCost =
      level >= maxLevel
        ? 0
        : Math.round(
            this.adminConfig.facilities.baseUpgradeCost *
              Math.pow(this.adminConfig.facilities.costMultiplierPerLevel, level - 1),
          );

    const effectSummaryFor = (lv: number): string => {
      if (key === 'training') {
        return `+${(lv - 1) * 7}% skill gain chance · -${(lv - 1) * 10}% drill fatigue`;
      }
      if (key === 'scouting') {
        const acc = this.adminConfig.scouting.accuracyByFacilityLevel[clamp(lv - 1, 0, 4)] ?? 100;
        return `Up to ${acc}% scouting accuracy · ${10 + lv * 5} shortlist slots`;
      }
      if (key === 'medical') {
        return `-${(lv - 1) * 12}% injury probability · +${(lv - 1) * 15}% recovery speed`;
      }
      if (key === 'youth_academy') {
        return `${68 + lv * 4}+ prospect potential floor · ${lv} academy tips/cycle`;
      }
      return `Tier ${lv} valuation & match consistency telemetry`;
    };

    const bonusMetrics: FranchiseFacilityState['bonusMetrics'] = {};
    if (key === 'training') {
      bonusMetrics.trainingGainBonusPct = (level - 1) * 7;
      bonusMetrics.fatigueReductionPct = (level - 1) * 10;
    } else if (key === 'scouting') {
      bonusMetrics.scoutingAccuracyPct =
        this.adminConfig.scouting.accuracyByFacilityLevel[clamp(level - 1, 0, 4)] ?? 100;
      bonusMetrics.maxActiveShortlist = 10 + level * 5;
    } else if (key === 'medical') {
      bonusMetrics.injuryRiskReductionPct = (level - 1) * 12;
      bonusMetrics.rehabSpeedMultiplier = Number((1 + (level - 1) * 0.25).toFixed(2));
    } else if (key === 'youth_academy') {
      bonusMetrics.academyMinPotential = 68 + level * 4;
    } else if (key === 'analytics') {
      bonusMetrics.analyticsDepthTier = level;
    }

    return {
      key,
      name: meta.name,
      department: meta.department,
      level,
      maxLevel,
      upgradeCost,
      currency,
      totalInvested,
      effectSummary: effectSummaryFor(level),
      nextLevelEffectSummary: level < maxLevel ? effectSummaryFor(level + 1) : null,
      bonusMetrics,
      lastUpgradedAt,
    };
  }

  listFacilities(userId: string): FranchiseFacilityState[] {
    const purse = franchiseHqStore.getPurseSnapshot(userId);
    let map = this.facilitiesByUser.get(userId);
    if (!map) {
      map = new Map();
      const keys: FranchiseFacilityKey[] = ['training', 'scouting', 'medical', 'youth_academy', 'analytics'];
      for (const k of keys) {
        map.set(k, this.buildFacilityState(k, 1, 0, null, purse.currency));
      }
      this.facilitiesByUser.set(userId, map);
    }
    return Array.from(map.values()).map((f) =>
      this.buildFacilityState(f.key, f.level, f.totalInvested, f.lastUpgradedAt, purse.currency),
    );
  }

  getFacilityLevel(userId: string, key: FranchiseFacilityKey): number {
    const list = this.listFacilities(userId);
    return list.find((f) => f.key === key)?.level ?? 1;
  }

  upgradeFacility(user: UserProfile, key: FranchiseFacilityKey): {
    facility: FranchiseFacilityState;
    facilities: FranchiseFacilityState[];
    remainingPurse: number;
  } {
    if (!this.adminConfig.facilities.enabled) {
      throw new Error('FACILITIES_DISABLED');
    }
    this.listFacilities(user.id);
    const map = this.facilitiesByUser.get(user.id)!;
    const current = map.get(key);
    if (!current) throw new Error('FACILITY_NOT_FOUND');
    if (current.level >= this.adminConfig.facilities.maxLevel) {
      throw new Error('FACILITY_MAX_LEVEL');
    }
    const purse = franchiseHqStore.getPurseSnapshot(user.id);
    const rebuilt = this.buildFacilityState(
      key,
      current.level,
      current.totalInvested,
      current.lastUpgradedAt,
      purse.currency,
    );
    const cost = rebuilt.upgradeCost;
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Upgraded ${rebuilt.name} to Level ${current.level + 1}`,
    );

    const now = new Date().toISOString();
    const nextState = this.buildFacilityState(
      key,
      current.level + 1,
      current.totalInvested + cost,
      now,
      ledger.currency,
    );
    map.set(key, nextState);

    const settings = this.getGameSettings(user.id);
    if (settings.notifyMatchResults) {
      gameHubStore.pushNotification({
        userId: user.id,
        category: 'system',
        title: `${nextState.name} Upgraded to Lv.${nextState.level}`,
        message: `Facility expanded: ${nextState.effectSummary}.`,
        actionRoute: '/franchise/facilities',
        actionLabel: 'Inspect Facilities',
      });
    }

    return {
      facility: nextState,
      facilities: this.listFacilities(user.id),
      remainingPurse: ledger.remainingPurse,
    };
  }

  // --------------------------------------------------------------------------
  // ADVANCED PLAYER SCOUTING (ACCURACY-GATED ATTRIBUTE EXPOSURE)
  // --------------------------------------------------------------------------
  private getOrCreateScoutingPoints(userId: string): number {
    const lv = this.getFacilityLevel(userId, 'scouting');
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (lv - 1) * 4;
    if (!this.scoutingPointsByUser.has(userId)) {
      this.scoutingPointsByUser.set(userId, maxPts);
    }
    return this.scoutingPointsByUser.get(userId)!;
  }

  private getOrCreateScoutingMap(userId: string): Map<string, UserScoutingRow> {
    let map = this.scoutingByUser.get(userId);
    if (!map) {
      map = new Map();
      this.scoutingByUser.set(userId, map);
    }
    return map;
  }

  private buildScoutedView(
    userId: string,
    p: PublicPlayerProfile,
    row: UserScoutingRow | undefined,
    analyticsLv: number,
  ): ScoutedPlayerView {
    const tier = row?.scoutingTier ?? 0;
    const accuracyPct = row?.accuracyPct ?? 0;
    const accuracyLabel: ScoutingAccuracyTier =
      tier === 0
        ? 'Unscouted'
        : accuracyPct >= 90
          ? 'Full Dossier'
          : accuracyPct >= 70
            ? 'Detailed'
            : 'Basic';

    // Determine revealed attributes strictly based on scouting tier
    const revealedAttributes: Partial<PlayerAttributes> = {};
    let keysToReveal: Array<keyof PlayerAttributes> = [];
    if (tier >= 1 && tier <= 2) {
      keysToReveal = BASIC_PUBLIC_ATTRS;
    } else if (tier >= 3 && tier <= 4) {
      keysToReveal = [...BASIC_PUBLIC_ATTRS, ...DETAILED_EXTRA_ATTRS];
    } else if (tier >= 5) {
      keysToReveal = ALL_ATTR_KEYS;
    }
    for (const k of keysToReveal) {
      revealedAttributes[k] = p.attributes[k];
    }

    const revealedPotential = tier >= 3 ? p.form.potential : null;
    const baseOvr = p.ratings.overallRating;
    const margin = tier >= 5 ? 0 : tier >= 3 ? 2 : tier >= 1 ? 4 : 7;
    const revealedTrueOvrRange =
      margin === 0 ? `${baseOvr} (Exact)` : `${Math.max(40, baseOvr - margin)}–${Math.min(99, baseOvr + margin)}`;

    const demandScore =
      p.ratings.overallRating * 0.65 +
      (p.market.playerTier === 'Elite' ? 22 : p.market.playerTier === 'Rare' ? 12 : 4) +
      (p.age <= 24 ? 6 : 0);
    const expectedDemandLabel: ScoutedPlayerView['expectedDemandLabel'] =
      demandScore >= 76
        ? 'Marquee Bidding War'
        : demandScore >= 64
          ? 'High'
          : demandScore >= 52
            ? 'Moderate'
            : 'Low';

    const mult =
      expectedDemandLabel === 'Marquee Bidding War'
        ? 3.1
        : expectedDemandLabel === 'High'
          ? 2.2
          : expectedDemandLabel === 'Moderate'
            ? 1.5
            : 1.15;
    const bandWidth = clamp(0.28 - (tier * 0.035 + (analyticsLv - 1) * 0.025), 0.06, 0.28);
    const estCenter = Math.round(p.market.basePriceAmount * mult);

    return {
      player: p,
      scoutingTier: tier,
      accuracyPct,
      accuracyLabel,
      shortlisted: row?.shortlisted ?? false,
      watchlisted: row?.watchlisted ?? false,
      targetMaxBid: row?.targetMaxBid ?? null,
      scoutNotes: row?.scoutNotes ?? '',
      expectedDemandLabel,
      estimatedPriceMin: Math.max(p.market.basePriceAmount, Math.round(estCenter * (1 - bandWidth))),
      estimatedPriceMax: Math.round(estCenter * (1 + bandWidth)),
      revealedPotential,
      revealedTrueOvrRange,
      revealedAttributes,
      hiddenAttributesCount: ALL_ATTR_KEYS.length - Object.keys(revealedAttributes).length,
      scoutedAt: row?.scoutedAt ?? null,
    };
  }

  getScoutingOverview(userId: string): ScoutingOverviewData {
    const scoutingLv = this.getFacilityLevel(userId, 'scouting');
    const analyticsLv = this.getFacilityLevel(userId, 'analytics');
    const accuracyCapPct =
      this.adminConfig.scouting.accuracyByFacilityLevel[clamp(scoutingLv - 1, 0, 4)] ?? 100;
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (scoutingLv - 1) * 4;
    const pointsRemaining = this.getOrCreateScoutingPoints(userId);
    const maxShortlist = 10 + scoutingLv * 5;
    const map = this.getOrCreateScoutingMap(userId);

    const published = playerStore.queryPublicPlayers({ page: 1, pageSize: 120 }).items;
    const reports = published.map((p) => this.buildScoutedView(userId, p, map.get(p.id), analyticsLv));

    let shortlistCount = 0;
    let watchlistCount = 0;
    for (const r of map.values()) {
      if (r.shortlisted) shortlistCount += 1;
      if (r.watchlisted) watchlistCount += 1;
    }

    return {
      scoutingLevel: scoutingLv,
      accuracyCapPct,
      scoutingPointsRemaining: pointsRemaining,
      scoutingPointsMax: maxPts,
      shortlistCount,
      watchlistCount,
      maxShortlist,
      reports,
    };
  }

  scoutPlayer(user: UserProfile, playerId: string, mode: 'standard' | 'deep'): {
    report: ScoutedPlayerView;
    overview: ScoutingOverviewData;
  } {
    if (!this.adminConfig.scouting.enabled) {
      throw new Error('SCOUTING_DISABLED');
    }
    const target = playerStore.getPublicPlayerById(playerId);
    if (!target) throw new Error('PLAYER_NOT_FOUND');

    const scoutingLv = this.getFacilityLevel(user.id, 'scouting');
    const analyticsLv = this.getFacilityLevel(user.id, 'analytics');
    const accuracyCap =
      this.adminConfig.scouting.accuracyByFacilityLevel[clamp(scoutingLv - 1, 0, 4)] ?? 100;

    const ptCost = mode === 'deep' ? this.adminConfig.scouting.deepReportPointsCost : 1;
    const pts = this.getOrCreateScoutingPoints(user.id);
    if (pts < ptCost) {
      throw new Error('INSUFFICIENT_SCOUTING_POINTS');
    }

    const cashCost =
      mode === 'deep'
        ? this.adminConfig.scouting.baseReportCost * 2
        : this.adminConfig.scouting.baseReportCost;

    franchiseHqStore.debitPurseForOperation(
      user.id,
      cashCost,
      `${mode === 'deep' ? 'Deep' : 'Standard'} Scouting Report: ${target.fullName}`,
      { playerId: target.id, playerName: target.fullName, role: target.primaryRole },
    );

    this.scoutingPointsByUser.set(user.id, pts - ptCost);

    const map = this.getOrCreateScoutingMap(user.id);
    const prev = map.get(playerId);
    const tierBump = mode === 'deep' ? Math.max(3, scoutingLv) : Math.max(1, (prev?.scoutingTier ?? 0) + 1);
    const nextTier = clamp(Math.max(prev?.scoutingTier ?? 0, tierBump), 1, scoutingLv >= 4 ? 5 : scoutingLv + 1);
    const rawAcc = nextTier >= 5 ? 100 : Math.min(accuracyCap, 48 + nextTier * 12);

    const updated: UserScoutingRow = {
      playerId,
      scoutingTier: nextTier,
      accuracyPct: rawAcc,
      shortlisted: prev?.shortlisted ?? false,
      watchlisted: prev?.watchlisted ?? false,
      targetMaxBid: prev?.targetMaxBid ?? null,
      scoutNotes: prev?.scoutNotes ?? '',
      scoutedAt: new Date().toISOString(),
    };
    map.set(playerId, updated);

    return {
      report: this.buildScoutedView(user.id, target, updated, analyticsLv),
      overview: this.getScoutingOverview(user.id),
    };
  }

  refreshScoutingCycle(user: UserProfile): ScoutingOverviewData {
    const scoutingLv = this.getFacilityLevel(user.id, 'scouting');
    const maxPts = this.adminConfig.scouting.basePointsPerCycle + (scoutingLv - 1) * 4;
    this.scoutingPointsByUser.set(user.id, maxPts);
    this.trainingSessionsCountByUser.set(user.id, 0);
    return this.getScoutingOverview(user.id);
  }

  updateScoutingFlags(
    userId: string,
    playerId: string,
    patch: { shortlisted?: boolean; watchlisted?: boolean; targetMaxBid?: number | null; scoutNotes?: string },
  ): ScoutingOverviewData {
    const target = playerStore.getPublicPlayerById(playerId);
    if (!target) throw new Error('PLAYER_NOT_FOUND');
    const map = this.getOrCreateScoutingMap(userId);
    const scoutingLv = this.getFacilityLevel(userId, 'scouting');
    const maxShortlist = 10 + scoutingLv * 5;

    const existing: UserScoutingRow = map.get(playerId) ?? {
      playerId,
      scoutingTier: 0,
      accuracyPct: 0,
      shortlisted: false,
      watchlisted: false,
      targetMaxBid: null,
      scoutNotes: '',
      scoutedAt: null,
    };

    if (patch.shortlisted === true && !existing.shortlisted) {
      const currentShortlist = Array.from(map.values()).filter((r) => r.shortlisted).length;
      if (currentShortlist >= maxShortlist) {
        throw new Error('SHORTLIST_FULL');
      }
    }

    map.set(playerId, {
      ...existing,
      shortlisted: typeof patch.shortlisted === 'boolean' ? patch.shortlisted : existing.shortlisted,
      watchlisted: typeof patch.watchlisted === 'boolean' ? patch.watchlisted : existing.watchlisted,
      targetMaxBid:
        patch.targetMaxBid === null
          ? null
          : typeof patch.targetMaxBid === 'number' && Number.isFinite(patch.targetMaxBid)
            ? Math.max(0, Math.round(patch.targetMaxBid))
            : existing.targetMaxBid,
      scoutNotes:
        typeof patch.scoutNotes === 'string' ? patch.scoutNotes.slice(0, 240) : existing.scoutNotes,
    });

    return this.getScoutingOverview(userId);
  }

  comparePlayers(userId: string, playerIds: string[]): ScoutedPlayerView[] {
    const analyticsLv = this.getFacilityLevel(userId, 'analytics');
    const map = this.getOrCreateScoutingMap(userId);
    return playerIds
      .slice(0, 3)
      .map((id) => playerStore.getPublicPlayerById(id))
      .filter((p): p is PublicPlayerProfile => Boolean(p))
      .map((p) => this.buildScoutedView(userId, p, map.get(p.id), analyticsLv));
  }

  // --------------------------------------------------------------------------
  // MEDICAL, INJURIES & FITNESS
  // --------------------------------------------------------------------------
  private getOrCreateMedicalMap(userId: string): Map<string, PlayerMedicalState> {
    let map = this.medicalByUser.get(userId);
    if (!map) {
      map = new Map();
      this.medicalByUser.set(userId, map);
    }
    const assignments = franchiseHqStore.listActiveAssignments(userId);
    const now = new Date().toISOString();
    for (const a of assignments) {
      if (!map.has(a.player.id)) {
        const baselineFitness =
          a.player.form.fitnessCondition === 'Recovering'
            ? 66
            : a.player.form.fitnessCondition === 'Managed Workload'
              ? 78
              : 91;
        map.set(a.player.id, {
          playerId: a.player.id,
          playerName: a.player.fullName,
          primaryRole: a.player.primaryRole,
          fitnessScore: baselineFitness,
          fatigueScore: baselineFitness < 80 ? 28 : 12,
          injuryStatus: 'Fit',
          injuryName: null,
          severity: null,
          recoveryMatchesRemaining: 0,
          recoveryTotalMatches: 0,
          eligibleForXI: true,
          eligibleForTraining: true,
          matchPerformanceModifier: 1.0,
          lastEventNote: 'Cleared for full squad duties.',
          updatedAt: now,
        });
      }
    }
    return map;
  }

  listMedicalStates(userId: string): PlayerMedicalState[] {
    const map = this.getOrCreateMedicalMap(userId);
    const activeIds = new Set(franchiseHqStore.listActiveAssignments(userId).map((a) => a.player.id));
    return Array.from(map.values()).filter((m) => activeIds.has(m.playerId));
  }

  private recomputeMedicalModifiers(state: PlayerMedicalState): PlayerMedicalState {
    const eligibleForXI = state.injuryStatus !== 'Injured' && state.injuryStatus !== 'Rehab';
    const eligibleForTraining =
      state.injuryStatus === 'Fit' || state.injuryStatus === 'Minor Knock';
    let mod = 1.0;
    if (state.injuryStatus === 'Minor Knock') mod = 0.94;
    else if (state.injuryStatus === 'Strained') mod = 0.88;
    else if (!eligibleForXI) mod = 0.78;
    else if (state.fitnessScore >= 90 && state.fatigueScore <= 25) mod = 1.03;
    else if (state.fatigueScore >= 70) mod = 0.91;

    return {
      ...state,
      eligibleForXI,
      eligibleForTraining,
      matchPerformanceModifier: Number(mod.toFixed(2)),
    };
  }

  restPlayer(user: UserProfile, playerId: string): PlayerMedicalState {
    const map = this.getOrCreateMedicalMap(user.id);
    const current = map.get(playerId);
    if (!current) throw new Error('PLAYER_NOT_FOUND');

    const medLv = this.getFacilityLevel(user.id, 'medical');
    const recoveryGain = this.adminConfig.injuries.restFatigueRecovery + (medLv - 1) * 4;
    const nextFatigue = clamp(current.fatigueScore - recoveryGain, 0, 100);
    const nextFitness = clamp(current.fitnessScore + 10 + (medLv - 1) * 2, 0, 100);

    let nextStatus = current.injuryStatus;
    let nextInjuryName = current.injuryName;
    let nextSeverity = current.severity;
    let rem = current.recoveryMatchesRemaining;
    if (current.injuryStatus === 'Minor Knock' || current.injuryStatus === 'Strained') {
      if (nextFatigue < 35 && nextFitness >= 80) {
        nextStatus = 'Fit';
        nextInjuryName = null;
        nextSeverity = null;
        rem = 0;
      }
    }

    const updated = this.recomputeMedicalModifiers({
      ...current,
      fatigueScore: nextFatigue,
      fitnessScore: nextFitness,
      injuryStatus: nextStatus,
      injuryName: nextInjuryName,
      severity: nextSeverity,
      recoveryMatchesRemaining: rem,
      lastEventNote: `Rest & recovery session completed (-${recoveryGain} fatigue).`,
      updatedAt: new Date().toISOString(),
    });
    map.set(playerId, updated);
    franchiseHqStore.applyTrainingAttributeUpdates(
      user.id,
      playerId,
      {},
      updated.fitnessScore >= 85 ? 'Match Fit' : updated.fitnessScore >= 70 ? 'Managed Workload' : 'Recovering',
    );
    return updated;
  }

  rehabPlayer(user: UserProfile, playerId: string): {
    medical: PlayerMedicalState;
    remainingPurse: number;
  } {
    const map = this.getOrCreateMedicalMap(user.id);
    const current = map.get(playerId);
    if (!current) throw new Error('PLAYER_NOT_FOUND');

    const medLv = this.getFacilityLevel(user.id, 'medical');
    const cost = Math.max(20000, Math.round(this.adminConfig.injuries.rehabCostPerMatch * (1 - (medLv - 1) * 0.08)));
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Sports Medicine Rehabilitation: ${current.playerName}`,
      { playerId: current.playerId, playerName: current.playerName, role: current.primaryRole },
    );

    const step = medLv >= 4 ? 2 : 1;
    const rem = Math.max(0, current.recoveryMatchesRemaining - step);
    const cleared = rem === 0;

    const updated = this.recomputeMedicalModifiers({
      ...current,
      fitnessScore: clamp(current.fitnessScore + (cleared ? 18 : 12), 0, 100),
      fatigueScore: clamp(current.fatigueScore - 22, 0, 100),
      injuryStatus: cleared ? 'Fit' : 'Rehab',
      injuryName: cleared ? null : current.injuryName,
      severity: cleared ? null : current.severity,
      recoveryMatchesRemaining: rem,
      lastEventNote: cleared
        ? 'Medical clearance achieved through intensive club physiotherapy.'
        : `Rehab block completed (${rem} match${rem === 1 ? '' : 'es'} remaining).`,
      updatedAt: new Date().toISOString(),
    });
    map.set(playerId, updated);

    if (cleared) {
      franchiseHqStore.applyTrainingAttributeUpdates(user.id, playerId, {}, 'Match Fit');
      if (this.getGameSettings(user.id).notifyMedicalReports) {
        gameHubStore.pushNotification({
          userId: user.id,
          category: 'system',
          title: `Medical Clearance: ${current.playerName}`,
          message: `${current.playerName} completed rehab and is eligible for Playing XI selection.`,
          actionRoute: '/franchise/training',
          actionLabel: 'Open Medical Bay',
        });
      }
    }

    return { medical: updated, remainingPurse: ledger.remainingPurse };
  }

  private processMatchMedicalTick(userId: string, playedPlayerIds: string[]) {
    if (!this.adminConfig.injuries.enabled) return;
    const map = this.getOrCreateMedicalMap(userId);
    const medLv = this.getFacilityLevel(userId, 'medical');
    const playedSet = new Set(playedPlayerIds);
    const now = new Date().toISOString();
    const notifyEnabled = this.getGameSettings(userId).notifyMedicalReports;

    for (const [pid, state] of map.entries()) {
      if (!state.eligibleForXI && state.recoveryMatchesRemaining > 0) {
        const nextRem = Math.max(0, state.recoveryMatchesRemaining - 1);
        const cleared = nextRem === 0;
        const next = this.recomputeMedicalModifiers({
          ...state,
          recoveryMatchesRemaining: nextRem,
          injuryStatus: cleared ? 'Fit' : state.injuryStatus,
          injuryName: cleared ? null : state.injuryName,
          severity: cleared ? null : state.severity,
          fitnessScore: cleared ? clamp(state.fitnessScore + 15, 75, 95) : state.fitnessScore,
          lastEventNote: cleared
            ? 'Recovered during fixture cycle and cleared for selection.'
            : `${nextRem} match(es) left on recovery timeline.`,
          updatedAt: now,
        });
        map.set(pid, next);
        if (cleared && notifyEnabled) {
          gameHubStore.pushNotification({
            userId,
            category: 'system',
            title: `Recovered: ${state.playerName}`,
            message: `${state.playerName} has recovered and is available for selection.`,
            actionRoute: '/franchise/training',
            actionLabel: 'Medical Bay',
          });
        }
        continue;
      }

      if (!playedSet.has(pid)) {
        // Bench players recover some fatigue naturally
        const rested = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: clamp(state.fatigueScore - 10, 0, 100),
          fitnessScore: clamp(state.fitnessScore + 4, 0, 100),
          updatedAt: now,
        });
        map.set(pid, rested);
        continue;
      }

      // Played a match: add match load & roll injury chance
      const fatigueGain = clamp(14 - (medLv - 1) * 1.5, 6, 18);
      const nextFatigue = clamp(state.fatigueScore + Math.round(fatigueGain), 0, 100);
      const nextFitness = clamp(state.fitnessScore - 4, 45, 100);

      const riskBase = this.adminConfig.injuries.baseMatchInjuryRiskPct / 100;
      const fatigueMult = nextFatigue >= this.adminConfig.injuries.fatigueThresholdForRisk ? 2.1 : 1.0;
      const medFactor = Math.max(0.4, 1 - (medLv - 1) * 0.12);
      const risk = clamp(riskBase * fatigueMult * medFactor, 0.01, 0.35);

      if (Math.random() < risk) {
        const picked = INJURY_CATALOG[Math.floor(Math.random() * INJURY_CATALOG.length)];
        const status: PlayerInjuryStatus = picked.severity === 'Minor' ? 'Minor Knock' : 'Injured';
        const injuredState = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: nextFatigue,
          fitnessScore: clamp(nextFitness - 12, 35, 90),
          injuryStatus: status,
          injuryName: picked.name,
          severity: picked.severity,
          recoveryMatchesRemaining: picked.matches,
          recoveryTotalMatches: picked.matches,
          lastEventNote: `Sustained ${picked.name} (${picked.severity}) during match.`,
          updatedAt: now,
        });
        map.set(pid, injuredState);
        franchiseHqStore.applyTrainingAttributeUpdates(
          userId,
          pid,
          {},
          status === 'Injured' ? 'Recovering' : 'Managed Workload',
        );
        if (notifyEnabled) {
          gameHubStore.pushNotification({
            userId,
            category: 'system',
            title: `Injury Report: ${state.playerName}`,
            message: `${state.playerName} picked up ${picked.name} (${picked.severity}) · est. ${picked.matches} match(es) recovery.`,
            actionRoute: '/franchise/training',
            actionLabel: 'Open Medical Center',
          });
        }
      } else {
        const postMatch = this.recomputeMedicalModifiers({
          ...state,
          fatigueScore: nextFatigue,
          fitnessScore: nextFitness,
          lastEventNote: 'Completed match fixture without injury.',
          updatedAt: now,
        });
        map.set(pid, postMatch);
      }
    }
  }

  // --------------------------------------------------------------------------
  // TRAINING & PLAYER DEVELOPMENT CENTER
  // --------------------------------------------------------------------------
  listTrainingPrograms() {
    return Object.entries(TRAINING_PROGRAMS).map(([key, v]) => ({
      key: key as TrainingFocusKey,
      label: v.label,
      targetAttributes: v.attrs.map((a) => a.label),
    }));
  }

  listTrainingLogs(userId: string): TrainingLogEntry[] {
    return this.trainingLogsByUser.get(userId) ?? [];
  }

  runTrainingSession(
    user: UserProfile,
    input: { playerId: string; focusKey: TrainingFocusKey; intensity: TrainingIntensity },
  ): {
    log: TrainingLogEntry;
    medical: PlayerMedicalState;
    remainingPurse: number;
  } {
    if (!this.adminConfig.training.enabled) {
      throw new Error('TRAINING_DISABLED');
    }
    const program = TRAINING_PROGRAMS[input.focusKey];
    if (!program) throw new Error('INVALID_TRAINING_FOCUS');

    const assignments = franchiseHqStore.listActiveAssignments(user.id);
    const assignment = assignments.find((a) => a.player.id === input.playerId);
    if (!assignment) throw new Error('PLAYER_NOT_IN_SQUAD');

    const usedSessions = this.trainingSessionsCountByUser.get(user.id) ?? 0;
    const trainLv = this.getFacilityLevel(user.id, 'training');
    const medLv = this.getFacilityLevel(user.id, 'medical');
    const sessionCap = this.adminConfig.training.maxSessionsPerCycle + (trainLv - 1) * 2;
    if (usedSessions >= sessionCap) {
      throw new Error('TRAINING_CYCLE_LIMIT');
    }

    const medMap = this.getOrCreateMedicalMap(user.id);
    const med = medMap.get(input.playerId)!;
    if (!med.eligibleForTraining) {
      throw new Error('PLAYER_INJURED_NO_TRAINING');
    }

    const costMult =
      input.intensity === 'Intense'
        ? this.adminConfig.training.intenseCostMultiplier
        : input.intensity === 'Light'
          ? 0.65
          : 1.0;
    const cost = Math.round(this.adminConfig.training.baseDrillCost * costMult);
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      cost,
      `Training Drill (${program.label} · ${input.intensity}): ${assignment.player.fullName}`,
      {
        playerId: assignment.player.id,
        playerName: assignment.player.fullName,
        role: assignment.player.primaryRole,
      },
    );

    this.trainingSessionsCountByUser.set(user.id, usedSessions + 1);

    // Non-guaranteed progression gated by age, potential headroom, fatigue, and facility level
    const p = assignment.player;
    const headroom = Math.max(0, p.form.potential - p.ratings.overallRating);
    const ageFactor = p.age <= 24 ? 1.18 : p.age <= 29 ? 1.0 : 0.72;
    const intensityBonus = input.intensity === 'Intense' ? 14 : input.intensity === 'Standard' ? 4 : -8;
    const fatiguePenalty = med.fatigueScore > 65 ? -16 : med.fatigueScore > 45 ? -6 : 4;
    const facilityBonus = (trainLv - 1) * 7;
    const successChance = clamp(
      (this.adminConfig.training.baseSuccessChancePct +
        intensityBonus +
        facilityBonus +
        fatiguePenalty +
        Math.min(12, headroom)) *
        ageFactor,
      18,
      93,
    );

    const isConditioning = input.focusKey === 'fitness_conditioning';
    const succeeded = isConditioning ? true : Math.random() * 100 <= successChance;

    const deltas: TrainingLogEntry['deltas'] = [];
    const attrPatch: Partial<Record<keyof PlayerAttributes, number>> = {};

    if (succeeded) {
      const picks = input.intensity === 'Intense' ? 2 : 1;
      for (let i = 0; i < Math.min(picks, program.attrs.length); i += 1) {
        const targetAttr = program.attrs[(Math.floor(Math.random() * program.attrs.length) + i) % program.attrs.length];
        const before = p.attributes[targetAttr.key] ?? 60;
        const maxAllowed = Math.min(99, Math.max(before, p.form.potential + 3));
        if (before < maxAllowed && !attrPatch[targetAttr.key]) {
          const gain = input.intensity === 'Intense' && headroom >= 5 && Math.random() < 0.35 ? 2 : 1;
          const after = Math.min(maxAllowed, before + gain);
          if (after > before) {
            attrPatch[targetAttr.key] = after - before;
            deltas.push({ attribute: targetAttr.key, label: targetAttr.label, before, after });
          }
        }
      }
    }

    const baseFatigueGain =
      isConditioning
        ? -14
        : input.intensity === 'Intense'
          ? Math.round(this.adminConfig.training.fatigueGainPerStandardDrill * 1.55)
          : input.intensity === 'Standard'
            ? this.adminConfig.training.fatigueGainPerStandardDrill
            : 5;
    const fatigueDelta =
      baseFatigueGain > 0
        ? Math.max(2, Math.round(baseFatigueGain * (1 - (trainLv - 1) * 0.1)))
        : baseFatigueGain;
    const fitnessDelta = isConditioning ? 9 : input.intensity === 'Light' ? 2 : -2;

    const nextFatigue = clamp(med.fatigueScore + fatigueDelta, 0, 100);
    const nextFitness = clamp(med.fitnessScore + fitnessDelta, 35, 100);

    let nextMed = this.recomputeMedicalModifiers({
      ...med,
      fatigueScore: nextFatigue,
      fitnessScore: nextFitness,
      lastEventNote: isConditioning
        ? 'Completed conditioning & recovery block.'
        : `Completed ${program.label} (${input.intensity}).`,
      updatedAt: new Date().toISOString(),
    });

    // Intense drill injury risk when fatigued
    if (
      !isConditioning &&
      input.intensity === 'Intense' &&
      nextFatigue >= this.adminConfig.injuries.fatigueThresholdForRisk &&
      this.adminConfig.injuries.enabled
    ) {
      const medReduction = Math.max(0.4, 1 - (medLv - 1) * 0.12);
      const injProb = (this.adminConfig.injuries.intenseTrainingInjuryRiskPct / 100) * medReduction;
      if (Math.random() < injProb) {
        const picked = INJURY_CATALOG[0];
        nextMed = this.recomputeMedicalModifiers({
          ...nextMed,
          injuryStatus: 'Minor Knock',
          injuryName: picked.name,
          severity: 'Minor',
          recoveryMatchesRemaining: 1,
          recoveryTotalMatches: 1,
          lastEventNote: `Training overload caused ${picked.name} (1 match recovery).`,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    medMap.set(input.playerId, nextMed);

    if (Object.keys(attrPatch).length > 0) {
      franchiseHqStore.applyTrainingAttributeUpdates(
        user.id,
        input.playerId,
        attrPatch,
        nextMed.fitnessScore >= 85 ? 'Match Fit' : 'Managed Workload',
      );
    }

    const summary =
      deltas.length > 0
        ? `${assignment.player.displayName} improved ${deltas.map((d) => `${d.label} (${d.before}→${d.after})`).join(', ')}.`
        : isConditioning
          ? `${assignment.player.displayName} restored conditioning (+${fitnessDelta} fitness, ${fatigueDelta} fatigue).`
          : `${assignment.player.displayName} completed ${program.label} drill; consolidated base technique without an immediate rating jump.`;

    const entry: TrainingLogEntry = {
      id: crypto.randomUUID(),
      playerId: assignment.player.id,
      playerName: assignment.player.fullName,
      focusKey: input.focusKey,
      focusLabel: program.label,
      intensity: input.intensity,
      facilityLevel: trainLv,
      costAmount: cost,
      currency: ledger.currency,
      succeeded: deltas.length > 0 || isConditioning,
      fatigueDelta,
      fitnessDelta,
      deltas,
      summary,
      createdAt: new Date().toISOString(),
    };

    const logs = this.trainingLogsByUser.get(user.id) ?? [];
    logs.unshift(entry);
    if (logs.length > 100) logs.length = 100;
    this.trainingLogsByUser.set(user.id, logs);

    return {
      log: entry,
      medical: nextMed,
      remainingPurse: ledger.remainingPurse,
    };
  }

  // --------------------------------------------------------------------------
  // CONTRACTS & PLAYER AGREEMENTS
  // --------------------------------------------------------------------------
  private getContractRule(leagueCode: string): ContractRuleConfig {
    return (
      this.adminConfig.contracts.rulesByLeague.find((r) => r.leagueCode === leagueCode) ??
      this.adminConfig.contracts.rulesByLeague[0]
    );
  }

  listContracts(userId: string): { contracts: PlayerContractRecord[]; rule: ContractRuleConfig } {
    const allAssignments = franchiseHqStore.listAllAssignments(userId);
    let map = this.contractsByUser.get(userId);
    if (!map) {
      map = new Map();
      this.contractsByUser.set(userId, map);
    }

    const primaryLeague = allAssignments[0]?.leagueCode ?? 'AUS';
    const rule = this.getContractRule(primaryLeague);
    const now = new Date().toISOString();

    for (const a of allAssignments) {
      const existing = map.get(a.id);
      if (!existing) {
        const annualSalary = Math.max(
          25000,
          Math.round((a.purchasePrice * rule.salaryPctOfPurchase) / 100),
        );
        const renewalCost = Math.max(
          30000,
          Math.round(annualSalary * (1 + rule.renewalMarkupPct / 100)),
        );
        map.set(a.id, {
          id: crypto.randomUUID(),
          assignmentId: a.id,
          playerId: a.player.id,
          playerName: a.player.fullName,
          primaryRole: a.player.primaryRole,
          overallRating: a.player.ratings.overallRating,
          leagueCode: a.leagueCode,
          auctionPurchasePrice: a.purchasePrice,
          annualSalary,
          currency: a.currency,
          totalSeasons: rule.defaultContractSeasons,
          seasonsRemaining: rule.defaultContractSeasons,
          retentionEligible: true,
          renewalCost,
          status: a.status === 'released' ? 'Released' : rule.defaultContractSeasons <= 1 ? 'Expiring' : 'Active',
          signedAt: a.acquiredAt,
          updatedAt: now,
        });
      } else {
        existing.overallRating = a.player.ratings.overallRating;
        if (a.status === 'released' && existing.status !== 'Released') {
          existing.status = 'Released';
          existing.updatedAt = now;
        }
      }
    }

    return {
      contracts: Array.from(map.values()),
      rule,
    };
  }

  renewContract(user: UserProfile, contractId: string, addSeasons = 1): {
    contract: PlayerContractRecord;
    remainingPurse: number;
  } {
    const { contracts, rule } = this.listContracts(user.id);
    const contract = contracts.find((c) => c.id === contractId);
    if (!contract) throw new Error('CONTRACT_NOT_FOUND');
    if (contract.status === 'Released' || contract.status === 'Expired') {
      throw new Error('CONTRACT_INACTIVE');
    }
    if (!rule.allowMidSeasonRenewal) {
      throw new Error('RENEWAL_DISABLED');
    }

    const cleanAdd = clamp(Math.round(addSeasons), 1, 2);
    if (contract.seasonsRemaining + cleanAdd > rule.maxContractSeasons) {
      throw new Error('CONTRACT_MAX_DURATION');
    }

    const fee = Math.round(contract.renewalCost * cleanAdd);
    const ledger = franchiseHqStore.debitPurseForOperation(
      user.id,
      fee,
      `Contract Renewal (${cleanAdd} season): ${contract.playerName}`,
      { playerId: contract.playerId, playerName: contract.playerName, role: contract.primaryRole },
    );

    contract.seasonsRemaining += cleanAdd;
    contract.totalSeasons += cleanAdd;
    contract.annualSalary = Math.round(contract.annualSalary * (1 + rule.renewalMarkupPct / 200));
    contract.status = 'Renewed';
    contract.updatedAt = new Date().toISOString();

    return { contract, remainingPurse: ledger.remainingPurse };
  }

  // --------------------------------------------------------------------------
  // ADVANCED STATISTICS & ANALYTICS
  // --------------------------------------------------------------------------
  getAdvancedAnalyticsReport(user: UserProfile): AdvancedAnalyticsReport {
    const hq = franchiseHqStore.getOverviewData(user);
    const medicals = this.listMedicalStates(user.id);
    const { contracts } = this.listContracts(user.id);
    const facilities = this.listFacilities(user.id);
    const trainingLogs = this.listTrainingLogs(user.id);
    const analyticsLv = this.getFacilityLevel(user.id, 'analytics');

    const totalPlayers = hq.activeAssignments.length;
    const avgOverall =
      totalPlayers > 0
        ? Math.round(
            hq.activeAssignments.reduce((a, b) => a + b.player.ratings.overallRating, 0) / totalPlayers,
          )
        : 0;
    const avgAge =
      totalPlayers > 0
        ? Math.round(
            (hq.activeAssignments.reduce((a, b) => a + b.player.age, 0) / totalPlayers) * 10,
          ) / 10
        : 0;
    const avgFitness =
      medicals.length > 0
        ? Math.round(medicals.reduce((a, b) => a + b.fitnessScore, 0) / medicals.length)
        : 100;
    const injuredCount = medicals.filter((m) => !m.eligibleForXI).length;
    const expiringContracts = contracts.filter(
      (c) => c.status === 'Expiring' || (c.status === 'Active' && c.seasonsRemaining <= 1),
    ).length;

    const totalSpend = Math.max(1, hq.activeAssignments.reduce((a, b) => a + b.purchasePrice, 0));
    const roleMap = new Map<string, { count: number; ovrSum: number; spend: number }>();
    for (const a of hq.activeAssignments) {
      const cur = roleMap.get(a.player.primaryRole) ?? { count: 0, ovrSum: 0, spend: 0 };
      cur.count += 1;
      cur.ovrSum += a.player.ratings.overallRating;
      cur.spend += a.purchasePrice;
      roleMap.set(a.player.primaryRole, cur);
    }
    const roleBalanceChart = Array.from(roleMap.entries()).map(([role, d]) => ({
      role,
      count: d.count,
      avgRating: Math.round(d.ovrSum / d.count),
      spendSharePct: Math.round((d.spend / totalSpend) * 100),
    }));

    const topPurchases = [...hq.activeAssignments]
      .sort((a, b) => b.purchasePrice - a.purchasePrice)
      .slice(0, 6)
      .map((a) => ({
        playerId: a.player.id,
        playerName: a.player.fullName,
        role: a.player.primaryRole,
        price: a.purchasePrice,
        ovr: a.player.ratings.overallRating,
        valueIndex: Number(
          ((a.player.ratings.overallRating / Math.max(1, a.purchasePrice / 100000)) * 10).toFixed(2),
        ),
      }));

    const teamMatchTrends = tournamentStore.listCompletedMatchesForAnalytics(user.id);

    const medById = new Map(medicals.map((m) => [m.playerId, m]));
    const playerConsistencyMetrics = hq.activeAssignments.map((a) => {
      const p = a.player;
      const med = medById.get(p.id);
      const consistencyIndex = Math.round(
        p.attributes.battingConsistency * 0.45 + p.form.currentForm * 0.35 + p.attributes.pressureHandling * 0.2,
      );
      const efficiencyIndex = Math.round(
        p.attributes.economyControl * 0.4 + p.attributes.bowlingAccuracy * 0.35 + p.form.currentForm * 0.25,
      );
      return {
        playerId: p.id,
        playerName: p.fullName,
        role: p.primaryRole,
        matches: p.form.careerMatches,
        runs: p.form.careerRuns,
        strikeRate: p.form.careerStrikeRate,
        wickets: p.form.careerWickets,
        economy: p.form.careerEconomy,
        consistencyIndex,
        efficiencyIndex,
        fitnessScore: med?.fitnessScore ?? 90,
      };
    });

    const careers = careerStore.listCareersForUser(user.id);
    const activeCareer = careers[0] ? careerStore.getCareer(user.id, careers[0].id) : null;
    const seasonComparisons =
      activeCareer?.seasonSummaries.map((s) => ({
        seasonNumber: s.seasonNumber,
        leagueCode: s.leagueCode,
        wins: s.wins,
        losses: s.losses,
        netRunRate: s.netRunRate,
        position: s.leaguePosition,
        result: s.tournamentResult,
        spend: s.financialSummary.auctionSpend,
      })) ?? [];

    return {
      analyticsLevel: analyticsLv,
      squadSummary: {
        totalPlayers,
        avgOverall,
        avgAge,
        avgFitness,
        injuredCount,
        expiringContracts,
      },
      roleBalanceChart,
      expenditureBreakdown: {
        totalAuctionSpend: hq.financialSummary.spentAmount,
        totalTrainingSpend: trainingLogs.reduce((a, l) => a + l.costAmount, 0),
        totalFacilityInvested: facilities.reduce((a, f) => a + f.totalInvested, 0),
        totalAnnualSalaries: contracts
          .filter((c) => c.status !== 'Released' && c.status !== 'Expired')
          .reduce((a, c) => a + c.annualSalary, 0),
        currency: hq.financialSummary.currency,
        topPurchases,
      },
      teamMatchTrends,
      playerConsistencyMetrics,
      seasonComparisons,
    };
  }

  // --------------------------------------------------------------------------
  // UNIFIED GAME SETTINGS
  // --------------------------------------------------------------------------
  getGameSettings(userId: string): GameSettingsRecord {
    const existing = this.settingsByUser.get(userId);
    if (existing) return existing;
    const created: GameSettingsRecord = {
      userId,
      ...this.adminConfig.defaultSettings,
      updatedAt: new Date().toISOString(),
    };
    this.settingsByUser.set(userId, created);
    return created;
  }

  updateGameSettings(
    userId: string,
    patch: Partial<Omit<GameSettingsRecord, 'userId' | 'updatedAt'>>,
  ): GameSettingsRecord {
    const prev = this.getGameSettings(userId);
    const next: GameSettingsRecord = {
      userId,
      musicVolume: clamp(Math.round(patch.musicVolume ?? prev.musicVolume), 0, 100),
      sfxVolume: clamp(Math.round(patch.sfxVolume ?? prev.sfxVolume), 0, 100),
      soundMuted: typeof patch.soundMuted === 'boolean' ? patch.soundMuted : prev.soundMuted,
      commentaryEnabled:
        typeof patch.commentaryEnabled === 'boolean' ? patch.commentaryEnabled : prev.commentaryEnabled,
      animationLevel:
        patch.animationLevel === 'full' ||
        patch.animationLevel === 'reduced' ||
        patch.animationLevel === 'minimal'
          ? patch.animationLevel
          : prev.animationLevel,
      reducedMotion:
        typeof patch.reducedMotion === 'boolean' ? patch.reducedMotion : prev.reducedMotion,
      interfaceScale:
        patch.interfaceScale === 'compact' ||
        patch.interfaceScale === 'standard' ||
        patch.interfaceScale === 'comfortable'
          ? patch.interfaceScale
          : prev.interfaceScale,
      highContrastHud:
        typeof patch.highContrastHud === 'boolean' ? patch.highContrastHud : prev.highContrastHud,
      language:
        patch.language === 'en' ||
        patch.language === 'en-GB' ||
        patch.language === 'en-AU' ||
        patch.language === 'hi-LATN'
          ? patch.language
          : prev.language,
      notifyAuctionAlerts:
        typeof patch.notifyAuctionAlerts === 'boolean'
          ? patch.notifyAuctionAlerts
          : prev.notifyAuctionAlerts,
      notifyMatchResults:
        typeof patch.notifyMatchResults === 'boolean'
          ? patch.notifyMatchResults
          : prev.notifyMatchResults,
      notifyMedicalReports:
        typeof patch.notifyMedicalReports === 'boolean'
          ? patch.notifyMedicalReports
          : prev.notifyMedicalReports,
      notifyContractExpiry:
        typeof patch.notifyContractExpiry === 'boolean'
          ? patch.notifyContractExpiry
          : prev.notifyContractExpiry,
      updatedAt: new Date().toISOString(),
    };
    this.settingsByUser.set(userId, next);
    return next;
  }

  // --------------------------------------------------------------------------
  // SINGLE-PLAYER PAUSE / SAVE / RESUME STATE
  // --------------------------------------------------------------------------
  listPauseStates(userId: string): GamePauseStateRecord[] {
    const map = this.pauseStatesByUser.get(userId);
    if (!map) return [];
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.pausedAt).getTime() - new Date(a.pausedAt).getTime(),
    );
  }

  savePauseState(
    userId: string,
    payload: {
      mode: GamePauseStateRecord['mode'];
      entityId: string;
      title: string;
      route: string;
      snapshot?: Record<string, unknown>;
    },
  ): GamePauseStateRecord {
    let map = this.pauseStatesByUser.get(userId);
    if (!map) {
      map = new Map();
      this.pauseStatesByUser.set(userId, map);
    }
    const key = `${payload.mode}:${payload.entityId}`;
    const existing = map.get(key);
    const record: GamePauseStateRecord = {
      id: existing?.id ?? crypto.randomUUID(),
      userId,
      mode: payload.mode,
      entityId: payload.entityId,
      title: payload.title.slice(0, 120),
      route: payload.route.slice(0, 200),
      snapshot: payload.snapshot ?? {},
      pausedAt: new Date().toISOString(),
    };
    map.set(key, record);
    return record;
  }

  deletePauseState(userId: string, mode: string, entityId: string): boolean {
    const map = this.pauseStatesByUser.get(userId);
    if (!map) return false;
    return map.delete(`${mode}:${entityId}`);
  }

  // --------------------------------------------------------------------------
  // ADMIN GOVERNANCE
  // --------------------------------------------------------------------------
  getAdminConfig(): AdminGameplaySystemsConfig {
    return this.adminConfig;
  }

  updateAdminConfig(
    patch: Partial<AdminGameplaySystemsConfig>,
    actorEmail: string,
  ): AdminGameplaySystemsConfig {
    const next: AdminGameplaySystemsConfig = {
      ...this.adminConfig,
      scouting: {
        ...this.adminConfig.scouting,
        ...(patch.scouting ?? {}),
        basePointsPerCycle: clamp(
          Math.round(patch.scouting?.basePointsPerCycle ?? this.adminConfig.scouting.basePointsPerCycle),
          4,
          40,
        ),
        baseReportCost: clamp(
          Math.round(patch.scouting?.baseReportCost ?? this.adminConfig.scouting.baseReportCost),
          5000,
          500000,
        ),
      },
      training: {
        ...this.adminConfig.training,
        ...(patch.training ?? {}),
        baseDrillCost: clamp(
          Math.round(patch.training?.baseDrillCost ?? this.adminConfig.training.baseDrillCost),
          5000,
          500000,
        ),
        baseSuccessChancePct: clamp(
          Math.round(patch.training?.baseSuccessChancePct ?? this.adminConfig.training.baseSuccessChancePct),
          20,
          95,
        ),
        maxSessionsPerCycle: clamp(
          Math.round(patch.training?.maxSessionsPerCycle ?? this.adminConfig.training.maxSessionsPerCycle),
          2,
          20,
        ),
      },
      injuries: {
        ...this.adminConfig.injuries,
        ...(patch.injuries ?? {}),
        baseMatchInjuryRiskPct: clamp(
          Number(patch.injuries?.baseMatchInjuryRiskPct ?? this.adminConfig.injuries.baseMatchInjuryRiskPct),
          0,
          25,
        ),
        intenseTrainingInjuryRiskPct: clamp(
          Number(
            patch.injuries?.intenseTrainingInjuryRiskPct ??
              this.adminConfig.injuries.intenseTrainingInjuryRiskPct,
          ),
          0,
          40,
        ),
        rehabCostPerMatch: clamp(
          Math.round(patch.injuries?.rehabCostPerMatch ?? this.adminConfig.injuries.rehabCostPerMatch),
          10000,
          500000,
        ),
      },
      facilities: {
        ...this.adminConfig.facilities,
        ...(patch.facilities ?? {}),
        maxLevel: clamp(Math.round(patch.facilities?.maxLevel ?? this.adminConfig.facilities.maxLevel), 3, 5),
        baseUpgradeCost: clamp(
          Math.round(patch.facilities?.baseUpgradeCost ?? this.adminConfig.facilities.baseUpgradeCost),
          50000,
          2000000,
        ),
      },
      contracts: {
        enabled: patch.contracts?.enabled ?? this.adminConfig.contracts.enabled,
        rulesByLeague: Array.isArray(patch.contracts?.rulesByLeague)
          ? patch.contracts.rulesByLeague
          : this.adminConfig.contracts.rulesByLeague,
      },
      defaultSettings: {
        ...this.adminConfig.defaultSettings,
        ...(patch.defaultSettings ?? {}),
      },
      notificationTemplates: Array.isArray(patch.notificationTemplates)
        ? patch.notificationTemplates
        : this.adminConfig.notificationTemplates,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    this.adminConfig = next;
    return this.adminConfig;
  }
}

export const phase09Store = new Phase09Store();
