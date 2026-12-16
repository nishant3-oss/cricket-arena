import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  ChevronDown,
  ChevronRight,
  Lock,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { Link } from '../../lib/router.tsx';
import type {
  CareerAdminConfig,
  CareerPlayerDevelopmentLog,
  CareerSaveStatus,
  CareerSeasonStage,
  LeagueUnlockConditionType,
  PlayerRecord,
} from '../../types/domain.ts';

type CareerAdminTab = 'lifecycle' | 'retentions' | 'youth' | 'inspector';

interface InspectorCareerSummary {
  id: string;
  careerName: string;
  ownerDisplayName: string;
  ownerEmail: string;
  franchiseName: string;
  leagueCode: string;
  leagueName: string;
  status: CareerSaveStatus;
  currentSeasonNumber: number;
  currentStage: CareerSeasonStage;
  franchiseTier: string;
  reputationScore: number;
  careerXp: number;
  totalChampionships: number;
  retiredCount: number;
  unlockedLeaguesCount: number;
  recentDevelopmentLogs: CareerPlayerDevelopmentLog[];
  updatedAt: string;
}

const UNLOCK_CONDITION_OPTIONS: Array<{ value: LeagueUnlockConditionType; label: string }> = [
  { value: 'starter', label: 'Starter (Unlocked Immediately)' },
  { value: 'season_complete', label: 'Seasons Completed' },
  { value: 'qualify_playoffs', label: 'Playoff Qualifications' },
  { value: 'win_championship', label: 'Championships Won' },
  { value: 'reputation_threshold', label: 'Franchise Reputation Score' },
  { value: 'career_level', label: 'Player Career Level' },
];

export function AdminCareerConfigPage() {
  const { admin } = useAuth();
  const [tab, setTab] = useState<CareerAdminTab>('lifecycle');
  const [config, setConfig] = useState<CareerAdminConfig | null>(null);
  const [inspectorCareers, setInspectorCareers] = useState<InspectorCareerSummary[]>([]);
  const [expandedCareerId, setExpandedCareerId] = useState<string | null>(null);
  const [intakeCount, setIntakeCount] = useState<number>(4);
  const [generatedProspects, setGeneratedProspects] = useState<PlayerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingYouth, setGeneratingYouth] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const canManageSettings =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('settings.manage');
  const canManagePlayers =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('players.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, inspRes] = await Promise.all([
        apiRequest<{ config: CareerAdminConfig }>('/api/admin/career-config'),
        apiRequest<{ careers: InspectorCareerSummary[] }>('/api/admin/careers/inspector'),
      ]);
      setConfig(cfgRes.config);
      setIntakeCount(cfgRes.config.youthIntake.prospectsPerIntake);
      setInspectorCareers(inspRes.careers);
    } catch (err) {
      setNotice({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Unable to load career governance settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveConfig = async (successMessage: string) => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: CareerAdminConfig }>('/api/admin/career-config', {
        method: 'PUT',
        body: {
          seasonMatchXpWin: config.seasonMatchXpWin,
          seasonMatchXpLoss: config.seasonMatchXpLoss,
          championshipReputationBonus: config.championshipReputationBonus,
          playoffReputationBonus: config.playoffReputationBonus,
          woodenSpoonReputationPenalty: config.woodenSpoonReputationPenalty,
          allowManualSeasonAdvance: config.allowManualSeasonAdvance,
          lifecycle: config.lifecycle,
          youthIntake: config.youthIntake,
          franchiseTiers: config.franchiseTiers,
          retentionRules: config.retentionRules,
          leagueUnlockRules: config.leagueUnlockRules,
        },
      });
      setConfig(res.config);
      setNotice({ type: 'success', message: successMessage });
    } catch (err) {
      setNotice({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Failed to save career governance configuration.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateYouthIntake = async () => {
    setGeneratingYouth(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        createdCount: number;
        requireAdminApproval: boolean;
        players: PlayerRecord[];
      }>('/api/admin/career-config/youth-intake', {
        method: 'POST',
        body: { count: intakeCount },
      });
      setGeneratedProspects(res.players);
      setNotice({
        type: 'success',
        message: res.requireAdminApproval
          ? `Generated ${res.createdCount} youth intake prospects staged as Pending Review in Player Drafts.`
          : `Generated and published ${res.createdCount} youth intake prospects directly to the auction pool.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message:
          err instanceof ApiError ? err.message : 'Unable to generate youth intake batch.',
      });
    } finally {
      setGeneratingYouth(false);
    }
  };

  return (
    <AdminLayout
      sectionTitle="Career Progression & Lifecycle"
      breadcrumb="Game Configuration / Career Progression"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-300 max-w-2xl">
            Govern multi-season XP and reputation economies, player aging/development curves,
            franchise retention caps, progressive league unlock gates, youth intake batches, and
            read-only career progression auditing.
          </p>
          <div className="flex flex-wrap items-center gap-1 bg-[#0B1B33] border border-[#1F3352] p-1">
            {(
              [
                { key: 'lifecycle', label: 'Rewards & Lifecycle Curves', icon: Sliders },
                { key: 'retentions', label: 'Retentions & League Unlocks', icon: Lock },
                { key: 'youth', label: 'Youth Intake Pipeline', icon: Sparkles },
                {
                  key: 'inspector',
                  label: `Career Inspector (${inspectorCareers.length})`,
                  icon: Activity,
                },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === t.key ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading || !config ? (
          <LoadingStateBlock dark label="Loading career governance configuration..." />
        ) : (
          <>
            {/* 1. REWARDS, AGING CURVES & FRANCHISE TIERS */}
            {tab === 'lifecycle' && (
              <div className="space-y-6">
                <EditorialCard dark className="p-6 space-y-5">
                  <div className="border-b border-[#1F3352] pb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        Season XP, Reputation Economy &amp; Player Aging Curves
                      </h2>
                      <p className="text-xs text-slate-400">
                        Bounded annual deltas ensure career progression stays realistic across 10+
                        seasons. Updated at {new Date(config.updatedAt).toLocaleString()}.
                      </p>
                    </div>
                    {canManageSettings && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveConfig('Career lifecycle, XP, and tier rules saved.')
                        }
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{saving ? 'Saving...' : 'Save Lifecycle Rules'}</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs tabular-nums">
                    <div className="bg-[#081529] border border-[#1F3352] p-3 space-y-1">
                      <label className="block text-slate-400">Match Win XP</label>
                      <input
                        type="number"
                        min={20}
                        max={2000}
                        value={config.seasonMatchXpWin}
                        onChange={(e) =>
                          setConfig({ ...config, seasonMatchXpWin: Number(e.target.value) })
                        }
                        className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                      />
                    </div>
                    <div className="bg-[#081529] border border-[#1F3352] p-3 space-y-1">
                      <label className="block text-slate-400">Match Loss XP</label>
                      <input
                        type="number"
                        min={5}
                        max={1000}
                        value={config.seasonMatchXpLoss}
                        onChange={(e) =>
                          setConfig({ ...config, seasonMatchXpLoss: Number(e.target.value) })
                        }
                        className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                      />
                    </div>
                    <div className="bg-[#081529] border border-[#1F3352] p-3 space-y-1">
                      <label className="block text-slate-400">Championship Rep Bonus</label>
                      <input
                        type="number"
                        min={50}
                        max={2000}
                        value={config.championshipReputationBonus}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            championshipReputationBonus: Number(e.target.value),
                          })
                        }
                        className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                      />
                    </div>
                    <div className="bg-[#081529] border border-[#1F3352] p-3 space-y-1">
                      <label className="block text-slate-400">Playoff Rep Bonus</label>
                      <input
                        type="number"
                        min={10}
                        max={1000}
                        value={config.playoffReputationBonus}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            playoffReputationBonus: Number(e.target.value),
                          })
                        }
                        className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                      />
                    </div>
                    <div className="bg-[#081529] border border-[#1F3352] p-3 space-y-1">
                      <label className="block text-slate-400">Bottom Finish Rep Penalty</label>
                      <input
                        type="number"
                        min={-500}
                        max={0}
                        value={config.woodenSpoonReputationPenalty}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            woodenSpoonReputationPenalty: Number(e.target.value),
                          })
                        }
                        className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                      />
                    </div>
                  </div>

                  {/* Aging & Development Brackets */}
                  <div className="border-t border-[#1F3352] pt-4 space-y-3">
                    <h3 className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                      Age-Bracket Progression &amp; Retirement Windows
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
                      {(
                        [
                          { key: 'developmentAgeMin', label: 'Development Age Min' },
                          { key: 'developmentAgeMax', label: 'Development Age Max' },
                          { key: 'peakAgeMin', label: 'Peak Age Min' },
                          { key: 'peakAgeMax', label: 'Peak Age Max' },
                          { key: 'declineAgeMin', label: 'Decline Age Min' },
                          { key: 'declineAgeMax', label: 'Decline Age Max' },
                          { key: 'retirementAgeMin', label: 'Retirement Check Age' },
                          { key: 'retirementAgeMax', label: 'Mandatory Auto-Retire Age' },
                        ] as const
                      ).map((field) => (
                        <div key={field.key} className="bg-[#081529] border border-[#1F3352] p-3">
                          <label className="block text-slate-400 mb-1">{field.label}</label>
                          <input
                            type="number"
                            min={16}
                            max={48}
                            value={config.lifecycle[field.key]}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                lifecycle: {
                                  ...config.lifecycle,
                                  [field.key]: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs tabular-nums">
                      <div className="bg-[#081529] border border-[#1F3352] p-3">
                        <label className="block text-slate-400 mb-1">Max Annual Gain (Pts)</label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={config.lifecycle.maxAnnualGain}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              lifecycle: {
                                ...config.lifecycle,
                                maxAnnualGain: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                        />
                      </div>
                      <div className="bg-[#081529] border border-[#1F3352] p-3">
                        <label className="block text-slate-400 mb-1">Max Annual Decline (Pts)</label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={config.lifecycle.maxAnnualDecline}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              lifecycle: {
                                ...config.lifecycle,
                                maxAnnualDecline: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                        />
                      </div>
                      <div className="bg-[#081529] border border-[#1F3352] p-3">
                        <label className="block text-slate-400 mb-1">Training Weight</label>
                        <input
                          type="number"
                          step="0.05"
                          min={0.5}
                          max={2}
                          value={config.lifecycle.trainingImpactWeight}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              lifecycle: {
                                ...config.lifecycle,
                                trainingImpactWeight: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                        />
                      </div>
                      <div className="bg-[#081529] border border-[#1F3352] p-3 flex items-center">
                        <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.lifecycle.autoRetireOnExtremeAge}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                lifecycle: {
                                  ...config.lifecycle,
                                  autoRetireOnExtremeAge: e.target.checked,
                                },
                              })
                            }
                          />
                          <span>Auto-Retire at Max Age</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </EditorialCard>

                {/* Franchise Legacy Tiers */}
                <EditorialCard dark className="p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b border-[#1F3352] pb-2.5">
                    <Award className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <h2 className="font-editorial text-lg font-bold text-white">
                      Franchise Legacy Tier Thresholds
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse tabular-nums">
                      <thead>
                        <tr className="border-b border-[#1F3352] text-slate-400 uppercase font-display-sans">
                          <th className="py-2 pr-3">Tier</th>
                          <th className="py-2 px-3">Badge Label</th>
                          <th className="py-2 px-3">Min Reputation</th>
                          <th className="py-2 px-3">Min Seasons</th>
                          <th className="py-2 pl-3">Min Titles</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F3352]/60">
                        {config.franchiseTiers.map((tier, idx) => (
                          <tr key={tier.tier}>
                            <td className="py-2.5 pr-3 font-display-sans font-bold text-white">
                              {tier.tier}
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={tier.badgeLabel}
                                onChange={(e) => {
                                  const next = [...config.franchiseTiers];
                                  next[idx] = { ...tier, badgeLabel: e.target.value };
                                  setConfig({ ...config, franchiseTiers: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white w-40"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                value={tier.minReputation}
                                onChange={(e) => {
                                  const next = [...config.franchiseTiers];
                                  next[idx] = { ...tier, minReputation: Number(e.target.value) };
                                  setConfig({ ...config, franchiseTiers: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-24"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                value={tier.minSeasonsPlayed}
                                onChange={(e) => {
                                  const next = [...config.franchiseTiers];
                                  next[idx] = { ...tier, minSeasonsPlayed: Number(e.target.value) };
                                  setConfig({ ...config, franchiseTiers: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                            <td className="py-2.5 pl-3">
                              <input
                                type="number"
                                min={0}
                                value={tier.minChampionships}
                                onChange={(e) => {
                                  const next = [...config.franchiseTiers];
                                  next[idx] = { ...tier, minChampionships: Number(e.target.value) };
                                  setConfig({ ...config, franchiseTiers: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </EditorialCard>
              </div>
            )}

            {/* 2. RETENTIONS & LEAGUE UNLOCK PROGRESSION */}
            {tab === 'retentions' && (
              <div className="space-y-6">
                <EditorialCard dark className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F3352] pb-3">
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        Per-League Retention Caps &amp; Purse Rollover
                      </h2>
                      <p className="text-xs text-slate-400">
                        Control how many core players clubs carry forward into subsequent Career
                        Mode seasons and how unspent purse rolls over.
                      </p>
                    </div>
                    {canManageSettings && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveConfig('Retention caps and league unlock rules saved.')
                        }
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{saving ? 'Saving...' : 'Save Retentions & Unlocks'}</span>
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse tabular-nums">
                      <thead>
                        <tr className="border-b border-[#1F3352] text-slate-400 uppercase font-display-sans">
                          <th className="py-2 pr-3">League</th>
                          <th className="py-2 px-3">Max Retentions</th>
                          <th className="py-2 px-3">Retention Fee %</th>
                          <th className="py-2 px-3">Contract Years</th>
                          <th className="py-2 px-3">Purse Rollover %</th>
                          <th className="py-2 pl-3">Allow RTM</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F3352]/60">
                        {config.retentionRules.map((rule, idx) => (
                          <tr key={rule.leagueCode}>
                            <td className="py-2.5 pr-3">
                              <span className="font-mono-data text-[#D4AF37] mr-2">
                                {rule.leagueCode}
                              </span>
                              <span className="font-display-sans font-semibold text-white">
                                {rule.leagueName}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                max={11}
                                value={rule.maxRetentions}
                                onChange={(e) => {
                                  const next = [...config.retentionRules];
                                  next[idx] = { ...rule, maxRetentions: Number(e.target.value) };
                                  setConfig({ ...config, retentionRules: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={rule.retentionFeePct}
                                onChange={(e) => {
                                  const next = [...config.retentionRules];
                                  next[idx] = { ...rule, retentionFeePct: Number(e.target.value) };
                                  setConfig({ ...config, retentionRules: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={1}
                                max={5}
                                value={rule.baseContractSeasons}
                                onChange={(e) => {
                                  const next = [...config.retentionRules];
                                  next[idx] = {
                                    ...rule,
                                    baseContractSeasons: Number(e.target.value),
                                  };
                                  setConfig({ ...config, retentionRules: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={rule.purseRolloverPct}
                                onChange={(e) => {
                                  const next = [...config.retentionRules];
                                  next[idx] = {
                                    ...rule,
                                    purseRolloverPct: Number(e.target.value),
                                  };
                                  setConfig({ ...config, retentionRules: next });
                                }}
                                className="bg-[#081529] border border-[#243B61] px-2 py-1 text-white font-mono-data w-20"
                              />
                            </td>
                            <td className="py-2.5 pl-3">
                              <input
                                type="checkbox"
                                checked={rule.allowRtm}
                                onChange={(e) => {
                                  const next = [...config.retentionRules];
                                  next[idx] = { ...rule, allowRtm: e.target.checked };
                                  setConfig({ ...config, retentionRules: next });
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </EditorialCard>

                {/* League Unlock Gates */}
                <EditorialCard dark className="p-6 space-y-4">
                  <h2 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                    Progressive League Unlock Conditions
                  </h2>
                  <div className="space-y-3 text-xs">
                    {config.leagueUnlockRules.map((gate, idx) => (
                      <div
                        key={gate.leagueCode}
                        className="bg-[#081529] border border-[#1F3352] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                      >
                        <div className="md:col-span-3">
                          <p className="font-mono-data text-[#D4AF37]">{gate.leagueCode}</p>
                          <p className="font-display-sans font-bold text-white">{gate.leagueName}</p>
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-slate-400 mb-1">Unlock Condition</label>
                          <select
                            value={gate.conditionType}
                            onChange={(e) => {
                              const next = [...config.leagueUnlockRules];
                              next[idx] = {
                                ...gate,
                                conditionType: e.target.value as LeagueUnlockConditionType,
                              };
                              setConfig({ ...config, leagueUnlockRules: next });
                            }}
                            className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white"
                          >
                            {UNLOCK_CONDITION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-slate-400 mb-1">Target Value</label>
                          <input
                            type="number"
                            min={0}
                            value={gate.targetValue}
                            onChange={(e) => {
                              const next = [...config.leagueUnlockRules];
                              next[idx] = { ...gate, targetValue: Number(e.target.value) };
                              setConfig({ ...config, leagueUnlockRules: next });
                            }}
                            className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data tabular-nums"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-slate-400 mb-1">Player-Facing Description</label>
                          <input
                            type="text"
                            value={gate.description}
                            onChange={(e) => {
                              const next = [...config.leagueUnlockRules];
                              next[idx] = { ...gate, description: e.target.value };
                              setConfig({ ...config, leagueUnlockRules: next });
                            }}
                            className="w-full bg-[#071224] border border-[#243B61] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <div className="md:col-span-1 flex justify-end">
                          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={gate.isActive}
                              onChange={(e) => {
                                const next = [...config.leagueUnlockRules];
                                next[idx] = { ...gate, isActive: e.target.checked };
                                setConfig({ ...config, leagueUnlockRules: next });
                              }}
                            />
                            <span>On</span>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </EditorialCard>
              </div>
            )}

            {/* 3. YOUTH INTAKE PIPELINE */}
            {tab === 'youth' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <EditorialCard dark className="lg:col-span-6 p-6 space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        Youth Intake Pipeline Governance
                      </h2>
                      <p className="text-slate-400">
                        Configure generated academy prospects and admin moderation staging.
                      </p>
                    </div>
                    {canManageSettings && (
                      <button
                        type="button"
                        onClick={() => void handleSaveConfig('Youth intake settings saved.')}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold px-3 py-2 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save Settings</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 tabular-nums">
                    <div>
                      <label className="block text-slate-400 mb-1">Prospects Per Intake</label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={config.youthIntake.prospectsPerIntake}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              prospectsPerIntake: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Max Starting OVR</label>
                      <input
                        type="number"
                        min={50}
                        max={85}
                        value={config.youthIntake.maxStartingOvr}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              maxStartingOvr: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Min Age</label>
                      <input
                        type="number"
                        min={16}
                        max={22}
                        value={config.youthIntake.minAge}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              minAge: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Max Age</label>
                      <input
                        type="number"
                        min={18}
                        max={24}
                        value={config.youthIntake.maxAge}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              maxAge: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Min Potential</label>
                      <input
                        type="number"
                        min={60}
                        max={95}
                        value={config.youthIntake.minPotential}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              minPotential: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Max Potential</label>
                      <input
                        type="number"
                        min={70}
                        max={99}
                        value={config.youthIntake.maxPotential}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              maxPotential: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-5 pt-1">
                    <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.youthIntake.enabled}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: { ...config.youthIntake, enabled: e.target.checked },
                          })
                        }
                      />
                      <span>Youth Intake Enabled</span>
                    </label>
                    <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.youthIntake.requireAdminApproval}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            youthIntake: {
                              ...config.youthIntake,
                              requireAdminApproval: e.target.checked,
                            },
                          })
                        }
                      />
                      <span>Stage New Prospects as Pending Review</span>
                    </label>
                  </div>

                  {canManagePlayers && (
                    <div className="border-t border-[#1F3352] pt-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Batch Size</label>
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={intakeCount}
                          onChange={(e) => setIntakeCount(Number(e.target.value))}
                          className="w-24 bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleGenerateYouthIntake()}
                        disabled={generatingYouth}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold px-4 py-2.5 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {generatingYouth ? 'Generating...' : 'Generate Youth Intake Batch'}
                        </span>
                      </button>
                    </div>
                  )}
                </EditorialCard>

                <EditorialCard dark className="lg:col-span-6 p-6 space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        Generated Prospect Output
                      </h2>
                      <p className="text-slate-400">
                        {config.youthIntake.requireAdminApproval
                          ? 'Prospects enter Pending Review before entering live Career Mode pools.'
                          : 'Prospects publish directly to the live auction pool.'}
                      </p>
                    </div>
                    <Link
                      to="/admin/player-drafts"
                      className="inline-flex items-center gap-1 border border-[#D4AF37]/50 text-[#D4AF37] px-3 py-1.5 font-display-sans font-semibold hover:bg-[#D4AF37]/10"
                    >
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Player Drafts</span>
                    </Link>
                  </div>

                  {generatedProspects.length === 0 ? (
                    <div className="bg-[#081529] border border-[#1F3352] p-6 text-center text-slate-400">
                      Trigger a Youth Intake Batch on the left to inspect newly generated prospects.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#1F3352]">
                      {generatedProspects.map((p) => (
                        <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                          <div>
                            <p className="font-display-sans font-bold text-white">
                              {p.fullName}{' '}
                              <span className="text-[#D4AF37] font-mono-data ml-1">
                                OVR {p.ratings.overallRating}
                              </span>
                            </p>
                            <p className="text-slate-400 tabular-nums mt-0.5">
                              Age {p.age} · {p.primaryRole} · {p.nationality} · Base Price{' '}
                              {p.market.basePriceAmount.toLocaleString()}
                            </p>
                          </div>
                          <span className="border border-[#243B61] bg-[#081529] px-2.5 py-1 font-mono-data text-[11px] uppercase text-slate-200">
                            {p.publicationStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>
              </div>
            )}

            {/* 4. READ-ONLY CAREER PROGRESSION INSPECTOR */}
            {tab === 'inspector' && (
              <EditorialCard dark className="p-6 space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        Read-Only Career Progression Inspector
                      </h2>
                      <p className="text-slate-400">
                        Inspect active and archived careers, current season stages, legacy tiers,
                        and recent player development logs without altering completed career results.
                      </p>
                    </div>
                  </div>
                </div>

                {inspectorCareers.length === 0 ? (
                  <div className="bg-[#081529] border border-[#1F3352] p-6 text-center text-slate-400">
                    No player career saves have been created yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {inspectorCareers.map((c) => {
                      const expanded = expandedCareerId === c.id;
                      return (
                        <div key={c.id} className="bg-[#081529] border border-[#1F3352]">
                          <button
                            type="button"
                            onClick={() => setExpandedCareerId(expanded ? null : c.id)}
                            className="w-full p-4 flex flex-wrap items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#0B1B33]/60"
                          >
                            <div className="flex items-center gap-2.5">
                              {expanded ? (
                                <ChevronDown className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                              )}
                              <div>
                                <p className="font-display-sans font-bold text-white text-sm">
                                  {c.franchiseName}{' '}
                                  <span className="text-slate-400 font-normal">
                                    ({c.careerName})
                                  </span>
                                </p>
                                <p className="text-slate-400 mt-0.5">
                                  Owner: {c.ownerDisplayName} ({c.ownerEmail}) · {c.leagueCode} ·
                                  Status: <span className="uppercase">{c.status}</span>
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-5 gap-4 text-right tabular-nums">
                              <div>
                                <p className="text-[10px] uppercase text-slate-400">Season</p>
                                <p className="font-mono-data font-bold text-white">
                                  S{c.currentSeasonNumber}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-slate-400">Stage</p>
                                <p className="font-mono-data text-[#D4AF37]">{c.currentStage}</p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-slate-400">Tier / Rep</p>
                                <p className="font-mono-data text-white">
                                  {c.franchiseTier.split(' ')[0]} · {c.reputationScore}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-slate-400">Titles</p>
                                <p className="font-mono-data font-bold text-emerald-400">
                                  {c.totalChampionships}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] uppercase text-slate-400">Retired</p>
                                <p className="font-mono-data text-slate-300">{c.retiredCount}</p>
                              </div>
                            </div>
                          </button>

                          {expanded && (
                            <div className="border-t border-[#1F3352] p-4 bg-[#071224] space-y-3">
                              <div className="flex flex-wrap gap-6 text-[11px] text-slate-300 tabular-nums">
                                <span>Career XP: {c.careerXp.toLocaleString()}</span>
                                <span>Unlocked Circuits: {c.unlockedLeaguesCount}</span>
                                <span>Updated: {new Date(c.updatedAt).toLocaleString()}</span>
                              </div>
                              <p className="font-display-sans font-bold uppercase text-[11px] text-[#D4AF37]">
                                Recent Player Lifecycle &amp; Development Logs
                              </p>
                              {c.recentDevelopmentLogs.length === 0 ? (
                                <p className="text-slate-400">
                                  No off-season progression logs recorded for this career yet.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {c.recentDevelopmentLogs.map((log) => (
                                    <div
                                      key={log.id}
                                      className="border border-[#1F3352] bg-[#081529] p-3 flex items-center justify-between gap-3"
                                    >
                                      <div>
                                        <p className="font-display-sans font-semibold text-white">
                                          {log.playerName}{' '}
                                          <span className="text-slate-400 font-normal">
                                            (S{log.seasonNumber} · Age {log.effectiveAge} ·{' '}
                                            {log.phaseLabel})
                                          </span>
                                        </p>
                                        <p className="text-slate-400 mt-0.5">{log.explanation}</p>
                                      </div>
                                      <span className="font-mono-data font-bold tabular-nums text-[#D4AF37] shrink-0">
                                        {log.overallBefore} {'->'} {log.overallAfter}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </EditorialCard>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}
