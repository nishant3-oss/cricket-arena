import crypto from 'node:crypto';
import type {
  AiAuctionHistoryRecordSummary,
} from './aiPerformanceTypes.ts';
import type {
  AiDecisionLogEntry,
  AiFranchiseProfile,
  AiPerformanceMetric,
  AuctionFranchiseState,
  AuctionRulesConfig,
} from '../../src/types/domain.ts';
import { aiPersonalityService } from './aiPersonalityService.ts';
import { aiSquadAnalysisService } from './aiSquadAnalysisService.ts';

class AiPerformanceService {
  private decisionLogs: AiDecisionLogEntry[] = [];
  private auctionHistories: AiAuctionHistoryRecordSummary[] = [];

  recordDecision(entry: Omit<AiDecisionLogEntry, 'id' | 'createdAt'>): AiDecisionLogEntry {
    const created: AiDecisionLogEntry = {
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.decisionLogs.unshift(created);
    if (this.decisionLogs.length > 600) {
      this.decisionLogs.length = 600;
    }
    return created;
  }

  recordCompletedAuction(params: {
    auctionId: string;
    roomCode: string;
    franchises: AuctionFranchiseState[];
    profilesByFranchise: Map<string, AiFranchiseProfile>;
    rules: AuctionRulesConfig;
  }) {
    const strategy = aiPersonalityService.getStrategyConfig();
    for (const franchise of params.franchises) {
      if (franchise.controllerType !== 'ai') continue;
      const profile = params.profilesByFranchise.get(franchise.id);
      if (!profile) continue;

      const purseUtilizationPct = Math.round(
        (franchise.totalSpent / Math.max(1, franchise.initialPurse)) * 10000,
      ) / 100;
      const avgPurchasePrice =
        franchise.squadCount > 0 ? Math.round(franchise.totalSpent / franchise.squadCount) : 0;
      const roleBalanceScore = aiSquadAnalysisService.computeSquadBalanceScore(
        franchise,
        params.rules,
        strategy,
      );

      this.auctionHistories.unshift({
        id: crypto.randomUUID(),
        auctionId: params.auctionId,
        roomCode: params.roomCode,
        franchiseId: franchise.id,
        franchiseName: franchise.franchiseName,
        personaId: profile.personaId,
        personaName: profile.personaName,
        difficulty: profile.difficulty,
        playersTargeted: profile.pursuedPlayerIds.length,
        bidsPlaced: profile.bidsPlacedCount,
        lotsWon: franchise.squadCount,
        failedPursuits: profile.failedPursuitCount,
        totalSpent: franchise.totalSpent,
        initialPurse: franchise.initialPurse,
        purseUtilizationPct,
        avgPurchasePrice,
        roleBalanceScore,
        createdAt: new Date().toISOString(),
      });
    }
    if (this.auctionHistories.length > 300) {
      this.auctionHistories.length = 300;
    }
  }

  listDecisionLogs(filters?: {
    auctionId?: string;
    personaId?: string;
    action?: string;
    limit?: number;
  }): AiDecisionLogEntry[] {
    const limit = filters?.limit ?? 100;
    return this.decisionLogs
      .filter((log) => {
        if (filters?.auctionId && log.auctionId !== filters.auctionId) return false;
        if (filters?.personaId && log.personaId !== filters.personaId) return false;
        if (filters?.action && filters.action !== 'all' && log.action !== filters.action) return false;
        return true;
      })
      .slice(0, limit);
  }

  listAuctionHistories(limit = 50): AiAuctionHistoryRecordSummary[] {
    return this.auctionHistories.slice(0, limit);
  }

  getPersonaPerformanceMetrics(): AiPerformanceMetric[] {
    const personas = aiPersonalityService.listPersonas(true);
    return personas.map((p) => {
      const histories = this.auctionHistories.filter((h) => h.personaId === p.id);
      const logs = this.decisionLogs.filter((l) => l.personaId === p.id);
      const bidLogs = logs.filter((l) => l.action === 'BID' || l.action === 'PIVOT');

      const auctionsParticipated = histories.length;
      const totalBidsPlaced = histories.reduce((acc, h) => acc + h.bidsPlaced, 0) || bidLogs.length;
      const lotsWon = histories.reduce((acc, h) => acc + h.lotsWon, 0);
      const avgPurchasePrice =
        auctionsParticipated > 0
          ? Math.round(
              histories.reduce((acc, h) => acc + h.avgPurchasePrice, 0) / auctionsParticipated,
            )
          : 0;
      const avgPurseUtilizationPct =
        auctionsParticipated > 0
          ? Math.round(
              (histories.reduce((acc, h) => acc + h.purseUtilizationPct, 0) /
                auctionsParticipated) *
                10,
            ) / 10
          : 0;
      const avgRoleBalanceScore =
        auctionsParticipated > 0
          ? Math.round(
              histories.reduce((acc, h) => acc + h.roleBalanceScore, 0) / auctionsParticipated,
            )
          : 0;
      const winRatePct =
        totalBidsPlaced > 0 ? Math.min(100, Math.round((lotsWon / totalBidsPlaced) * 1000) / 10) : 0;

      return {
        personaId: p.id,
        personaName: p.name,
        archetype: p.archetype,
        auctionsParticipated,
        totalBidsPlaced,
        lotsWon,
        avgPurchasePrice,
        avgPurseUtilizationPct,
        avgRoleBalanceScore,
        winRatePct,
      };
    });
  }
}

export const aiPerformanceService = new AiPerformanceService();
