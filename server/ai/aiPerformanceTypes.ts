import type { AiDifficulty } from '../../src/types/domain.ts';

export interface AiAuctionHistoryRecordSummary {
  id: string;
  auctionId: string;
  roomCode: string;
  franchiseId: string;
  franchiseName: string;
  personaId: string;
  personaName: string;
  difficulty: AiDifficulty;
  playersTargeted: number;
  bidsPlaced: number;
  lotsWon: number;
  failedPursuits: number;
  totalSpent: number;
  initialPurse: number;
  purseUtilizationPct: number;
  avgPurchasePrice: number;
  roleBalanceScore: number;
  createdAt: string;
}
