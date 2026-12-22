import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Crown,
  Flame,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import {
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';
import { useRouter } from '../lib/router.tsx';
import { useGameSettings } from '../context/GameSettingsContext.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { auctionSound } from '../lib/auctionAudio.ts';
import type {
  CricketFormat,
  TournamentFormat,
  TournamentMatchSummary,
  TournamentRecord,
  TournamentRewardSummary,
  TournamentTieBreaker,
} from '../types/domain.ts';

type HubTab = 'overview' | 'fixtures' | 'standings' | 'leaderboards';
type LeaderboardSubTab = 'runs' | 'wickets' | 'mvp' | 'totals';

const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  league_playoffs: 'League + Semi-Finals & Final',
  round_robin: 'Single Round-Robin',
  double_round_robin: 'Double Round-Robin',
  group_stage: 'Two Groups + Playoffs',
  playoffs: 'Knockout Bracket',
  semi_final_final: 'Semi-Finals & Final',
  custom: 'Custom Format',
};

export function TournamentHubPage({ tournamentId }: { tournamentId?: string }) {
  const { navigate, search } = useRouter();
  const { setActiveModeMeta } = useGameSettings();
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(tournamentId ?? '');
  const [loading, setLoading] = useState(true);
  const [simulatingNext, setSimulatingNext] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [tab, setTab] = useState<HubTab>('standings');
  const [fixtureFilter, setFixtureFilter] = useState<'all' | 'upcoming' | 'completed' | 'mine' | 'playoffs'>('all');
  const [statTab, setStatTab] = useState<LeaderboardSubTab>('runs');
  const [inspectedTeamKey, setInspectedTeamKey] = useState<string | null>(null);

  // Create Tournament Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLeagueCode, setNewLeagueCode] = useState('AUS');
  const [newCricketFormat, setNewCricketFormat] = useState<CricketFormat>('T20');
  const [newTournamentFormat, setNewTournamentFormat] = useState<TournamentFormat>('league_playoffs');
  const [newTeamCount, setNewTeamCount] = useState(4);
  const [newQualSlots, setNewQualSlots] = useState(4);
  const [newWinPoints, setNewWinPoints] = useState(2);
  const [newTiePoints, setNewTiePoints] = useState(1);

  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get('action') === 'create') {
      setCreateOpen(true);
    }
  }, [search]);

  const loadTournaments = useCallback(
    async (preferredId?: string) => {
      try {
        const res = await apiRequest<{ tournaments: TournamentRecord[] }>('/api/tournaments');
        const list = res.tournaments.filter((t) => t.status !== 'archived');
        setTournaments(list);
        const target = preferredId || tournamentId || selectedId;
        if (target && list.some((t) => t.id === target)) {
          setSelectedId(target);
        } else if (list.length > 0) {
          setSelectedId(list[0].id);
        }
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof ApiError ? err.message : 'Unable to load tournaments.',
        });
      } finally {
        setLoading(false);
      }
    },
    [tournamentId, selectedId],
  );

  useEffect(() => {
    void loadTournaments(tournamentId);
  }, [loadTournaments, tournamentId]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedId) ?? tournaments[0] ?? null,
    [tournaments, selectedId],
  );

  useEffect(() => {
    if (!activeTournament) return;
    setActiveModeMeta({
      mode: 'tournament',
      entityId: activeTournament.id,
      title: activeTournament.name,
      route: `/tournaments/${activeTournament.id}`,
      snapshot: { status: activeTournament.status },
    });
    return () => setActiveModeMeta(null);
  }, [activeTournament, setActiveModeMeta]);

  const filteredMatches = useMemo(() => {
    if (!activeTournament) return [];
    return activeTournament.matches.filter((m) => {
      if (fixtureFilter === 'upcoming') return m.status !== 'completed';
      if (fixtureFilter === 'completed') return m.status === 'completed';
      if (fixtureFilter === 'mine') return m.involvesHuman;
      if (fixtureFilter === 'playoffs') return m.isPlayoffMatch;
      return true;
    });
  }, [activeTournament, fixtureFilter]);

  const inspectedTeam = useMemo(() => {
    if (!activeTournament || !inspectedTeamKey) return null;
    return activeTournament.teams.find((tm) => tm.teamKey === inspectedTeamKey) ?? null;
  }, [activeTournament, inspectedTeamKey]);

  const handleSelectTournament = (id: string) => {
    setSelectedId(id);
    setInspectedTeamKey(null);
    navigate(`/tournaments/${id}`);
  };

  const handleEnroll = async () => {
    if (!activeTournament) return;
    setEnrolling(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ tournament: TournamentRecord }>(
        `/api/tournaments/${activeTournament.id}/enroll`,
        { method: 'POST' },
      );
      setTournaments((prev) => prev.map((t) => (t.id === res.tournament.id ? res.tournament : t)));
      setNotice({
        type: 'success',
        title: 'Franchise Enrolled',
        message: `Your franchise and active Playing XI are now entered in ${res.tournament.name}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to enroll in this tournament.',
      });
    } finally {
      setEnrolling(false);
    }
  };

  const handleSimulateNext = async () => {
    if (!activeTournament) return;
    setSimulatingNext(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        match: { id: string; resultSummary: string | null };
        tournament: TournamentRecord;
        rewardSummary: TournamentRewardSummary | null;
      }>(`/api/tournaments/${activeTournament.id}/simulate-next`, { method: 'POST' });

      setTournaments((prev) => prev.map((t) => (t.id === res.tournament.id ? res.tournament : t)));

      if (res.tournament.status === 'completed') {
        auctionSound.playVictoryFanfare();
      } else {
        auctionSound.playMilestone();
      }

      const rewardMsg =
        res.rewardSummary && !res.rewardSummary.alreadyClaimed
          ? ` (+${res.rewardSummary.xpGranted} XP · +${res.rewardSummary.reputationGranted} Rep)`
          : '';
      setNotice({
        type: 'success',
        title: 'Match Completed',
        message: `${res.match.resultSummary || 'Fixture resolved.'}${rewardMsg}`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'No pending fixtures remain to simulate.',
      });
    } finally {
      setSimulatingNext(false);
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const tieBreakerOrder: TournamentTieBreaker[] = ['nrr', 'head_to_head', 'wins'];
      const res = await apiRequest<{ tournament: TournamentRecord }>('/api/tournaments', {
        method: 'POST',
        body: {
          name: newName.trim() || undefined,
          leagueCode: newLeagueCode,
          cricketFormat: newCricketFormat,
          tournamentFormat: newTournamentFormat,
          teamCount: newTeamCount,
          qualificationSlots: Math.min(newQualSlots, newTeamCount),
          winPoints: newWinPoints,
          tiePoints: newTiePoints,
          tieBreakerOrder,
        },
      });
      setCreateOpen(false);
      setNewName('');
      setTournaments((prev) => [res.tournament, ...prev]);
      setSelectedId(res.tournament.id);
      navigate(`/tournaments/${res.tournament.id}`);
      setTab('fixtures');
      setNotice({
        type: 'success',
        title: 'Tournament Created',
        message: `${res.tournament.name} (${res.tournament.matches.length} fixtures) is ready for kickoff.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to create tournament.',
      });
    } finally {
      setCreating(false);
    }
  };

  const nextMatchTargetId =
    activeTournament?.nextHumanMatchId ?? activeTournament?.nextPendingMatchId ?? null;

  return (
    <GameLayout title="Tournament Hub" hidePageHeader viewportLocked darkBackdrop>
      <div className="flex-1 min-h-0 flex flex-col bg-[#081529] text-white overflow-hidden">
        {/* Top Tournament Console Strip */}
        <div className="shrink-0 bg-[#0B1B33] border-b border-[#1F3352] px-2.5 sm:px-6 lg:px-8 py-2 sm:py-3">
          <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
            {/* Season Switcher */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 lg:pb-0 hud-scroll">
              {tournaments.map((t) => {
                const active = activeTournament?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTournament(t.id)}
                    className={`px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#D4AF37] text-[#0B1B33] border-[#D4AF37]'
                        : 'bg-[#081529] text-slate-200 border-[#243B61] hover:border-[#D4AF37]'
                    }`}
                  >
                    {t.cricketFormat} · {t.name}
                  </button>
                );
              })}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {activeTournament && !activeTournament.humanTeamKey && activeTournament.status === 'upcoming' && (
                <button
                  type="button"
                  onClick={handleEnroll}
                  disabled={enrolling}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-emerald-700 text-white font-display-sans font-bold text-xs px-3 sm:px-3.5 py-2 min-h-[38px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{enrolling ? 'Enrolling...' : 'Enroll My Franchise'}</span>
                </button>
              )}

              {nextMatchTargetId && (
                <button
                  type="button"
                  onClick={() => navigate(`/matches/${nextMatchTargetId}`)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 sm:px-4 py-2 min-h-[38px] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Play Next Match</span>
                </button>
              )}

              {activeTournament && activeTournament.nextPendingMatchId && (
                <button
                  type="button"
                  onClick={handleSimulateNext}
                  disabled={simulatingNext}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-3 sm:px-3.5 py-2 min-h-[38px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Zap className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>{simulatingNext ? 'Simulating...' : 'Sim Next Match'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] text-white font-display-sans font-semibold text-xs px-3 sm:px-3.5 py-2 min-h-[38px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>New Tournament</span>
              </button>
            </div>
          </div>
        </div>

        {/* Notices */}
        {notice && (
          <div className="shrink-0 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 pt-2 sm:pt-3">
            <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !activeTournament ? (
          <div className="flex-1 p-4 sm:p-6 max-w-2xl mx-auto w-full flex items-center">
            <LoadingStateBlock dark label="Loading Tournament Schedule & Standings..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 py-2.5 sm:py-4 gap-2.5 sm:gap-4 overflow-hidden">
            {/* Season Headline & Segmented Tabs */}
            <div className="shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-3 border-b border-[#1F3352] pb-2 sm:pb-3">
              <div className="min-w-0">
                <p className="font-display-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-[#D4AF37] truncate">
                  Online Competitive · {activeTournament.leagueName} · {activeTournament.seasonLabel} · {activeTournament.cricketFormat} ·{' '}
                  {activeTournament.status.replace('_', ' ').toUpperCase()}
                </p>
                <h1 className="font-editorial text-xl sm:text-3xl font-bold text-white truncate">
                  {activeTournament.name}
                </h1>
              </div>

              <div className="flex items-center gap-1 rounded-md bg-[#0B1B33] border border-[#1F3352] p-1 overflow-x-auto hud-scroll shrink-0">
                {(
                  [
                    { key: 'standings', label: 'Points Table', icon: Trophy },
                    { key: 'fixtures', label: `Fixtures (${activeTournament.matches.length})`, icon: Calendar },
                    { key: 'overview', label: 'Teams & Bracket', icon: Users },
                    { key: 'leaderboards', label: 'Caps & Stats', icon: Award },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTab(t.key)}
                      className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        active ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Champion Trophy Ceremony Strip */}
            {activeTournament.status === 'completed' && activeTournament.championTeamName && (
              <div className="shrink-0 rounded-lg bg-gradient-to-r from-[#13294B] via-[#0E2240] to-[#13294B] border border-[#D4AF37] px-3.5 sm:px-5 py-2.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-md bg-[#D4AF37] text-[#0B1B33] flex items-center justify-center shrink-0">
                    <Crown className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                      Tournament Champions Crowned
                    </p>
                    <p className="font-editorial text-lg sm:text-xl font-bold text-white">
                      {activeTournament.championTeamName}
                    </p>
                  </div>
                </div>
                {activeTournament.playerOfTournament && (
                  <div className="flex items-center gap-2.5 border-t sm:border-t-0 sm:border-l border-[#243B61] pt-2 sm:pt-0 sm:pl-4">
                    <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                    <div className="text-xs">
                      <p className="text-slate-300 uppercase font-display-sans text-[10px]">
                        Player of the Tournament
                      </p>
                      <p className="font-display-sans font-bold text-white tabular-nums">
                        {activeTournament.playerOfTournament.playerName} · {activeTournament.playerOfTournament.teamName} ({activeTournament.playerOfTournament.mvpPoints} MVP)
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab Viewport Container (Controlled Internal Scroll) */}
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1">
              {/* 1. POINTS TABLE */}
              {tab === 'standings' && (
                <div className="bg-[#0B1B33] border border-[#1F3352] rounded-lg overflow-hidden">
                  <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#1F3352] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <span className="font-display-sans font-semibold text-white">
                      Standings · Top {activeTournament.qualificationSlots} Qualify
                    </span>
                    <span className="font-mono-data text-[11px] tabular-nums">
                      Win {activeTournament.pointsConfig.win} pts · Tie/NR {activeTournament.pointsConfig.tie} pt · Tie-Breakers:{' '}
                      {activeTournament.tieBreakerOrder.map((tb) => tb.toUpperCase()).join(' / ')}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#081529] text-slate-400 font-display-sans uppercase text-[10px] tracking-wider border-b border-[#1F3352]">
                          <th className="py-2.5 px-3">Pos</th>
                          <th className="py-2.5 px-3">Franchise</th>
                          <th className="py-2.5 px-3 text-right">M</th>
                          <th className="py-2.5 px-3 text-right">W</th>
                          <th className="py-2.5 px-3 text-right">L</th>
                          <th className="py-2.5 px-3 text-right">T/NR</th>
                          {activeTournament.cricketFormat === 'Test' && (
                            <th className="py-2.5 px-3 text-right">D</th>
                          )}
                          <th className="py-2.5 px-3 text-right text-[#D4AF37]">Pts</th>
                          <th className="py-2.5 px-3 text-right">NRR</th>
                          <th className="py-2.5 px-3">Form</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F3352] tabular-nums">
                        {activeTournament.standings.map((row, idx) => {
                          const isHuman = row.controllerType === 'human';
                          const isCutoff = idx + 1 === activeTournament.qualificationSlots;
                          return (
                            <tr
                              key={row.teamKey}
                              className={`${
                                isHuman ? 'bg-[#1E40AF]/25' : 'hover:bg-[#0E2240]'
                              } ${isCutoff ? 'border-b-2 border-[#D4AF37]' : ''}`}
                            >
                              <td className="py-3 px-3 font-mono-data font-bold text-slate-200">
                                #{row.position}
                              </td>
                              <td className="py-3 px-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectedTeamKey(row.teamKey);
                                    setTab('overview');
                                  }}
                                  className="flex items-center gap-2.5 text-left hover:text-[#D4AF37] cursor-pointer"
                                >
                                  <span
                                    className="w-2.5 h-2.5 shrink-0"
                                    style={{ backgroundColor: row.accentHex }}
                                  />
                                  <span className="font-display-sans font-bold text-white">
                                    {row.franchiseName}
                                  </span>
                                  {isHuman && (
                                    <span className="text-[10px] font-display-sans font-bold uppercase text-[#D4AF37]">
                                      · You
                                    </span>
                                  )}
                                  {row.qualified && (
                                    <span className="text-[10px] font-mono-data text-emerald-400">
                                      [Q]
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="py-3 px-3 text-right font-mono-data">{row.matchesPlayed}</td>
                              <td className="py-3 px-3 text-right font-mono-data text-emerald-400">{row.wins}</td>
                              <td className="py-3 px-3 text-right font-mono-data text-rose-300">{row.losses}</td>
                              <td className="py-3 px-3 text-right font-mono-data">{row.tiesOrNr}</td>
                              {activeTournament.cricketFormat === 'Test' && (
                                <td className="py-3 px-3 text-right font-mono-data">{row.draws}</td>
                              )}
                              <td className="py-3 px-3 text-right font-mono-data font-bold text-[#D4AF37]">
                                {row.points}
                              </td>
                              <td
                                className={`py-3 px-3 text-right font-mono-data font-semibold ${
                                  row.netRunRate >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {row.netRunRate >= 0 ? `+${row.netRunRate.toFixed(3)}` : row.netRunRate.toFixed(3)}
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-1">
                                  {row.recentForm.length === 0 ? (
                                    <span className="text-slate-500">—</span>
                                  ) : (
                                    row.recentForm.map((f, i) => (
                                      <span
                                        key={`${row.teamKey}-f-${i}`}
                                        className={`w-5 h-5 flex items-center justify-center text-[10px] font-mono-data font-bold ${
                                          f === 'W'
                                            ? 'bg-[#16A34A] text-white'
                                            : f === 'L'
                                            ? 'bg-[#EF4444]/80 text-white'
                                            : 'bg-[#F59E0B] text-[#0B1B33]'
                                        }`}
                                      >
                                        {f}
                                      </span>
                                    ))
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 2. FIXTURES */}
              {tab === 'fixtures' && (
                <div className="space-y-3 sm:space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-1 rounded-md bg-[#0B1B33] border border-[#1F3352] p-1 overflow-x-auto hud-scroll">
                      {(
                        [
                          { key: 'all', label: 'All Fixtures' },
                          { key: 'upcoming', label: 'Upcoming' },
                          { key: 'completed', label: 'Completed' },
                          { key: 'mine', label: 'My Club' },
                          { key: 'playoffs', label: 'Playoffs' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setFixtureFilter(f.key)}
                          className={`px-2.5 sm:px-3 py-1.5 rounded text-xs font-display-sans font-semibold whitespace-nowrap cursor-pointer ${
                            fixtureFilter === f.key
                              ? 'bg-[#D4AF37] text-[#0B1B33]'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs text-slate-400 tabular-nums">
                      Showing {filteredMatches.length} of {activeTournament.matches.length} matches
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3.5">
                    {filteredMatches.map((m) => (
                      <FixtureCard
                        key={m.id}
                        match={m}
                        onEnter={() => navigate(`/matches/${m.id}`)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* 3. OVERVIEW, TEAMS & BRACKET */}
              {tab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5">
                  <div className="lg:col-span-7 space-y-3 sm:space-y-4">
                    <div className="bg-[#0B1B33] border border-[#1F3352] rounded-lg p-3 sm:p-4">
                      <div className="flex items-center justify-between border-b border-[#1F3352] pb-2 mb-3">
                        <h2 className="font-editorial text-base sm:text-lg font-bold text-white">
                          Participating Franchises ({activeTournament.teams.length})
                        </h2>
                        <span className="text-[11px] font-display-sans text-slate-400">
                          {TOURNAMENT_FORMAT_LABELS[activeTournament.tournamentFormat]}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                        {activeTournament.teams.map((tm) => {
                          const selected = inspectedTeam?.teamKey === tm.teamKey;
                          return (
                            <button
                              key={tm.teamKey}
                              type="button"
                              onClick={() => setInspectedTeamKey(tm.teamKey)}
                              className={`text-left rounded-md border p-3 sm:p-3.5 transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#13294B] border-[#D4AF37]'
                                  : 'bg-[#081529] border-[#1F3352] hover:border-[#3B82F6]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                                    style={{ backgroundColor: tm.accentHex }}
                                  />
                                  <span className="font-display-sans font-bold text-sm text-white truncate">
                                    {tm.franchiseName}
                                  </span>
                                </div>
                                <span className="text-[10px] font-display-sans uppercase text-[#D4AF37] shrink-0">
                                  {tm.controllerType === 'human' ? 'Player Club' : 'AI'}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-400 mt-1">
                                {tm.city} · {tm.groupName} · {tm.battingApproach} / {tm.bowlingApproach}
                              </p>
                              <div className="mt-2.5 grid grid-cols-4 gap-2 text-center rounded bg-[#0B1B33] p-2 text-[11px] tabular-nums">
                                <div>
                                  <p className="text-[9px] text-slate-400 uppercase">OVR</p>
                                  <p className="font-mono-data font-bold text-[#D4AF37]">{tm.overallRating}</p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-slate-400 uppercase">BAT</p>
                                  <p className="font-mono-data font-bold text-white">{tm.battingStrength}</p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-slate-400 uppercase">BWL</p>
                                  <p className="font-mono-data font-bold text-white">{tm.bowlingStrength}</p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-slate-400 uppercase">CHEM</p>
                                  <p className="font-mono-data font-bold text-emerald-400">{tm.chemistryScore}</p>
                                </div>
                              </div>
                              {tm.usingLoanFillersCount > 0 && (
                                <p className="mt-2 text-[10px] text-amber-300">
                                  Includes {tm.usingLoanFillersCount} academy loan players to complete Matchday XI.
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Playoff Bracket Progression */}
                    <div className="bg-[#0B1B33] border border-[#1F3352] rounded-lg p-3 sm:p-4">
                      <h2 className="font-editorial text-base sm:text-lg font-bold text-white border-b border-[#1F3352] pb-2 mb-3">
                        Playoff Qualification &amp; Knockout Bracket
                      </h2>
                      {activeTournament.matches.some((m) => m.isPlayoffMatch) ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {activeTournament.matches
                            .filter((m) => m.isPlayoffMatch)
                            .map((pm) => (
                              <FixtureCard
                                key={pm.id}
                                match={pm}
                                onEnter={() => navigate(`/matches/${pm.id}`)}
                              />
                            ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Top {activeTournament.qualificationSlots} teams at the end of the league stage qualify
                          for the Semi-Finals and Championship Final automatically once all league matches finish.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Selected Team XI Inspector */}
                  <div className="lg:col-span-5 bg-[#0B1B33] border border-[#1F3352] rounded-lg p-3 sm:p-4">
                    <h2 className="font-editorial text-base sm:text-lg font-bold text-white border-b border-[#1F3352] pb-2 mb-3">
                      {inspectedTeam
                        ? `${inspectedTeam.franchiseName} · Matchday XI`
                        : 'Select a Franchise to Inspect XI'}
                    </h2>
                    {!inspectedTeam ? (
                      <p className="text-xs text-slate-400">
                        Click any franchise card on the left or in the Points Table to inspect its Playing XI,
                        batting order, captaincy, and player ratings.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#1F3352] text-xs">
                        {inspectedTeam.playingXI.map((p) => (
                          <div key={p.playerId} className="py-2 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-display-sans font-semibold text-white truncate">
                                <span className="font-mono-data text-slate-400 mr-2">#{p.battingOrder}</span>
                                {p.fullName}
                                {p.isCaptain && <span className="text-[#D4AF37] ml-1.5">(C)</span>}
                                {p.isWicketkeeper && <span className="text-sky-400 ml-1">(WK)</span>}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {p.primaryRole} · {p.nationality}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 font-mono-data shrink-0 tabular-nums">
                              <span className="text-slate-300">BAT {p.battingRating}</span>
                              <span className="text-slate-300">BWL {p.bowlingRating}</span>
                              <span className="text-[#D4AF37] font-bold">OVR {p.overallRating}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. CAPS & LEADERBOARDS */}
              {tab === 'leaderboards' && (
                <div className="bg-[#0B1B33] border border-[#1F3352] rounded-lg p-3 sm:p-4 space-y-3 sm:space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-[#1F3352] pb-2.5 sm:pb-3">
                    <div className="flex items-center gap-1 rounded-md bg-[#081529] border border-[#1F3352] p-1 overflow-x-auto hud-scroll">
                      {(
                        [
                          { key: 'runs', label: 'Orange Cap (Runs)' },
                          { key: 'wickets', label: 'Purple Cap (Wickets)' },
                          { key: 'mvp', label: 'MVP Race' },
                          { key: 'totals', label: 'Highest Team Totals' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => setStatTab(st.key)}
                          className={`px-2.5 sm:px-3 py-1.5 rounded text-xs font-display-sans font-semibold whitespace-nowrap cursor-pointer ${
                            statTab === st.key
                              ? 'bg-[#D4AF37] text-[#0B1B33]'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {statTab === 'totals' ? (
                    <div className="divide-y divide-[#1F3352]">
                      {activeTournament.leaderboards.highestTeamTotals.length === 0 ? (
                        <p className="py-6 text-xs text-slate-400">
                          Simulate matches to record team innings totals.
                        </p>
                      ) : (
                        activeTournament.leaderboards.highestTeamTotals.map((tot, idx) => (
                          <div
                            key={`${tot.matchId}-${idx}`}
                            className="py-3 flex items-center justify-between gap-4 text-xs"
                          >
                            <div>
                              <p className="font-display-sans font-bold text-white">
                                #{idx + 1} · {tot.teamName}
                              </p>
                              <p className="text-slate-400">vs {tot.opponentName}</p>
                            </div>
                            <div className="flex items-center gap-4">
                              <span className="font-mono-data font-bold text-base text-[#D4AF37] tabular-nums">
                                {tot.scoreDisplay}
                              </span>
                              <button
                                type="button"
                                onClick={() => navigate(`/matches/${tot.matchId}`)}
                                className="text-sky-400 hover:underline font-display-sans font-semibold cursor-pointer"
                              >
                                Scorecard
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#081529] text-slate-400 font-display-sans uppercase text-[10px] border-b border-[#1F3352]">
                            <th className="py-2.5 px-3">Rank</th>
                            <th className="py-2.5 px-3">Player</th>
                            <th className="py-2.5 px-3">Franchise</th>
                            <th className="py-2.5 px-3 text-right">Mat</th>
                            <th className="py-2.5 px-3 text-right">Runs</th>
                            <th className="py-2.5 px-3 text-right">HS</th>
                            <th className="py-2.5 px-3 text-right">SR</th>
                            <th className="py-2.5 px-3 text-right">Wkts</th>
                            <th className="py-2.5 px-3 text-right">Econ</th>
                            <th className="py-2.5 px-3 text-right text-[#D4AF37]">MVP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1F3352] tabular-nums">
                          {(statTab === 'runs'
                            ? activeTournament.leaderboards.leadingRunScorers
                            : statTab === 'wickets'
                            ? activeTournament.leaderboards.leadingWicketTakers
                            : activeTournament.leaderboards.mvpLeaders
                          ).length === 0 ? (
                            <tr>
                              <td colSpan={10} className="py-6 px-3 text-center text-slate-400">
                                No completed innings stats recorded yet. Simulate matches to populate caps.
                              </td>
                            </tr>
                          ) : (
                            (statTab === 'runs'
                              ? activeTournament.leaderboards.leadingRunScorers
                              : statTab === 'wickets'
                              ? activeTournament.leaderboards.leadingWicketTakers
                              : activeTournament.leaderboards.mvpLeaders
                            ).map((row, idx) => (
                              <tr key={`${row.playerId}-${row.teamKey}`} className="hover:bg-[#0E2240]">
                                <td className="py-2.5 px-3 font-mono-data font-bold text-[#D4AF37]">
                                  #{idx + 1}
                                </td>
                                <td className="py-2.5 px-3">
                                  <p className="font-display-sans font-bold text-white">{row.playerName}</p>
                                  <p className="text-[10px] text-slate-400">{row.primaryRole}</p>
                                </td>
                                <td className="py-2.5 px-3 text-slate-300">{row.teamName}</td>
                                <td className="py-2.5 px-3 text-right font-mono-data">{row.matches}</td>
                                <td className="py-2.5 px-3 text-right font-mono-data font-bold text-white">
                                  {row.runs}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-data">{row.highestScore}</td>
                                <td className="py-2.5 px-3 text-right font-mono-data">{row.strikeRate}</td>
                                <td className="py-2.5 px-3 text-right font-mono-data font-bold text-emerald-400">
                                  {row.wickets}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono-data">{row.economy}</td>
                                <td className="py-2.5 px-3 text-right font-mono-data font-bold text-[#D4AF37]">
                                  {row.mvpPoints}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create New Tournament Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Custom Tournament"
        >
          <div className="bg-[#0B1B33] text-white border border-[#243B61] rounded-xl overflow-hidden w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl">
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[#1F3352] flex items-center justify-between">
              <div>
                <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Custom Season Builder
                </p>
                <h2 className="font-editorial text-lg sm:text-xl font-bold">Launch New Tournament</h2>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="text-slate-300 hover:text-white p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTournament} className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto hud-scroll">
              <div>
                <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                  Tournament Name
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Champions Premier Cup"
                  className="w-full rounded-md bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] px-3 py-2 text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Cricket Format
                  </label>
                  <select
                    value={newCricketFormat}
                    onChange={(e) => setNewCricketFormat(e.target.value as CricketFormat)}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value="T20">T20 (20 Overs)</option>
                    <option value="T10">T10 (10 Overs)</option>
                    <option value="ODI">ODI (50 Overs)</option>
                    <option value="Test">Test Match (4 Innings)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    League Circuit
                  </label>
                  <select
                    value={newLeagueCode}
                    onChange={(e) => setNewLeagueCode(e.target.value)}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    {GLOBAL_LEAGUES_PREVIEW.map((lg) => (
                      <option key={lg.code} value={lg.code}>
                        {lg.code} · {lg.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Structure
                  </label>
                  <select
                    value={newTournamentFormat}
                    onChange={(e) => setNewTournamentFormat(e.target.value as TournamentFormat)}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value="league_playoffs">League + Playoffs</option>
                    <option value="round_robin">Single Round-Robin</option>
                    <option value="double_round_robin">Double Round-Robin</option>
                    <option value="group_stage">Group Stage + Playoffs</option>
                    <option value="semi_final_final">Semi-Finals &amp; Final</option>
                  </select>
                </div>

                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Participating Teams
                  </label>
                  <select
                    value={newTeamCount}
                    onChange={(e) => {
                      const cnt = Number(e.target.value);
                      setNewTeamCount(cnt);
                      if (newQualSlots > cnt) setNewQualSlots(cnt);
                    }}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value={4}>4 Teams</option>
                    <option value={6}>6 Teams</option>
                    <option value={8}>8 Teams</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Playoff Slots
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={newTeamCount}
                    value={newQualSlots}
                    onChange={(e) => setNewQualSlots(Number(e.target.value))}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-2.5 sm:px-3 py-2 text-white font-mono-data"
                  />
                </div>
                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Win Points
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newWinPoints}
                    onChange={(e) => setNewWinPoints(Number(e.target.value))}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-2.5 sm:px-3 py-2 text-white font-mono-data"
                  />
                </div>
                <div>
                  <label className="block font-display-sans font-semibold text-slate-200 mb-1">
                    Tie/NR Points
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={newTiePoints}
                    onChange={(e) => setNewTiePoints(Number(e.target.value))}
                    className="w-full rounded-md bg-[#081529] border border-[#243B61] px-2.5 sm:px-3 py-2 text-white font-mono-data"
                  />
                </div>
              </div>

              <div className="pt-2.5 border-t border-[#1F3352] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-md border border-[#243B61] text-slate-300 px-4 py-2 min-h-[38px] font-display-sans font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] px-4 sm:px-5 py-2 min-h-[38px] font-display-sans font-bold cursor-pointer disabled:opacity-60"
                >
                  {creating ? 'Generating Fixtures...' : 'Create & Generate Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </GameLayout>
  );
}

function FixtureCard({
  match,
  onEnter,
}: {
  match: TournamentMatchSummary;
  onEnter: () => void;
}) {
  const completed = match.status === 'completed';
  const live = match.status === 'in_progress' || match.status === 'toss';

  return (
    <div
      className={`rounded-lg border p-3 sm:p-4 flex flex-col justify-between gap-2.5 sm:gap-3 ${
        match.involvesHuman
          ? 'bg-[#0E2240] border-[#D4AF37]/60'
          : 'bg-[#0B1B33] border-[#1F3352]'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-[11px] font-display-sans">
          <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
            {match.stageLabel} · Match #{match.matchNumber}
          </span>
          <span
            className={`font-semibold uppercase ${
              completed ? 'text-emerald-400' : live ? 'text-amber-300' : 'text-slate-400'
            }`}
          >
            {completed ? 'Completed' : live ? 'In Progress' : 'Scheduled'}
          </span>
        </div>

        <div className="mt-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: match.homeAccentHex }} />
              <span
                className={`font-display-sans font-bold text-sm truncate ${
                  match.winnerTeamKey === match.homeTeamKey ? 'text-[#D4AF37]' : 'text-white'
                }`}
              >
                {match.homeTeamName}
              </span>
            </div>
            <span className="font-mono-data font-bold text-sm text-white tabular-nums shrink-0">
              {match.homeScoreDisplay || '—'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: match.awayAccentHex }} />
              <span
                className={`font-display-sans font-bold text-sm truncate ${
                  match.winnerTeamKey === match.awayTeamKey ? 'text-[#D4AF37]' : 'text-white'
                }`}
              >
                {match.awayTeamName}
              </span>
            </div>
            <span className="font-mono-data font-bold text-sm text-white tabular-nums shrink-0">
              {match.awayScoreDisplay || '—'}
            </span>
          </div>
        </div>

        <p className="mt-2 text-[11px] text-slate-400">
          {match.venueName} · {match.pitchType} · {match.weatherCondition}
        </p>

        {match.resultSummary && (
          <p className="mt-1.5 text-xs font-display-sans font-semibold text-emerald-300">
            {match.resultSummary}
          </p>
        )}
      </div>

      <div className="pt-2 border-t border-[#1F3352] flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400 truncate">
          {match.playerOfMatchName ? `POTM: ${match.playerOfMatchName}` : match.involvesHuman ? 'Your Franchise Match' : 'AI Fixture'}
        </span>
        <button
          type="button"
          onClick={onEnter}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 py-1.5 min-h-[34px] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{completed ? 'Scorecard' : live ? 'Resume Match' : 'Match Center'}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
