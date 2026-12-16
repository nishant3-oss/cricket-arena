import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Coins,
  Search,
  Shield,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useRouter } from '../../lib/router.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  AdminFranchiseSummaryRecord,
  FranchiseHqOverviewData,
} from '../../types/domain.ts';

export function AdminFranchisesPage({ franchiseId }: { franchiseId?: string }) {
  const { admin } = useAuth();
  const { navigate } = useRouter();
  const [franchises, setFranchises] = useState<AdminFranchiseSummaryRecord[]>([]);
  const [detail, setDetail] = useState<FranchiseHqOverviewData | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Purse adjustment form
  const [deltaAmount, setDeltaAmount] = useState<number>(250000);
  const [adjustNotes, setAdjustNotes] = useState('League governance purse grant');
  const [adjusting, setAdjusting] = useState(false);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('franchises.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (franchiseId) {
        const res = await apiRequest<{ franchise: FranchiseHqOverviewData }>(
          `/api/admin/franchises/${encodeURIComponent(franchiseId)}`,
        );
        setDetail(res.franchise);
      } else {
        const res = await apiRequest<{ franchises: AdminFranchiseSummaryRecord[] }>(
          '/api/admin/franchises',
        );
        setFranchises(res.franchises);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load franchise governance data.',
      });
    } finally {
      setLoading(false);
    }
  }, [franchiseId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAdjustPurse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!franchiseId || !canManage) return;
    setAdjusting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ franchise: FranchiseHqOverviewData }>(
        `/api/admin/franchises/${encodeURIComponent(franchiseId)}/adjust-purse`,
        {
          method: 'POST',
          body: { deltaAmount, notes: adjustNotes },
        },
      );
      setDetail(res.franchise);
      setNotice({
        type: 'success',
        message: `Purse adjusted by ${deltaAmount >= 0 ? '+' : ''}${deltaAmount.toLocaleString()} with audit log recorded.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to adjust franchise purse.',
      });
    } finally {
      setAdjusting(false);
    }
  };

  if (franchiseId) {
    return (
      <AdminLayout
        sectionTitle={detail ? `${detail.profile.franchiseName || detail.profile.displayName} Dossier` : 'Franchise Inspection'}
        breadcrumb="Game Management / Franchises & Teams / Detail"
      >
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => navigate('/admin/franchises')}
            className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to All Franchises</span>
          </button>

          {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

          {loading ? (
            <LoadingStateBlock dark label="Loading franchise governance dossier..." />
          ) : !detail ? (
            <EditorialCard dark className="p-8 text-center">
              <p className="font-editorial text-xl text-white">Franchise Not Found</p>
            </EditorialCard>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <EditorialCard dark className="p-5">
                  <p className="text-[11px] uppercase text-slate-400">Owner</p>
                  <p className="mt-1 font-display-sans font-bold text-white truncate">
                    {detail.profile.displayName}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{detail.profile.email}</p>
                </EditorialCard>
                <EditorialCard dark className="p-5">
                  <p className="text-[11px] uppercase text-slate-400">Remaining Purse</p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#D4AF37] tabular-nums">
                    {formatAuctionMoney(detail.financialSummary.remainingPurse, detail.financialSummary.currency)}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    Spent {formatAuctionMoney(detail.financialSummary.spentAmount, detail.financialSummary.currency)}
                  </p>
                </EditorialCard>
                <EditorialCard dark className="p-5">
                  <p className="text-[11px] uppercase text-slate-400">Squad &amp; Strength</p>
                  <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                    {detail.activeAssignments.length}/{detail.leagueRules.maxSquadSize} · OVR{' '}
                    {detail.balanceReport.overallStrength || '—'}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    Overseas {detail.balanceReport.overseasCount}/{detail.leagueRules.maxOverseas}
                  </p>
                </EditorialCard>
                <EditorialCard dark className="p-5">
                  <p className="text-[11px] uppercase text-slate-400">Chemistry &amp; XI</p>
                  <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                    {detail.chemistryReport.overallScore}/100
                  </p>
                  <p
                    className={`text-xs font-semibold ${
                      detail.activeLineup && detail.activeLineup.validationErrors.length === 0
                        ? 'text-[#16A34A]'
                        : 'text-[#F59E0B]'
                    }`}
                  >
                    {detail.activeLineup && detail.activeLineup.validationErrors.length === 0
                      ? 'Valid Playing XI Ready'
                      : 'Playing XI Incomplete'}
                  </p>
                </EditorialCard>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <EditorialCard dark className="lg:col-span-7 p-6">
                  <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-3 mb-4">
                    Active Squad Roster ({detail.activeAssignments.length})
                  </h3>
                  {detail.activeAssignments.length === 0 ? (
                    <p className="text-xs text-slate-400">No active players assigned to this franchise.</p>
                  ) : (
                    <div className="divide-y divide-[#1F3352] text-xs">
                      {detail.activeAssignments.map((a) => (
                        <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-white">
                              {a.player.fullName} ({a.player.market.overseasClassification})
                            </p>
                            <p className="text-slate-400">
                              {a.player.primaryRole} · OVR {a.player.ratings.overallRating} · {a.auctionTitle}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-[#D4AF37] tabular-nums">
                            {formatAuctionMoney(a.purchasePrice, a.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>

                <EditorialCard dark className="lg:col-span-5 p-6 space-y-5">
                  <div>
                    <div className="flex items-center gap-2 text-[#D4AF37] mb-2">
                      <Coins className="w-4 h-4" aria-hidden="true" />
                      <h3 className="font-editorial text-lg font-bold text-white">
                        Admin Purse Governance
                      </h3>
                    </div>
                    <p className="text-xs text-slate-300">
                      Issue audited purse grants or deductions. Negative balances are strictly rejected.
                    </p>
                  </div>

                  <form onSubmit={handleAdjustPurse} className="space-y-3 text-xs">
                    <div>
                      <label className="block text-slate-300 mb-1">Delta Amount (+ Credit / - Debit)</label>
                      <input
                        type="number"
                        disabled={!canManage}
                        step={50000}
                        value={deltaAmount}
                        onChange={(e) => setDeltaAmount(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Audit Reason</label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={adjustNotes}
                        onChange={(e) => setAdjustNotes(e.target.value)}
                        className="w-full px-3 py-2 bg-[#0B1B33] border border-[#293852] text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!canManage || adjusting}
                      className="w-full bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold py-2.5 px-4 cursor-pointer disabled:opacity-40"
                    >
                      {adjusting ? 'Applying...' : 'Apply Purse Adjustment'}
                    </button>
                  </form>

                  <div className="pt-4 border-t border-[#1F3352]">
                    <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                      Recent Purse Ledger
                    </p>
                    <div className="space-y-2 text-[11px]">
                      {detail.transactions.slice(0, 6).map((tx) => (
                        <div key={tx.id} className="flex justify-between gap-2 text-slate-300">
                          <span className="truncate">{tx.notes}</span>
                          <span
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              tx.direction === 'credit' ? 'text-[#16A34A]' : 'text-[#EF4444]'
                            }`}
                          >
                            {tx.direction === 'credit' ? '+' : '-'}
                            {formatAuctionMoney(tx.amount, tx.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </EditorialCard>
              </div>
            </div>
          )}
        </div>
      </AdminLayout>
    );
  }

  const filtered = franchises.filter((f) =>
    `${f.franchiseName} ${f.ownerDisplayName} ${f.ownerEmail} ${f.franchiseCity}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  return (
    <AdminLayout sectionTitle="Franchises & Teams Oversight" breadcrumb="Game Management / Franchises & Teams">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search franchise, owner, or city..."
              className="w-full bg-[#0B1B33] border border-[#1F3352] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2 text-sm text-white"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin/squad-management')}
              className="border border-[#293852] hover:border-[#D4AF37] text-slate-200 font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
            >
              Squad Audit Queue
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/squad-rules')}
              className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 py-2 cursor-pointer"
            >
              Configure League Rules
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading registered franchises..." />
        ) : filtered.length === 0 ? (
          <EditorialCard dark className="p-8 text-center">
            <Building2 className="w-7 h-7 text-[#D4AF37] mx-auto mb-2" aria-hidden="true" />
            <p className="font-editorial text-lg text-white">No Matching Franchises</p>
          </EditorialCard>
        ) : (
          <EditorialCard dark className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                  <th className="p-4">Franchise</th>
                  <th className="p-4">Owner</th>
                  <th className="p-4">Squad</th>
                  <th className="p-4">OVR / Chem</th>
                  <th className="p-4">Purse Left</th>
                  <th className="p-4">Readiness</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3352]">
                {filtered.map((f) => (
                  <tr key={f.userId} className="hover:bg-[#0B1B33]/60">
                    <td className="p-4">
                      <p className="font-display-sans font-bold text-white">{f.franchiseName}</p>
                      <p className="text-[11px] text-slate-400">
                        {f.franchiseCity} · {f.leagueCode}
                      </p>
                    </td>
                    <td className="p-4">
                      <p className="text-slate-200">{f.ownerDisplayName}</p>
                      <p className="text-[11px] text-slate-400">{f.ownerEmail}</p>
                    </td>
                    <td className="p-4 font-mono tabular-nums text-white">
                      {f.squadCount} ({f.overseasCount} OS)
                    </td>
                    <td className="p-4 font-mono tabular-nums text-white">
                      {f.overallStrength || '—'} / {f.chemistryScore}
                    </td>
                    <td className="p-4 font-mono font-bold text-[#D4AF37] tabular-nums">
                      {formatAuctionMoney(f.remainingPurse, f.currency)}
                    </td>
                    <td className="p-4">
                      {f.lineupReady && f.alertsCount === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[#16A34A] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Compliant</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#F59E0B] font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {f.alertsCount} alerts · {f.lineupReady ? 'XI OK' : 'No XI'}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/franchises/${f.userId}`)}
                        className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#D4AF37] hover:text-[#0B1B33] text-white font-display-sans font-semibold px-3 py-1.5 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </EditorialCard>
        )}
      </div>
    </AdminLayout>
  );
}
