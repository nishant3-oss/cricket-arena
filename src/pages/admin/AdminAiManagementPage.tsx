import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  Plus,
  Save,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useRouter } from '../../lib/router.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  AiDecisionLogEntry,
  AiDifficulty,
  AiDifficultyConfig,
  AiPerformanceMetric,
  AiPersonaConfig,
  AiStrategyConfig,
  AiValuationWeightsConfig,
} from '../../types/domain.ts';

interface AiManagementPayload {
  personas: AiPersonaConfig[];
  difficultyConfigs: AiDifficultyConfig[];
  valuationWeights: AiValuationWeightsConfig;
  strategyConfig: AiStrategyConfig;
  aiMetrics: AiPerformanceMetric[];
  decisionLogs: AiDecisionLogEntry[];
}

type AiTab = 'personas' | 'difficulty' | 'valuation' | 'strategies' | 'telemetry';

export function AdminAiManagementPage({
  initialTab = 'personas',
}: {
  initialTab?: AiTab;
}) {
  const { navigate } = useRouter();
  const [tab, setTab] = useState<AiTab>(initialTab);
  const [data, setData] = useState<AiManagementPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const [selectedPersona, setSelectedPersona] = useState<AiPersonaConfig | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newArchetype, setNewArchetype] = useState('Balanced Tactician');
  const [newDesc, setNewDesc] = useState('');
  const [newAggression, setNewAggression] = useState(0.6);
  const [newDiscipline, setNewDiscipline] = useState(0.7);

  const [weightsDraft, setWeightsDraft] = useState<AiValuationWeightsConfig | null>(null);
  const [strategyDraft, setStrategyDraft] = useState<AiStrategyConfig | null>(null);
  const [logActionFilter, setLogActionFilter] = useState('all');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    try {
      const res = await apiRequest<AiManagementPayload>(
        `/api/admin/ai-management?action=${encodeURIComponent(logActionFilter)}`,
      );
      setData(res);
      setWeightsDraft(res.valuationWeights);
      setStrategyDraft(res.strategyConfig);
      if (res.personas.length > 0) {
        setSelectedPersona((prev) =>
          prev ? res.personas.find((p) => p.id === prev.id) ?? res.personas[0] : res.personas[0],
        );
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load AI management settings.',
      });
    } finally {
      setLoading(false);
    }
  }, [logActionFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const switchTab = (next: AiTab) => {
    setTab(next);
    if (next === 'personas') navigate('/admin/ai-management/personas');
    else if (next === 'difficulty') navigate('/admin/ai-management/difficulty');
    else if (next === 'valuation') navigate('/admin/ai-management/valuation');
    else if (next === 'strategies') navigate('/admin/ai-management/strategies');
    else navigate('/admin/ai-management');
  };

  const handleSavePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPersona) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/ai-management/personas/${selectedPersona.id}`, {
        method: 'PATCH',
        body: selectedPersona,
      });
      setNotice({ type: 'success', message: `Saved AI persona "${selectedPersona.name}".` });
      void loadData();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to save persona.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePersona = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ persona: AiPersonaConfig }>('/api/admin/ai-management/personas', {
        method: 'POST',
        body: {
          name: newName,
          archetype: newArchetype,
          description: newDesc,
          biddingAggression: newAggression,
          budgetDiscipline: newDiscipline,
          riskTolerance: newAggression,
        },
      });
      setShowCreateForm(false);
      setNewName('');
      setNewDesc('');
      setSelectedPersona(res.persona);
      setNotice({ type: 'success', message: `Created AI persona "${res.persona.name}".` });
      void loadData();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to create persona.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateDifficulty = async (cfg: AiDifficultyConfig) => {
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/ai-management/difficulty/${cfg.difficulty}`, {
        method: 'PATCH',
        body: cfg,
      });
      setNotice({ type: 'success', message: `Updated ${cfg.difficulty} AI difficulty parameters.` });
      void loadData();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to update difficulty.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightsDraft) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest('/api/admin/ai-management/valuation', {
        method: 'PATCH',
        body: weightsDraft,
      });
      setNotice({ type: 'success', message: 'Global AI valuation weights updated.' });
      void loadData();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to save weights.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!strategyDraft) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest('/api/admin/ai-management/strategies', {
        method: 'PATCH',
        body: strategyDraft,
      });
      setNotice({ type: 'success', message: 'Global AI bidding strategy rules updated.' });
      void loadData();
    } catch (err) {
      setNotice({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to save strategies.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout sectionTitle="AI Franchise Intelligence" breadcrumb="Game Management / AI Management">
      <div className="space-y-6">
        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#293852] pb-3">
          <div className="inline-flex flex-wrap bg-[#0B1B33] border border-[#1F3352] p-1">
            {(
              [
                { id: 'personas', label: 'AI Personalities', icon: Bot },
                { id: 'difficulty', label: 'Difficulty Tuning', icon: Sliders },
                { id: 'valuation', label: 'Valuation Weights', icon: TrendingUp },
                { id: 'strategies', label: 'Strategy Rules', icon: Cpu },
                { id: 'telemetry', label: 'Decision Logs & Metrics', icon: Activity },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-display-sans font-semibold cursor-pointer ${
                    tab === t.id ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {tab === 'personas' && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showCreateForm ? 'Cancel' : 'New AI Persona'}</span>
            </button>
          )}
        </div>

        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading || !data ? (
          <LoadingStateBlock dark label="Loading AI decision engine parameters..." />
        ) : (
          <>
            {tab === 'personas' && (
              <div className="space-y-6">
                {showCreateForm && (
                  <EditorialCard dark className="p-6">
                    <h3 className="font-editorial text-lg font-bold text-white mb-4">
                      Create Custom AI Franchise Persona
                    </h3>
                    <form onSubmit={handleCreatePersona} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="block text-slate-300 mb-1">Persona Name</label>
                        <input
                          type="text"
                          required
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="e.g., Spin Cartel Director"
                          className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 mb-1">Archetype Label</label>
                        <input
                          type="text"
                          required
                          value={newArchetype}
                          onChange={(e) => setNewArchetype(e.target.value)}
                          className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-slate-300 mb-1">Strategy Description</label>
                        <input
                          type="text"
                          value={newDesc}
                          onChange={(e) => setNewDesc(e.target.value)}
                          className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 mb-1">Bidding Aggression ({newAggression})</label>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={newAggression}
                          onChange={(e) => setNewAggression(Number(e.target.value))}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 mb-1">Budget Discipline ({newDiscipline})</label>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={newDiscipline}
                          onChange={(e) => setNewDiscipline(Number(e.target.value))}
                          className="w-full accent-[#D4AF37]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <button
                          type="submit"
                          disabled={saving}
                          className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold px-5 py-2 cursor-pointer"
                        >
                          Create Persona
                        </button>
                      </div>
                    </form>
                  </EditorialCard>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Persona Selector List */}
                  <div className="lg:col-span-4 space-y-3">
                    {data.personas.map((p) => {
                      const active = selectedPersona?.id === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPersona(p)}
                          className={`w-full text-left p-4 border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0B1B33] border-[#D4AF37]'
                              : 'bg-[#101F36] border-[#1F3352] hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display-sans font-bold text-sm text-white">
                              {p.name}
                            </span>
                            <span
                              className={`text-[11px] font-display-sans font-semibold uppercase ${
                                p.isActive ? 'text-[#16A34A]' : 'text-slate-400'
                              }`}
                            >
                              {p.isActive ? 'Active' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-xs text-[#D4AF37] mt-0.5">{p.archetype}</p>
                          <p className="mt-2 text-[11px] text-slate-400 font-mono-data tabular-nums">
                            Aggression {Math.round(p.biddingAggression * 100)}% · Discipline {Math.round(p.budgetDiscipline * 100)}% · Overpay +{p.overpayLimitPct}%
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Persona Editor */}
                  {selectedPersona && (
                    <EditorialCard dark className="lg:col-span-8 p-6">
                      <form onSubmit={handleSavePersona} className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F3352] pb-4">
                          <div>
                            <p className="font-mono-data text-xs text-[#D4AF37]">{selectedPersona.code}</p>
                            <h3 className="font-editorial text-2xl font-bold text-white">
                              {selectedPersona.name}
                            </h3>
                          </div>
                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedPersona.isActive}
                              onChange={(e) =>
                                setSelectedPersona({ ...selectedPersona, isActive: e.target.checked })
                              }
                              className="w-4 h-4 accent-[#D4AF37]"
                            />
                            <span>Persona Active in Auctions</span>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                          <div>
                            <label className="block text-slate-300 mb-1">Display Name</label>
                            <input
                              type="text"
                              value={selectedPersona.name}
                              onChange={(e) =>
                                setSelectedPersona({ ...selectedPersona, name: e.target.value })
                              }
                              className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-300 mb-1">Archetype</label>
                            <input
                              type="text"
                              value={selectedPersona.archetype}
                              onChange={(e) =>
                                setSelectedPersona({ ...selectedPersona, archetype: e.target.value })
                              }
                              className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-slate-300 mb-1">Behavioral Summary</label>
                            <textarea
                              rows={2}
                              value={selectedPersona.description}
                              onChange={(e) =>
                                setSelectedPersona({ ...selectedPersona, description: e.target.value })
                              }
                              className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                          {(
                            [
                              { key: 'riskTolerance', label: 'Risk Tolerance' },
                              { key: 'biddingAggression', label: 'Bidding Aggression' },
                              { key: 'budgetDiscipline', label: 'Budget Discipline' },
                              { key: 'biddingWarPropensity', label: 'Bidding War Propensity' },
                            ] as const
                          ).map((slider) => (
                            <div key={slider.key} className="bg-[#0B1B33] border border-[#1F3352] p-3">
                              <div className="flex justify-between mb-1.5">
                                <span className="text-slate-300">{slider.label}</span>
                                <span className="font-mono-data text-[#D4AF37]">
                                  {selectedPersona[slider.key].toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={1}
                                step={0.02}
                                value={selectedPersona[slider.key]}
                                onChange={(e) =>
                                  setSelectedPersona({
                                    ...selectedPersona,
                                    [slider.key]: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[#D4AF37]"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                          {Object.entries(selectedPersona.roleWeights).map(([role, weight]) => (
                            <div key={role} className="bg-[#0B1B33] border border-[#1F3352] p-3">
                              <label className="block text-slate-300 mb-1 truncate">{role}</label>
                              <input
                                type="number"
                                step={0.05}
                                min={0.5}
                                max={1.8}
                                value={weight}
                                onChange={(e) =>
                                  setSelectedPersona({
                                    ...selectedPersona,
                                    roleWeights: {
                                      ...selectedPersona.roleWeights,
                                      [role]: Number(e.target.value),
                                    },
                                  })
                                }
                                className="w-full bg-[#101F36] border border-[#293852] px-2.5 py-1.5 text-white font-mono-data"
                              />
                            </div>
                          ))}
                        </div>

                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-xs px-5 py-2.5 cursor-pointer"
                        >
                          <Save className="w-4 h-4" aria-hidden="true" />
                          <span>{saving ? 'Saving...' : 'Save Persona Tuning'}</span>
                        </button>
                      </form>
                    </EditorialCard>
                  )}
                </div>
              </div>
            )}

            {tab === 'difficulty' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {data.difficultyConfigs.map((cfg) => (
                  <DifficultyEditorCard
                    key={cfg.difficulty}
                    config={cfg}
                    saving={saving}
                    onSave={handleUpdateDifficulty}
                  />
                ))}
              </div>
            )}

            {tab === 'valuation' && weightsDraft && (
              <EditorialCard dark className="p-6 max-w-4xl">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-5">
                  Global AI Player Valuation Formula Weights
                </h2>
                <form onSubmit={handleSaveWeights} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {(
                      [
                        { key: 'overallRatingWeight', label: 'Overall Rating (OVR) Weight' },
                        { key: 'roleRatingWeight', label: 'Role-Specific Attribute Weight' },
                        { key: 'potentialWeight', label: 'Player Potential Weight' },
                        { key: 'formWeight', label: 'Current Form Weight' },
                        { key: 'experienceFitnessWeight', label: 'Experience & Fitness Weight' },
                        { key: 'scarcityMultiplier', label: 'Role Scarcity Multiplier' },
                        { key: 'squadNeedBoost', label: 'Squad Deficit Need Boost' },
                        { key: 'competitionInflationFactor', label: 'Competition Inflation Factor' },
                      ] as const
                    ).map((field) => (
                      <div key={field.key} className="bg-[#0B1B33] border border-[#1F3352] p-3.5">
                        <label className="block text-slate-300 mb-1.5">{field.label}</label>
                        <input
                          type="number"
                          step={0.02}
                          min={0.05}
                          max={2}
                          value={weightsDraft[field.key]}
                          onChange={(e) =>
                            setWeightsDraft({
                              ...weightsDraft,
                              [field.key]: Number(e.target.value),
                            })
                          }
                          className="w-full bg-[#101F36] border border-[#293852] px-3 py-2 text-white font-mono-data"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-5 py-2.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Save Global Valuation Weights</span>
                  </button>
                </form>
              </EditorialCard>
            )}

            {tab === 'strategies' && strategyDraft && (
              <EditorialCard dark className="p-6 max-w-4xl">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-5">
                  Phase Adaptation &amp; Squad Depth Targets
                </h2>
                <form onSubmit={handleSaveStrategy} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {(
                      [
                        { key: 'earlyPhasePurseCapPct', label: 'Early Phase Single-Lot Purse Cap (0.2–0.8)', step: 0.02 },
                        { key: 'latePhaseBargainThresholdPct', label: 'Late Phase Bargain Multiplier (0.5–1.2)', step: 0.05 },
                        { key: 'heavyEarlySpendThresholdPct', label: 'Heavy Early Spend Trigger % (0.3–0.8)', step: 0.02 },
                        { key: 'heavyEarlySpendBrakeFactor', label: 'Overspend Brake Factor (0.5–1.0)', step: 0.02 },
                        { key: 'paceDepthTarget', label: 'Target Pace Bowlers', step: 1 },
                        { key: 'spinDepthTarget', label: 'Target Spin Bowlers', step: 1 },
                        { key: 'battingDepthTarget', label: 'Target Core Batters', step: 1 },
                        { key: 'wicketkeeperTarget', label: 'Target Wicketkeepers', step: 1 },
                      ] as const
                    ).map((field) => (
                      <div key={field.key} className="bg-[#0B1B33] border border-[#1F3352] p-3.5">
                        <label className="block text-slate-300 mb-1.5">{field.label}</label>
                        <input
                          type="number"
                          step={field.step}
                          value={strategyDraft[field.key]}
                          onChange={(e) =>
                            setStrategyDraft({
                              ...strategyDraft,
                              [field.key]: Number(e.target.value),
                            })
                          }
                          className="w-full bg-[#101F36] border border-[#293852] px-3 py-2 text-white font-mono-data"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-5 py-2.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>Save Strategy Rules</span>
                  </button>
                </form>
              </EditorialCard>
            )}

            {tab === 'telemetry' && (
              <div className="space-y-6">
                <EditorialCard dark className="p-6">
                  <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-4">
                    AI Persona Performance Metrics
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1F3352] text-slate-400 uppercase font-display-sans">
                          <th className="py-2 pr-4">Persona</th>
                          <th className="py-2 pr-4">Auctions</th>
                          <th className="py-2 pr-4">Bids Placed</th>
                          <th className="py-2 pr-4">Lots Won</th>
                          <th className="py-2 pr-4">Avg Spend</th>
                          <th className="py-2 pr-4">Purse Used</th>
                          <th className="py-2">Squad Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F3352]">
                        {data.aiMetrics.map((m) => (
                          <tr key={m.personaId}>
                            <td className="py-3 pr-4">
                              <p className="font-semibold text-white">{m.personaName}</p>
                              <p className="text-[11px] text-[#D4AF37]">{m.archetype}</p>
                            </td>
                            <td className="py-3 pr-4 font-mono-data text-slate-200 tabular-nums">{m.auctionsParticipated}</td>
                            <td className="py-3 pr-4 font-mono-data text-slate-200 tabular-nums">{m.totalBidsPlaced}</td>
                            <td className="py-3 pr-4 font-mono-data text-[#16A34A] font-bold tabular-nums">{m.lotsWon}</td>
                            <td className="py-3 pr-4 font-mono-data text-slate-200 tabular-nums">
                              {formatAuctionMoney(m.avgPurchasePrice)}
                            </td>
                            <td className="py-3 pr-4 font-mono-data text-slate-200 tabular-nums">{m.avgPurseUtilizationPct}%</td>
                            <td className="py-3 font-mono-data text-[#D4AF37] tabular-nums">{m.avgRoleBalanceScore}/100</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </EditorialCard>

                <EditorialCard dark className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F3352] pb-3 mb-4">
                    <h2 className="font-editorial text-xl font-bold text-white">
                      Recent AI Bidding Decision Logs ({data.decisionLogs.length})
                    </h2>
                    <select
                      value={logActionFilter}
                      onChange={(e) => setLogActionFilter(e.target.value)}
                      className="bg-[#0B1B33] border border-[#293852] px-3 py-1.5 text-xs text-white"
                    >
                      <option value="all">All Actions</option>
                      <option value="BID">BID</option>
                      <option value="PIVOT">PIVOT</option>
                      <option value="WITHDRAW">WITHDRAW</option>
                    </select>
                  </div>

                  {data.decisionLogs.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No AI decisions recorded yet. Start a Solo or Challenge auction to populate real-time decision telemetry.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#1F3352] text-xs max-h-[420px] overflow-y-auto">
                      {data.decisionLogs.map((log) => (
                        <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">
                              <span className="text-[#D4AF37] font-mono-data mr-2">[{log.action}]</span>
                              {log.franchiseName} ({log.personaName}) → {log.playerName}
                            </p>
                            <p className="text-slate-300 mt-0.5">{log.explanation}</p>
                          </div>
                          <div className="text-right font-mono-data text-[11px] text-slate-400 shrink-0 tabular-nums">
                            <p>Phase: {log.auctionPhase}</p>
                            <p>Room {log.roomCode}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>
              </div>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function DifficultyEditorCard({
  config,
  saving,
  onSave,
}: {
  config: AiDifficultyConfig;
  saving: boolean;
  onSave: (cfg: AiDifficultyConfig) => Promise<void>;
}) {
  const [draft, setDraft] = useState(config);
  useEffect(() => setDraft(config), [config]);

  return (
    <EditorialCard dark className="p-5 space-y-4">
      <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
        <div>
          <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
            Difficulty Tier
          </p>
          <h3 className="font-editorial text-xl font-bold text-white">{draft.difficulty}</h3>
        </div>
        <CheckCircle2 className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <div>
          <label className="block text-slate-300 mb-1">Valuation Accuracy</label>
          <input
            type="number"
            step={0.02}
            min={0.5}
            max={1.1}
            value={draft.valuationAccuracy}
            onChange={(e) => setDraft({ ...draft, valuationAccuracy: Number(e.target.value) })}
            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white font-mono-data"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Noise Variance %</label>
          <input
            type="number"
            step={0.01}
            min={0}
            max={0.25}
            value={draft.valuationNoisePct}
            onChange={(e) => setDraft({ ...draft, valuationNoisePct: Number(e.target.value) })}
            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white font-mono-data"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Max Purse Share</label>
          <input
            type="number"
            step={0.02}
            min={0.2}
            max={0.8}
            value={draft.maxPurseShareSinglePlayer}
            onChange={(e) => setDraft({ ...draft, maxPurseShareSinglePlayer: Number(e.target.value) })}
            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white font-mono-data"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Adaptation Speed</label>
          <input
            type="number"
            step={0.05}
            min={0.1}
            max={1}
            value={draft.adaptationSpeed}
            onChange={(e) => setDraft({ ...draft, adaptationSpeed: Number(e.target.value) })}
            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white font-mono-data"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={draft.latePhaseBargainHunter}
          onChange={(e) => setDraft({ ...draft, latePhaseBargainHunter: e.target.checked })}
          className="w-4 h-4 accent-[#D4AF37]"
        />
        <span>Enable late-phase bargain hunting behavior</span>
      </label>

      <button
        type="button"
        disabled={saving}
        onClick={() => void onSave(draft)}
        className="w-full bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs py-2 cursor-pointer"
      >
        Save {draft.difficulty} Config
      </button>
    </EditorialCard>
  );
}
