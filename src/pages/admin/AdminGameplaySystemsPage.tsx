import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Dumbbell,
  FileText,
  Save,
  Search,
  Settings,
  Wrench,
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
import type { AdminGameplaySystemsConfig, AnimationLevel, InterfaceScale } from '../../types/domain.ts';

type GovTab =
  | 'scouting'
  | 'training'
  | 'injuries'
  | 'facilities'
  | 'contracts'
  | 'defaults'
  | 'notifications';

export function AdminGameplaySystemsPage() {
  const { admin } = useAuth();
  const [tab, setTab] = useState<GovTab>('scouting');
  const [config, setConfig] = useState<AdminGameplaySystemsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('settings.manage');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ config: AdminGameplaySystemsConfig }>('/api/admin/gameplay-systems');
      setConfig(res.config);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load gameplay systems configuration.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: AdminGameplaySystemsConfig }>('/api/admin/gameplay-systems', {
        method: 'PUT',
        body: config,
      });
      setConfig(res.config);
      setNotice({
        type: 'success',
        message: 'Phase 09 gameplay system parameters updated and logged to audit trail.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to save gameplay systems configuration.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      sectionTitle="Gameplay Systems Governance"
      breadcrumb="Game Configuration / Gameplay Systems"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-300 max-w-2xl">
            Configure Scouting accuracy curves, Training progression &amp; costs, Injury probabilities,
            Facility upgrade scaling, League Contract rules, Default player settings, and Notification templates.
          </p>
          {config && canManage && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving All Systems...' : 'Save Configuration'}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-[#0B1B33] border border-[#1F3352] p-1">
          {(
            [
              { key: 'scouting', label: 'Scouting', icon: Search },
              { key: 'training', label: 'Training', icon: Dumbbell },
              { key: 'injuries', label: 'Injuries', icon: Activity },
              { key: 'facilities', label: 'Facilities', icon: Wrench },
              { key: 'contracts', label: 'Contracts', icon: FileText },
              { key: 'defaults', label: 'Default Settings', icon: Settings },
              { key: 'notifications', label: 'Notifications', icon: Bell },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display-sans font-semibold cursor-pointer ${
                  tab === t.key ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading || !config ? (
          <LoadingStateBlock dark label="Loading gameplay systems parameters..." />
        ) : (
          <EditorialCard dark className="p-6 space-y-5 text-xs">
            {tab === 'scouting' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Scouting Economy &amp; Accuracy Caps
                </h2>
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.scouting.enabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        scouting: { ...config.scouting, enabled: e.target.checked },
                      })
                    }
                    className="accent-[#D4AF37]"
                  />
                  <span>Scouting Network Active</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Base Points / Cycle</span>
                    <input
                      type="number"
                      value={config.scouting.basePointsPerCycle}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          scouting: { ...config.scouting, basePointsPerCycle: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Base Report Cost</span>
                    <input
                      type="number"
                      value={config.scouting.baseReportCost}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          scouting: { ...config.scouting, baseReportCost: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Deep Report Point Cost</span>
                    <input
                      type="number"
                      value={config.scouting.deepReportPointsCost}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          scouting: { ...config.scouting, deepReportPointsCost: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                </div>
                <div>
                  <p className="text-slate-300 mb-2">Accuracy Cap % by Facility Level (Lv.1 – Lv.5)</p>
                  <div className="grid grid-cols-5 gap-2">
                    {config.scouting.accuracyByFacilityLevel.map((acc, idx) => (
                      <label key={idx} className="space-y-1">
                        <span className="text-[10px] text-slate-400">Lv.{idx + 1}</span>
                        <input
                          type="number"
                          value={acc}
                          onChange={(e) => {
                            const nextArr = [...config.scouting.accuracyByFacilityLevel];
                            nextArr[idx] = Number(e.target.value);
                            setConfig({
                              ...config,
                              scouting: { ...config.scouting, accuracyByFacilityLevel: nextArr },
                            });
                          }}
                          className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-1.5 text-white font-mono"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'training' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Training Ground &amp; Progression
                </h2>
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.training.enabled}
                    onChange={(e) =>
                      setConfig({ ...config, training: { ...config.training, enabled: e.target.checked } })
                    }
                    className="accent-[#D4AF37]"
                  />
                  <span>Player Training Drills Enabled</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Base Drill Cost</span>
                    <input
                      type="number"
                      value={config.training.baseDrillCost}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          training: { ...config.training, baseDrillCost: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Base Success Chance (%)</span>
                    <input
                      type="number"
                      value={config.training.baseSuccessChancePct}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          training: { ...config.training, baseSuccessChancePct: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Max Sessions / Cycle</span>
                    <input
                      type="number"
                      value={config.training.maxSessionsPerCycle}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          training: { ...config.training, maxSessionsPerCycle: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === 'injuries' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Injury Simulation &amp; Sports Medicine
                </h2>
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.injuries.enabled}
                    onChange={(e) =>
                      setConfig({ ...config, injuries: { ...config.injuries, enabled: e.target.checked } })
                    }
                    className="accent-[#D4AF37]"
                  />
                  <span>Match &amp; Overload Injuries Active</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Match Injury Risk (%)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={config.injuries.baseMatchInjuryRiskPct}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          injuries: { ...config.injuries, baseMatchInjuryRiskPct: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Intense Training Injury Risk (%)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={config.injuries.intenseTrainingInjuryRiskPct}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          injuries: {
                            ...config.injuries,
                            intenseTrainingInjuryRiskPct: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Rehab Cost / Block</span>
                    <input
                      type="number"
                      value={config.injuries.rehabCostPerMatch}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          injuries: { ...config.injuries, rehabCostPerMatch: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === 'facilities' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Franchise Facility Upgrade Curves
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Max Facility Level</span>
                    <input
                      type="number"
                      min={3}
                      max={5}
                      value={config.facilities.maxLevel}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          facilities: { ...config.facilities, maxLevel: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Base Upgrade Cost</span>
                    <input
                      type="number"
                      value={config.facilities.baseUpgradeCost}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          facilities: { ...config.facilities, baseUpgradeCost: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Cost Multiplier / Level</span>
                    <input
                      type="number"
                      step="0.1"
                      value={config.facilities.costMultiplierPerLevel}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          facilities: { ...config.facilities, costMultiplierPerLevel: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                </div>
              </div>
            )}

            {tab === 'contracts' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  League Contract Rules
                </h2>
                <div className="space-y-3">
                  {config.contracts.rulesByLeague.map((rule, idx) => (
                    <div key={rule.leagueCode} className="p-3 bg-[#081529] border border-[#1F3352] grid grid-cols-2 sm:grid-cols-5 gap-3 items-center">
                      <div>
                        <p className="font-bold text-[#D4AF37]">{rule.leagueCode}</p>
                        <p className="text-[11px] text-slate-300">{rule.leagueName}</p>
                      </div>
                      <label className="space-y-1">
                        <span className="text-[10px] text-slate-400 block">Default Seasons</span>
                        <input
                          type="number"
                          value={rule.defaultContractSeasons}
                          onChange={(e) => {
                            const next = [...config.contracts.rulesByLeague];
                            next[idx] = { ...rule, defaultContractSeasons: Number(e.target.value) };
                            setConfig({ ...config, contracts: { ...config.contracts, rulesByLeague: next } });
                          }}
                          className="w-full bg-[#0B1B33] border border-[#243B61] px-2 py-1 text-white font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-slate-400 block">Max Seasons</span>
                        <input
                          type="number"
                          value={rule.maxContractSeasons}
                          onChange={(e) => {
                            const next = [...config.contracts.rulesByLeague];
                            next[idx] = { ...rule, maxContractSeasons: Number(e.target.value) };
                            setConfig({ ...config, contracts: { ...config.contracts, rulesByLeague: next } });
                          }}
                          className="w-full bg-[#0B1B33] border border-[#243B61] px-2 py-1 text-white font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-slate-400 block">Salary %</span>
                        <input
                          type="number"
                          value={rule.salaryPctOfPurchase}
                          onChange={(e) => {
                            const next = [...config.contracts.rulesByLeague];
                            next[idx] = { ...rule, salaryPctOfPurchase: Number(e.target.value) };
                            setConfig({ ...config, contracts: { ...config.contracts, rulesByLeague: next } });
                          }}
                          className="w-full bg-[#0B1B33] border border-[#243B61] px-2 py-1 text-white font-mono"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-slate-400 block">Renewal Markup %</span>
                        <input
                          type="number"
                          value={rule.renewalMarkupPct}
                          onChange={(e) => {
                            const next = [...config.contracts.rulesByLeague];
                            next[idx] = { ...rule, renewalMarkupPct: Number(e.target.value) };
                            setConfig({ ...config, contracts: { ...config.contracts, rulesByLeague: next } });
                          }}
                          className="w-full bg-[#0B1B33] border border-[#243B61] px-2 py-1 text-white font-mono"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'defaults' && (
              <div className="space-y-4">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Default New Player HUD &amp; Audio Preferences
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Default Music Volume</span>
                    <input
                      type="number"
                      value={config.defaultSettings.musicVolume}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          defaultSettings: { ...config.defaultSettings, musicVolume: Number(e.target.value) },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Default Interface Scale</span>
                    <select
                      value={config.defaultSettings.interfaceScale}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          defaultSettings: {
                            ...config.defaultSettings,
                            interfaceScale: e.target.value as InterfaceScale,
                          },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                    >
                      <option value="compact">compact</option>
                      <option value="standard">standard</option>
                      <option value="comfortable">comfortable</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-300 block">Default Animation Level</span>
                    <select
                      value={config.defaultSettings.animationLevel}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          defaultSettings: {
                            ...config.defaultSettings,
                            animationLevel: e.target.value as AnimationLevel,
                          },
                        })
                      }
                      className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                    >
                      <option value="full">full</option>
                      <option value="reduced">reduced</option>
                      <option value="minimal">minimal</option>
                    </select>
                  </label>
                </div>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-3">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-2">
                  Global Notification Templates
                </h2>
                {config.notificationTemplates.map((tpl, idx) => (
                  <div key={tpl.key} className="p-3 bg-[#081529] border border-[#1F3352] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#D4AF37]">{tpl.label}</span>
                      <label className="inline-flex items-center gap-1.5 text-slate-300">
                        <input
                          type="checkbox"
                          checked={tpl.enabled}
                          onChange={(e) => {
                            const next = [...config.notificationTemplates];
                            next[idx] = { ...tpl, enabled: e.target.checked };
                            setConfig({ ...config, notificationTemplates: next });
                          }}
                          className="accent-[#D4AF37]"
                        />
                        <span>Enabled</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      value={tpl.titleTemplate}
                      onChange={(e) => {
                        const next = [...config.notificationTemplates];
                        next[idx] = { ...tpl, titleTemplate: e.target.value };
                        setConfig({ ...config, notificationTemplates: next });
                      }}
                      className="w-full bg-[#0B1B33] border border-[#243B61] px-2.5 py-1.5 text-white"
                    />
                  </div>
                ))}
              </div>
            )}
          </EditorialCard>
        )}
      </div>
    </AdminLayout>
  );
}
