import { computeMaxAllowedBid } from '../../src/lib/auctionRules.ts';
import type {
  AiDifficultyConfig,
  AiPersonaConfig,
  AiSquadAnalysis,
  AiValuationBreakdown,
  AiValuationWeightsConfig,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionRulesConfig,
  PlayerRole,
} from '../../src/types/domain.ts';
import type { AdaptationEvaluation } from './aiAuctionAdaptationService.ts';

function computePrimaryRoleAttributeScore(
  player: AuctionLotState['player'],
): number {
  const a = player.attributes;
  const role: PlayerRole = player.primaryRole;
  switch (role) {
    case 'Batter':
      return (a.battingSkill * 0.4 + a.battingConsistency * 0.25 + a.powerHitting * 0.2 + a.timing * 0.15);
    case 'Wicketkeeper Batter':
      return (a.battingSkill * 0.4 + a.wicketkeepingSkill * 0.35 + a.catching * 0.15 + a.pressureHandling * 0.1);
    case 'Batting All-rounder':
      return (a.battingSkill * 0.45 + a.bowlingSkill * 0.25 + a.finishingAbility * 0.15 + a.fitness * 0.15);
    case 'Bowling All-rounder':
      return (a.bowlingSkill * 0.45 + a.battingSkill * 0.25 + a.wicketTakingAbility * 0.15 + a.economyControl * 0.15);
    case 'Fast Bowler':
      return (a.bowlingSkill * 0.3 + a.paceOrSpinQuality * 0.25 + a.deathBowling * 0.25 + a.wicketTakingAbility * 0.2);
    case 'Spin Bowler':
      return (a.bowlingSkill * 0.3 + a.paceOrSpinQuality * 0.25 + a.economyControl * 0.25 + a.variations * 0.2);
  }
}

class AiPlayerValuationService {
  evaluatePlayer(params: {
    franchise: AuctionFranchiseState;
    persona: AiPersonaConfig;
    difficultyCfg: AiDifficultyConfig;
    weights: AiValuationWeightsConfig;
    lot: AuctionLotState;
    squadAnalysis: AiSquadAnalysis;
    adaptation: AdaptationEvaluation;
    rules: AuctionRulesConfig;
    activeCompetitorsCount: number;
  }): AiValuationBreakdown {
    const {
      franchise,
      persona,
      difficultyCfg,
      weights,
      lot,
      squadAnalysis,
      adaptation,
      rules,
      activeCompetitorsCount,
    } = params;
    const p = lot.player;

    const { maxBid, blockedReason } = computeMaxAllowedBid(franchise, p, rules);
    if (blockedReason || maxBid < lot.basePrice) {
      return {
        baseMarketEstimate: lot.basePrice,
        skillScoreComponent: 0,
        roleWeightMultiplier: 1,
        needMultiplier: 1,
        scarcityMultiplier: 1,
        personalityFactor: 1,
        ageAndFormFactor: 1,
        competitionFactor: 1,
        phaseAdaptationFactor: adaptation.phaseBudgetMultiplier,
        difficultyMultiplier: 1,
        rawEstimatedValue: 0,
        finalMaxValuation: 0,
        maxAllowedBid: maxBid,
        blockedReason: blockedReason ?? 'Reserve purse cannot cover opening base price.',
      };
    }

    // 1. Fair base market anchor — distinctly decoupled from basePrice alone
    const marketAnchor = Math.max(
      lot.basePrice * 1.18,
      p.market.estimatedMarketValue || lot.basePrice * 1.55,
    );

    // 2. Composite cricket ability index (~0.70 to 1.45)
    const roleSpecificScore = computePrimaryRoleAttributeScore(p);
    const expFitScore = (p.attributes.experience * 0.4 + p.attributes.fitness * 0.35 + p.attributes.pressureHandling * 0.25);

    const weightedSkill =
      p.ratings.overallRating * weights.overallRatingWeight +
      roleSpecificScore * weights.roleRatingWeight +
      p.form.potential * weights.potentialWeight * persona.potentialWeight +
      p.form.currentForm * weights.formWeight * persona.formWeight +
      expFitScore * weights.experienceFitnessWeight * persona.experienceWeight;

    const skillScoreComponent = Math.max(0.68, Math.min(1.55, weightedSkill / 74));

    // 3. Role weight from personality
    const roleWeightMultiplier = persona.roleWeights[p.primaryRole] ?? 1.0;

    // 4. Overseas affinity
    const overseasMult =
      p.market.overseasClassification === 'Overseas' ? persona.overseasWeight : 1.02;

    // 5. Squad need & scarcity
    const needMultiplier =
      1 + (squadAnalysis.roleNeedScore - 1) * (weights.squadNeedBoost - 0.15);
    const scarcityMultiplier =
      1 + (squadAnalysis.scarcityScore - 1) * (weights.scarcityMultiplier - 0.1);

    // 6. Age window, trajectory, injury/fitness & tier preference
    let ageAndFormFactor = 1.0;
    if (p.age >= persona.preferredAgeMin && p.age <= persona.preferredAgeMax) {
      ageAndFormFactor += 0.08;
    } else if (p.age > persona.preferredAgeMax + 3) {
      ageAndFormFactor -= persona.shortTermVsLongTerm < 0.4 ? 0.16 : 0.06;
    }

    if (p.form.currentForm >= 82) ageAndFormFactor += 0.07;
    if (p.form.injuryRisk === 'Elevated') ageAndFormFactor -= 0.08;
    if (p.form.fitnessCondition === 'Recovering') ageAndFormFactor -= 0.06;
    if (persona.preferredTiers.includes(p.market.playerTier)) ageAndFormFactor += 0.07;

    // 7. Personality aggression & overpay tolerance
    const overpayMargin = 1 + (persona.overpayLimitPct / 100) * persona.riskTolerance;
    const personalityFactor =
      (0.86 + persona.biddingAggression * 0.24 - persona.budgetDiscipline * 0.08) *
      overpayMargin *
      overseasMult;

    // 8. Market competition pressure (only active bidders observable in room)
    const competitionFactor =
      activeCompetitorsCount >= 2
        ? Math.min(1.18, 1 + (activeCompetitorsCount - 1) * 0.04 * weights.competitionInflationFactor)
        : 0.96;

    // 9. Controlled deterministic franchise+player valuation variation (scaled by difficulty noise)
    const seedVal =
      franchise.franchiseCode.charCodeAt(0) * 31 +
      p.playerCode.charCodeAt(p.playerCode.length - 1) * 17 +
      p.fullName.length * 13 +
      lot.lotOrder * 7;
    const normalizedSeed = ((seedVal % 200) - 100) / 100; // -1.0 .. +1.0
    const deterministicNoise = 1 + normalizedSeed * difficultyCfg.valuationNoisePct;

    // Difficulty value perception accuracy
    const difficultyMultiplier =
      (0.86 + difficultyCfg.valuationAccuracy * 0.22) * deterministicNoise;

    // Combine structural adjustments in balanced additive-delta space around marketAnchor
    const compositeDelta =
      (skillScoreComponent - 1) * 0.35 +
      (roleWeightMultiplier - 1) * 0.75 +
      (needMultiplier - 1) * 0.32 +
      (scarcityMultiplier - 1) * 0.25 +
      (ageAndFormFactor - 1) * 0.55 +
      (personalityFactor - 1) * 0.78 +
      (competitionFactor - 1) * 0.35 +
      (adaptation.phaseBudgetMultiplier - 1) * 0.6;

    const totalMarketMultiplier = Math.max(0.6, Math.min(1.85, 1 + compositeDelta)) * difficultyMultiplier;
    const rawEstimatedValue = Math.round(marketAnchor * totalMarketMultiplier);

    // Ensure max single-player spend ratio does not break remaining squad construction
    const hardPurseShareCap =
      squadAnalysis.remainingSlotsToMin <= 1 && franchise.squadCount >= rules.minSquadSize
        ? maxBid
        : Math.round(franchise.remainingPurse * adaptation.maxPurseShareRatio);

    // Safety reserve adjusted by difficulty
    const extraSafetyBuffer =
      squadAnalysis.remainingSlotsToMin > 1
        ? Math.round(
            squadAnalysis.minimumReserveCash * Math.max(0, difficultyCfg.reserveSafetyMultiplier - 1),
          )
        : 0;
    const disciplinedMaxAllowed = Math.max(0, maxBid - extraSafetyBuffer);

    const finalMaxValuation = Math.max(
      0,
      Math.min(disciplinedMaxAllowed, hardPurseShareCap, rawEstimatedValue),
    );

    return {
      baseMarketEstimate: Math.round(marketAnchor),
      skillScoreComponent: Number(skillScoreComponent.toFixed(3)),
      roleWeightMultiplier: Number(roleWeightMultiplier.toFixed(3)),
      needMultiplier: Number(needMultiplier.toFixed(3)),
      scarcityMultiplier: Number(scarcityMultiplier.toFixed(3)),
      personalityFactor: Number(personalityFactor.toFixed(3)),
      ageAndFormFactor: Number(ageAndFormFactor.toFixed(3)),
      competitionFactor: Number(competitionFactor.toFixed(3)),
      phaseAdaptationFactor: adaptation.phaseBudgetMultiplier,
      difficultyMultiplier: Number(difficultyMultiplier.toFixed(3)),
      rawEstimatedValue,
      finalMaxValuation,
      maxAllowedBid: maxBid,
      blockedReason: null,
    };
  }
}

export const aiPlayerValuationService = new AiPlayerValuationService();
