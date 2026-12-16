import type {
  AiDifficultyConfig,
  AiFranchiseProfile,
  AiPersonaConfig,
  AiStrategyConfig,
  AuctionFranchiseState,
  AuctionLifecyclePhase,
  AuctionLotState,
  AuctionRulesConfig,
} from '../../src/types/domain.ts';

export interface AdaptationEvaluation {
  phase: AuctionLifecyclePhase;
  phaseBudgetMultiplier: number;
  heavyEarlySpendBrake: boolean;
  shouldPivotToTarget: boolean;
  bargainHuntMode: boolean;
  biddingWarWillingness: number;
  maxPurseShareRatio: number;
  adaptationNote: string;
}

class AiAuctionAdaptationService {
  determineLifecyclePhase(params: {
    currentLotIndex: number;
    totalLots: number;
    currentRound: number;
    franchise: AuctionFranchiseState;
    rules: AuctionRulesConfig;
  }): AuctionLifecyclePhase {
    if (params.currentRound > 1) return 'Late';
    const progress = params.totalLots > 0 ? params.currentLotIndex / params.totalLots : 0;
    const squadFillRatio =
      params.rules.maxSquadSize > 0 ? params.franchise.squadCount / params.rules.maxSquadSize : 0;

    if (progress < 0.33 && squadFillRatio < 0.45) return 'Early';
    if (progress < 0.7 && squadFillRatio < 0.8) return 'Middle';
    return 'Late';
  }

  evaluateAdaptation(params: {
    phase: AuctionLifecyclePhase;
    franchise: AuctionFranchiseState;
    profile: AiFranchiseProfile;
    persona: AiPersonaConfig;
    difficultyCfg: AiDifficultyConfig;
    strategy: AiStrategyConfig;
    lot: AuctionLotState;
    rules: AuctionRulesConfig;
  }): AdaptationEvaluation {
    const { phase, franchise, profile, persona, difficultyCfg, strategy, lot, rules } = params;

    const spentPct = franchise.totalSpent / Math.max(1, franchise.initialPurse);
    const heavyEarlySpendBrake =
      phase !== 'Late' &&
      spentPct >= strategy.heavyEarlySpendThresholdPct &&
      franchise.squadCount <= Math.max(1, Math.floor(rules.minSquadSize * 0.65));

    if (heavyEarlySpendBrake) {
      profile.heavyEarlySpendTriggered = true;
    }

    let phaseBudgetMultiplier = 1.0;
    const personaPurseTolerance = 0.85 + persona.riskTolerance * 0.36 - persona.budgetDiscipline * 0.14;
    let maxPurseShareRatio = Math.max(
      0.24,
      Math.min(0.75, difficultyCfg.maxPurseShareSinglePlayer * personaPurseTolerance),
    );

    if (phase === 'Early') {
      // Aggressive owners lean in early; disciplined owners hold cash back
      phaseBudgetMultiplier = 0.92 + persona.biddingAggression * 0.16;
      maxPurseShareRatio = Math.min(
        maxPurseShareRatio,
        strategy.earlyPhasePurseCapPct + persona.riskTolerance * 0.14 - persona.budgetDiscipline * 0.08,
      );
    } else if (phase === 'Middle') {
      // Shift towards filling core needs
      phaseBudgetMultiplier = 1.0 + (franchise.squadCount < rules.minSquadSize ? 0.06 : 0);
    } else {
      // Late / Accelerated phase: desperate if below min squad, bargain-hunting if covered
      if (franchise.squadCount < rules.minSquadSize) {
        phaseBudgetMultiplier = 1.15 + difficultyCfg.adaptationSpeed * 0.1;
        maxPurseShareRatio = Math.max(maxPurseShareRatio, 0.72);
      } else if (difficultyCfg.latePhaseBargainHunter) {
        phaseBudgetMultiplier = strategy.latePhaseBargainThresholdPct;
        maxPurseShareRatio = Math.min(0.32, maxPurseShareRatio);
      }
    }

    if (heavyEarlySpendBrake) {
      phaseBudgetMultiplier *= strategy.heavyEarlySpendBrakeFactor;
      maxPurseShareRatio = Math.min(maxPurseShareRatio, 0.34);
    }

    // Target pivoting: if repeatedly outbid recently, increase willingness on alternative needed roles
    const shouldPivotToTarget =
      profile.failedPursuitCount >= difficultyCfg.pivotAfterOutbidCount &&
      franchise.roleCounts[lot.player.primaryRole] === 0;

    if (shouldPivotToTarget && !profile.pivotedRoles.includes(lot.player.primaryRole)) {
      profile.pivotedRoles.push(lot.player.primaryRole);
    }

    if (shouldPivotToTarget) {
      phaseBudgetMultiplier *= 1.08 + difficultyCfg.adaptationSpeed * 0.06;
    }

    const bargainHuntMode =
      phase === 'Late' &&
      franchise.squadCount >= rules.minSquadSize &&
      difficultyCfg.latePhaseBargainHunter;

    const biddingWarWillingness = Math.max(
      0.1,
      Math.min(
        1.0,
        persona.biddingWarPropensity * (heavyEarlySpendBrake ? 0.65 : 1.0) +
          (difficultyCfg.difficulty === 'Expert' ? 0.1 : difficultyCfg.difficulty === 'Easy' ? -0.15 : 0),
      ),
    );

    const adaptationNote = heavyEarlySpendBrake
      ? 'Preserving remaining budget after heavy early spend.'
      : shouldPivotToTarget
        ? `Pivoting focus toward ${lot.player.primaryRole} after contested losses.`
        : bargainHuntMode
          ? 'Seeking late-round value below estimated market rate.'
          : `${phase}-phase ${persona.archetype.toLowerCase()} posture.`;

    return {
      phase,
      phaseBudgetMultiplier: Number(phaseBudgetMultiplier.toFixed(3)),
      heavyEarlySpendBrake,
      shouldPivotToTarget,
      bargainHuntMode,
      biddingWarWillingness: Number(biddingWarWillingness.toFixed(2)),
      maxPurseShareRatio: Number(maxPurseShareRatio.toFixed(3)),
      adaptationNote,
    };
  }
}

export const aiAuctionAdaptationService = new AiAuctionAdaptationService();
