import crypto from 'node:crypto';
import { PACING_PRESET_TEMPLATES } from '../src/lib/auctionRules.ts';
import type {
  AiDifficulty,
  AiThinkingDelayBounds,
  AuctionLotTimelineStage,
  AuctionLotTimingRecord,
  AuctionPacingAnalytics,
  AuctionPacingConfig,
  AuctionPacingPreset,
} from '../src/types/domain.ts';

export const DEFAULT_AI_THINKING_DELAYS: Record<AiDifficulty, AiThinkingDelayBounds> = {
  Easy: { minMs: 5000, maxMs: 12000, observeWaitChance: 0.42 },
  Normal: { minMs: 8000, maxMs: 18000, observeWaitChance: 0.35 },
  Hard: { minMs: 12000, maxMs: 25000, observeWaitChance: 0.28 },
  Expert: { minMs: 15000, maxMs: 30000, observeWaitChance: 0.22 },
};

interface DecisionTimingSample {
  id: string;
  auctionId: string;
  lotId: string;
  franchiseId: string;
  difficulty: AiDifficulty;
  pacingPreset: AuctionPacingPreset;
  timelineStage: AuctionLotTimelineStage;
  decisionAction: string;
  thinkingDelayMs: number;
  responseElapsedMs: number | null;
  createdAt: string;
}

interface StageEventSample {
  id: string;
  auctionId: string;
  lotId: string;
  stage: AuctionLotTimelineStage;
  auctioneerCall: string;
  enteredAt: string;
}

class PacingStore {
  private configs = new Map<AuctionPacingPreset, AuctionPacingConfig>();
  private lotTimings: AuctionLotTimingRecord[] = [];
  private decisionTimings: DecisionTimingSample[] = [];
  private stageEvents: StageEventSample[] = [];
  private auctionDurationsMinutes = new Map<string, number>();

  constructor() {
    const now = new Date().toISOString();
    (['Quick', 'Standard', 'Extended', 'Custom'] as AuctionPacingPreset[]).forEach((preset) => {
      const tpl = PACING_PRESET_TEMPLATES[preset];
      this.configs.set(preset, {
        id: `pacing-${preset.toLowerCase()}`,
        preset,
        name: tpl.label,
        description: tpl.description,
        targetLotSeconds: tpl.targetLotSeconds,
        stageDurations: { ...tpl.stageDurations },
        bidResponseSeconds: tpl.bidResponseSeconds,
        finalCallResponseSeconds: tpl.finalCallResponseSeconds,
        antiSnipingSeconds: tpl.antiSnipingSeconds,
        allowEarlyConclusion: tpl.allowEarlyConclusion,
        acceleratedFactor: tpl.acceleratedFactor,
        aiDelayScale: tpl.aiDelayScale,
        aiThinkingByDifficulty: structuredClone(DEFAULT_AI_THINKING_DELAYS),
        auctioneerCallsEnabled: true,
        soundEffectsEnabledByDefault: false,
        updatedByEmail: null,
        updatedAt: now,
      });
    });
  }

  listConfigs(): AuctionPacingConfig[] {
    return (['Extended', 'Standard', 'Quick', 'Custom'] as AuctionPacingPreset[])
      .map((p) => this.configs.get(p)!)
      .filter(Boolean);
  }

  getConfig(preset: AuctionPacingPreset): AuctionPacingConfig {
    return this.configs.get(preset) ?? this.configs.get('Extended')!;
  }

  updateConfig(
    preset: AuctionPacingPreset,
    patch: Partial<AuctionPacingConfig>,
    actorEmail: string,
  ): AuctionPacingConfig {
    const existing = this.getConfig(preset);
    const nextAiDelays = { ...existing.aiThinkingByDifficulty };
    if (patch.aiThinkingByDifficulty) {
      (['Easy', 'Normal', 'Hard', 'Expert'] as AiDifficulty[]).forEach((diff) => {
        const incoming = patch.aiThinkingByDifficulty?.[diff];
        if (incoming) {
          const minMs = Math.max(1500, Math.min(45000, Math.round(incoming.minMs)));
          const maxMs = Math.max(minMs + 500, Math.min(60000, Math.round(incoming.maxMs)));
          nextAiDelays[diff] = {
            minMs,
            maxMs,
            observeWaitChance: Math.max(0, Math.min(0.85, incoming.observeWaitChance)),
          };
        }
      });
    }

    const updated: AuctionPacingConfig = {
      ...existing,
      ...patch,
      preset,
      id: existing.id,
      targetLotSeconds: Math.max(
        30,
        Math.min(1800, Math.round(patch.targetLotSeconds ?? existing.targetLotSeconds)),
      ),
      bidResponseSeconds: Math.max(
        6,
        Math.min(120, Math.round(patch.bidResponseSeconds ?? existing.bidResponseSeconds)),
      ),
      finalCallResponseSeconds: Math.max(
        3,
        Math.min(45, Math.round(patch.finalCallResponseSeconds ?? existing.finalCallResponseSeconds)),
      ),
      antiSnipingSeconds: Math.max(
        2,
        Math.min(30, Math.round(patch.antiSnipingSeconds ?? existing.antiSnipingSeconds)),
      ),
      aiDelayScale: Math.max(0.2, Math.min(2.0, Number(patch.aiDelayScale ?? existing.aiDelayScale))),
      stageDurations: patch.stageDurations
        ? {
            introductionSeconds: Math.max(2, Math.round(patch.stageDurations.introductionSeconds)),
            ownerEvaluationSeconds: Math.max(3, Math.round(patch.stageDurations.ownerEvaluationSeconds)),
            openingBiddingSeconds: Math.max(4, Math.round(patch.stageDurations.openingBiddingSeconds)),
            competitiveBiddingSeconds: Math.max(8, Math.round(patch.stageDurations.competitiveBiddingSeconds)),
            finalCallStageSeconds: Math.max(4, Math.round(patch.stageDurations.finalCallStageSeconds)),
          }
        : existing.stageDurations,
      aiThinkingByDifficulty: nextAiDelays,
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };

    this.configs.set(preset, updated);
    return updated;
  }

  sampleAiThinkingDelayMs(preset: AuctionPacingPreset, difficulty: AiDifficulty): number {
    const cfg = this.getConfig(preset);
    const bounds = cfg.aiThinkingByDifficulty[difficulty] ?? DEFAULT_AI_THINKING_DELAYS[difficulty];
    const scaledMin = Math.round(bounds.minMs * cfg.aiDelayScale);
    const scaledMax = Math.max(scaledMin + 400, Math.round(bounds.maxMs * cfg.aiDelayScale));
    return crypto.randomInt(scaledMin, scaledMax + 1);
  }

  getObserveWaitChance(preset: AuctionPacingPreset, difficulty: AiDifficulty): number {
    const cfg = this.getConfig(preset);
    return cfg.aiThinkingByDifficulty[difficulty]?.observeWaitChance ?? 0.3;
  }

  recordStageEvent(params: {
    auctionId: string;
    lotId: string;
    stage: AuctionLotTimelineStage;
    auctioneerCall: string;
  }) {
    this.stageEvents.unshift({
      id: crypto.randomUUID(),
      ...params,
      enteredAt: new Date().toISOString(),
    });
    if (this.stageEvents.length > 600) this.stageEvents.length = 600;
  }

  recordDecisionTiming(params: {
    auctionId: string;
    lotId: string;
    franchiseId: string;
    difficulty: AiDifficulty;
    pacingPreset: AuctionPacingPreset;
    timelineStage: AuctionLotTimelineStage;
    decisionAction: string;
    thinkingDelayMs: number;
    responseElapsedMs?: number | null;
  }) {
    this.decisionTimings.unshift({
      id: crypto.randomUUID(),
      auctionId: params.auctionId,
      lotId: params.lotId,
      franchiseId: params.franchiseId,
      difficulty: params.difficulty,
      pacingPreset: params.pacingPreset,
      timelineStage: params.timelineStage,
      decisionAction: params.decisionAction,
      thinkingDelayMs: params.thinkingDelayMs,
      responseElapsedMs: params.responseElapsedMs ?? null,
      createdAt: new Date().toISOString(),
    });
    if (this.decisionTimings.length > 1200) this.decisionTimings.length = 1200;
  }

  recordLotTiming(entry: Omit<AuctionLotTimingRecord, 'id' | 'createdAt'>) {
    this.lotTimings.unshift({
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
    if (this.lotTimings.length > 500) this.lotTimings.length = 500;
  }

  recordCompletedAuctionDuration(auctionId: string, durationMs: number) {
    this.auctionDurationsMinutes.set(auctionId, Math.round((durationMs / 60000) * 100) / 100);
  }

  getAnalytics(): AuctionPacingAnalytics {
    const lots = this.lotTimings;
    const totalLotsTracked = lots.length;

    const avgLotDurationSeconds =
      totalLotsTracked > 0
        ? Math.round((lots.reduce((a, l) => a + l.actualDurationMs, 0) / totalLotsTracked / 1000) * 10) / 10
        : 0;

    const responseSamples = this.decisionTimings.filter((d) => d.responseElapsedMs !== null);
    const avgBidResponseSeconds =
      responseSamples.length > 0
        ? Math.round(
            (responseSamples.reduce((a, d) => a + (d.responseElapsedMs ?? 0), 0) / responseSamples.length / 1000) *
              10,
          ) / 10
        : 0;

    const avgAiDecisionSeconds =
      this.decisionTimings.length > 0
        ? Math.round(
            (this.decisionTimings.reduce((a, d) => a + d.thinkingDelayMs, 0) /
              this.decisionTimings.length /
              1000) *
              10,
          ) / 10
        : 0;

    const avgBidsPerPlayer =
      totalLotsTracked > 0
        ? Math.round((lots.reduce((a, l) => a + l.bidCount, 0) / totalLotsTracked) * 10) / 10
        : 0;

    const totalAiDecisions = this.decisionTimings.length;
    const aiWithdrawals = this.decisionTimings.filter((d) => d.decisionAction === 'WITHDRAW').length;
    const aiWithdrawalRatePct =
      totalAiDecisions > 0 ? Math.round((aiWithdrawals / totalAiDecisions) * 1000) / 10 : 0;

    const unsoldLots = lots.filter((l) => l.outcome === 'unsold').length;
    const unsoldRatePct =
      totalLotsTracked > 0 ? Math.round((unsoldLots / totalLotsTracked) * 1000) / 10 : 0;

    const soldLots = lots.filter((l) => l.outcome === 'sold' && l.basePrice > 0);
    const avgPriceVsBaseMultiplier =
      soldLots.length > 0
        ? Math.round(
            (soldLots.reduce((a, l) => a + l.finalPrice / Math.max(1, l.basePrice), 0) / soldLots.length) *
              100,
          ) / 100
        : 0;

    const completedDurations = Array.from(this.auctionDurationsMinutes.values());
    const avgAuctionCompletionMinutes =
      completedDurations.length > 0
        ? Math.round(
            (completedDurations.reduce((a, m) => a + m, 0) / completedDurations.length) * 10,
          ) / 10
        : 0;

    const presetComparison = (['Extended', 'Standard', 'Quick', 'Custom'] as AuctionPacingPreset[]).map(
      (preset) => {
        const subset = lots.filter((l) => l.pacingPreset === preset);
        const count = subset.length;
        const subsetSold = subset.filter((l) => l.outcome === 'sold' && l.basePrice > 0);
        return {
          preset,
          lotsCount: count,
          avgLotDurationSeconds:
            count > 0
              ? Math.round((subset.reduce((a, l) => a + l.actualDurationMs, 0) / count / 1000) * 10) / 10
              : 0,
          avgBidsPerPlayer:
            count > 0 ? Math.round((subset.reduce((a, l) => a + l.bidCount, 0) / count) * 10) / 10 : 0,
          unsoldRatePct:
            count > 0
              ? Math.round((subset.filter((l) => l.outcome === 'unsold').length / count) * 1000) / 10
              : 0,
          avgPriceVsBaseMultiplier:
            subsetSold.length > 0
              ? Math.round(
                  (subsetSold.reduce((a, l) => a + l.finalPrice / Math.max(1, l.basePrice), 0) /
                    subsetSold.length) *
                    100,
                ) / 100
              : 0,
        };
      },
    );

    return {
      totalLotsTracked,
      avgLotDurationSeconds,
      avgBidResponseSeconds,
      avgAiDecisionSeconds,
      avgBidsPerPlayer,
      aiWithdrawalRatePct,
      unsoldRatePct,
      avgPriceVsBaseMultiplier,
      avgAuctionCompletionMinutes,
      presetComparison,
      recentLotTimings: lots.slice(0, 30),
    };
  }
}

export const pacingStore = new PacingStore();
