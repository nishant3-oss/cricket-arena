import { computeMaxAllowedBid } from '../../src/lib/auctionRules.ts';
import type {
  AiFranchiseProfile,
  AiSquadAnalysis,
  AiStrategyConfig,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionRulesConfig,
  PlayerRole,
  PublicPlayerProfile,
} from '../../src/types/domain.ts';

class AiSquadAnalysisService {
  analyzeFranchiseForLot(params: {
    franchise: AuctionFranchiseState;
    profile: AiFranchiseProfile;
    targetPlayer: PublicPlayerProfile;
    remainingQueuedLots: AuctionLotState[];
    rules: AuctionRulesConfig;
    strategy: AiStrategyConfig;
  }): AiSquadAnalysis {
    const { franchise, profile, targetPlayer, remainingQueuedLots, rules, strategy } = params;

    const remainingSlotsToMin = Math.max(0, rules.minSquadSize - franchise.squadCount);
    const remainingSlotsToMax = Math.max(0, rules.maxSquadSize - franchise.squadCount);
    const overseasSlotsRemaining = Math.max(0, rules.maxOverseas - franchise.overseasCount);

    const batters = franchise.roleCounts['Batter'] ?? 0;
    const keepers = franchise.roleCounts['Wicketkeeper Batter'] ?? 0;
    const batAll = franchise.roleCounts['Batting All-rounder'] ?? 0;
    const bowlAll = franchise.roleCounts['Bowling All-rounder'] ?? 0;
    const fast = franchise.roleCounts['Fast Bowler'] ?? 0;
    const spin = franchise.roleCounts['Spin Bowler'] ?? 0;

    const battingDepthCount = batters + keepers + batAll;
    const paceBowlingCount = fast + Math.round(bowlAll * 0.6);
    const spinBowlingCount = spin + Math.round(bowlAll * 0.4);
    const wicketkeeperCount = keepers;
    const allRounderCount = batAll + bowlAll;

    const slotsReservedAfterThis = Math.max(0, rules.minSquadSize - (franchise.squadCount + 1));
    const minimumReserveCash = slotsReservedAfterThis * rules.minReservePerEmptySlot;
    const { maxBid } = computeMaxAllowedBid(franchise, targetPlayer, rules);

    const criticalMissingRoles: PlayerRole[] = [];
    if (wicketkeeperCount < strategy.wicketkeeperTarget) {
      criticalMissingRoles.push('Wicketkeeper Batter');
    }
    if (fast < strategy.paceDepthTarget) {
      criticalMissingRoles.push('Fast Bowler');
    }
    if (spin < strategy.spinDepthTarget) {
      criticalMissingRoles.push('Spin Bowler');
    }
    if (battingDepthCount < strategy.battingDepthTarget) {
      criticalMissingRoles.push('Batter');
    }
    if (allRounderCount === 0) {
      criticalMissingRoles.push('Batting All-rounder');
      criticalMissingRoles.push('Bowling All-rounder');
    }

    // Check explicit league minimum role requirements
    for (const [roleKey, minReq] of Object.entries(rules.minRoleRequirements ?? {})) {
      const r = roleKey as PlayerRole;
      if (typeof minReq === 'number' && (franchise.roleCounts[r] ?? 0) < minReq) {
        if (!criticalMissingRoles.includes(r)) {
          criticalMissingRoles.push(r);
        }
      }
    }

    // Supply awareness: how many remaining queued lots match this role?
    const remainingPoolSupplyForRole = remainingQueuedLots.filter(
      (l) => l.player.primaryRole === targetPlayer.primaryRole,
    ).length;

    const currentRoleCount = franchise.roleCounts[targetPlayer.primaryRole] ?? 0;
    let roleNeedScore = 1.0;

    if (currentRoleCount === 0) {
      roleNeedScore = 1.32;
    } else if (currentRoleCount === 1) {
      roleNeedScore = 1.05;
    } else if (currentRoleCount === 2) {
      roleNeedScore = 0.84;
    } else {
      roleNeedScore = 0.64;
    }

    if (criticalMissingRoles.includes(targetPlayer.primaryRole)) {
      roleNeedScore += 0.24;
    }
    if ((profile.pivotedRoles ?? []).includes(targetPlayer.primaryRole)) {
      roleNeedScore += 0.14;
    }

    // Urgent slot completion pressure when auction pool gets thin
    if (remainingSlotsToMin > 0 && remainingQueuedLots.length <= remainingSlotsToMin + 3) {
      roleNeedScore += 0.25;
    }

    // Scarcity score: higher when very few players of this role remain in queue
    let scarcityScore = 1.0;
    if (remainingPoolSupplyForRole <= 1 && criticalMissingRoles.includes(targetPlayer.primaryRole)) {
      scarcityScore = 1.36;
    } else if (remainingPoolSupplyForRole <= 2) {
      scarcityScore = 1.18;
    } else if (remainingPoolSupplyForRole >= 6) {
      scarcityScore = 0.95;
    }

    const balanceScore = this.computeSquadBalanceScore(franchise, rules, strategy);

    return {
      remainingSlotsToMin,
      remainingSlotsToMax,
      overseasSlotsRemaining,
      battingDepthCount,
      paceBowlingCount,
      spinBowlingCount,
      wicketkeeperCount,
      allRounderCount,
      minimumReserveCash,
      disposablePurse: maxBid,
      criticalMissingRoles,
      roleNeedScore: Number(Math.max(0.55, Math.min(1.85, roleNeedScore)).toFixed(2)),
      remainingPoolSupplyForRole,
      scarcityScore: Number(scarcityScore.toFixed(2)),
      balanceScore,
    };
  }

  computeSquadBalanceScore(
    franchise: AuctionFranchiseState,
    rules: AuctionRulesConfig,
    strategy: AiStrategyConfig,
  ): number {
    if (franchise.squadCount === 0) return 0;

    const batters =
      (franchise.roleCounts['Batter'] ?? 0) + (franchise.roleCounts['Batting All-rounder'] ?? 0);
    const keepers = franchise.roleCounts['Wicketkeeper Batter'] ?? 0;
    const pace =
      (franchise.roleCounts['Fast Bowler'] ?? 0) +
      (franchise.roleCounts['Bowling All-rounder'] ?? 0);
    const spin = franchise.roleCounts['Spin Bowler'] ?? 0;

    let score = 35; // Base for active signings
    score += Math.min(20, (batters / Math.max(1, strategy.battingDepthTarget)) * 20);
    score += Math.min(18, (pace / Math.max(1, strategy.paceDepthTarget)) * 18);
    score += Math.min(12, (spin / Math.max(1, strategy.spinDepthTarget)) * 12);
    score += Math.min(15, (keepers / Math.max(1, strategy.wicketkeeperTarget)) * 15);

    if (franchise.squadCount < rules.minSquadSize) {
      const ratio = franchise.squadCount / Math.max(1, rules.minSquadSize);
      score = score * (0.65 + 0.35 * ratio);
    }

    return Math.round(Math.max(0, Math.min(100, score)));
  }
}

export const aiSquadAnalysisService = new AiSquadAnalysisService();
