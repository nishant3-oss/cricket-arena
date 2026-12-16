import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Gavel,
  Swords,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
} from '../../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type { AdminGameAnalytics } from '../../types/domain.ts';

export function AdminAnalyticsPage() {
  const [data, setData] = useState<AdminGameAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<AdminGameAnalytics>('/api/admin/analytics')
      .then(setData)
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : 'Unable to load platform analytics.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout sectionTitle="Live Game & AI Analytics" breadcrumb="Overview / Analytics">
      {loading ? (
        <LoadingStateBlock dark label="Aggregating auction & AI metrics..." />
      ) : error || !data ? (
        <NotificationBanner dark notice={{ type: 'error', message: error || 'Failed to load analytics.' }} />
      ) : (
        <div className="space-y-6">
          {/* Primary Telemetry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                label: 'Auction Completion Rate',
                value: `${data.auctionStats.completionRatePct}%`,
                sub: `${data.auctionStats.completedRooms} / ${data.auctionStats.totalRooms} rooms finished`,
                icon: Gavel,
              },
              {
                label: 'Total Bids (AI vs Human)',
                value: data.auctionStats.totalBidsPlaced,
                sub: `${data.auctionStats.aiBidsPlaced} AI · ${data.auctionStats.humanBidsPlaced} Human`,
                icon: Activity,
              },
              {
                label: 'Average Winning Hammer',
                value: formatAuctionMoney(data.auctionStats.averageWinningBid),
                sub: `${data.auctionStats.totalLotsSold} sold · ${data.auctionStats.totalLotsUnsold} unsold`,
                icon: BarChart3,
              },
              {
                label: 'Challenge Participation',
                value: data.challengeMetrics.totalAttempts,
                sub: `${data.challengeMetrics.completedAttempts} passed · ${data.challengeMetrics.rewardsClaimed} claimed`,
                icon: Swords,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <EditorialCard key={kpi.label} dark className="p-5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-display-sans uppercase tracking-wider">{kpi.label}</span>
                    <Icon className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display-sans font-bold text-3xl text-white tabular-nums">
                    {kpi.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
                </EditorialCard>
              );
            })}
          </div>

          {/* Mode Usage & Contested Players */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <EditorialCard dark className="lg:col-span-5 p-6">
              <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-4">
                Game Mode Utilization
              </h2>
              <div className="space-y-3 text-xs">
                {data.modeBreakdown.map((m) => (
                  <div key={m.mode} className="bg-[#0B1B33] border border-[#1F3352] p-3.5 flex items-center justify-between">
                    <div>
                      <p className="font-display-sans font-bold uppercase text-white">{m.mode} Mode</p>
                      <p className="text-slate-400">{m.completedCount} completed sessions</p>
                    </div>
                    <span className="font-mono-data text-lg font-bold text-[#D4AF37] tabular-nums">
                      {m.roomsCount}
                    </span>
                  </div>
                ))}
              </div>
            </EditorialCard>

            <EditorialCard dark className="lg:col-span-7 p-6">
              <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-4">
                Most Contested Players
              </h2>
              {data.mostContestedPlayers.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No contested lots recorded yet. Run Solo or Multiplayer auctions to populate bidding intensity.
                </p>
              ) : (
                <div className="divide-y divide-[#1F3352] text-xs">
                  {data.mostContestedPlayers.map((p) => (
                    <div key={p.playerId} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-white">{p.playerName}</p>
                        <p className="text-slate-400">{p.role}</p>
                      </div>
                      <div className="text-right font-mono-data tabular-nums">
                        <p className="text-[#D4AF37] font-bold">{p.bidCount} bids</p>
                        <p className="text-slate-300">Peak {formatAuctionMoney(p.highestPrice)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </EditorialCard>
          </div>

          {/* AI Persona Performance Summary */}
          <EditorialCard dark className="p-6">
            <div className="flex items-center gap-2 border-b border-[#1F3352] pb-3 mb-4">
              <Bot className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <h2 className="font-editorial text-xl font-bold text-white">
                AI Franchise Persona Efficiency
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {data.aiMetrics.map((m) => (
                <div key={m.personaId} className="bg-[#0B1B33] border border-[#1F3352] p-4 text-xs space-y-2">
                  <p className="font-display-sans font-bold text-white truncate">{m.personaName}</p>
                  <p className="text-[11px] text-[#D4AF37]">{m.archetype}</p>
                  <div className="pt-2 border-t border-[#1F3352] space-y-1 font-mono-data text-slate-300 tabular-nums">
                    <p>Bids: {m.totalBidsPlaced}</p>
                    <p>Wins: {m.lotsWon}</p>
                    <p>Purse Used: {m.avgPurseUtilizationPct}%</p>
                    <p>Balance: {m.avgRoleBalanceScore}/100</p>
                  </div>
                </div>
              ))}
            </div>
          </EditorialCard>
        </div>
      )}
    </AdminLayout>
  );
}
