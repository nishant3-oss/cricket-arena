import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Save, Shield } from 'lucide-react';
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
import type {
  AdminFranchiseSummaryRecord,
  LeagueSquadRuleConfig,
  SquadBalanceAlert,
} from '../../types/domain.ts';

interface DetailedSquadIssue extends AdminFranchiseSummaryRecord {
  alerts: SquadBalanceAlert[];
  lineupErrors: string[];
}

export function AdminSquadRulesPage({ mode }: { mode: 'rules' | 'management' }) {
  const { admin } = useAuth();
  const { navigate } = useRouter();
  const [rules, setRules] = useState<LeagueSquadRuleConfig[]>([]);
  const [issues, setIssues] = useState<DetailedSquadIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('franchises.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'rules') {
        const res = await apiRequest<{ rules: LeagueSquadRuleConfig[] }>('/api/admin/squad-rules');
        setRules(res.rules);
      } else {
        const res = await apiRequest<{
          detailedIssues: DetailedSquadIssue[];
          squadRules: LeagueSquadRuleConfig[];
        }>('/api/admin/squad-management');
        setIssues(res.detailedIssues);
        setRules(res.squadRules);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load squad governance settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateLocalRule = (leagueCode: string, patch: Partial<LeagueSquadRuleConfig>) => {
    setRules((prev) => prev.map((r) => (r.leagueCode === leagueCode ? { ...r, ...patch } : r)));
  };

  const handleSaveRule = async (rule: LeagueSquadRuleConfig) => {
    setSavingCode(rule.leagueCode);
    setNotice(null);
    try {
      const res = await apiRequest<{ rule: LeagueSquadRuleConfig }>(
        `/api/admin/squad-rules/${rule.leagueCode}`,
        {
          method: 'PATCH',
          body: {
            minSquadSize: rule.minSquadSize,
            maxSquadSize: rule.maxSquadSize,
            maxOverseas: rule.maxOverseas,
            playingXISize: rule.playingXISize,
            minWicketkeepers: rule.minWicketkeepers,
            minBowlers: rule.minBowlers,
            maxSubstitutes: rule.maxSubstitutes,
            allowImpactPlayer: rule.allowImpactPlayer,
            allowPlayerRelease: rule.allowPlayerRelease,
            releaseRefundPct: rule.releaseRefundPct,
          },
        },
      );
      setRules((prev) => prev.map((r) => (r.leagueCode === res.rule.leagueCode ? res.rule : r)));
      setNotice({
        type: 'success',
        message: `Updated squad & Playing XI rulebook for ${res.rule.leagueName} (audit logged).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update squad rules.',
      });
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <AdminLayout
      sectionTitle={mode === 'rules' ? 'League Squad & Playing XI Rules' : 'Franchise Squad Compliance Queue'}
      breadcrumb={
        mode === 'rules'
          ? 'Game Configuration / Squad Rules'
          : 'Game Management / Squad Management'
      }
    >
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-[#1F3352] bg-[#0B1B33] p-1">
            <button
              type="button"
              onClick={() => navigate('/admin/squad-management')}
              className={`px-3.5 py-1.5 text-xs font-display-sans font-semibold cursor-pointer ${
                mode === 'management' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
              }`}
            >
              Squad Audit Queue
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/squad-rules')}
              className={`px-3.5 py-1.5 text-xs font-display-sans font-semibold cursor-pointer ${
                mode === 'rules' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
              }`}
            >
              League Squad Rules
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/admin/franchises')}
            className="border border-[#293852] hover:border-[#D4AF37] text-slate-200 font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
          >
            All Franchises Directory
          </button>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading squad governance data..." />
        ) : mode === 'management' ? (
          issues.length === 0 ? (
            <EditorialCard dark className="p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-[#16A34A] mx-auto mb-2" aria-hidden="true" />
              <p className="font-editorial text-xl text-white">All Franchises Fully Compliant</p>
              <p className="text-xs text-slate-300 mt-1">
                Every franchise meets minimum squad thresholds and holds a validated Playing XI.
              </p>
            </EditorialCard>
          ) : (
            <div className="space-y-4">
              {issues.map((item) => (
                <EditorialCard dark key={item.userId} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                      <h3 className="font-editorial text-lg font-bold text-white">
                        {item.franchiseName} ({item.leagueCode})
                      </h3>
                      <span className="font-mono text-xs text-slate-400">
                        {item.ownerDisplayName} · {item.squadCount} players
                      </span>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {item.alerts
                        .filter((a) => a.severity === 'critical' || a.severity === 'warning')
                        .map((a) => (
                          <li key={a.code}>· [{a.severity.toUpperCase()}] {a.message}</li>
                        ))}
                      {!item.lineupReady &&
                        item.lineupErrors.map((le) => <li key={le}>· [PLAYING XI] {le}</li>)}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/admin/franchises/${item.userId}`)}
                    className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 shrink-0 cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Inspect Franchise</span>
                  </button>
                </EditorialCard>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {rules.map((r) => (
              <EditorialCard dark key={r.leagueCode} className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F3352] pb-3">
                  <div>
                    <p className="font-mono text-[11px] text-[#D4AF37] uppercase">
                      {r.leagueCode} · {r.seasonLabel} · {r.currency}
                    </p>
                    <h3 className="font-editorial text-xl font-bold text-white">{r.leagueName}</h3>
                  </div>

                  <button
                    type="button"
                    disabled={!canManage || savingCode === r.leagueCode}
                    onClick={() => void handleSaveRule(r)}
                    className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{savingCode === r.leagueCode ? 'Saving...' : 'Save Rulebook'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Min Squad</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      disabled={!canManage}
                      value={r.minSquadSize}
                      onChange={(e) => updateLocalRule(r.leagueCode, { minSquadSize: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Max Squad</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      disabled={!canManage}
                      value={r.maxSquadSize}
                      onChange={(e) => updateLocalRule(r.leagueCode, { maxSquadSize: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Max Overseas</label>
                    <input
                      type="number"
                      min={0}
                      max={11}
                      disabled={!canManage}
                      value={r.maxOverseas}
                      onChange={(e) => updateLocalRule(r.leagueCode, { maxOverseas: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Min Keepers</label>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      disabled={!canManage}
                      value={r.minWicketkeepers}
                      onChange={(e) => updateLocalRule(r.leagueCode, { minWicketkeepers: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Min Bowlers</label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      disabled={!canManage}
                      value={r.minBowlers}
                      onChange={(e) => updateLocalRule(r.leagueCode, { minBowlers: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Release Refund %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canManage}
                      value={r.releaseRefundPct}
                      onChange={(e) => updateLocalRule(r.leagueCode, { releaseRefundPct: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-[#0B1B33] border border-[#293852] text-white font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-6 text-xs pt-1 text-slate-200">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={r.allowPlayerRelease}
                      onChange={(e) => updateLocalRule(r.leagueCode, { allowPlayerRelease: e.target.checked })}
                      className="accent-[#D4AF37]"
                    />
                    <span>Allow Player Releases</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={r.allowImpactPlayer}
                      onChange={(e) => updateLocalRule(r.leagueCode, { allowImpactPlayer: e.target.checked })}
                      className="accent-[#D4AF37]"
                    />
                    <span>Allow Impact Player Slot</span>
                  </label>
                </div>
              </EditorialCard>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
