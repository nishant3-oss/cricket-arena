import crypto from 'node:crypto';
import { getNextValidBidAmount } from '../../src/lib/auctionRules.ts';
import type {
  AiBidDecision,
  AiFranchiseProfile,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionLotTimelineStage,
  AuctionRulesConfig,
} from '../../src/types/domain.ts';
import { aiAuctionAdaptationService } from './aiAuctionAdaptationService.ts';
import { aiPersonalityService } from './aiPersonalityService.ts';
import { aiPlayerValuationService } from './aiPlayerValuationService.ts';
import { aiSquadAnalysisService } from './aiSquadAnalysisService.ts';

class AiBiddingDecisionService {
  evaluateLotForFranchise(params: {
    franchise: AuctionFranchiseState;
    profile: AiFranchiseProfile;
    lot: AuctionLotState;
    lots: AuctionLotState[];
    currentLotIndex: number;
    currentRound: number;
    rules: AuctionRulesConfig;
    allFranchises: AuctionFranchiseState[];
    remainingMs: number | null;
    timelineStage?: AuctionLotTimelineStage | null;
    observeWaitChance?: number;
    hasWaitedOnce?: boolean;
  }): AiBidDecision {
    const {
      franchise,
      profile,
      lot,
      lots,
      currentLotIndex,
      currentRound,
      rules,
      allFranchises,
      remainingMs,
      timelineStage,
      observeWaitChance = 0.3,
      hasWaitedOnce = false,
    } = params;

    const persona =
      aiPersonalityService.getPersonaById(profile.personaId) ??
      aiPersonalityService.assignPersonaForSeat(0);
    const difficultyCfg = aiPersonalityService.getDifficultyConfig(profile.difficulty);
    const weights = aiPersonalityService.getValuationWeights();
    const strategy = aiPersonalityService.getStrategyConfig();

    const remainingQueuedLots = lots.slice(currentLotIndex + 1).filter((l) => l.status === 'queued');

    const squadAnalysis = aiSquadAnalysisService.analyzeFranchiseForLot({
      franchise,
      profile,
      targetPlayer: lot.player,
      remainingQueuedLots,
      rules,
      strategy,
    });

    const phase = aiAuctionAdaptationService.determineLifecyclePhase({
      currentLotIndex,
      totalLots: lots.length,
      currentRound,
      franchise,
      rules,
    });

    const adaptation = aiAuctionAdaptationService.evaluateAdaptation({
      phase,
      franchise,
      profile,
      persona,
      difficultyCfg,
      strategy,
      lot,
      rules,
    });

    const activeCompetitorsCount = allFranchises.filter(
      (f) =>
        f.id !== franchise.id &&
        !lot.passedFranchiseIds.includes(f.id) &&
        f.squadCount < rules.maxSquadSize,
    ).length;

    const valuation = aiPlayerValuationService.evaluatePlayer({
      franchise,
      persona,
      difficultyCfg,
      weights,
      lot,
      squadAnalysis,
      adaptation,
      rules,
      activeCompetitorsCount,
    });

    const nextBid = getNextValidBidAmount(lot, rules.bidIncrementTiers);
    const currentRoleCount = franchise.roleCounts[lot.player.primaryRole] ?? 0;
    const isCriticalNeed = squadAnalysis.criticalMissingRoles.includes(lot.player.primaryRole);

    // 1. Hard eligibility block (squad full, overseas cap, or minimum purse reserve)
    if (valuation.blockedReason) {
      return {
        shouldBid: false,
        action: 'PASS',
        bidAmount: null,
        reasonCode: 'RULE_CONSTRAINED',
        publicExplanation: null,
        adminExplanation: `${franchise.franchiseName} (${persona.name}): ${valuation.blockedReason}`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 0,
      };
    }

    // 2. Role surplus restraint (already overloaded in role unless late minimum squad fill)
    if (
      currentRoleCount >= 3 &&
      squadAnalysis.remainingSlotsToMin === 0 &&
      persona.budgetDiscipline >= 0.5
    ) {
      return {
        shouldBid: false,
        action: 'PASS',
        bidAmount: null,
        reasonCode: 'ROLE_SURPLUS',
        publicExplanation: null,
        adminExplanation: `${franchise.franchiseName} skipped ${lot.player.displayName} — already holds ${currentRoleCount} ${lot.player.primaryRole}(s).`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 15,
      };
    }

    // 3. Budget exceeds valuation ceiling -> Withdraw if previously bid, else Pass
    const previouslyPursued = profile.pursuedPlayerIds.includes(lot.playerId);
    if (nextBid > valuation.finalMaxValuation) {
      const reasonCode = adaptation.heavyEarlySpendBrake
        ? 'BUDGET_PRESERVATION'
        : 'EXCEEDED_VALUATION';

      const publicExplanation = previouslyPursued
        ? adaptation.heavyEarlySpendBrake
          ? `${franchise.franchiseName} withdrew to preserve budget for remaining squad slots.`
          : `${franchise.franchiseName} withdrew because the bid exceeded their estimated player value.`
        : null;

      return {
        shouldBid: false,
        action: previouslyPursued ? 'WITHDRAW' : 'PASS',
        bidAmount: null,
        reasonCode,
        publicExplanation,
        adminExplanation: `${franchise.franchiseName} (${persona.name}) ${previouslyPursued ? 'withdrew' : 'passed'} at ${nextBid} (ceiling ${valuation.finalMaxValuation}). ${adaptation.adaptationNote}`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 20,
      };
    }

    // 4. Bidding-war hesitation check for Budget Controller / low-war personas when price > fair base estimate
    const priceToFairRatio = nextBid / Math.max(1, valuation.baseMarketEstimate);
    if (
      lot.highestFranchiseId !== null &&
      priceToFairRatio > 1.25 &&
      !isCriticalNeed &&
      adaptation.biddingWarWillingness < 0.35
    ) {
      return {
        shouldBid: false,
        action: previouslyPursued ? 'WITHDRAW' : 'PASS',
        bidAmount: null,
        reasonCode: 'AVOID_BIDDING_WAR',
        publicExplanation: previouslyPursued
          ? `${franchise.franchiseName} stepped away to avoid an inflated bidding war.`
          : null,
        adminExplanation: `${franchise.franchiseName} (${persona.name}) declined inflated battle (${Math.round(priceToFairRatio * 100)}% of base market value).`,
        valuation,
        squadAnalysis,
        auctionPhase: phase,
        urgencyScore: 30,
      };
    }

    // 5. Realistic WAIT / Observe Hesitation (do NOT bid immediately if time permits & AI prefers to scout rivals)
    const headroomRatio = (valuation.finalMaxValuation - nextBid) / Math.max(1, valuation.finalMaxValuation);
    const inFinalSeconds =
      timelineStage === 'final_call' || (remainingMs !== null && remainingMs <= 16000);
    if (!hasWaitedOnce && !inFinalSeconds) {
      // High-discipline / Tactical / low-aggression AIs frequently hold back once to observe competing franchises
      const disciplinedWaitBoost = persona.budgetDiscipline * 0.22 + (1 - persona.biddingAggression) * 0.2;
      const effectiveWaitChance = Math.min(0.75, observeWaitChance + disciplinedWaitBoost - (isCriticalNeed ? 0.15 : 0));
      const roll = crypto.randomInt(0, 100) / 100;
      if (roll < effectiveWaitChance && headroomRatio < 0.55) {
        return {
          shouldBid: false,
          action: 'WAIT',
          bidAmount: null,
          reasonCode: 'OBSERVE_MARKET',
          publicExplanation: null,
          adminExplanation: `${franchise.franchiseName} (${persona.name}) paused to observe rival interest before deciding.`,
          valuation,
          squadAnalysis,
          auctionPhase: phase,
          urgencyScore: 42,
        };
      }
    }

    // 6. Decide urgency & tactical explanation for bidding
    let urgencyScore = Math.round(
      headroomRatio * 60 +
        squadAnalysis.roleNeedScore * 25 +
        persona.biddingAggression * 15,
    );
    urgencyScore = Math.max(10, Math.min(100, urgencyScore));

    // Craft neutral, informative sports broadcast explanation (never leaking exact numerical ceilings)
    let reasonCode = 'VALUE_BID';
    let publicExplanation = `${franchise.franchiseName} entered bidding for ${lot.player.displayName}.`;

    if (adaptation.shouldPivotToTarget) {
      reasonCode = 'TARGET_PIVOT';
      publicExplanation = `${franchise.franchiseName} pivoted to target ${lot.player.displayName} (${lot.player.primaryRole}).`;
    } else if (lot.player.primaryRole === 'Fast Bowler' || lot.player.primaryRole === 'Spin Bowler') {
      reasonCode = 'STRENGTHEN_BOWLING';
      publicExplanation = `${franchise.franchiseName} targeted ${lot.player.displayName} to strengthen ${lot.player.primaryRole.toLowerCase()} depth.`;
    } else if (
      lot.player.market.overseasClassification === 'Overseas' &&
      (lot.player.primaryRole === 'Batting All-rounder' || lot.player.primaryRole === 'Bowling All-rounder')
    ) {
      reasonCode = 'OVERSEAS_ALLROUNDER';
      publicExplanation = `${franchise.franchiseName} prioritized an available overseas all-rounder.`;
    } else if (lot.player.primaryRole === 'Wicketkeeper Batter' && isCriticalNeed) {
      reasonCode = 'FILL_KEEPER_SLOT';
      publicExplanation = `${franchise.franchiseName} moved decisively to secure a wicketkeeper batter.`;
    } else if (lot.player.age <= 24 && lot.player.form.potential >= 82 && persona.code === 'FUTURE_BUILDER') {
      reasonCode = 'YOUTH_UPSIDE';
      publicExplanation = `${franchise.franchiseName} scouted ${lot.player.displayName} for long-term squad upside.`;
    } else if (lot.player.market.playerTier === 'Elite') {
      reasonCode = 'MARQUEE_PURSUIT';
      publicExplanation = `${franchise.franchiseName} pushed for marquee ${lot.player.primaryRole.toLowerCase()} ${lot.player.displayName}.`;
    } else if (adaptation.bargainHuntMode) {
      reasonCode = 'VALUE_OPPORTUNITY';
      publicExplanation = `${franchise.franchiseName} identified strong squad value in ${lot.player.displayName}.`;
    }

    return {
      shouldBid: true,
      action: adaptation.shouldPivotToTarget ? 'PIVOT' : 'BID',
      bidAmount: nextBid,
      reasonCode,
      publicExplanation,
      adminExplanation: `${franchise.franchiseName} (${persona.name} · ${profile.difficulty}) bid ${nextBid} [Est. Value ${valuation.finalMaxValuation}, Need ${squadAnalysis.roleNeedScore}, Phase ${phase}]`,
      valuation,
      squadAnalysis,
      auctionPhase: phase,
      urgencyScore,
    };
  }
}

export const aiBiddingDecisionService = new AiBiddingDecisionService();
