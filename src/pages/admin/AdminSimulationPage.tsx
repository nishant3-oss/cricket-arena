import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, MessageSquareText, Plus, Save, Settings, Sliders } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import type {
  CommentaryTemplateConfig,
  CricketFormat,
  FormatSimulationRule,
  PitchType,
  SimulationGlobalConfig,
  VenueProfile,
  WeatherCondition,
} from '../../types/domain.ts';

type SimAdminTab = 'balance' | 'formats' | 'venues' | 'commentary';

export function AdminSimulationPage() {
  const { admin } = useAuth();
  const [tab, setTab] = useState<SimAdminTab>('balance');
  const [config, setConfig] = useState<SimulationGlobalConfig | null>(null);
  const [venues, setVenues] = useState<VenueProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Add Venue Form
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newCountry, setNewCountry] = useState('Australia');
  const [newPitch, setNewPitch] = useState<PitchType>('Balanced Deck');
  const [newWeather, setNewWeather] = useState<WeatherCondition>('Clear Skies');
  const [newPace, setNewPace] = useState(1.0);
  const [newSpin, setNewSpin] = useState(1.0);
  const [newBat, setNewBat] = useState(1.0);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('settings.manage');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ config: SimulationGlobalConfig; venues: VenueProfile[] }>(
        '/api/admin/simulation-config',
      );
      setConfig(res.config);
      setVenues(res.venues);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load simulation engine settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveGlobalBalance = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: SimulationGlobalConfig }>('/api/admin/simulation-config', {
        method: 'PATCH',
        body: {
          runRateScale: config.runRateScale,
          wicketFrequencyScale: config.wicketFrequencyScale,
          pacePitchBias: config.pacePitchBias,
          spinPitchBias: config.spinPitchBias,
          weatherSwingFactor: config.weatherSwingFactor,
          dewChaseFactor: config.dewChaseFactor,
          chemistryImpactWeight: config.chemistryImpactWeight,
        },
      });
      setConfig(res.config);
      setNotice({
        type: 'success',
        message: 'Global match simulation balance multipliers saved.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to save simulation balance.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFormatRule = async (fmt: CricketFormat, rule: FormatSimulationRule) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ rule: FormatSimulationRule; config: SimulationGlobalConfig }>(
        `/api/admin/simulation-config/formats/${fmt}`,
        {
          method: 'PATCH',
          body: rule,
        },
      );
      setConfig(res.config);
      setNotice({
        type: 'success',
        message: `Updated ${fmt} simulation rulebook.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : `Failed to save ${fmt} rulebook.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ venue: VenueProfile }>('/api/admin/venues', {
        method: 'POST',
        body: {
          code: newCode.trim().toUpperCase() || 'STAD',
          name: newName.trim(),
          city: newCity.trim() || 'Cricket City',
          country: newCountry.trim() || 'Global',
          pitchType: newPitch,
          defaultWeather: newWeather,
          paceAssist: newPace,
          spinAssist: newSpin,
          battingEase: newBat,
          boundaryFactor: 1.0,
          dewLikelihood: 0.3,
          isActive: true,
        },
      });
      setVenues((prev) => [...prev, res.venue]);
      setNewCode('');
      setNewName('');
      setNewCity('');
      setNotice({
        type: 'success',
        message: `Added stadium venue ${res.venue.name} (${res.venue.pitchType}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to add venue.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVenueActive = async (v: VenueProfile) => {
    try {
      const res = await apiRequest<{ venue: VenueProfile }>(`/api/admin/venues/${v.id}`, {
        method: 'PATCH',
        body: { isActive: !v.isActive },
      });
      setVenues((prev) => prev.map((item) => (item.id === v.id ? res.venue : item)));
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to update venue.',
      });
    }
  };

  const handleSaveCommentary = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ config: SimulationGlobalConfig }>(
        '/api/admin/simulation-config/commentary',
        {
          method: 'PATCH',
          body: config.commentaryTemplates,
        },
      );
      setConfig(res.config);
      setNotice({
        type: 'success',
        message: 'Ball-by-ball commentary template banks saved.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to save commentary templates.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout
      sectionTitle="Match Simulation Engine"
      breadcrumb="Game Configuration / Match Simulation"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-300 max-w-2xl">
            Calibrate global run-rate and wicket probability multipliers, T20/T10/ODI/Test format rulebooks,
            stadium pitch profiles, and delivery commentary banks.
          </p>
          <div className="flex items-center gap-1 bg-[#0B1B33] border border-[#1F3352] p-1">
            {(
              [
                { key: 'balance', label: 'Global Balance', icon: Sliders },
                { key: 'formats', label: 'Format Rules', icon: Settings },
                { key: 'venues', label: `Venues (${venues.length})`, icon: MapPin },
                { key: 'commentary', label: 'Commentary', icon: MessageSquareText },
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
        </div>

        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading || !config ? (
          <LoadingStateBlock dark label="Loading simulation calibration parameters..." />
        ) : (
          <>
            {/* 1. GLOBAL ENGINE BALANCE */}
            {tab === 'balance' && (
              <EditorialCard dark className="p-6 space-y-5">
                <div className="border-b border-[#1F3352] pb-3 flex items-center justify-between">
                  <div>
                    <h2 className="font-editorial text-xl font-bold text-white">
                      Global Engine Multipliers
                    </h2>
                    <p className="text-xs text-slate-400">
                      Values default to 1.00. Adjustments apply cleanly to newly started matches without mutating
                      already-completed locked scorecards.
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={handleSaveGlobalBalance}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save Global Multipliers</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  {(
                    [
                      { key: 'runRateScale', label: 'Run Rate Scale', min: 0.6, max: 1.5, step: 0.02 },
                      { key: 'wicketFrequencyScale', label: 'Wicket Frequency Scale', min: 0.6, max: 1.5, step: 0.02 },
                      { key: 'pacePitchBias', label: 'Pace Pitch Bias', min: 0.7, max: 1.4, step: 0.02 },
                      { key: 'spinPitchBias', label: 'Spin Pitch Bias', min: 0.7, max: 1.4, step: 0.02 },
                      { key: 'weatherSwingFactor', label: 'Weather Swing Factor', min: 0.7, max: 1.5, step: 0.02 },
                      { key: 'dewChaseFactor', label: 'Dew Chase Factor', min: 0.8, max: 1.4, step: 0.02 },
                      { key: 'chemistryImpactWeight', label: 'Chemistry Impact Weight', min: 0, max: 2.0, step: 0.05 },
                    ] as const
                  ).map((field) => (
                    <div key={field.key} className="bg-[#081529] border border-[#1F3352] p-4 space-y-2">
                      <div className="flex justify-between">
                        <label className="font-display-sans font-semibold text-white">{field.label}</label>
                        <span className="font-mono-data font-bold text-[#D4AF37] tabular-nums">
                          {config[field.key].toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={config[field.key]}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            [field.key]: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#D4AF37]"
                      />
                    </div>
                  ))}
                </div>
              </EditorialCard>
            )}

            {/* 2. FORMAT RULEBOOKS */}
            {tab === 'formats' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {(['T20', 'T10', 'ODI', 'Test'] as CricketFormat[]).map((fmt) => {
                  const rule = config.formatRules[fmt];
                  return (
                    <EditorialCard key={fmt} dark className="p-5 space-y-4 text-xs">
                      <div className="flex items-center justify-between border-b border-[#1F3352] pb-2.5">
                        <div>
                          <p className="font-mono-data text-[11px] text-[#D4AF37]">{fmt}</p>
                          <h3 className="font-editorial text-lg font-bold text-white">{rule.label}</h3>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleSaveFormatRule(fmt, rule)}
                            disabled={saving}
                            className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold px-3 py-1.5 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Save</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3 tabular-nums">
                        <div>
                          <label className="block text-slate-400 mb-1">Max Overs / Innings</label>
                          <input
                            type="number"
                            value={rule.maxOversPerInnings ?? ''}
                            placeholder="Unlimited"
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: {
                                    ...rule,
                                    maxOversPerInnings: e.target.value ? Number(e.target.value) : null,
                                  },
                                },
                              })
                            }
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Max Overs / Bowler</label>
                          <input
                            type="number"
                            value={rule.maxOversPerBowler ?? ''}
                            placeholder="Unlimited"
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: {
                                    ...rule,
                                    maxOversPerBowler: e.target.value ? Number(e.target.value) : null,
                                  },
                                },
                              })
                            }
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Powerplay Overs</label>
                          <input
                            type="number"
                            min={0}
                            value={rule.powerplayOvers}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: { ...rule, powerplayOvers: Number(e.target.value) },
                                },
                              })
                            }
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Max Innings</label>
                          <input
                            type="number"
                            min={2}
                            max={4}
                            value={rule.maxInnings}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: { ...rule, maxInnings: Number(e.target.value) },
                                },
                              })
                            }
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-1.5 text-white font-mono-data"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4 pt-1">
                        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.allowSuperOverTieBreak}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: { ...rule, allowSuperOverTieBreak: e.target.checked },
                                },
                              })
                            }
                          />
                          <span>Super Over Tie-Break</span>
                        </label>
                        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.allowDraw}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                formatRules: {
                                  ...config.formatRules,
                                  [fmt]: { ...rule, allowDraw: e.target.checked },
                                },
                              })
                            }
                          />
                          <span>Allow Draw</span>
                        </label>
                      </div>
                    </EditorialCard>
                  );
                })}
              </div>
            )}

            {/* 3. STADIUM VENUES */}
            {tab === 'venues' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <EditorialCard dark className="lg:col-span-7 p-5 space-y-3">
                  <h2 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                    Registered Stadiums &amp; Pitch Profiles
                  </h2>
                  <div className="divide-y divide-[#1F3352] text-xs">
                    {venues.map((v) => (
                      <div key={v.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="font-display-sans font-bold text-white">
                            [{v.code}] {v.name} — {v.city}, {v.country}
                          </p>
                          <p className="text-slate-400 mt-0.5 tabular-nums">
                            {v.pitchType} · {v.defaultWeather} · Pace {v.paceAssist}x · Spin {v.spinAssist}x ·
                            Batting {v.battingEase}x
                          </p>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleToggleVenueActive(v)}
                            className={`px-3 py-1.5 font-display-sans font-semibold border cursor-pointer ${
                              v.isActive
                                ? 'border-emerald-500/40 text-emerald-400'
                                : 'border-slate-600 text-slate-400'
                            }`}
                          >
                            {v.isActive ? 'Active' : 'Disabled'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </EditorialCard>

                {canManage && (
                  <EditorialCard dark className="lg:col-span-5 p-5">
                    <h2 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2 mb-4">
                      Add Stadium Venue
                    </h2>
                    <form onSubmit={handleCreateVenue} className="space-y-3 text-xs">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Code</label>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={newCode}
                            onChange={(e) => setNewCode(e.target.value)}
                            placeholder="PER"
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-slate-400 mb-1">Stadium Name</label>
                          <input
                            type="text"
                            required
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Perth Optus Arena"
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">City</label>
                          <input
                            type="text"
                            value={newCity}
                            onChange={(e) => setNewCity(e.target.value)}
                            placeholder="Perth"
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Country</label>
                          <input
                            type="text"
                            value={newCountry}
                            onChange={(e) => setNewCountry(e.target.value)}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Pitch Type</label>
                          <select
                            value={newPitch}
                            onChange={(e) => setNewPitch(e.target.value as PitchType)}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          >
                            <option value="Balanced Deck">Balanced Deck</option>
                            <option value="Batting Paradise">Batting Paradise</option>
                            <option value="Green Seam">Green Seam</option>
                            <option value="Turning Track">Turning Track</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Default Weather</label>
                          <select
                            value={newWeather}
                            onChange={(e) => setNewWeather(e.target.value as WeatherCondition)}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white"
                          >
                            <option value="Clear Skies">Clear Skies</option>
                            <option value="Overcast & Swing">Overcast &amp; Swing</option>
                            <option value="Humid Evening">Humid Evening</option>
                            <option value="Dry Heat">Dry Heat</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Pace Assist</label>
                          <input
                            type="number"
                            step="0.05"
                            min="0.6"
                            max="1.5"
                            value={newPace}
                            onChange={(e) => setNewPace(Number(e.target.value))}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Spin Assist</label>
                          <input
                            type="number"
                            step="0.05"
                            min="0.6"
                            max="1.5"
                            value={newSpin}
                            onChange={(e) => setNewSpin(Number(e.target.value))}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Batting Ease</label>
                          <input
                            type="number"
                            step="0.05"
                            min="0.6"
                            max="1.5"
                            value={newBat}
                            onChange={(e) => setNewBat(Number(e.target.value))}
                            className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white font-mono-data"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold py-2.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>Add Stadium Venue</span>
                      </button>
                    </form>
                  </EditorialCard>
                )}
              </div>
            )}

            {/* 4. COMMENTARY TEMPLATES */}
            {tab === 'commentary' && (
              <EditorialCard dark className="p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                  <div>
                    <h2 className="font-editorial text-xl font-bold text-white">
                      Ball-by-Ball Commentary Banks
                    </h2>
                    <p className="text-xs text-slate-400">
                      One line per template. Supports {'{bowler}'}, {'{batter}'}, and {'{dismissal}'} tokens.
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={handleSaveCommentary}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save Templates</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {(['dot', 'single', 'double', 'four', 'six', 'wicket', 'extra'] as Array<
                    keyof CommentaryTemplateConfig
                  >).map((bucket) => (
                    <div key={bucket} className="space-y-1.5">
                      <label className="block font-display-sans font-bold uppercase text-[#D4AF37]">
                        {bucket} Deliveries
                      </label>
                      <textarea
                        rows={3}
                        value={config.commentaryTemplates[bucket].join('\n')}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            commentaryTemplates: {
                              ...config.commentaryTemplates,
                              [bucket]: e.target.value
                                .split('\n')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            },
                          })
                        }
                        className="w-full bg-[#081529] border border-[#243B61] p-2.5 text-slate-200 font-mono-data text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </EditorialCard>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}
