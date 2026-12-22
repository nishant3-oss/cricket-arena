import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../../data/phase01Catalog.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import type {
  CricketFormat,
  MatchCenterState,
  TournamentFormat,
  TournamentRecord,
  TournamentTieBreaker,
} from '../../types/domain.ts';

export function AdminTournamentsPage() {
  const { admin } = useAuth();
  const [tournaments, setTournaments] = useState<TournamentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Create form state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSeason, setNewSeason] = useState('Season II');
  const [newLeague, setNewLeague] = useState('AUS');
  const [newFormat, setNewFormat] = useState<CricketFormat>('T20');
  const [newStructure, setNewStructure] = useState<TournamentFormat>('league_playoffs');
  const [newTeams, setNewTeams] = useState(4);
  const [newQualSlots, setNewQualSlots] = useState(4);
  const [newWinPts, setNewWinPts] = useState(2);
  const [newTiePts, setNewTiePts] = useState(1);

  // Rule editor state for selected tournament
  const [editQualSlots, setEditQualSlots] = useState(4);
  const [editWinPts, setEditWinPts] = useState(2);
  const [editTiePts, setEditTiePts] = useState(1);
  const [editTiePrimary, setEditTiePrimary] = useState<TournamentTieBreaker>('nrr');

  // Match audit modal
  const [auditMatch, setAuditMatch] = useState<MatchCenterState | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('tournaments.manage');

  const loadTournaments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tournaments: TournamentRecord[] }>('/api/admin/tournaments');
      setTournaments(res.tournaments);
      if (res.tournaments.length > 0) {
        setSelectedId((prev) =>
          prev && res.tournaments.some((t) => t.id === prev) ? prev : res.tournaments[0].id,
        );
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load tournaments.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTournaments();
  }, [loadTournaments]);

  const selectedTournament = useMemo(
    () => tournaments.find((t) => t.id === selectedId) ?? tournaments[0] ?? null,
    [tournaments, selectedId],
  );

  useEffect(() => {
    if (selectedTournament) {
      setEditQualSlots(selectedTournament.qualificationSlots);
      setEditWinPts(selectedTournament.pointsConfig.win);
      setEditTiePts(selectedTournament.pointsConfig.tie);
      setEditTiePrimary(selectedTournament.tieBreakerOrder[0] ?? 'nrr');
    }
  }, [selectedTournament]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ tournament: TournamentRecord }>('/api/admin/tournaments', {
        method: 'POST',
        body: {
          name: newName.trim(),
          seasonLabel: newSeason.trim() || 'Season I',
          leagueCode: newLeague,
          cricketFormat: newFormat,
          tournamentFormat: newStructure,
          teamCount: newTeams,
          qualificationSlots: Math.min(newQualSlots, newTeams),
          winPoints: newWinPts,
          tiePoints: newTiePts,
        },
      });
      setTournaments((prev) => [res.tournament, ...prev]);
      setSelectedId(res.tournament.id);
      setCreateOpen(false);
      setNewName('');
      setNotice({
        type: 'success',
        title: 'Tournament Created',
        message: `${res.tournament.name} (${res.tournament.code}) initialized with ${res.tournament.matches.length} fixtures.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to create tournament.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRules = async () => {
    if (!selectedTournament) return;
    setSaving(true);
    setNotice(null);
    const tieOrder: TournamentTieBreaker[] = [
      editTiePrimary,
      ...(['nrr', 'head_to_head', 'wins'] as TournamentTieBreaker[]).filter(
        (tb) => tb !== editTiePrimary,
      ),
    ];
    try {
      const res = await apiRequest<{ tournament: TournamentRecord }>(
        `/api/admin/tournaments/${selectedTournament.id}`,
        {
          method: 'PATCH',
          body: {
            qualificationSlots: editQualSlots,
            pointsConfig: {
              ...selectedTournament.pointsConfig,
              win: editWinPts,
              tie: editTiePts,
              nr: editTiePts,
            },
            tieBreakerOrder: tieOrder,
          },
        },
      );
      setTournaments((prev) => prev.map((t) => (t.id === res.tournament.id ? res.tournament : t)));
      setNotice({
        type: 'success',
        message: `Updated points & qualification rules for ${res.tournament.name}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save tournament rules.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateFixtures = async () => {
    if (!selectedTournament) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ tournament: TournamentRecord }>(
        `/api/admin/tournaments/${selectedTournament.id}/generate-fixtures`,
        { method: 'POST' },
      );
      setTournaments((prev) => prev.map((t) => (t.id === res.tournament.id ? res.tournament : t)));
      setNotice({
        type: 'success',
        message: `Regenerated ${res.tournament.matches.length} fixtures for ${res.tournament.name}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Cannot regenerate fixtures after matches have started.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!selectedTournament) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ tournament: TournamentRecord }>(
        `/api/admin/tournaments/${selectedTournament.id}/archive`,
        { method: 'POST' },
      );
      setTournaments((prev) => prev.map((t) => (t.id === res.tournament.id ? res.tournament : t)));
      setNotice({
        type: 'warning',
        message: `${res.tournament.name} has been archived.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to archive tournament.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInspectMatch = async (matchId: string) => {
    setAuditLoading(true);
    try {
      const res = await apiRequest<{ match: MatchCenterState }>(`/api/admin/matches/${matchId}`);
      setAuditMatch(res.match);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load match audit dossier.',
      });
    } finally {
      setAuditLoading(false);
    }
  };

  const handleVerifyLock = async (matchId: string) => {
    try {
      await apiRequest(`/api/admin/matches/${matchId}`, { method: 'PATCH', body: {} });
      setNotice({
        type: 'info',
        message: 'Match is still pre-completion and unlocked.',
      });
    } catch (err) {
      setNotice({
        type: 'warning',
        title: 'Immutability Enforced (409)',
        message: err instanceof ApiError ? err.message : 'Completed match results are locked.',
      });
    }
  };

  return (
    <AdminLayout sectionTitle="Tournament Governance" breadcrumb="Game Management / Tournaments">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-300 max-w-2xl">
            Manage seasonal competitions across T20, T10, ODI, and Test formats, configure ICC points and NRR
            tie-breakers, regenerate unplayed schedules, and audit locked match scorecards.
          </p>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Tournament</span>
            </button>
          )}
        </div>

        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading ? (
          <LoadingStateBlock dark label="Loading tournament governance directory..." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Tournament Directory */}
            <EditorialCard dark className="lg:col-span-4 p-4 space-y-2 max-h-[75vh] overflow-y-auto">
              <p className="font-display-sans text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] pb-2 border-b border-[#1F3352]">
                All Tournaments ({tournaments.length})
              </p>
              {tournaments.map((t) => {
                const active = selectedTournament?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#13294B] border-[#D4AF37]'
                        : 'bg-[#0B1B33] border-[#1F3352] hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-data">
                      <span className="text-[#D4AF37] font-bold">
                        {t.code} · {t.cricketFormat}
                      </span>
                      <span className="uppercase text-slate-300">{t.status.replace('_', ' ')}</span>
                    </div>
                    <p className="font-display-sans font-bold text-sm text-white mt-1 truncate">{t.name}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      {t.teams.length} Teams · {t.matches.filter((m) => m.status === 'completed').length}/
                      {t.matches.length} Matches Completed
                    </p>
                  </button>
                );
              })}
            </EditorialCard>

            {/* Right Selected Tournament Governance */}
            {selectedTournament && (
              <div className="lg:col-span-8 space-y-5">
                <EditorialCard dark className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1F3352] pb-3">
                    <div>
                      <p className="font-mono-data text-[11px] text-[#D4AF37]">
                        {selectedTournament.code} · {selectedTournament.leagueName} ·{' '}
                        {selectedTournament.cricketFormat}
                      </p>
                      <h2 className="font-editorial text-2xl font-bold text-white mt-0.5">
                        {selectedTournament.name}
                      </h2>
                      {selectedTournament.championTeamName && (
                        <p className="text-xs text-emerald-400 font-display-sans font-semibold mt-1">
                          Champion: {selectedTournament.championTeamName}
                        </p>
                      )}
                    </div>

                    {canManage && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleRegenerateFixtures}
                          disabled={saving}
                          className="inline-flex items-center gap-1.5 border border-[#293852] hover:border-[#D4AF37] text-slate-200 text-xs font-display-sans font-semibold px-3 py-2 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Regenerate Fixtures</span>
                        </button>
                        {selectedTournament.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={handleArchive}
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 border border-[#EF4444]/40 text-rose-300 hover:bg-[#EF4444]/15 text-xs font-display-sans font-semibold px-3 py-2 cursor-pointer disabled:opacity-50"
                          >
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Archive</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Rulebook Editor */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs items-end">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Playoff Slots</label>
                      <input
                        type="number"
                        min={2}
                        max={selectedTournament.teams.length}
                        value={editQualSlots}
                        onChange={(e) => setEditQualSlots(Number(e.target.value))}
                        className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Win Points</label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={editWinPts}
                        onChange={(e) => setEditWinPts(Number(e.target.value))}
                        className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tie / NR Points</label>
                      <input
                        type="number"
                        min={0}
                        max={6}
                        value={editTiePts}
                        onChange={(e) => setEditTiePts(Number(e.target.value))}
                        className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Primary Tie-Breaker</label>
                      <select
                        value={editTiePrimary}
                        onChange={(e) => setEditTiePrimary(e.target.value as TournamentTieBreaker)}
                        className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                      >
                        <option value="nrr">Net Run Rate (NRR)</option>
                        <option value="head_to_head">Head-to-Head</option>
                        <option value="wins">Total Wins</option>
                      </select>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveRules}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs px-4 py-2 cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save Tournament Rules</span>
                      </button>
                    </div>
                  )}
                </EditorialCard>

                {/* Fixtures & Match Integrity Table */}
                <EditorialCard dark className="p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-2.5">
                    <h3 className="font-editorial text-lg font-bold text-white">
                      Matches &amp; Result Lock Audit ({selectedTournament.matches.length})
                    </h3>
                    <Trophy className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  </div>

                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#081529] text-slate-400 font-display-sans uppercase text-[10px] border-b border-[#1F3352]">
                          <th className="py-2 px-2.5">#</th>
                          <th className="py-2 px-2.5">Fixture</th>
                          <th className="py-2 px-2.5">Stage</th>
                          <th className="py-2 px-2.5">Status</th>
                          <th className="py-2 px-2.5">Result</th>
                          <th className="py-2 px-2.5 text-right">Audit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F3352] tabular-nums">
                        {selectedTournament.matches.map((m) => (
                          <tr key={m.id} className="hover:bg-[#0E2240]">
                            <td className="py-2 px-2.5 font-mono-data text-slate-400">#{m.matchNumber}</td>
                            <td className="py-2 px-2.5 font-display-sans font-semibold text-white">
                              {m.homeTeamName} vs {m.awayTeamName}
                            </td>
                            <td className="py-2 px-2.5 text-slate-300">{m.stageLabel}</td>
                            <td className="py-2 px-2.5 uppercase font-mono-data text-[11px]">
                              <span
                                className={
                                  m.status === 'completed'
                                    ? 'text-emerald-400'
                                    : m.status === 'in_progress'
                                    ? 'text-amber-300'
                                    : 'text-slate-400'
                                }
                              >
                                {m.status}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 text-slate-300 max-w-xs truncate">
                              {m.resultSummary || `${m.venueName} (${m.pitchType})`}
                            </td>
                            <td className="py-2 px-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => void handleInspectMatch(m.id)}
                                disabled={auditLoading}
                                className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline font-display-sans font-semibold cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Inspect</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </EditorialCard>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Tournament Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0B1B33] text-white border border-[#243B61] w-full max-w-lg shadow-2xl">
            <div className="px-5 py-4 border-b border-[#1F3352] flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold">Create Official Tournament</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-200 mb-1">Tournament Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Sovereign Trophy Season II"
                  className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Season Label</label>
                  <input
                    type="text"
                    value={newSeason}
                    onChange={(e) => setNewSeason(e.target.value)}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">League</label>
                  <select
                    value={newLeague}
                    onChange={(e) => setNewLeague(e.target.value)}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    {GLOBAL_LEAGUES_PREVIEW.map((lg) => (
                      <option key={lg.code} value={lg.code}>
                        {lg.code} · {lg.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Format</label>
                  <select
                    value={newFormat}
                    onChange={(e) => setNewFormat(e.target.value as CricketFormat)}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value="T20">T20</option>
                    <option value="T10">T10</option>
                    <option value="ODI">ODI</option>
                    <option value="Test">Test</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Structure</label>
                  <select
                    value={newStructure}
                    onChange={(e) => setNewStructure(e.target.value as TournamentFormat)}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value="league_playoffs">League + Playoffs</option>
                    <option value="round_robin">Round-Robin</option>
                    <option value="double_round_robin">Double Round-Robin</option>
                    <option value="group_stage">Group Stage</option>
                    <option value="semi_final_final">Semi-Finals &amp; Final</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Teams</label>
                  <select
                    value={newTeams}
                    onChange={(e) => setNewTeams(Number(e.target.value))}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white"
                  >
                    <option value={4}>4 Teams</option>
                    <option value={6}>6 Teams</option>
                    <option value={8}>8 Teams</option>
                    <option value={10}>10 Teams (IPL)</option>
                    <option value={12}>12 Teams</option>
                    <option value={14}>14 Teams</option>
                    <option value={16}>16 Teams</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Playoff Slots</label>
                  <input
                    type="number"
                    min={2}
                    max={newTeams}
                    value={newQualSlots}
                    onChange={(e) => setNewQualSlots(Number(e.target.value))}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Win Pts</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newWinPts}
                    onChange={(e) => setNewWinPts(Number(e.target.value))}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1">Tie Pts</label>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={newTiePts}
                    onChange={(e) => setNewTiePts(Number(e.target.value))}
                    className="w-full bg-[#081529] border border-[#243B61] px-3 py-2 text-white font-mono-data"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#1F3352]">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="border border-[#243B61] px-4 py-2 text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#D4AF37] text-[#0B1B33] font-bold px-5 py-2 cursor-pointer"
                >
                  {saving ? 'Creating...' : 'Create Tournament'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Match Audit Modal */}
      {auditMatch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#0B1B33] text-white border border-[#243B61] w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[#1F3352] flex items-center justify-between shrink-0">
              <div>
                <p className="font-mono-data text-[11px] text-[#D4AF37]">
                  Match Audit · Seed {auditMatch.deterministicSeed} · {auditMatch.cricketFormat}
                </p>
                <h3 className="font-editorial text-xl font-bold">
                  {auditMatch.homeTeam.franchiseName} vs {auditMatch.awayTeam.franchiseName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuditMatch(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#081529] border border-[#1F3352] p-3">
                <div className="flex items-center gap-2">
                  <Lock
                    className={`w-4 h-4 ${auditMatch.isResultLocked ? 'text-emerald-400' : 'text-amber-300'}`}
                    aria-hidden="true"
                  />
                  <span>
                    Integrity Status:{' '}
                    <strong className="text-white">
                      {auditMatch.isResultLocked ? 'COMPLETED & LOCKED' : auditMatch.status.toUpperCase()}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleVerifyLock(auditMatch.id)}
                  className="inline-flex items-center gap-1 border border-[#243B61] hover:border-[#D4AF37] px-3 py-1.5 text-[11px] font-semibold text-slate-200 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Test Result Lock Guard</span>
                </button>
              </div>

              {auditMatch.resultSummary && (
                <p className="font-display-sans font-bold text-sm text-emerald-400">
                  {auditMatch.resultSummary}
                </p>
              )}

              {auditMatch.innings.map((inn) => (
                <div key={inn.inningsNumber} className="bg-[#081529] border border-[#1F3352] p-3 space-y-1.5">
                  <p className="font-display-sans font-bold text-white">
                    Innings {inn.inningsNumber}: {inn.battingTeamName} — {inn.totalRuns}/{inn.wicketsLost} (
                    {inn.oversDisplay} ov)
                  </p>
                  <p className="text-slate-400">
                    Top Scorers:{' '}
                    {[...inn.battingCard]
                      .sort((a, b) => b.runs - a.runs)
                      .slice(0, 3)
                      .map((b) => `${b.playerName} ${b.runs}(${b.balls})`)
                      .join(', ')}
                  </p>
                  <p className="text-slate-400">
                    Top Bowlers:{' '}
                    {[...inn.bowlingCard]
                      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
                      .slice(0, 3)
                      .map((bw) => `${bw.playerName} ${bw.wickets}/${bw.runsConceded} (${bw.oversDisplay})`)
                      .join(', ')}
                  </p>
                </div>
              ))}

              {auditMatch.simulationLog.length > 0 && (
                <div className="bg-[#081529] border border-[#1F3352] p-3">
                  <p className="font-display-sans font-bold text-[#D4AF37] mb-2">Engine Log</p>
                  <ul className="space-y-1 text-slate-300 font-mono-data text-[11px]">
                    {auditMatch.simulationLog.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
