import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Dumbbell, HeartPulse, ShieldAlert, Sparkles } from 'lucide-react';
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
  AdminGameplaySystemsConfig,
  FranchiseFacilityState,
  FranchisePlayerAssignment,
  PlayerMedicalState,
  PurseSnapshot,
  TrainingFocusKey,
  TrainingIntensity,
  TrainingLogEntry,
} from '../../types/domain.ts';

interface TrainingProgramItem {
  key: TrainingFocusKey;
  label: string;
  targetAttributes: string[];
}

export function FranchiseTrainingMedicalPage() {
  const [programs, setPrograms] = useState<TrainingProgramItem[]>([]);
  const [logs, setLogs] = useState<TrainingLogEntry[]>([]);
  const [medical, setMedical] = useState<PlayerMedicalState[]>([]);
  const [facilities, setFacilities] = useState<FranchiseFacilityState[]>([]);
  const [assignments, setAssignments] = useState<FranchisePlayerAssignment[]>([]);
  const [purse, setPurse] = useState<PurseSnapshot | null>(null);
  const [config, setConfig] = useState<AdminGameplaySystemsConfig['training'] | null>(null);
  const [injuryConfig, setInjuryConfig] = useState<AdminGameplaySystemsConfig['injuries'] | null>(null);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [selectedFocus, setSelectedFocus] = useState<TrainingFocusKey>('batting_technique');
  const [intensity, setIntensity] = useState<TrainingIntensity>('Standard');
  const [activeTab, setActiveTab] = useState<'training' | 'medical'>('training');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [medActionId, setMedActionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        programs: TrainingProgramItem[];
        logs: TrainingLogEntry[];
        medical: PlayerMedicalState[];
        facilities: FranchiseFacilityState[];
        activeAssignments: FranchisePlayerAssignment[];
        purse: PurseSnapshot;
        config: AdminGameplaySystemsConfig['training'];
        injuryConfig: AdminGameplaySystemsConfig['injuries'];
      }>('/api/franchise/training');

      setPrograms(res.programs);
      setLogs(res.logs);
      setMedical(res.medical);
      setFacilities(res.facilities);
      setAssignments(res.activeAssignments);
      setPurse(res.purse);
      setConfig(res.config);
      setInjuryConfig(res.injuryConfig);

      if (res.activeAssignments.length > 0 && !selectedPlayerId) {
        setSelectedPlayerId(res.activeAssignments[0].player.id);
      }
      if (res.programs.length > 0) {
        setSelectedFocus((prev) => prev || res.programs[0].key);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Training & Medical center.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedPlayerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const trainFac = facilities.find((f) => f.key === 'training');
  const medFac = facilities.find((f) => f.key === 'medical');

  const estimatedCost = useMemo(() => {
    if (!config) return 0;
    const mult = intensity === 'Intense' ? config.intenseCostMultiplier : intensity === 'Light' ? 0.65 : 1;
    return Math.round(config.baseDrillCost * mult);
  }, [config, intensity]);

  const handleRunTraining = async () => {
    if (!selectedPlayerId) return;
    setRunning(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        log: TrainingLogEntry;
        remainingPurse: number;
        logs: TrainingLogEntry[];
        allMedical: PlayerMedicalState[];
        activeAssignments: FranchisePlayerAssignment[];
      }>('/api/franchise/training/run', {
        method: 'POST',
        body: { playerId: selectedPlayerId, focusKey: selectedFocus, intensity },
      });
      setLogs(res.logs);
      setMedical(res.allMedical);
      setAssignments(res.activeAssignments);
      setPurse((prev) => (prev ? { ...prev, remainingPurse: res.remainingPurse } : prev));
      setNotice({
        type: res.log.succeeded ? 'success' : 'info',
        title: res.log.focusLabel,
        message: res.log.summary,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Training session failed.',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleRestPlayer = async (playerId: string) => {
    setMedActionId(playerId);
    setNotice(null);
    try {
      const res = await apiRequest<{ medical: PlayerMedicalState; allMedical: PlayerMedicalState[] }>(
        '/api/franchise/medical/rest',
        { method: 'POST', body: { playerId } },
      );
      setMedical(res.allMedical);
      setNotice({
        type: 'success',
        message: `${res.medical.playerName}: ${res.medical.lastEventNote}`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to rest player.',
      });
    } finally {
      setMedActionId(null);
    }
  };

  const handleRehabPlayer = async (playerId: string) => {
    setMedActionId(playerId);
    setNotice(null);
    try {
      const res = await apiRequest<{
        medical: PlayerMedicalState;
        remainingPurse: number;
        allMedical: PlayerMedicalState[];
      }>('/api/franchise/medical/rehab', { method: 'POST', body: { playerId } });
      setMedical(res.allMedical);
      setPurse((prev) => (prev ? { ...prev, remainingPurse: res.remainingPurse } : prev));
      setNotice({
        type: 'success',
        message: `${res.medical.playerName}: ${res.medical.lastEventNote}`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to schedule rehab.',
      });
    } finally {
      setMedActionId(null);
    }
  };

  const injuredCount = medical.filter((m) => !m.eligibleForXI).length;

  return (
    <GameLayout
      title="Training Ground & Medical Center"
      subtitle="Run targeted skill drills, manage player workload fatigue, and accelerate injury rehabilitation."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader
          rightMeta={
            purse && (
              <div className="bg-[#081529]/90 border border-[#243B61] rounded-md px-2.5 sm:px-3 py-1.5 flex items-center gap-3 sm:gap-4 text-xs">
                <div>
                  <p className="text-[9px] uppercase text-slate-400">Training Lv</p>
                  <p className="font-mono font-bold text-[#D4AF37] tabular-nums">Lv.{trainFac?.level ?? 1}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-slate-400">Medical Lv</p>
                  <p className="font-mono font-bold text-white tabular-nums">Lv.{medFac?.level ?? 1}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-slate-400">Purse</p>
                  <p className="font-mono font-bold text-[#16A34A] tabular-nums">
                    {formatAuctionMoney(purse.remainingPurse, purse.currency)}
                  </p>
                </div>
              </div>
            )
          }
        />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading Training & Medical Center..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5 overflow-hidden">
            {/* Switch Tabs */}
            <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
              <button
                type="button"
                onClick={() => setActiveTab('training')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'training'
                    ? 'bg-[#0B1B33] text-white'
                    : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                <Dumbbell className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>Training Drills ({logs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('medical')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'medical'
                    ? 'bg-[#0B1B33] text-white'
                    : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                <HeartPulse className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Medical &amp; Fitness ({injuredCount} Injured)</span>
              </button>
            </div>

            {activeTab === 'training' ? (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
                {/* Drill Configurator */}
                <EditorialCard className="lg:col-span-6 rounded-lg p-3 sm:p-4 flex flex-col lg:min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2.5">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Skill &amp; Conditioning Lab
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Commission Training Session</h3>
                  </div>

                  {assignments.length === 0 ? (
                    <p className="text-xs text-[#475569]">
                      Sign players to your Franchise HQ squad in an auction before running training drills.
                    </p>
                  ) : (
                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll space-y-3 pr-1">
                      <div>
                        <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                          Select Squad Player
                        </label>
                        <select
                          value={selectedPlayerId}
                          onChange={(e) => setSelectedPlayerId(e.target.value)}
                          className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                        >
                          {assignments.map((a) => {
                            const med = medical.find((m) => m.playerId === a.player.id);
                            return (
                              <option key={a.player.id} value={a.player.id}>
                                {a.player.fullName} ({a.player.primaryRole} · OVR {a.player.ratings.overallRating} · Fit{' '}
                                {med?.fitnessScore ?? 90}%)
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                          Training Focus Program
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {programs.map((prog) => (
                            <button
                              key={prog.key}
                              type="button"
                              onClick={() => setSelectedFocus(prog.key)}
                              className={`p-2 rounded-md border text-left text-xs cursor-pointer ${
                                selectedFocus === prog.key
                                  ? 'border-[#1E40AF] bg-[#1E40AF]/10 font-bold text-[#0B1B33]'
                                  : 'border-[#E2DDD3] bg-white text-[#475569]'
                              }`}
                            >
                              <p className="truncate">{prog.label}</p>
                              <p className="text-[10px] font-normal text-[#475569] truncate">
                                {prog.targetAttributes.join(', ')}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                          Drill Intensity
                        </p>
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                          {(['Light', 'Standard', 'Intense'] as TrainingIntensity[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setIntensity(lvl)}
                              className={`p-2 rounded-md border text-center text-xs cursor-pointer ${
                                intensity === lvl
                                  ? 'border-[#0B1B33] bg-[#0B1B33] text-white font-bold'
                                  : 'border-[#E2DDD3] bg-white text-[#475569]'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="p-2.5 sm:p-3 rounded-md bg-[#F8F6F0] border border-[#E2DDD3] flex items-center justify-between text-xs">
                        <span className="text-[#475569]">
                          Session Cost ({intensity}) · Cap {config?.maxSessionsPerCycle ?? 6}/cycle
                        </span>
                        <strong className="font-mono text-[#0B1B33] tabular-nums">
                          {formatAuctionMoney(estimatedCost, purse?.currency ?? 'USD')}
                        </strong>
                      </div>

                      <button
                        type="button"
                        disabled={running || !selectedPlayerId}
                        onClick={() => void handleRunTraining()}
                        className="w-full rounded-md inline-flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs py-2.5 min-h-[38px] cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-4 h-4" aria-hidden="true" />
                        <span>{running ? 'Running Drill...' : 'Execute Training Session'}</span>
                      </button>
                    </div>
                  )}
                </EditorialCard>

                {/* Training Log Feed */}
                <EditorialCard className="lg:col-span-6 rounded-lg p-3 sm:p-4 flex flex-col lg:min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Session Telemetry
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Development Ledger</h3>
                  </div>

                  {logs.length === 0 ? (
                    <p className="text-xs text-[#475569]">No training sessions logged in this cycle yet.</p>
                  ) : (
                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] pr-1">
                      {logs.map((log) => (
                        <div key={log.id} className="py-2 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display-sans font-bold text-[#0B1B33]">
                              {log.playerName} · {log.focusLabel}
                            </span>
                            <span className="font-mono text-[11px] text-[#475569] tabular-nums shrink-0">
                              {log.intensity} · {formatAuctionMoney(log.costAmount, log.currency)}
                            </span>
                          </div>
                          <p className="text-[#475569]">{log.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>
              </div>
            ) : (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Sports Medicine Clinic
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                      Squad Fitness, Fatigue &amp; Injury Recovery
                    </h3>
                  </div>
                  {injuryConfig && (
                    <span className="text-[11px] font-mono text-[#475569]">
                      Rehab Cost: {formatAuctionMoney(injuryConfig.rehabCostPerMatch, purse?.currency ?? 'USD')}/block
                    </span>
                  )}
                </div>

                {medical.length === 0 ? (
                  <p className="text-xs text-[#475569]">No active squad players in medical registry.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 pr-1 content-start">
                    {medical.map((m) => {
                      const busy = medActionId === m.playerId;
                      return (
                        <div key={m.playerId} className="rounded-lg border border-[#E2DDD3] bg-[#F8F6F0]/60 p-2.5 sm:p-3 flex flex-col justify-between gap-2 text-xs">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-display-sans font-bold text-[#0B1B33] truncate">{m.playerName}</p>
                                <p className="text-[11px] text-[#475569]">{m.primaryRole}</p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                                  m.injuryStatus === 'Fit'
                                    ? 'bg-[#16A34A]/15 text-[#166534]'
                                    : !m.eligibleForXI
                                      ? 'bg-[#EF4444]/15 text-[#B91C1C]'
                                      : 'bg-[#F59E0B]/20 text-[#92400E]'
                                }`}
                              >
                                {m.injuryStatus}
                              </span>
                            </div>

                            {m.injuryName && (
                              <p className="mt-1.5 text-[11px] text-[#B91C1C] flex items-center gap-1 font-semibold">
                                <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {m.injuryName} ({m.recoveryMatchesRemaining} matches left)
                                </span>
                              </p>
                            )}

                            <div className="mt-2 space-y-1.5">
                              <div>
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-[#475569]">Fitness</span>
                                  <span className="font-mono font-bold text-[#0B1B33] tabular-nums">{m.fitnessScore}%</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-[#E2DDD3] overflow-hidden">
                                  <div className="h-full bg-[#16A34A]" style={{ width: `${m.fitnessScore}%` }} />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-[10px]">
                                  <span className="text-[#475569]">Fatigue Load</span>
                                  <span className="font-mono font-bold text-[#0B1B33] tabular-nums">{m.fatigueScore}%</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-[#E2DDD3] overflow-hidden">
                                  <div
                                    className={`h-full ${m.fatigueScore >= 65 ? 'bg-[#EF4444]' : 'bg-[#F59E0B]'}`}
                                    style={{ width: `${m.fatigueScore}%` }}
                                  />
                                </div>
                              </div>
                            </div>

                            <p className="mt-2 text-[11px] text-[#475569]">{m.lastEventNote}</p>
                          </div>

                          <div className="pt-2 border-t border-[#E2DDD3] flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRestPlayer(m.playerId)}
                              className="flex-1 rounded-md inline-flex items-center justify-center gap-1 border border-[#0B1B33] hover:bg-[#0B1B33] hover:text-white text-[#0B1B33] font-display-sans font-semibold text-[11px] py-1.5 min-h-[34px] cursor-pointer disabled:opacity-40"
                            >
                              <Activity className="w-3 h-3" aria-hidden="true" />
                              <span>Rest</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || m.injuryStatus === 'Fit'}
                              onClick={() => void handleRehabPlayer(m.playerId)}
                              className="flex-1 rounded-md inline-flex items-center justify-center gap-1 bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-[11px] py-1.5 min-h-[34px] cursor-pointer disabled:opacity-40"
                            >
                              <HeartPulse className="w-3 h-3" aria-hidden="true" />
                              <span>Rehab</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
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
