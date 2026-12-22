import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { GameLayout } from '../../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../../components/franchise/FranchiseHqShell.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useRouter } from '../../lib/router.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import type {
  FranchiseHqOverviewData,
  FranchisePlayerAssignment,
  FranchisePlayingXI,
  FranchisePlayingXISlot,
  LeagueSquadRuleConfig,
  PlayerMedicalState,
  SquadBalanceReport,
} from '../../types/domain.ts';

export function FranchisePlayingXIPage() {
  const { navigate } = useRouter();
  const [lineups, setLineups] = useState<FranchisePlayingXI[]>([]);
  const [assignments, setAssignments] = useState<FranchisePlayerAssignment[]>([]);
  const [medicalByPlayerId, setMedicalByPlayerId] = useState<Record<string, PlayerMedicalState>>({});
  const [rules, setRules] = useState<LeagueSquadRuleConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [mobilePane, setMobilePane] = useState<'lineup' | 'pool'>('lineup');

  // Active editor state
  const [selectedLineupId, setSelectedLineupId] = useState<string | null>(null);
  const [lineupName, setLineupName] = useState('Balanced First XI');
  const [isDefault, setIsDefault] = useState(true);
  const [slots, setSlots] = useState<FranchisePlayingXISlot[]>([]);
  const [substituteIds, setSubstituteIds] = useState<string[]>([]);
  const [impactId, setImpactId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const loadLineupData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, medRes] = await Promise.all([
        apiRequest<{
          lineups: FranchisePlayingXI[];
          activeLineup: FranchisePlayingXI | null;
          activeAssignments: FranchisePlayerAssignment[];
          leagueRules: LeagueSquadRuleConfig;
          balanceReport: SquadBalanceReport;
        }>('/api/franchise/playing-xi'),
        apiRequest<{ medical: PlayerMedicalState[] }>('/api/franchise/training').catch(() => ({
          medical: [] as PlayerMedicalState[],
        })),
      ]);

      setLineups(res.lineups);
      setAssignments(res.activeAssignments);
      setRules(res.leagueRules);

      const medMap: Record<string, PlayerMedicalState> = {};
      for (const m of medRes.medical) {
        medMap[m.playerId] = m;
      }
      setMedicalByPlayerId(medMap);

      const initial = res.activeLineup ?? res.lineups[0] ?? null;
      if (initial) {
        setSelectedLineupId(initial.id);
        setLineupName(initial.name);
        setIsDefault(initial.isDefault);
        setSlots([...initial.slots].sort((a, b) => a.order - b.order));
        setSubstituteIds(initial.substituteAssignmentIds ?? []);
        setImpactId(initial.impactAssignmentId ?? null);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Playing XI builder.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLineupData();
  }, [loadLineupData]);

  const assignmentMap = useMemo(() => {
    const m = new Map<string, FranchisePlayerAssignment>();
    for (const a of assignments) m.set(a.id, a);
    return m;
  }, [assignments]);

  const selectExistingLineup = (l: FranchisePlayingXI) => {
    setSelectedLineupId(l.id);
    setLineupName(l.name);
    setIsDefault(l.isDefault);
    setSlots([...l.slots].sort((a, b) => a.order - b.order));
    setSubstituteIds(l.substituteAssignmentIds ?? []);
    setImpactId(l.impactAssignmentId ?? null);
    setServerErrors([]);
    setNotice(null);
  };

  const handleNewPreset = () => {
    setSelectedLineupId(null);
    setLineupName(`Lineup Variant ${lineups.length + 1}`);
    setIsDefault(lineups.length === 0);
    setSlots([]);
    setSubstituteIds([]);
    setImpactId(null);
    setServerErrors([]);
  };

  const resequenceSlots = (next: FranchisePlayingXISlot[]) =>
    next.map((s, idx) => ({ ...s, order: idx + 1 }));

  const addPlayerToXI = (a: FranchisePlayerAssignment) => {
    if (!rules) return;
    const med = medicalByPlayerId[a.player.id];
    if (med && !med.eligibleForXI) {
      setNotice({
        type: 'error',
        title: 'Medically Ineligible',
        message: `${a.player.fullName} is ${med.injuryStatus} (${med.recoveryMatchesRemaining} matches remaining) and cannot enter the Playing XI.`,
      });
      return;
    }
    if (slots.some((s) => s.assignmentId === a.id)) return;
    if (slots.length >= rules.playingXISize) {
      setNotice({
        type: 'warning',
        message: `Playing XI is already at ${rules.playingXISize} players. Remove a player before adding another.`,
      });
      return;
    }

    const isWk = a.player.primaryRole === 'Wicketkeeper Batter';
    const isBowl =
      a.player.primaryRole === 'Fast Bowler' ||
      a.player.primaryRole === 'Spin Bowler' ||
      a.player.primaryRole === 'Bowling All-rounder' ||
      a.player.primaryRole === 'Batting All-rounder';

    setSubstituteIds((prev) => prev.filter((id) => id !== a.id));
    if (impactId === a.id) setImpactId(null);

    setSlots((prev) =>
      resequenceSlots([
        ...prev,
        {
          order: prev.length + 1,
          assignmentId: a.id,
          playerId: a.player.id,
          isCaptain: prev.length === 0 && !prev.some((s) => s.isCaptain),
          isViceCaptain: prev.length === 1 && !prev.some((s) => s.isViceCaptain),
          isWicketkeeper: isWk && !prev.some((s) => s.isWicketkeeper),
          isBowlingOption: isBowl,
        },
      ]),
    );
  };

  const removeFromXI = (assignmentId: string) => {
    setSlots((prev) => resequenceSlots(prev.filter((s) => s.assignmentId !== assignmentId)));
  };

  const moveSlot = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= slots.length || fromIdx === toIdx) return;
    const copy = [...slots];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    setSlots(resequenceSlots(copy));
  };

  const setCaptain = (assignmentId: string) => {
    setSlots((prev) =>
      prev.map((s) => ({
        ...s,
        isCaptain: s.assignmentId === assignmentId,
        isViceCaptain: s.assignmentId === assignmentId ? false : s.isViceCaptain,
      })),
    );
  };

  const setViceCaptain = (assignmentId: string) => {
    setSlots((prev) =>
      prev.map((s) => ({
        ...s,
        isViceCaptain: s.assignmentId === assignmentId,
        isCaptain: s.assignmentId === assignmentId ? false : s.isCaptain,
      })),
    );
  };

  const toggleFlag = (assignmentId: string, field: 'isWicketkeeper' | 'isBowlingOption') => {
    setSlots((prev) =>
      prev.map((s) => (s.assignmentId === assignmentId ? { ...s, [field]: !s[field] } : s)),
    );
  };

  const toggleSubstitute = (assignmentId: string) => {
    if (!rules) return;
    if (slots.some((s) => s.assignmentId === assignmentId)) return;
    if (substituteIds.includes(assignmentId)) {
      setSubstituteIds((prev) => prev.filter((id) => id !== assignmentId));
    } else if (substituteIds.length < rules.maxSubstitutes) {
      if (impactId === assignmentId) setImpactId(null);
      setSubstituteIds((prev) => [...prev, assignmentId]);
    } else {
      setNotice({
        type: 'warning',
        message: `Maximum ${rules.maxSubstitutes} substitutes allowed by league rules.`,
      });
    }
  };

  const handleAutoSelectBestXI = () => {
    if (!rules || assignments.length === 0) return;
    const eligible = assignments.filter((a) => {
      const med = medicalByPlayerId[a.player.id];
      return !med || med.eligibleForXI;
    });
    const sorted = [...eligible].sort(
      (a, b) => b.player.ratings.overallRating - a.player.ratings.overallRating,
    );
    const chosen: FranchisePlayerAssignment[] = [];
    let osCount = 0;

    const tryAdd = (a: FranchisePlayerAssignment) => {
      if (chosen.some((c) => c.id === a.id)) return false;
      if (chosen.length >= rules.playingXISize) return false;
      const isOs = a.player.market.overseasClassification === 'Overseas';
      if (isOs && osCount >= rules.maxOverseas) return false;
      chosen.push(a);
      if (isOs) osCount += 1;
      return true;
    };

    sorted
      .filter((a) => a.player.primaryRole === 'Wicketkeeper Batter')
      .slice(0, rules.minWicketkeepers)
      .forEach(tryAdd);

    sorted
      .filter((a) =>
        ['Fast Bowler', 'Spin Bowler', 'Bowling All-rounder', 'Batting All-rounder'].includes(
          a.player.primaryRole,
        ),
      )
      .slice(0, rules.minBowlers)
      .forEach(tryAdd);

    sorted.forEach(tryAdd);

    const roleRank = (role: string) => {
      if (role === 'Batter') return 1;
      if (role === 'Wicketkeeper Batter') return 2;
      if (role === 'Batting All-rounder') return 3;
      if (role === 'Bowling All-rounder') return 4;
      if (role === 'Spin Bowler') return 5;
      return 6;
    };
    chosen.sort((a, b) => roleRank(a.player.primaryRole) - roleRank(b.player.primaryRole));

    const captainId = [...chosen].sort(
      (a, b) => b.player.ratings.overallRating - a.player.ratings.overallRating,
    )[0]?.id;
    const viceId = [...chosen]
      .filter((c) => c.id !== captainId)
      .sort((a, b) => b.player.ratings.overallRating - a.player.ratings.overallRating)[0]?.id;

    let wkAssigned = false;
    const nextSlots: FranchisePlayingXISlot[] = chosen.map((a, idx) => {
      const isWk = a.player.primaryRole === 'Wicketkeeper Batter' && !wkAssigned;
      if (isWk) wkAssigned = true;
      const isBowl = [
        'Fast Bowler',
        'Spin Bowler',
        'Bowling All-rounder',
        'Batting All-rounder',
      ].includes(a.player.primaryRole);
      return {
        order: idx + 1,
        assignmentId: a.id,
        playerId: a.player.id,
        isCaptain: a.id === captainId,
        isViceCaptain: a.id === viceId,
        isWicketkeeper: isWk,
        isBowlingOption: isBowl,
      };
    });

    const remaining = sorted.filter((a) => !chosen.some((c) => c.id === a.id));
    setSlots(nextSlots);
    setSubstituteIds(remaining.slice(0, rules.maxSubstitutes).map((r) => r.id));
    setImpactId(rules.allowImpactPlayer ? remaining[rules.maxSubstitutes]?.id ?? null : null);
    setServerErrors([]);
  };

  // Live Client Validation Preview (including medical fitness check)
  const liveValidation = useMemo(() => {
    if (!rules) return { errors: [] as string[], overseasCount: 0, wkCount: 0, bowlerCount: 0 };
    const errs: string[] = [];
    if (slots.length !== rules.playingXISize) {
      errs.push(`Playing XI requires ${rules.playingXISize} players (currently ${slots.length}).`);
    }
    let osCount = 0;
    let wkCount = 0;
    let bowlerCount = 0;
    let capCount = 0;
    let vcCount = 0;

    for (const s of slots) {
      const a = assignmentMap.get(s.assignmentId);
      const med = a ? medicalByPlayerId[a.player.id] : undefined;
      if (med && !med.eligibleForXI) {
        errs.push(`${a?.player.fullName ?? 'Selected player'} is medically ineligible (${med.injuryStatus}).`);
      }
      if (a?.player.market.overseasClassification === 'Overseas') osCount += 1;
      if (s.isWicketkeeper) wkCount += 1;
      if (s.isBowlingOption) bowlerCount += 1;
      if (s.isCaptain) capCount += 1;
      if (s.isViceCaptain) vcCount += 1;
    }

    if (osCount > rules.maxOverseas) {
      errs.push(`Overseas limit exceeded (${osCount}/${rules.maxOverseas}).`);
    }
    if (capCount !== 1) errs.push('Designate exactly 1 Captain.');
    if (vcCount !== 1) errs.push('Designate exactly 1 Vice-Captain.');
    if (wkCount < rules.minWicketkeepers) {
      errs.push(`At least ${rules.minWicketkeepers} Wicketkeeper required.`);
    }
    if (bowlerCount < rules.minBowlers) {
      errs.push(`At least ${rules.minBowlers} Bowling Options required.`);
    }
    return { errors: errs, overseasCount: osCount, wkCount, bowlerCount };
  }, [slots, rules, assignmentMap, medicalByPlayerId]);

  const handleSaveLineup = async () => {
    if (!rules) return;
    setSaving(true);
    setNotice(null);
    setServerErrors([]);
    try {
      const res = await apiRequest<{
        lineup: FranchisePlayingXI;
        overview: FranchiseHqOverviewData;
      }>('/api/franchise/playing-xi', {
        method: 'POST',
        body: {
          id: selectedLineupId ?? undefined,
          name: lineupName.trim() || 'Balanced First XI',
          leagueCode: rules.leagueCode,
          isDefault,
          slots,
          substituteAssignmentIds: substituteIds,
          impactAssignmentId: impactId,
        },
      });
      setLineups(res.overview.lineups);
      setSelectedLineupId(res.lineup.id);
      setNotice({
        type: 'success',
        title: 'Playing XI Validated & Saved',
        message: `${res.lineup.name} meets all league rules and is stored in your Franchise HQ.`,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        const body = (err as ApiError & { payload?: { validationErrors?: string[] } }).payload;
        if (body?.validationErrors?.length) setServerErrors(body.validationErrors);
        setNotice({ type: 'error', title: 'Validation Failed', message: err.message });
      } else {
        setNotice({ type: 'error', message: 'Unable to save Playing XI.' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <GameLayout
      title="Playing XI & Batting Order"
      subtitle="Select 11 fit starters, assign Captain, Vice-Captain, Wicketkeeper, and bowling options within league limits."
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
            <LoadingStateBlock label="Loading Playing XI tactical board..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
            {/* Mobile view toggle (portrait / compact) */}
            <div className="shrink-0 flex lg:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobilePane('lineup')}
                className={`flex-1 py-2 min-h-[38px] rounded-md text-xs font-display-sans font-bold cursor-pointer ${
                  mobilePane === 'lineup' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Batting Order ({slots.length}/{rules.playingXISize})
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('pool')}
                className={`flex-1 py-2 min-h-[38px] rounded-md text-xs font-display-sans font-bold cursor-pointer ${
                  mobilePane === 'pool' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Squad Pool ({assignments.length})
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
              {/* LEFT: Squad Pool */}
              <EditorialCard
                className={`lg:col-span-5 rounded-lg p-3 sm:p-3.5 flex-col min-h-0 overflow-hidden ${
                  mobilePane === 'pool' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#E2DDD3] pb-2">
                  <div>
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Active Squad
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                      Available Players ({assignments.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoSelectBestXI}
                    disabled={assignments.length === 0}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-[11px] px-2.5 py-1.5 min-h-[34px] cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Auto-Fill Best XI</span>
                  </button>
                </div>

                {assignments.length === 0 ? (
                  <div className="mt-3 rounded-md p-4 bg-[#F8F6F0] border border-[#E2DDD3] text-xs text-[#475569]">
                    Your active franchise squad is empty. Complete an auction first to select a Playing XI.
                    <button
                      type="button"
                      onClick={() => navigate('/auctions/solo')}
                      className="mt-3 block rounded-md bg-[#0B1B33] text-white font-display-sans font-bold px-3.5 py-2 min-h-[38px] cursor-pointer"
                    >
                      Enter Solo Auction
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] pr-1 mt-2">
                    {assignments.map((a) => {
                      const inXI = slots.some((s) => s.assignmentId === a.id);
                      const isSub = substituteIds.includes(a.id);
                      const isImpact = impactId === a.id;
                      const med = medicalByPlayerId[a.player.id];
                      const injured = med && !med.eligibleForXI;
                      return (
                        <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-[#0B1B33] truncate flex items-center gap-1.5">
                              <span className="truncate">{a.player.fullName}</span>
                              {a.player.market.overseasClassification === 'Overseas' && (
                                <span className="font-mono text-[10px] text-[#B45309] shrink-0">[OS]</span>
                              )}
                              {injured && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-[#EF4444]/15 text-[#B91C1C] font-mono text-[9px] font-bold px-1.5 py-0.5 shrink-0">
                                  <Activity className="w-2.5 h-2.5" aria-hidden="true" />
                                  {med.injuryStatus}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#475569] tabular-nums truncate">
                              {a.player.primaryRole} · OVR {a.player.ratings.overallRating} · BAT{' '}
                              {a.player.ratings.battingRating} · BOWL {a.player.ratings.bowlingRating}
                              {med ? ` · Fit ${med.fitnessScore}%` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {inXI ? (
                              <span className="rounded font-mono text-[10px] font-bold text-[#16A34A] px-2 py-1 border border-[#16A34A]">
                                IN XI
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={Boolean(injured)}
                                  onClick={() => addPlayerToXI(a)}
                                  title={injured ? 'Player is medically ineligible' : 'Add to Playing XI'}
                                  className="rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-40 text-white font-display-sans font-semibold text-[11px] px-2 py-1 cursor-pointer"
                                >
                                  + XI
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(injured)}
                                  onClick={() => toggleSubstitute(a.id)}
                                  className={`rounded-md border text-[11px] font-display-sans font-semibold px-2 py-1 disabled:opacity-40 cursor-pointer ${
                                    isSub
                                      ? 'border-[#1E40AF] bg-[#1E40AF]/10 text-[#1E40AF]'
                                      : 'border-[#CBD5E1] text-[#475569]'
                                  }`}
                                >
                                  {isSub ? 'Sub ✓' : 'Sub'}
                                </button>
                                {rules.allowImpactPlayer && (
                                  <button
                                    type="button"
                                    disabled={Boolean(injured)}
                                    onClick={() => {
                                      setSubstituteIds((p) => p.filter((id) => id !== a.id));
                                      setImpactId(isImpact ? null : a.id);
                                    }}
                                    className={`rounded-md border text-[11px] font-display-sans font-semibold px-2 py-1 disabled:opacity-40 cursor-pointer ${
                                      isImpact
                                        ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#0B1B33]'
                                        : 'border-[#CBD5E1] text-[#475569]'
                                    }`}
                                  >
                                    {isImpact ? 'IMP ✓' : 'IMP'}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </EditorialCard>

              {/* RIGHT: Lineup Builder & Batting Order */}
              <div
                className={`lg:col-span-7 flex-col gap-2 sm:gap-2.5 min-h-0 overflow-hidden ${
                  mobilePane === 'lineup' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                {/* Presets + Rule Checklist */}
                <EditorialCard className="shrink-0 rounded-lg p-2.5 sm:p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto hud-scroll">
                      {lineups.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => selectExistingLineup(l)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedLineupId === l.id
                              ? 'bg-[#0B1B33] text-white border-[#0B1B33]'
                              : 'bg-white text-[#475569] border-[#CBD5E1]'
                          }`}
                        >
                          {l.name} {l.isDefault ? '★' : ''}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={handleNewPreset}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-dashed border-[#1E40AF] text-[#1E40AF] text-[11px] font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>New Lineup</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                    <input
                      type="text"
                      value={lineupName}
                      onChange={(e) => setLineupName(e.target.value)}
                      maxLength={50}
                      aria-label="Lineup Preset Name"
                      className="sm:col-span-2 px-2.5 py-1.5 border border-[#CBD5E1] rounded-md text-xs text-[#0B1B33]"
                    />
                    <label className="flex items-center gap-2 text-xs text-[#0B1B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isDefault}
                        onChange={(e) => setIsDefault(e.target.checked)}
                        className="accent-[#1E40AF]"
                      />
                      <span>Set as Default XI</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-4 gap-2 rounded-md bg-[#F8F6F0] border border-[#E2DDD3] px-2.5 py-1.5 text-[11px] tabular-nums">
                    <div>
                      <span className="text-[#475569]">XI:</span>{' '}
                      <strong className={slots.length === rules.playingXISize ? 'text-[#16A34A]' : 'text-[#B91C1C]'}>
                        {slots.length}/{rules.playingXISize}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#475569]">OS:</span>{' '}
                      <strong
                        className={
                          liveValidation.overseasCount <= rules.maxOverseas ? 'text-[#0B1B33]' : 'text-[#B91C1C]'
                        }
                      >
                        {liveValidation.overseasCount}/{rules.maxOverseas}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#475569]">WK:</span>{' '}
                      <strong
                        className={
                          liveValidation.wkCount >= rules.minWicketkeepers ? 'text-[#16A34A]' : 'text-[#B91C1C]'
                        }
                      >
                        {liveValidation.wkCount}/{rules.minWicketkeepers}+
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#475569]">BOWL:</span>{' '}
                      <strong
                        className={
                          liveValidation.bowlerCount >= rules.minBowlers ? 'text-[#16A34A]' : 'text-[#B91C1C]'
                        }
                      >
                        {liveValidation.bowlerCount}/{rules.minBowlers}+
                      </strong>
                    </div>
                  </div>

                  {(liveValidation.errors.length > 0 || serverErrors.length > 0) && (
                    <div className="px-2.5 py-1.5 rounded-md bg-[#EF4444]/10 border border-[#EF4444] text-[11px] text-[#991B1B] flex flex-wrap gap-x-4 gap-y-0.5">
                      {(serverErrors.length > 0 ? serverErrors : liveValidation.errors).map((err) => (
                        <span key={err} className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{err}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {liveValidation.errors.length === 0 && slots.length === rules.playingXISize && (
                    <div className="px-2.5 py-1.5 rounded-md bg-[#16A34A]/10 border border-[#16A34A] text-[11px] text-[#166534] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Lineup satisfies all league &amp; medical eligibility regulations.</span>
                    </div>
                  )}
                </EditorialCard>

                {/* Batting Order Slots */}
                <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-3.5 flex flex-col overflow-hidden">
                  <div className="shrink-0 flex items-center justify-between border-b border-[#E2DDD3] pb-2 mb-2">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
                      <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                        Batting Order
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveLineup()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 py-1.5 min-h-[36px] cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{saving ? 'Validating...' : 'Save Playing XI'}</span>
                    </button>
                  </div>

                  {slots.length === 0 ? (
                    <p className="text-xs text-[#475569] py-6 text-center">
                      Add players from your active squad or click <strong>Auto-Fill Best XI</strong>.
                    </p>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] pr-1">
                      {slots.map((slot, idx) => {
                        const a = assignmentMap.get(slot.assignmentId);
                        if (!a) return null;
                        const med = medicalByPlayerId[a.player.id];
                        const injured = med && !med.eligibleForXI;
                        return (
                          <div
                            key={slot.assignmentId}
                            draggable
                            onDragStart={() => setDragIndex(idx)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (dragIndex !== null) moveSlot(dragIndex, idx);
                              setDragIndex(null);
                            }}
                            className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-[#F8F6F0]/70 px-1"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded bg-[#0B1B33] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                                {slot.order}
                              </span>
                              <div className="min-w-0">
                                <p className="font-display-sans font-bold text-[#0B1B33] truncate">
                                  {a.player.fullName}{' '}
                                  {a.player.market.overseasClassification === 'Overseas' && (
                                    <span className="font-mono text-[10px] text-[#B45309]">[OS]</span>
                                  )}
                                  {injured && (
                                    <span className="ml-1 font-mono text-[10px] text-[#B91C1C]">[{med.injuryStatus}]</span>
                                  )}
                                </p>
                                <p className="text-[10px] text-[#475569]">
                                  {a.player.primaryRole} · OVR {a.player.ratings.overallRating}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setCaptain(slot.assignmentId)}
                                className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer ${
                                  slot.isCaptain
                                    ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B1B33]'
                                    : 'border-[#CBD5E1] text-[#475569]'
                                }`}
                              >
                                C
                              </button>
                              <button
                                type="button"
                                onClick={() => setViceCaptain(slot.assignmentId)}
                                className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer ${
                                  slot.isViceCaptain
                                    ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                                    : 'border-[#CBD5E1] text-[#475569]'
                                }`}
                              >
                                VC
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleFlag(slot.assignmentId, 'isWicketkeeper')}
                                className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer ${
                                  slot.isWicketkeeper
                                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                    : 'border-[#CBD5E1] text-[#475569]'
                                }`}
                              >
                                WK
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleFlag(slot.assignmentId, 'isBowlingOption')}
                                className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer ${
                                  slot.isBowlingOption
                                    ? 'bg-[#0B1B33] border-[#0B1B33] text-white'
                                    : 'border-[#CBD5E1] text-[#475569]'
                                }`}
                              >
                                BOWL
                              </button>

                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSlot(idx, idx - 1)}
                                aria-label="Move up batting order"
                                className="p-1 rounded border border-[#CBD5E1] text-[#0B1B33] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === slots.length - 1}
                                onClick={() => moveSlot(idx, idx + 1)}
                                aria-label="Move down batting order"
                                className="p-1 rounded border border-[#CBD5E1] text-[#0B1B33] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFromXI(slot.assignmentId)}
                                aria-label="Remove from Playing XI"
                                className="p-1 rounded border border-[#EF4444]/60 text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(substituteIds.length > 0 || impactId) && (
                    <div className="shrink-0 mt-2 pt-2 border-t border-[#E2DDD3] text-[11px] flex flex-wrap gap-x-4 gap-y-1">
                      {substituteIds.length > 0 && (
                        <p className="text-[#475569] truncate">
                          <strong className="text-[#0B1B33]">Subs:</strong>{' '}
                          {substituteIds.map((id) => assignmentMap.get(id)?.player.displayName).filter(Boolean).join(', ')}
                        </p>
                      )}
                      {impactId && (
                        <p className="text-[#475569] truncate">
                          <strong className="text-[#0B1B33]">Impact:</strong>{' '}
                          {assignmentMap.get(impactId)?.player.fullName}
                        </p>
                      )}
                    </div>
                  )}
                </EditorialCard>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
