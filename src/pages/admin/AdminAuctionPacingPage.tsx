import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Save, Sliders } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatClockDuration } from '../../lib/auctionRules.ts';
import type {
  AiDifficulty,
  AuctionPacingAnalytics,
  AuctionPacingConfig,
  AuctionPacingPreset,
} from '../../types/domain.ts';

export function AdminAuctionPacingPage() {
  const { admin } = useAuth();
  const [configs, setConfigs] = useState<AuctionPacingConfig[]>([]);
  const [analytics, setAnalytics] = useState<AuctionPacingAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingPreset, setSavingPreset] = useState<AuctionPacingPreset | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [activeTab, setActiveTab] = useState<'controls' | 'analytics'>('controls');

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('auctions.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        configs: AuctionPacingConfig[];
        analytics: AuctionPacingAnalytics;
      }>('/api/admin/auction-pacing');
      setConfigs(res.configs);
      setAnalytics(res.analytics);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load auction pacing configuration.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateLocalConfig = (preset: AuctionPacingPreset, patch: Partial<AuctionPacingConfig>) => {
    setConfigs((prev) => prev.map((c) => (c.preset === preset ? { ...c, ...patch } : c)));
  };

  const updateAiBound = (
    preset: AuctionPacingPreset,
    diff: AiDifficulty,
    field: 'minMs' | 'maxMs' | 'observeWaitChance',
    value: number,
  ) => {
    setConfigs((prev) =>
      prev.map((c) => {
        if (c.preset !== preset) return c;
        return {
          ...c,
          aiThinkingByDifficulty: {
            ...c.aiThinkingByDifficulty,
            [diff]: {
              ...c.aiThinkingByDifficulty[diff],
              [field]: value,
            },
          },
        };
      }),
    );
  };

  const handleSavePreset = async (cfg: AuctionPacingConfig) => {
    setSavingPreset(cfg.preset);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: AuctionPacingConfig }>(
        `/api/admin/auction-pacing/${cfg.preset}`,
        {
          method: 'PATCH',
          body: {
            targetLotSeconds: cfg.targetLotSeconds,
            stageDurations: cfg.stageDurations,
            bidResponseSeconds: cfg.bidResponseSeconds,
            finalCallResponseSeconds: cfg.finalCallResponseSeconds,
            antiSnipingSeconds: cfg.antiSnipingSeconds,
            allowEarlyConclusion: cfg.allowEarlyConclusion,
            aiDelayScale: cfg.aiDelayScale,
            aiThinkingByDifficulty: cfg.aiThinkingByDifficulty,
          },
        },
      );
      setConfigs((prev) => prev.map((c) => (c.preset === res.config.preset ? res.config : c)));
      setNotice({
        type: 'success',
        message: `${cfg.preset} pacing profile saved and recorded in administrative audit logs.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save pacing profile.',
      });
    } finally {
      setSavingPreset(null);
    }
  };

  return (
    <AdminLayout
      sectionTitle="Auction Pacing & Deliberation Controls"
      breadcrumb="Game Configuration / Auction Pacing"
    >
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="inline-flex border border-[#1F3352] bg-[#0B1B33] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('controls')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display-sans font-semibold cursor-pointer ${
              activeTab === 'controls' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pacing Presets &amp; AI Delays</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-display-sans font-semibold cursor-pointer ${
              activeTab === 'analytics' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pacing Analytics</span>
          </button>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading pacing rules & telemetry..." />
        ) : activeTab === 'controls' ? (
          <div className="space-y-6">
            {configs.map((cfg) => (
              <EditorialCard dark key={cfg.preset} className="p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1F3352] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                      <h3 className="font-editorial text-xl font-bold text-white">
                        {cfg.preset} · {cfg.name}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{cfg.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!canManage || savingPreset === cfg.preset}
                    onClick={() => void handleSavePreset(cfg)}
                    className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{savingPreset === cfg.preset ? 'Saving...' : `Apply ${cfg.preset}`}</span>
                  </button>
                </div>

                {/* Timers Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">
                      Target Lot ({formatClockDuration(cfg.targetLotSeconds)})
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={1800}
                      disabled={!canManage}
                      value={cfg.targetLotSeconds}
                      onChange={(e) =>
                        updateLocalConfig(cfg.preset, { targetLotSeconds: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Bid Response (s)</label>
                    <input
                      type="number"
                      min={6}
                      max={120}
                      disabled={!canManage}
                      value={cfg.bidResponseSeconds}
                      onChange={(e) =>
                        updateLocalConfig(cfg.preset, { bidResponseSeconds: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Final Call (s)</label>
                    <input
                      type="number"
                      min={3}
                      max={45}
                      disabled={!canManage}
                      value={cfg.finalCallResponseSeconds}
                      onChange={(e) =>
                        updateLocalConfig(cfg.preset, {
                          finalCallResponseSeconds: Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Anti-Snipe (s)</label>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      disabled={!canManage}
                      value={cfg.antiSnipingSeconds}
                      onChange={(e) =>
                        updateLocalConfig(cfg.preset, { antiSnipingSeconds: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">AI Delay Scale</label>
                    <input
                      type="number"
                      step={0.05}
                      min={0.2}
                      max={2.0}
                      disabled={!canManage}
                      value={cfg.aiDelayScale}
                      onChange={(e) =>
                        updateLocalConfig(cfg.preset, { aiDelayScale: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManage}
                        checked={cfg.allowEarlyConclusion}
                        onChange={(e) =>
                          updateLocalConfig(cfg.preset, { allowEarlyConclusion: e.target.checked })
                        }
                        className="accent-[#D4AF37]"
                      />
                      <span>Early Settle</span>
                    </label>
                  </div>
                </div>

                {/* 5-Stage Durations */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-[#0B1B33] border border-[#1F3352] p-3 text-xs">
                  {(
                    [
                      ['introductionSeconds', '1. Intro (s)'],
                      ['ownerEvaluationSeconds', '2. Eval (s)'],
                      ['openingBiddingSeconds', '3. Opening (s)'],
                      ['competitiveBiddingSeconds', '4. Competitive (s)'],
                      ['finalCallStageSeconds', '5. Final Call (s)'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[11px] text-slate-400 mb-1">{label}</label>
                      <input
                        type="number"
                        min={2}
                        disabled={!canManage}
                        value={cfg.stageDurations[field]}
                        onChange={(e) =>
                          updateLocalConfig(cfg.preset, {
                            stageDurations: {
                              ...cfg.stageDurations,
                              [field]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-[#122645] border border-[#293852] text-white font-mono"
                      />
                    </div>
                  ))}
                </div>

                {/* AI Thinking Bounds */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {(['Easy', 'Normal', 'Hard', 'Expert'] as AiDifficulty[]).map((diff) => {
                    const b = cfg.aiThinkingByDifficulty[diff];
                    return (
                      <div key={diff} className="p-3 bg-[#0B1B33] border border-[#1F3352] space-y-2">
                        <p className="font-display-sans font-bold text-[#D4AF37]">{diff} AI Think</p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-[10px] text-slate-400">Min (ms)</span>
                            <input
                              type="number"
                              step={500}
                              disabled={!canManage}
                              value={b.minMs}
                              onChange={(e) =>
                                updateAiBound(cfg.preset, diff, 'minMs', Number(e.target.value))
                              }
                              className="w-full px-2 py-1 bg-[#122645] border border-[#293852] text-white font-mono"
                            />
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400">Max (ms)</span>
                            <input
                              type="number"
                              step={500}
                              disabled={!canManage}
                              value={b.maxMs}
                              onChange={(e) =>
                                updateAiBound(cfg.preset, diff, 'maxMs', Number(e.target.value))
                              }
                              className="w-full px-2 py-1 bg-[#122645] border border-[#293852] text-white font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400">
                            Observe WAIT Chance ({Math.round(b.observeWaitChance * 100)}%)
                          </span>
                          <input
                            type="number"
                            step={0.05}
                            min={0}
                            max={0.85}
                            disabled={!canManage}
                            value={b.observeWaitChance}
                            onChange={(e) =>
                              updateAiBound(
                                cfg.preset,
                                diff,
                                'observeWaitChance',
                                Number(e.target.value),
                              )
                            }
                            className="w-full px-2 py-1 bg-[#122645] border border-[#293852] text-white font-mono"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </EditorialCard>
            ))}
          </div>
        ) : analytics ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Lots Tracked', val: analytics.totalLotsTracked },
                { label: 'Avg Lot Duration', val: `${analytics.avgLotDurationSeconds}s` },
                { label: 'Avg AI Think Delay', val: `${analytics.avgAiDecisionSeconds}s` },
                { label: 'Avg Bid Response', val: `${analytics.avgBidResponseSeconds}s` },
                { label: 'Avg Bids / Player', val: analytics.avgBidsPerPlayer },
                { label: 'AI Withdrawal Rate', val: `${analytics.aiWithdrawalRatePct}%` },
                { label: 'Unsold Lot Rate', val: `${analytics.unsoldRatePct}%` },
                { label: 'Avg Price / Base', val: `${analytics.avgPriceVsBaseMultiplier}x` },
              ].map((kpi) => (
                <EditorialCard dark key={kpi.label} className="p-5">
                  <p className="text-[11px] uppercase text-slate-400">{kpi.label}</p>
                  <p className="mt-1.5 font-mono text-2xl font-bold text-[#D4AF37] tabular-nums">
                    {kpi.val}
                  </p>
                </EditorialCard>
              ))}
            </div>

            <EditorialCard dark className="overflow-x-auto">
              <div className="p-5 border-b border-[#1F3352]">
                <h3 className="font-editorial text-lg font-bold text-white">
                  Preset Pacing Comparison
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                    <th className="p-4">Preset</th>
                    <th className="p-4">Lots</th>
                    <th className="p-4">Avg Duration</th>
                    <th className="p-4">Avg Bids</th>
                    <th className="p-4">Unsold %</th>
                    <th className="p-4">Price Multiplier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F3352] tabular-nums">
                  {analytics.presetComparison.map((row) => (
                    <tr key={row.preset}>
                      <td className="p-4 font-bold text-white">{row.preset}</td>
                      <td className="p-4 font-mono text-slate-300">{row.lotsCount}</td>
                      <td className="p-4 font-mono text-slate-300">{row.avgLotDurationSeconds}s</td>
                      <td className="p-4 font-mono text-slate-300">{row.avgBidsPerPlayer}</td>
                      <td className="p-4 font-mono text-slate-300">{row.unsoldRatePct}%</td>
                      <td className="p-4 font-mono text-[#D4AF37]">{row.avgPriceVsBaseMultiplier}x</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </EditorialCard>

            {analytics.recentLotTimings.length > 0 && (
              <EditorialCard dark className="overflow-x-auto">
                <div className="p-5 border-b border-[#1F3352]">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Recent Settled Lot Telemetry
                  </h3>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                      <th className="p-4">Player</th>
                      <th className="p-4">Preset</th>
                      <th className="p-4">Duration</th>
                      <th className="p-4">Bids</th>
                      <th className="p-4">AI Withdraws</th>
                      <th className="p-4">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F3352] tabular-nums">
                    {analytics.recentLotTimings.slice(0, 15).map((lot) => (
                      <tr key={lot.id}>
                        <td className="p-4 font-semibold text-white">{lot.playerName}</td>
                        <td className="p-4 text-slate-300">{lot.pacingPreset}</td>
                        <td className="p-4 font-mono text-slate-300">
                          {(lot.actualDurationMs / 1000).toFixed(1)}s
                        </td>
                        <td className="p-4 font-mono text-slate-300">{lot.bidCount}</td>
                        <td className="p-4 font-mono text-slate-300">{lot.aiWithdrawalsCount}</td>
                        <td
                          className={`p-4 font-mono uppercase font-bold ${
                            lot.outcome === 'sold' ? 'text-[#16A34A]' : 'text-[#F59E0B]'
                          }`}
                        >
                          {lot.outcome}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </EditorialCard>
            )}
          </div>
        ) : null}
      </div>
    </AdminLayout>
  );
}
