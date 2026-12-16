import crypto from 'node:crypto';
import type {
  AiDifficulty,
  AiDifficultyConfig,
  AiFranchiseProfile,
  AiPersonaConfig,
  AiStrategyConfig,
  AiValuationWeightsConfig,
} from '../../src/types/domain.ts';

class AiPersonalityService {
  private personas = new Map<string, AiPersonaConfig>();
  private difficultyConfigs = new Map<AiDifficulty, AiDifficultyConfig>();
  private valuationWeights: AiValuationWeightsConfig;
  private strategyConfig: AiStrategyConfig;

  constructor() {
    const now = new Date().toISOString();

    this.valuationWeights = {
      overallRatingWeight: 0.34,
      roleRatingWeight: 0.24,
      potentialWeight: 0.14,
      formWeight: 0.12,
      experienceFitnessWeight: 0.16,
      scarcityMultiplier: 1.18,
      squadNeedBoost: 1.24,
      competitionInflationFactor: 1.08,
      updatedByEmail: null,
      updatedAt: now,
    };

    this.strategyConfig = {
      earlyPhasePurseCapPct: 0.48,
      latePhaseBargainThresholdPct: 0.85,
      heavyEarlySpendThresholdPct: 0.52,
      heavyEarlySpendBrakeFactor: 0.78,
      paceDepthTarget: 2,
      spinDepthTarget: 1,
      battingDepthTarget: 3,
      wicketkeeperTarget: 1,
      updatedByEmail: null,
      updatedAt: now,
    };

    this.seedDefaults(now);
  }

  private seedDefaults(now: string) {
    const defaultPersonas: AiPersonaConfig[] = [
      {
        id: 'persona-aggressive',
        code: 'AGGRESSIVE_OWNER',
        name: 'Aggressive Owner',
        archetype: 'Star Hunter',
        description:
          'Pursues Elite marquee icons relentlessly, welcomes intense bidding wars, and accepts higher valuation premiums early.',
        riskTolerance: 0.88,
        biddingAggression: 0.92,
        budgetDiscipline: 0.34,
        biddingWarPropensity: 0.88,
        overpayLimitPct: 26,
        shortTermVsLongTerm: 0.78,
        preferredAgeMin: 23,
        preferredAgeMax: 33,
        preferredTiers: ['Elite', 'Rare'],
        roleWeights: {
          Batter: 1.24,
          'Wicketkeeper Batter': 1.12,
          'Batting All-rounder': 1.18,
          'Bowling All-rounder': 1.08,
          'Fast Bowler': 1.12,
          'Spin Bowler': 0.95,
        },
        overseasWeight: 1.22,
        potentialWeight: 0.92,
        formWeight: 1.18,
        experienceWeight: 1.14,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'persona-tactical',
        code: 'TACTICAL_MANAGER',
        name: 'Tactical Manager',
        archetype: 'Balanced Strategist',
        description:
          'Balances purse efficiency with structural role balance, avoiding irrational price spikes while filling core squad gaps.',
        riskTolerance: 0.52,
        biddingAggression: 0.56,
        budgetDiscipline: 0.82,
        biddingWarPropensity: 0.42,
        overpayLimitPct: 10,
        shortTermVsLongTerm: 0.55,
        preferredAgeMin: 22,
        preferredAgeMax: 32,
        preferredTiers: ['Elite', 'Rare', 'Uncommon'],
        roleWeights: {
          Batter: 1.06,
          'Wicketkeeper Batter': 1.14,
          'Batting All-rounder': 1.16,
          'Bowling All-rounder': 1.14,
          'Fast Bowler': 1.08,
          'Spin Bowler': 1.06,
        },
        overseasWeight: 1.04,
        potentialWeight: 1.06,
        formWeight: 1.1,
        experienceWeight: 1.08,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'persona-bowling',
        code: 'BOWLING_SPECIALIST',
        name: 'Bowling Specialist',
        archetype: 'Attack Architect',
        description:
          'Prioritizes lethal fast bowlers, death-over specialists, wrist spinners, and bowling all-rounders before allocating bat budgets.',
        riskTolerance: 0.62,
        biddingAggression: 0.68,
        budgetDiscipline: 0.72,
        biddingWarPropensity: 0.58,
        overpayLimitPct: 16,
        shortTermVsLongTerm: 0.64,
        preferredAgeMin: 21,
        preferredAgeMax: 33,
        preferredTiers: ['Elite', 'Rare', 'Uncommon'],
        roleWeights: {
          Batter: 0.88,
          'Wicketkeeper Batter': 0.95,
          'Batting All-rounder': 0.98,
          'Bowling All-rounder': 1.24,
          'Fast Bowler': 1.36,
          'Spin Bowler': 1.28,
        },
        overseasWeight: 1.08,
        potentialWeight: 1.04,
        formWeight: 1.12,
        experienceWeight: 1.06,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'persona-future',
        code: 'FUTURE_BUILDER',
        name: 'Future Builder',
        archetype: 'Youth & Potential Scout',
        description:
          'Targets high-potential U26 talent, dynamic all-rounders, and undervalued rising prospects with multi-season upside.',
        riskTolerance: 0.58,
        biddingAggression: 0.54,
        budgetDiscipline: 0.78,
        biddingWarPropensity: 0.45,
        overpayLimitPct: 14,
        shortTermVsLongTerm: 0.18,
        preferredAgeMin: 18,
        preferredAgeMax: 25,
        preferredTiers: ['Rare', 'Uncommon', 'Standard'],
        roleWeights: {
          Batter: 1.08,
          'Wicketkeeper Batter': 1.06,
          'Batting All-rounder': 1.18,
          'Bowling All-rounder': 1.16,
          'Fast Bowler': 1.12,
          'Spin Bowler': 1.1,
        },
        overseasWeight: 0.96,
        potentialWeight: 1.38,
        formWeight: 1.02,
        experienceWeight: 0.82,
        isActive: true,
        updatedAt: now,
      },
      {
        id: 'persona-budget',
        code: 'BUDGET_CONTROLLER',
        name: 'Budget Controller',
        archetype: 'Moneyball Disciplinarian',
        description:
          'Refuses inflated bidding wars, protects late-round cash reserves, and dominates value pickups in accelerated rounds.',
        riskTolerance: 0.25,
        biddingAggression: 0.32,
        budgetDiscipline: 0.95,
        biddingWarPropensity: 0.18,
        overpayLimitPct: 4,
        shortTermVsLongTerm: 0.45,
        preferredAgeMin: 21,
        preferredAgeMax: 34,
        preferredTiers: ['Uncommon', 'Standard', 'Rare'],
        roleWeights: {
          Batter: 1.0,
          'Wicketkeeper Batter': 1.04,
          'Batting All-rounder': 1.08,
          'Bowling All-rounder': 1.08,
          'Fast Bowler': 1.02,
          'Spin Bowler': 1.04,
        },
        overseasWeight: 0.92,
        potentialWeight: 1.06,
        formWeight: 1.05,
        experienceWeight: 1.0,
        isActive: true,
        updatedAt: now,
      },
    ];

    for (const p of defaultPersonas) {
      this.personas.set(p.id, p);
    }

    const difficulties: AiDifficultyConfig[] = [
      {
        difficulty: 'Easy',
        valuationAccuracy: 0.74,
        valuationNoisePct: 0.14,
        maxPurseShareSinglePlayer: 0.34,
        reserveSafetyMultiplier: 1.25,
        adaptationSpeed: 0.35,
        latePhaseBargainHunter: false,
        pivotAfterOutbidCount: 4,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        difficulty: 'Normal',
        valuationAccuracy: 0.85,
        valuationNoisePct: 0.08,
        maxPurseShareSinglePlayer: 0.42,
        reserveSafetyMultiplier: 1.08,
        adaptationSpeed: 0.62,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 3,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        difficulty: 'Hard',
        valuationAccuracy: 0.93,
        valuationNoisePct: 0.05,
        maxPurseShareSinglePlayer: 0.5,
        reserveSafetyMultiplier: 1.0,
        adaptationSpeed: 0.84,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 2,
        updatedByEmail: null,
        updatedAt: now,
      },
      {
        difficulty: 'Expert',
        valuationAccuracy: 0.98,
        valuationNoisePct: 0.025,
        maxPurseShareSinglePlayer: 0.58,
        reserveSafetyMultiplier: 0.94,
        adaptationSpeed: 0.96,
        latePhaseBargainHunter: true,
        pivotAfterOutbidCount: 2,
        updatedByEmail: null,
        updatedAt: now,
      },
    ];

    for (const d of difficulties) {
      this.difficultyConfigs.set(d.difficulty, d);
    }
  }

  listPersonas(includeInactive = true): AiPersonaConfig[] {
    return Array.from(this.personas.values()).filter((p) => includeInactive || p.isActive);
  }

  getPersonaById(id: string): AiPersonaConfig | null {
    return this.personas.get(id) ?? null;
  }

  createPersona(input: Omit<AiPersonaConfig, 'id' | 'updatedAt'>): AiPersonaConfig {
    const created: AiPersonaConfig = {
      ...input,
      id: `persona-${crypto.randomUUID().slice(0, 8)}`,
      updatedAt: new Date().toISOString(),
    };
    this.personas.set(created.id, created);
    return created;
  }

  updatePersona(id: string, patch: Partial<AiPersonaConfig>): AiPersonaConfig | null {
    const existing = this.personas.get(id);
    if (!existing) return null;
    const updated: AiPersonaConfig = {
      ...existing,
      ...patch,
      roleWeights: patch.roleWeights
        ? { ...existing.roleWeights, ...patch.roleWeights }
        : existing.roleWeights,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    this.personas.set(id, updated);
    return updated;
  }

  listDifficultyConfigs(): AiDifficultyConfig[] {
    return ['Easy', 'Normal', 'Hard', 'Expert'].map(
      (level) => this.difficultyConfigs.get(level as AiDifficulty)!,
    );
  }

  getDifficultyConfig(difficulty: AiDifficulty): AiDifficultyConfig {
    return this.difficultyConfigs.get(difficulty) ?? this.difficultyConfigs.get('Normal')!;
  }

  updateDifficultyConfig(
    difficulty: AiDifficulty,
    patch: Partial<AiDifficultyConfig>,
    actorEmail: string,
  ): AiDifficultyConfig {
    const existing = this.getDifficultyConfig(difficulty);
    const updated: AiDifficultyConfig = {
      ...existing,
      ...patch,
      difficulty: existing.difficulty,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    this.difficultyConfigs.set(difficulty, updated);
    return updated;
  }

  getValuationWeights(): AiValuationWeightsConfig {
    return this.valuationWeights;
  }

  updateValuationWeights(
    patch: Partial<AiValuationWeightsConfig>,
    actorEmail: string,
  ): AiValuationWeightsConfig {
    this.valuationWeights = {
      ...this.valuationWeights,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    return this.valuationWeights;
  }

  getStrategyConfig(): AiStrategyConfig {
    return this.strategyConfig;
  }

  updateStrategyConfig(patch: Partial<AiStrategyConfig>, actorEmail: string): AiStrategyConfig {
    this.strategyConfig = {
      ...this.strategyConfig,
      ...patch,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    return this.strategyConfig;
  }

  assignPersonaForSeat(seatIndex: number): AiPersonaConfig {
    const active = this.listPersonas(false);
    const pool = active.length > 0 ? active : this.listPersonas(true);
    return pool[seatIndex % pool.length];
  }

  createFranchiseProfile(params: {
    franchiseId: string;
    franchiseName: string;
    seatIndex: number;
    difficulty: AiDifficulty;
    explicitPersonaId?: string;
  }): AiFranchiseProfile {
    const persona =
      (params.explicitPersonaId ? this.getPersonaById(params.explicitPersonaId) : null) ??
      this.assignPersonaForSeat(params.seatIndex);

    return {
      franchiseId: params.franchiseId,
      franchiseName: params.franchiseName,
      personaId: persona.id,
      personaName: persona.name,
      archetype: persona.archetype,
      difficulty: params.difficulty,
      pursuedPlayerIds: [],
      outbidPlayerIds: [],
      failedPursuitCount: 0,
      bidsPlacedCount: 0,
      lotsWonCount: 0,
      heavyEarlySpendTriggered: false,
      pivotedRoles: [],
    };
  }
}

export const aiPersonalityService = new AiPersonalityService();
