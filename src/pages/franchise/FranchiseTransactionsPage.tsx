import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { GameLayout } from '../../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../../components/franchise/FranchiseHqShell.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  FranchiseFinancialTransaction,
  FranchiseHqOverviewData,
  FranchisePlayerAssignment,
  FranchisePlayerReleaseRecord,
  LeagueSquadRuleConfig,
} from '../../types/domain.ts';

export function FranchiseTransactionsPage() {
  const [transactions, setTransactions] = useState<FranchiseFinancialTransaction[]>([]);
  const [releasedHistory, setReleasedHistory] = useState<FranchisePlayerReleaseRecord[]>([]);
  const [activeAssignments, setActiveAssignments] = useState<FranchisePlayerAssignment[]>([]);
  const [rules, setRules] = useState<LeagueSquadRuleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<FranchisePlayerAssignment | null>(null);
  const [reason, setReason] = useState('Salary cap rebalancing');
  const [releasing, setReleasing] = useState(false);
  const [activeTab, setActiveTab] = useState<'ledger' | 'releases' | 'archive'>('ledger');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        transactions: FranchiseFinancialTransaction[];
        releasedHistory: FranchisePlayerReleaseRecord[];
        activeAssignments: FranchisePlayerAssignment[];
        leagueRules: LeagueSquadRuleConfig;
      }>('/api/franchise/transactions');
      setTransactions(res.transactions);
      setReleasedHistory(res.releasedHistory);
      setActiveAssignments(res.activeAssignments);
      setRules(res.leagueRules);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load transactions ledger.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRelease = async () => {
    if (!releaseTarget) return;
    setReleasing(true);
    try {
      const res = await apiRequest<{
        release: FranchisePlayerReleaseRecord;
        overview: FranchiseHqOverviewData;
      }>('/api/franchise/release', {
        method: 'POST',
        body: { assignmentId: releaseTarget.id, reason },
      });
      setTransactions(res.overview.transactions);
      setReleasedHistory(res.overview.releasedHistory);
      setActiveAssignments(res.overview.activeAssignments);
      setReleaseTarget(null);
      setNotice({
        type: 'success',
        message: `Released ${res.release.playerName} and credited ${formatAuctionMoney(
          res.release.refundAmount,
          res.release.currency,
        )} to remaining purse.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to release player.',
      });
    } finally {
      setReleasing(false);
    }
  };

  return (
    <GameLayout
      title="Financial Ledger & Releases"
      subtitle="Audit every auction debit, release refund, purse adjustment, and manage active player releases."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader leagueLabel={rules?.leagueName} />
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !rules ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading financial ledger..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5 overflow-hidden">
            <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
              <button
                type="button"
                onClick={() => setActiveTab('ledger')}
                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'ledger' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Purse Ledger ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('releases')}
                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'releases' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Release Manager ({activeAssignments.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('archive')}
                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'archive' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Released Log ({releasedHistory.length})
              </button>
            </div>

            {activeTab === 'ledger' && (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                  <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                    Double-Entry Ledger
                  </p>
                  <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    All Purse Transactions ({transactions.length})
                  </h3>
                </div>
                {transactions.length === 0 ? (
                  <p className="text-xs text-[#475569]">No transactions recorded yet.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                    <table className="w-full min-w-[580px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Category</th>
                          <th className="py-2 pr-3">Details</th>
                          <th className="py-2 text-right">Amount</th>
                          <th className="py-2 pl-3 text-right">Balance After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3]">
                        {transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-2 pr-3 font-mono text-[#475569] whitespace-nowrap">
                              {new Date(tx.createdAt).toLocaleString()}
                            </td>
                            <td className="py-2 pr-3 font-semibold text-[#0B1B33] capitalize">
                              {tx.type.replace('_', ' ')}
                            </td>
                            <td className="py-2 pr-3 text-[#1A2333]">{tx.notes}</td>
                            <td
                              className={`py-2 text-right font-mono font-bold tabular-nums ${
                                tx.direction === 'credit' ? 'text-[#16A34A]' : 'text-[#B91C1C]'
                              }`}
                            >
                              {tx.direction === 'credit' ? '+' : '-'}
                              {formatAuctionMoney(tx.amount, tx.currency)}
                            </td>
                            <td className="py-2 pl-3 text-right font-mono text-[#0B1B33] tabular-nums">
                              {formatAuctionMoney(tx.balanceAfter, tx.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </EditorialCard>
            )}

            {activeTab === 'releases' && (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2.5">
                  <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                    Roster Purse Recovery
                  </p>
                  <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    Active Contracts Eligible for Release ({activeAssignments.length})
                  </h3>
                  <p className="text-xs text-[#475569]">
                    {rules.allowPlayerRelease
                      ? `League policy returns ${rules.releaseRefundPct}% of acquisition price to your purse and preserves auction history.`
                      : 'Player releases are currently locked by league administration.'}
                  </p>
                </div>

                {activeAssignments.length === 0 ? (
                  <p className="text-xs text-[#475569]">No active contracts to manage.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5 pr-1 content-start">
                    {activeAssignments.map((a) => (
                      <div
                        key={a.id}
                        className="p-2.5 sm:p-3 rounded-md border border-[#E2DDD3] bg-[#F8F6F0]/60 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-display-sans font-bold text-[#0B1B33] truncate">
                            {a.player.fullName}
                          </p>
                          <p className="text-[11px] text-[#475569] tabular-nums truncate">
                            {a.player.primaryRole} · {formatAuctionMoney(a.purchasePrice, a.currency)}
                          </p>
                        </div>
                        {rules.allowPlayerRelease && (
                          <button
                            type="button"
                            onClick={() => setReleaseTarget(a)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#EF4444] text-[#B91C1C] hover:bg-[#EF4444] hover:text-white font-display-sans font-semibold text-[11px] px-2.5 py-1.5 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Release</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </EditorialCard>
            )}

            {activeTab === 'archive' && (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                  <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                    Released Archive
                  </p>
                  <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Released Players Log</h3>
                </div>
                {releasedHistory.length === 0 ? (
                  <p className="text-xs text-[#475569]">No players have been released from this franchise yet.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs pr-1">
                    {releasedHistory.map((rel) => (
                      <div key={rel.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-display-sans font-bold text-[#0B1B33]">
                            {rel.playerName} · {rel.role}
                          </p>
                          <p className="text-[#475569]">
                            Reason: {rel.reason} · {new Date(rel.releasedAt).toLocaleString()}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[#16A34A] tabular-nums">
                          +{formatAuctionMoney(rel.refundAmount, rel.currency)} refunded
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </EditorialCard>
            )}
          </div>
        )}

        {releaseTarget && rules && (
          <div className="fixed inset-0 z-50 bg-[#0B1B33]/75 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true">
            <div className="bg-white border border-[#0B1B33] rounded-xl overflow-hidden w-full max-w-md shadow-2xl">
              <div className="bg-[#0B1B33] text-white px-4 sm:px-5 py-3 flex items-center justify-between">
                <h3 className="font-editorial text-base sm:text-lg font-bold">Release Player</h3>
                <button type="button" onClick={() => setReleaseTarget(null)} aria-label="Close modal" className="text-slate-300 hover:text-white p-1 rounded cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 sm:p-5 space-y-3.5 text-xs">
                <p className="text-[#1A2333]">
                  Release <strong>{releaseTarget.player.fullName}</strong> for{' '}
                  <strong>
                    {formatAuctionMoney(
                      Math.round((releaseTarget.purchasePrice * rules.releaseRefundPct) / 100),
                      releaseTarget.currency,
                    )}
                  </strong>{' '}
                  refund?
                </p>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-[#0B1B33]"
                />
                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2DDD3]">
                  <button type="button" onClick={() => setReleaseTarget(null)} className="px-4 py-2 min-h-[38px] rounded-md border border-[#CBD5E1] text-[#475569] cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={releasing}
                    onClick={() => void handleRelease()}
                    className="px-4 py-2 min-h-[38px] rounded-md bg-[#B91C1C] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {releasing ? 'Releasing...' : 'Confirm Release'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
