import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Gavel, TrendingUp, Trophy, Users } from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import { useRouter } from '../lib/router.tsx';
import type {
  AdvancedAnalyticsReport,
  FranchiseHeadquartersData,
  GameHubDashboardData,
  LeaderboardEntry,
} from '../types/domain.ts';

type AnalyticsTab = 'valuation' | 'trends' | 'consistency' | 'seasons' | 'records' | 'leaderboard';

export function AnalyticsHubPage() {
  const { navigate } = useRouter();
  const [report, setReport] = useState<AdvancedAnalyticsReport | null>(null);
  const [hq, setHq] = useState<FranchiseHeadquartersData | null>(null);
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [rankedSeasonLabel, setRankedSeasonLabel] = useState<string>('Ranked Season 1');
  const [tab, setTab] = useState<AnalyticsTab>('valuation');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [repRes, hqRes, hubRes, lbRes] = await Promise.all([
        apiRequest<{ report: AdvancedAnalyticsReport }>('/api/analytics/overview'),
        apiRequest<FranchiseHeadquartersData>('/api/game/franchise'),
        apiRequest<GameHubDashboardData>('/api/game/hub'),
        apiRequest<{
          entries: LeaderboardEntry[];
          season?: { seasonCode: string; seasonLabel: string };
        }>('/api/competitive/leaderboard').catch(() => ({
          entries: [],
          season: undefined,
        })),
      ]);
      setReport(repRes.report);
      setHq(hqRes);
      setHub(hubRes);
      setLeaderboard(lbRes.entries ?? []);
      if (lbRes.season?.seasonLabel) {
        setRankedSeasonLabel(lbRes.season.seasonLabel);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to compile advanced analytics.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const currency = report?.expenditureBreakdown.currency ?? 'USD';

  return (
    <GameLayout
      title="Analytics & Hall of Records"
      subtitle="Squad valuation efficiency, expenditure distribution, match performance trends, and franchise records."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !report || !hq || !hub ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Compiling franchise analytics..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
            {/* Top Telemetry Strip */}
            <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <EditorialCard dark className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#D4AF37]">Analytics Dept</p>
                <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">Lv.{report.analyticsLevel}</p>
              </EditorialCard>
              <EditorialCard className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#475569]">Squad / Avg OVR</p>
                <p className="font-mono text-base sm:text-lg font-bold text-[#0B1B33] tabular-nums">
                  {report.squadSummary.totalPlayers} · {report.squadSummary.avgOverall || '—'}
                </p>
              </EditorialCard>
              <EditorialCard className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#475569]">Avg Fitness</p>
                <p className="font-mono text-base sm:text-lg font-bold text-[#16A34A] tabular-nums">
                  {report.squadSummary.avgFitness}%
                </p>
              </EditorialCard>
              <EditorialCard className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#475569]">Injured / Expiring</p>
                <p className="font-mono text-base sm:text-lg font-bold text-[#B91C1C] tabular-nums">
                  {report.squadSummary.injuredCount} / {report.squadSummary.expiringContracts}
                </p>
              </EditorialCard>
              <EditorialCard className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#475569]">Auction Spend</p>
                <p className="font-mono text-sm sm:text-base font-bold text-[#1E40AF] tabular-nums truncate">
                  {formatAuctionMoney(report.expenditureBreakdown.totalAuctionSpend, currency)}
                </p>
              </EditorialCard>
              <EditorialCard className="p-2 sm:p-2.5">
                <p className="text-[9px] font-display-sans uppercase text-[#475569]">Annual Payroll</p>
                <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums truncate">
                  {formatAuctionMoney(report.expenditureBreakdown.totalAnnualSalaries, currency)}
                </p>
              </EditorialCard>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
              {(
                [
                  { id: 'valuation', label: 'Squad & Valuation', icon: Users },
                  { id: 'leaderboard', label: 'Ranked Leaderboards', icon: Trophy },
                  { id: 'trends', label: 'Match Trends', icon: TrendingUp },
                  { id: 'consistency', label: 'Player Consistency', icon: BarChart3 },
                  { id: 'seasons', label: 'Season Comparisons', icon: Trophy },
                  { id: 'records', label: 'Hall of Records', icon: Gavel },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                      tab === item.id
                        ? 'bg-[#0B1B33] text-white'
                        : 'bg-white border border-[#E2DDD3] text-[#475569] hover:text-[#0B1B33]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Views */}
            {tab === 'valuation' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
                <EditorialCard className="lg:col-span-6 p-3.5 sm:p-4 flex flex-col min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-3">
                    <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                      Role Allocation &amp; Spend Share
                    </h3>
                  </div>
                  {report.roleBalanceChart.length === 0 ? (
                    <p className="text-xs text-[#475569]">Sign players in an auction to visualize role distribution.</p>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto hud-scroll space-y-3 pr-1">
                      <svg
                        viewBox="0 0 420 130"
                        className="w-full h-32 bg-[#F8F6F0] border border-[#E2DDD3] p-2 shrink-0"
                        aria-label="Role spend share bar chart"
                      >
                        {report.roleBalanceChart.slice(0, 6).map((item, idx) => {
                          const barW = 48;
                          const gap = 18;
                          const x = 14 + idx * (barW + gap);
                          const h = Math.max(8, Math.round((item.spendSharePct / 100) * 82));
                          const y = 98 - h;
                          return (
                            <g key={item.role}>
                              <rect x={x} y={y} width={barW} height={h} fill="#1E40AF" />
                              <text
                                x={x + barW / 2}
                                y={y - 4}
                                textAnchor="middle"
                                fontSize="9"
                                fill="#0B1B33"
                                fontWeight="700"
                              >
                                {item.spendSharePct}%
                              </text>
                              <text
                                x={x + barW / 2}
                                y={114}
                                textAnchor="middle"
                                fontSize="8"
                                fill="#475569"
                              >
                                {item.role.split(' ')[0]}
                              </text>
                            </g>
                          );
                        })}
                      </svg>

                      <div className="divide-y divide-[#E2DDD3] text-xs">
                        {report.roleBalanceChart.map((r) => (
                          <div key={r.role} className="py-2 flex items-center justify-between gap-2">
                            <span className="font-display-sans font-semibold text-[#0B1B33]">
                              {r.role} ({r.count})
                            </span>
                            <span className="font-mono text-[#475569] tabular-nums">
                              Avg OVR {r.avgRating} · {r.spendSharePct}% spend
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </EditorialCard>

                <EditorialCard className="lg:col-span-6 p-3.5 sm:p-4 flex flex-col min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-3">
                    <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                      Top Acquisitions &amp; Value Index
                    </h3>
                  </div>
                  <div className="shrink-0 grid grid-cols-2 gap-2 mb-3 text-xs">
                    <div className="p-2.5 bg-[#F8F6F0] border border-[#E2DDD3]">
                      <span className="text-[10px] uppercase text-[#475569] block">Training Invested</span>
                      <strong className="font-mono text-[#0B1B33] tabular-nums">
                        {formatAuctionMoney(report.expenditureBreakdown.totalTrainingSpend, currency)}
                      </strong>
                    </div>
                    <div className="p-2.5 bg-[#F8F6F0] border border-[#E2DDD3]">
                      <span className="text-[10px] uppercase text-[#475569] block">Facility Upgrades</span>
                      <strong className="font-mono text-[#0B1B33] tabular-nums">
                        {formatAuctionMoney(report.expenditureBreakdown.totalFacilityInvested, currency)}
                      </strong>
                    </div>
                  </div>
                  {report.expenditureBreakdown.topPurchases.length === 0 ? (
                    <p className="text-xs text-[#475569]">No marquee acquisitions recorded yet.</p>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs pr-1">
                      {report.expenditureBreakdown.topPurchases.map((tp) => (
                        <div key={tp.playerId} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-[#0B1B33] truncate">{tp.playerName}</p>
                            <p className="text-[11px] text-[#475569]">
                              {tp.role} · OVR {tp.ovr} · Value Index {tp.valueIndex}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-[#16A34A] tabular-nums shrink-0">
                            {formatAuctionMoney(tp.price, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>
              </div>
            )}

            {tab === 'trends' && (
              <EditorialCard className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-3">
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    Completed Match Scoring Trends ({report.teamMatchTrends.length})
                  </h3>
                </div>
                {report.teamMatchTrends.length === 0 ? (
                  <p className="text-xs text-[#475569]">
                    Complete a match in Tournament or Career mode to unlock run-rate and scoring trend graphs.
                  </p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll space-y-3 pr-1">
                    <svg
                      viewBox="0 0 560 150"
                      className="w-full h-36 bg-[#F8F6F0] border border-[#E2DDD3] p-2 shrink-0"
                      aria-label="Runs scored vs conceded chart"
                    >
                      {report.teamMatchTrends.slice(-8).map((m, idx) => {
                        const maxRuns = Math.max(
                          220,
                          ...report.teamMatchTrends.map((x) => Math.max(x.runsScored, x.runsConceded)),
                        );
                        const x = 18 + idx * 66;
                        const hFor = Math.max(6, Math.round((m.runsScored / maxRuns) * 95));
                        const hAg = Math.max(6, Math.round((m.runsConceded / maxRuns) * 95));
                        return (
                          <g key={m.matchId}>
                            <rect x={x} y={115 - hFor} width={20} height={hFor} fill="#1E40AF" />
                            <rect x={x + 24} y={115 - hAg} width={20} height={hAg} fill="#D4AF37" />
                            <text x={x + 22} y={134} textAnchor="middle" fontSize="9" fill="#0B1B33">
                              {m.result} · {m.format}
                            </text>
                          </g>
                        );
                      })}
                    </svg>

                    <div className="divide-y divide-[#E2DDD3] text-xs">
                      {report.teamMatchTrends.map((m) => (
                        <div key={m.matchId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-display-sans font-bold text-[#0B1B33]">{m.label}</span>
                            <span className="ml-2 text-[#475569]">{m.format}</span>
                          </div>
                          <div className="font-mono tabular-nums flex items-center gap-3">
                            <span className={m.result === 'W' ? 'text-[#16A34A] font-bold' : 'text-[#B91C1C] font-bold'}>
                              {m.result}
                            </span>
                            <span>
                              {m.runsScored} vs {m.runsConceded} (RR {m.runRate.toFixed(2)})
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </EditorialCard>
            )}

            {tab === 'consistency' && (
              <EditorialCard className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    Player Consistency &amp; Efficiency Metrics
                  </h3>
                </div>
                {report.playerConsistencyMetrics.length === 0 ? (
                  <p className="text-xs text-[#475569]">No active squad players to evaluate.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                    <table className="w-full min-w-[560px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                          <th className="py-2 pr-3">Player</th>
                          <th className="py-2 pr-3 text-right">Matches</th>
                          <th className="py-2 pr-3 text-right">Runs (SR)</th>
                          <th className="py-2 pr-3 text-right">Wkts (Econ)</th>
                          <th className="py-2 pr-3 text-right">Consistency</th>
                          <th className="py-2 pr-3 text-right">Efficiency</th>
                          <th className="py-2 text-right">Fitness</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3]">
                        {report.playerConsistencyMetrics.map((pm) => (
                          <tr key={pm.playerId}>
                            <td className="py-2 pr-3">
                              <span className="font-display-sans font-bold text-[#0B1B33]">{pm.playerName}</span>
                              <span className="block text-[10px] text-[#475569]">{pm.role}</span>
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">{pm.matches}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {pm.runs} ({pm.strikeRate.toFixed(1)})
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {pm.wickets} ({pm.economy.toFixed(2)})
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-bold text-[#1E40AF] tabular-nums">
                              {pm.consistencyIndex}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-bold text-[#0B1B33] tabular-nums">
                              {pm.efficiencyIndex}
                            </td>
                            <td className="py-2 text-right font-mono font-bold text-[#16A34A] tabular-nums">
                              {pm.fitnessScore}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </EditorialCard>
            )}

            {tab === 'seasons' && (
              <EditorialCard className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    Multi-Season Career Comparisons
                  </h3>
                </div>
                {report.seasonComparisons.length === 0 ? (
                  <p className="text-xs text-[#475569]">
                    Complete a Career Mode season to compare win-loss ratios, NRR, and spend across seasons.
                  </p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                    <table className="w-full min-w-[520px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                          <th className="py-2 pr-3">Season</th>
                          <th className="py-2 pr-3">League</th>
                          <th className="py-2 pr-3 text-right">W - L</th>
                          <th className="py-2 pr-3 text-right">NRR</th>
                          <th className="py-2 pr-3">Finish</th>
                          <th className="py-2 text-right">Auction Spend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3]">
                        {report.seasonComparisons.map((sc) => (
                          <tr key={sc.seasonNumber}>
                            <td className="py-2 pr-3 font-mono font-bold text-[#0B1B33]">Season {sc.seasonNumber}</td>
                            <td className="py-2 pr-3">{sc.leagueCode}</td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {sc.wins} - {sc.losses}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {sc.netRunRate >= 0 ? `+${sc.netRunRate.toFixed(3)}` : sc.netRunRate.toFixed(3)}
                            </td>
                            <td className="py-2 pr-3 font-semibold text-[#1E40AF]">{sc.result}</td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {formatAuctionMoney(sc.spend, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </EditorialCard>
            )}

            {tab === 'records' && (
              <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
                <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <EditorialCard dark className="p-3.5">
                    <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                      Record Signing
                    </p>
                    <p className="mt-0.5 font-editorial text-lg font-bold text-white truncate">
                      {hq.financialSummary.highestSigningName || 'No Signings Yet'}
                    </p>
                    <p className="font-mono text-xs text-[#D4AF37] tabular-nums">
                      {hq.financialSummary.highestSigningPrice > 0
                        ? formatAuctionMoney(hq.financialSummary.highestSigningPrice, hq.financialSummary.currency)
                        : 'Complete an auction'}
                    </p>
                  </EditorialCard>
                  <EditorialCard className="p-3.5">
                    <p className="font-display-sans text-[10px] font-semibold uppercase tracking-wider text-[#1E40AF]">
                      Total Signings
                    </p>
                    <p className="mt-0.5 font-display-sans font-bold text-2xl text-[#0B1B33] tabular-nums">
                      {hq.squadRoster.length}
                    </p>
                  </EditorialCard>
                  <EditorialCard className="p-3.5">
                    <p className="font-display-sans text-[10px] font-semibold uppercase tracking-wider text-[#1E40AF]">
                      Completed Auctions
                    </p>
                    <p className="mt-0.5 font-display-sans font-bold text-2xl text-[#0B1B33] tabular-nums">
                      {hub.careerSummary.auctionsCompleted}
                    </p>
                  </EditorialCard>
                </div>

                <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden p-4">
                  <div className="shrink-0 pb-2 border-b border-[#E2DDD3] flex items-center justify-between">
                    <h2 className="font-editorial text-base font-bold text-[#0B1B33]">Top Signings Ledger</h2>
                    <button
                      type="button"
                      onClick={() => navigate('/play')}
                      className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>New Auction</span>
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3]">
                    {hq.squadRoster.length === 0 ? (
                      <p className="py-4 text-xs text-[#475569]">No signings archived yet.</p>
                    ) : (
                      [...hq.squadRoster]
                        .sort((a, b) => b.purchasePrice - a.purchasePrice)
                        .map((s, i) => (
                          <div key={`${s.auctionId}-${s.player.id}-${i}`} className="py-2 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-display-sans font-bold text-[#0B1B33] truncate">
                                #{i + 1} · {s.player.fullName}
                              </p>
                              <p className="text-[11px] text-[#475569]">
                                {s.player.primaryRole} · OVR {s.player.ratings.overallRating} · {s.auctionTitle}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#16A34A] tabular-nums shrink-0">
                              {formatAuctionMoney(s.purchasePrice, s.currency)}
                            </span>
                          </div>
                        ))
                    )}
                  </div>
                </EditorialCard>
              </div>
            )}

            {tab === 'leaderboard' && (
              <EditorialCard className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                      Competitive Ranked Leaderboards · {rankedSeasonLabel}
                    </h3>
                    <p className="text-[11px] text-[#475569]">
                      Server-authoritative MMR standings from Ranked Online Auctions, Official Leagues &amp; Online Matches
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1E40AF] tabular-nums">
                    {leaderboard.length} Ranked Owners
                  </span>
                </div>
                {leaderboard.length === 0 ? (
                  <p className="text-xs text-[#475569]">
                    Complete a Ranked Online Match or Auction to enter the competitive standings.
                  </p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                    <table className="w-full min-w-[600px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                          <th className="py-2 pr-3">Rank</th>
                          <th className="py-2 pr-3">Owner / Franchise</th>
                          <th className="py-2 pr-3">Tier &amp; Div</th>
                          <th className="py-2 pr-3 text-right">MMR</th>
                          <th className="py-2 pr-3 text-right">W - L</th>
                          <th className="py-2 pr-3 text-right">Win %</th>
                          <th className="py-2 text-right">Titles</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3]">
                        {leaderboard.map((entry) => (
                          <tr key={entry.userId} className="hover:bg-[#F8F6F0]">
                            <td className="py-2 pr-3 font-mono font-bold text-[#0B1B33] tabular-nums">
                              #{entry.rank}
                            </td>
                            <td className="py-2 pr-3">
                              <div className="flex items-center gap-2">
                                <span className="font-display-sans font-bold text-[#0B1B33]">
                                  {entry.displayName}
                                </span>
                                <span className="font-mono text-[10px] text-[#475569]">
                                  Lv.{entry.ownerLevel}
                                </span>
                                <span
                                  className={`text-[10px] font-display-sans font-bold uppercase ${
                                    entry.isOnline ? 'text-[#16A34A]' : 'text-[#64748B]'
                                  }`}
                                >
                                  {entry.isOnline ? 'Online' : 'Offline'}
                                </span>
                              </div>
                              <span className="text-[11px] text-[#475569]">
                                {entry.franchiseName} ({entry.franchiseCity})
                              </span>
                            </td>
                            <td className="py-2 pr-3 font-display-sans font-bold text-[#1E40AF]">
                              {entry.rankTier} {entry.division}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-bold text-[#0B1B33] tabular-nums">
                              {entry.rankedRating}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {entry.rankedWins} - {entry.rankedLosses}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {entry.winRatePct}%
                            </td>
                            <td className="py-2 text-right font-mono font-bold text-[#B45309] tabular-nums">
                              {entry.rankedChampionships}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </EditorialCard>
            )}
          </div>
        )}
      </div>
    </GameLayout>
  );
}
