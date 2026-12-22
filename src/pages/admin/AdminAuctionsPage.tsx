import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Gavel, Pause, Play, Plus, RefreshCw, Square, X } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import {
  formatAuctionMoney,
  getPursePresetsForCurrency,
  SUPPORTED_AUCTION_CURRENCIES,
} from '../../lib/auctionRules.ts';
import type { AuctionRoomState, AuctionRoomSummary } from '../../types/domain.ts';

export function AdminAuctionsPage() {
  const { admin } = useAuth();
  const isSuperAdmin = admin?.roleSlug === 'super_admin';
  const [auctions, setAuctions] = useState<AuctionRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [inspectRoom, setInspectRoom] = useState<AuctionRoomState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingEconomy, setSavingEconomy] = useState(false);
  const [economyCurrency, setEconomyCurrency] = useState<string>('INR');
  const [economyPurseDraft, setEconomyPurseDraft] = useState<string>('');
  const [franchisePurseDrafts, setFranchisePurseDrafts] = useState<Record<string, string>>({});
  const [teamNameDrafts, setTeamNameDrafts] = useState<Record<string, string>>({});
  const [teamCityDrafts, setTeamCityDrafts] = useState<Record<string, string>>({});
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCity, setNewTeamCity] = useState('');

  const loadAuctions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ auctions: AuctionRoomSummary[] }>('/api/admin/auctions');
      setAuctions(res.auctions);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load auctions.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuctions();
  }, [loadAuctions]);

  const syncEconomyDrafts = (room: AuctionRoomState) => {
    setEconomyCurrency(room.rules.currency);
    setEconomyPurseDraft(String(room.rules.startingPurse));
    const purseMap: Record<string, string> = {};
    const nameMap: Record<string, string> = {};
    const cityMap: Record<string, string> = {};
    for (const f of room.franchises) {
      purseMap[f.id] = String(f.remainingPurse);
      nameMap[f.id] = f.franchiseName;
      cityMap[f.id] = f.city;
    }
    setFranchisePurseDrafts(purseMap);
    setTeamNameDrafts(nameMap);
    setTeamCityDrafts(cityMap);
  };

  const handleInspect = async (id: string) => {
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(`/api/admin/auctions/${id}`);
      setInspectRoom(res.room);
      syncEconomyDrafts(res.room);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to inspect room.',
      });
    }
  };

  const handleSaveEconomy = async (patch: {
    currency?: string;
    startingPurse?: number;
    franchisePurseOverrides?: Record<string, number>;
  }) => {
    if (!inspectRoom) return;
    setSavingEconomy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(
        `/api/admin/auctions/${inspectRoom.summary.id}/economy`,
        { method: 'PATCH', body: patch },
      );
      setInspectRoom(res.room);
      syncEconomyDrafts(res.room);
      await loadAuctions();
      setNotice({
        type: 'success',
        message: `Updated economy for ${res.room.summary.roomCode} (${res.room.rules.currency}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update room economy.',
      });
    } finally {
      setSavingEconomy(false);
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectRoom) return;
    const trimmed = newTeamName.trim();
    if (trimmed.length < 2) return;
    setSavingEconomy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(
        `/api/admin/auctions/${inspectRoom.summary.id}/franchises`,
        {
          method: 'POST',
          body: {
            franchiseName: trimmed,
            city: newTeamCity.trim() || undefined,
          },
        },
      );
      setInspectRoom(res.room);
      syncEconomyDrafts(res.room);
      setNewTeamName('');
      setNewTeamCity('');
      await loadAuctions();
      setNotice({
        type: 'success',
        message: `Added team "${trimmed}" to room ${res.room.summary.roomCode}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to add team.',
      });
    } finally {
      setSavingEconomy(false);
    }
  };

  const handleRenameTeam = async (franchiseId: string) => {
    if (!inspectRoom) return;
    const nextName = (teamNameDrafts[franchiseId] ?? '').trim();
    const nextCity = (teamCityDrafts[franchiseId] ?? '').trim();
    if (nextName.length < 2) return;
    setSavingEconomy(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(
        `/api/admin/auctions/${inspectRoom.summary.id}/franchises/${franchiseId}`,
        {
          method: 'PATCH',
          body: {
            franchiseName: nextName,
            city: nextCity || undefined,
          },
        },
      );
      setInspectRoom(res.room);
      syncEconomyDrafts(res.room);
      await loadAuctions();
      setNotice({
        type: 'success',
        message: `Updated team name to "${nextName}".`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to rename team.',
      });
    } finally {
      setSavingEconomy(false);
    }
  };

  const handleAdminAction = async (id: string, action: 'pause' | 'resume' | 'complete') => {
    setBusyId(id);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(`/api/admin/auctions/${id}/${action}`, {
        method: 'POST',
      });
      await loadAuctions();
      if (inspectRoom && inspectRoom.summary.id === id) {
        setInspectRoom(res.room);
      }
      setNotice({
        type: 'success',
        message: `Room ${res.room.summary.roomCode} updated (${res.room.summary.status}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to execute auction action.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = auctions.filter((a) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'live') return a.status === 'in_progress' || a.status === 'paused';
    return a.status === statusFilter;
  });

  return (
    <AdminLayout sectionTitle="Auction Engine Governance" breadcrumb="Auctions">
      <div className="space-y-6">
        <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All (${auctions.length})` },
              {
                id: 'live',
                label: `Active / Paused (${auctions.filter((a) => a.status === 'in_progress' || a.status === 'paused').length})`,
              },
              { id: 'lobby', label: `Lobbies (${auctions.filter((a) => a.status === 'lobby').length})` },
              { id: 'completed', label: `Completed (${auctions.filter((a) => a.status === 'completed').length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-2 text-xs font-display-sans font-semibold border transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B1B33]'
                    : 'bg-[#0B1B33] border-[#1F3352] text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadAuctions()}
            className="inline-flex items-center gap-1.5 border border-[#1F3352] bg-[#0B1B33] hover:border-[#D4AF37] text-slate-200 font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
            <span>Refresh Rooms</span>
          </button>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading live & completed auction rooms..." />
        ) : filtered.length === 0 ? (
          <EditorialCard dark className="p-8 text-center">
            <Gavel className="w-8 h-8 text-[#D4AF37] mx-auto mb-3 opacity-80" aria-hidden="true" />
            <p className="font-display-sans font-semibold text-white">
              No auction rooms match this filter yet
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Solo, Multiplayer, and Challenge rooms started in the main game appear here in real time.
            </p>
          </EditorialCard>
        ) : (
          <EditorialCard dark className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1F3352] text-[11px] font-display-sans uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Room & Code</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Host</th>
                  <th className="py-3 px-4">Progress</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3352] text-xs text-slate-200">
                {filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-[#10233F]">
                    <td className="py-3.5 px-4">
                      <p className="font-display-sans font-bold text-white">{a.title}</p>
                      <p className="font-mono text-[11px] text-[#D4AF37] mt-0.5">
                        {a.roomCode} · {a.leagueName} ({a.auctionFormat.toUpperCase()})
                      </p>
                    </td>
                    <td className="py-3.5 px-4 uppercase font-display-sans font-semibold">
                      {a.mode} ({a.visibility})
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">
                      {a.hostDisplayName} · {a.humanCount} human / {a.franchiseCount} total
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums">
                      {a.completedLots}/{a.totalLots} lots
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText
                        label={a.status.replace('_', ' ')}
                        tone={
                          a.status === 'in_progress'
                            ? 'success'
                            : a.status === 'paused'
                              ? 'warning'
                              : a.status === 'cancelled'
                                ? 'error'
                                : 'neutral'
                        }
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleInspect(a.id)}
                          className="inline-flex items-center gap-1 border border-[#1F3352] hover:border-[#D4AF37] text-white px-2.5 py-1.5 cursor-pointer"
                          title="Inspect Bids & Franchises"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                          <span>Inspect</span>
                        </button>

                        {a.status === 'in_progress' && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => void handleAdminAction(a.id, 'pause')}
                            className="inline-flex items-center gap-1 bg-amber-500/20 border border-amber-400 text-amber-200 px-2.5 py-1.5 cursor-pointer"
                          >
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </button>
                        )}

                        {a.status === 'paused' && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => void handleAdminAction(a.id, 'resume')}
                            className="inline-flex items-center gap-1 bg-emerald-500/20 border border-emerald-400 text-emerald-200 px-2.5 py-1.5 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>Resume</span>
                          </button>
                        )}

                        {(a.status === 'in_progress' || a.status === 'paused') && (
                          <button
                            type="button"
                            disabled={busyId === a.id}
                            onClick={() => void handleAdminAction(a.id, 'complete')}
                            className="inline-flex items-center gap-1 bg-red-500/20 border border-red-400 text-red-200 px-2.5 py-1.5 cursor-pointer"
                          >
                            <Square className="w-3 h-3" />
                            <span>Finalize</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </EditorialCard>
        )}

        {/* Inspector Drawer */}
        {inspectRoom && (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Inspect Auction Room"
          >
            <div className="bg-[#0B1B33] border border-[#2A4166] text-white w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
              <div className="px-6 py-4 border-b border-[#1F3352] flex items-center justify-between">
                <div>
                  <p className="font-mono text-xs text-[#D4AF37]">
                    {inspectRoom.summary.roomCode} · {inspectRoom.summary.mode.toUpperCase()}
                  </p>
                  <h3 className="font-editorial text-xl font-bold">{inspectRoom.summary.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectRoom(null)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-6 text-xs">
                {/* Purse & Currency Management */}
                {inspectRoom.summary.status !== 'completed' && inspectRoom.summary.status !== 'cancelled' && (
                  <div className="p-4 bg-[#10233F] border border-[#2A4166] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                        Purse &amp; Currency Governance
                      </h4>
                      <span className="font-mono text-[11px] text-slate-300">
                        Active: {inspectRoom.rules.currency} · Starting{' '}
                        <strong className="text-white">
                          {formatAuctionMoney(inspectRoom.rules.startingPurse, inspectRoom.rules.currency)}
                        </strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                          Auction Currency {inspectRoom.summary.status !== 'lobby' && '(Locked after start)'}
                        </label>
                        <select
                          value={economyCurrency}
                          disabled={savingEconomy || inspectRoom.summary.status !== 'lobby'}
                          onChange={(e) => {
                            const nextCurr = e.target.value;
                            setEconomyCurrency(nextCurr);
                            void handleSaveEconomy({ currency: nextCurr });
                          }}
                          className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-2 text-white text-xs disabled:opacity-50"
                        >
                          {SUPPORTED_AUCTION_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                          Room Starting Purse ({isSuperAdmin ? 'Super Admin' : 'Read-Only'})
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={500000}
                            max={50000000000}
                            step={inspectRoom.rules.currency === 'INR' ? 10000000 : 250000}
                            disabled={!isSuperAdmin || savingEconomy}
                            value={economyPurseDraft}
                            onChange={(e) => setEconomyPurseDraft(e.target.value)}
                            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-2 text-white font-mono text-xs disabled:opacity-50"
                          />
                          {isSuperAdmin && (
                            <button
                              type="button"
                              disabled={savingEconomy}
                              onClick={() => {
                                const parsed = Number(economyPurseDraft);
                                if (Number.isFinite(parsed) && parsed >= 500000) {
                                  void handleSaveEconomy({ startingPurse: Math.round(parsed) });
                                }
                              }}
                              className="bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-50 text-[#0B1B33] font-display-sans font-bold px-3 py-2 cursor-pointer whitespace-nowrap"
                            >
                              Apply
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {isSuperAdmin && (
                      <div className="flex flex-wrap gap-1.5">
                        {getPursePresetsForCurrency(inspectRoom.rules.currency).map((preset) => (
                          <button
                            key={preset.amount}
                            type="button"
                            disabled={savingEconomy}
                            onClick={() => {
                              setEconomyPurseDraft(String(preset.amount));
                              void handleSaveEconomy({ startingPurse: preset.amount });
                            }}
                            className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer ${
                              inspectRoom.rules.startingPurse === preset.amount
                                ? 'bg-[#D4AF37] text-[#0B1B33] border-[#D4AF37]'
                                : 'bg-[#0B1B33] text-slate-300 border-[#293852] hover:border-[#D4AF37]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                      Teams &amp; Purses ({inspectRoom.franchises.length}/20)
                    </h4>
                    {isSuperAdmin &&
                      inspectRoom.summary.status !== 'completed' &&
                      inspectRoom.summary.status !== 'cancelled' && (
                        <button
                          type="button"
                          disabled={savingEconomy}
                          onClick={() => {
                            const overrides: Record<string, number> = {};
                            for (const f of inspectRoom.franchises) {
                              const parsed = Number(franchisePurseDrafts[f.id]);
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                overrides[f.id] = Math.round(parsed);
                              }
                            }
                            if (Object.keys(overrides).length > 0) {
                              void handleSaveEconomy({ franchisePurseOverrides: overrides });
                            }
                          }}
                          className="bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-50 text-[#0B1B33] font-display-sans font-bold px-2.5 py-1 text-[11px] cursor-pointer"
                        >
                          Save All Team Purses
                        </button>
                      )}
                  </div>

                  {isSuperAdmin &&
                    inspectRoom.summary.status !== 'completed' &&
                    inspectRoom.summary.status !== 'cancelled' &&
                    inspectRoom.franchises.length < 20 && (
                      <form
                        onSubmit={(e) => void handleAddTeam(e)}
                        className="p-3 bg-[#10233F] border border-[#2A4166] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                      >
                        <div className="sm:col-span-5">
                          <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                            Add New Team Name
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={40}
                            placeholder="e.g. Titans XI"
                            value={newTeamName}
                            onChange={(e) => setNewTeamName(e.target.value)}
                            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                            City (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={28}
                            placeholder="e.g. Ahmedabad"
                            value={newTeamCity}
                            onChange={(e) => setNewTeamCity(e.target.value)}
                            className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="submit"
                            disabled={savingEconomy || newTeamName.trim().length < 2}
                            className="w-full inline-flex items-center justify-center gap-1 bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-50 text-[#0B1B33] font-display-sans font-bold px-3 py-1.5 text-xs cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add Team</span>
                          </button>
                        </div>
                      </form>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {inspectRoom.franchises.map((f) => {
                      const draftName = teamNameDrafts[f.id] ?? f.franchiseName;
                      const draftCity = teamCityDrafts[f.id] ?? f.city;
                      const nameDirty =
                        draftName.trim() !== f.franchiseName || draftCity.trim() !== f.city;
                      return (
                        <div key={f.id} className="p-3 bg-[#10233F] border border-[#1F3352] space-y-2">
                          <div className="flex justify-between font-bold text-white gap-2">
                            <span className="truncate">{f.franchiseName}</span>
                            <span className="font-mono text-[#D4AF37] shrink-0">
                              {formatAuctionMoney(f.remainingPurse, inspectRoom.rules.currency)}
                            </span>
                          </div>
                          <p className="text-slate-400">
                            {f.city} · {f.ownerDisplayName} · Squad {f.squadCount}/{inspectRoom.rules.maxSquadSize}
                          </p>
                          {isSuperAdmin &&
                            inspectRoom.summary.status !== 'completed' &&
                            inspectRoom.summary.status !== 'cancelled' && (
                              <div className="space-y-1.5 pt-1 border-t border-[#1F3352]">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    minLength={2}
                                    maxLength={40}
                                    value={draftName}
                                    aria-label={`Team name for ${f.franchiseName}`}
                                    onChange={(e) =>
                                      setTeamNameDrafts((prev) => ({
                                        ...prev,
                                        [f.id]: e.target.value,
                                      }))
                                    }
                                    className="flex-1 min-w-0 bg-[#0B1B33] border border-[#293852] px-2 py-1 text-white text-[11px]"
                                    placeholder="Team Name"
                                  />
                                  <input
                                    type="text"
                                    maxLength={28}
                                    value={draftCity}
                                    aria-label={`City for ${f.franchiseName}`}
                                    onChange={(e) =>
                                      setTeamCityDrafts((prev) => ({
                                        ...prev,
                                        [f.id]: e.target.value,
                                      }))
                                    }
                                    className="w-24 bg-[#0B1B33] border border-[#293852] px-2 py-1 text-white text-[11px]"
                                    placeholder="City"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingEconomy || !nameDirty || draftName.trim().length < 2}
                                    onClick={() => void handleRenameTeam(f.id)}
                                    className="border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1B33] disabled:opacity-35 font-display-sans font-bold px-2 py-1 text-[10px] cursor-pointer whitespace-nowrap"
                                  >
                                    Rename
                                  </button>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    max={50000000000}
                                    step={inspectRoom.rules.currency === 'INR' ? 10000000 : 250000}
                                    value={franchisePurseDrafts[f.id] ?? String(f.remainingPurse)}
                                    aria-label={`Remaining purse for ${f.franchiseName}`}
                                    onChange={(e) =>
                                      setFranchisePurseDrafts((prev) => ({
                                        ...prev,
                                        [f.id]: e.target.value,
                                      }))
                                    }
                                    className="flex-1 bg-[#0B1B33] border border-[#293852] px-2 py-1 text-white font-mono text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingEconomy}
                                    onClick={() => {
                                      const parsed = Number(franchisePurseDrafts[f.id]);
                                      if (Number.isFinite(parsed) && parsed >= 0) {
                                        void handleSaveEconomy({
                                          franchisePurseOverrides: { [f.id]: Math.round(parsed) },
                                        });
                                      }
                                    }}
                                    className="border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1B33] font-display-sans font-bold px-2 py-1 text-[10px] cursor-pointer"
                                  >
                                    Set
                                  </button>
                                </div>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] mb-2">
                    Recent Bids ({inspectRoom.bids.length})
                  </h4>
                  {inspectRoom.bids.length === 0 ? (
                    <p className="text-slate-400">No bids logged in this room yet.</p>
                  ) : (
                    <div className="divide-y divide-[#1F3352]">
                      {inspectRoom.bids.slice(0, 15).map((b) => (
                        <div key={b.id} className="py-2 flex justify-between gap-2">
                          <span>
                            <strong>{b.franchiseName}</strong> on {b.playerName}
                          </span>
                          <span className="font-mono text-[#D4AF37]">
                            {formatAuctionMoney(b.amount, inspectRoom.rules.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
