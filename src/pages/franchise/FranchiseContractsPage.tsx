import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, FileText } from 'lucide-react';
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
  ContractRuleConfig,
  PlayerContractRecord,
  PurseSnapshot,
} from '../../types/domain.ts';

export function FranchiseContractsPage() {
  const [contracts, setContracts] = useState<PlayerContractRecord[]>([]);
  const [rule, setRule] = useState<ContractRuleConfig | null>(null);
  const [purse, setPurse] = useState<PurseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        contracts: PlayerContractRecord[];
        rule: ContractRuleConfig;
        purse: PurseSnapshot;
      }>('/api/franchise/contracts');
      setContracts(res.contracts);
      setRule(res.rule);
      setPurse(res.purse);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load player contracts.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContracts();
  }, [loadContracts]);

  const handleRenew = async (contractId: string, addSeasons: 1 | 2) => {
    setRenewingId(contractId);
    setNotice(null);
    try {
      const res = await apiRequest<{
        contract: PlayerContractRecord;
        remainingPurse: number;
        contracts: PlayerContractRecord[];
        rule: ContractRuleConfig;
      }>(`/api/franchise/contracts/${contractId}/renew`, {
        method: 'POST',
        body: { addSeasons },
      });
      setContracts(res.contracts);
      setRule(res.rule);
      setPurse((prev) => (prev ? { ...prev, remainingPurse: res.remainingPurse } : prev));
      setNotice({
        type: 'success',
        title: 'Contract Extended',
        message: `${res.contract.playerName} extended by +${addSeasons} season${addSeasons > 1 ? 's' : ''}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to renew contract.',
      });
    } finally {
      setRenewingId(null);
    }
  };

  return (
    <GameLayout
      title="Player Contracts & Salary Commitments"
      subtitle="Inspect multi-season player agreements, salary allocations, retention windows, and renew expiring deals."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader
          leagueLabel={rule?.leagueName}
          rightMeta={
            purse && (
              <div className="bg-[#081529]/90 border border-[#243B61] rounded-md px-3 sm:px-4 py-1.5 sm:py-2 text-right">
                <p className="text-[9px] uppercase text-slate-400">Available Purse</p>
                <p className="font-mono text-sm sm:text-base font-bold text-[#D4AF37] tabular-nums">
                  {formatAuctionMoney(purse.remainingPurse, purse.currency)}
                </p>
              </div>
            )
          }
        />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {rule && (
          <div className="shrink-0 rounded-lg bg-white border border-[#E2DDD3] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-display-sans font-semibold text-[#0B1B33]">
              League Governance ({rule.leagueName}): Default {rule.defaultContractSeasons} seasons · Max{' '}
              {rule.maxContractSeasons} seasons
            </span>
            <span className="font-mono text-[#475569] tabular-nums">
              Annual Salary: {rule.salaryPctOfPurchase}% of auction price · Renewal Markup +{rule.renewalMarkupPct}%
            </span>
          </div>
        )}

        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading contract registry..." />
          </div>
        ) : (
          <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
            <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                  Contract Ledger
                </p>
                <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                  Signed Agreements ({contracts.length})
                </h3>
              </div>
              <FileText className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
            </div>

            {contracts.length === 0 ? (
              <p className="text-xs text-[#475569] py-6">
                No player contracts exist yet. Sign players in any Auction Room to generate active contracts.
              </p>
            ) : (
              <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                      <th className="py-2 pr-3">Player</th>
                      <th className="py-2 pr-3">Auction Price</th>
                      <th className="py-2 pr-3">Annual Salary</th>
                      <th className="py-2 pr-3">Term</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Renewal Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DDD3]">
                    {contracts.map((c) => {
                      const canRenew =
                        rule?.allowMidSeasonRenewal &&
                        c.status !== 'Released' &&
                        c.status !== 'Expired' &&
                        c.seasonsRemaining < (rule?.maxContractSeasons ?? 5);
                      const isBusy = renewingId === c.id;
                      return (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-display-sans font-bold text-[#0B1B33]">{c.playerName}</p>
                            <p className="text-[11px] text-[#475569]">
                              {c.primaryRole} · OVR {c.overallRating}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[#0B1B33] tabular-nums">
                            {formatAuctionMoney(c.auctionPurchasePrice, c.currency)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono font-bold text-[#1E40AF] tabular-nums">
                            {formatAuctionMoney(c.annualSalary, c.currency)}/yr
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums">
                            {c.seasonsRemaining} / {c.totalSeasons} seasons left
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                c.status === 'Active' || c.status === 'Renewed'
                                  ? 'bg-[#16A34A]/15 text-[#166534]'
                                  : c.status === 'Expiring'
                                    ? 'bg-[#F59E0B]/20 text-[#92400E]'
                                    : 'bg-[#E2DDD3] text-[#475569]'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            {canRenew ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRenew(c.id, 1)}
                                  className="inline-flex items-center gap-1 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-[11px] px-2.5 py-1.5 rounded-md cursor-pointer disabled:opacity-40"
                                >
                                  <CalendarPlus className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                                  <span>+1 Yr ({formatAuctionMoney(c.renewalCost, c.currency)})</span>
                                </button>
                                {c.seasonsRemaining + 2 <= (rule?.maxContractSeasons ?? 5) && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleRenew(c.id, 2)}
                                    className="border border-[#0B1B33] hover:bg-[#0B1B33] hover:text-white text-[#0B1B33] font-display-sans font-semibold text-[11px] px-2.5 py-1.5 rounded-md cursor-pointer disabled:opacity-40"
                                  >
                                    +2 Yr
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#475569]">
                                {c.status === 'Released' ? 'Released' : 'Max Term'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </EditorialCard>
        )}
      </div>
    </GameLayout>
  );
}
