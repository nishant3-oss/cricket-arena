import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Gavel, Pause, Play, RefreshCw, Square, X } from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type { AuctionRoomState, AuctionRoomSummary } from '../../types/domain.ts';

export function AdminAuctionsPage() {
  const [auctions, setAuctions] = useState<AuctionRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [inspectRoom, setInspectRoom] = useState<AuctionRoomState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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

  const handleInspect = async (id: string) => {
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(`/api/admin/auctions/${id}`);
      setInspectRoom(res.room);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to inspect room.',
      });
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {inspectRoom.franchises.map((f) => (
                    <div key={f.id} className="p-3 bg-[#10233F] border border-[#1F3352]">
                      <div className="flex justify-between font-bold text-white">
                        <span>{f.franchiseName}</span>
                        <span className="font-mono text-[#D4AF37]">
                          {formatAuctionMoney(f.remainingPurse, inspectRoom.rules.currency)}
                        </span>
                      </div>
                      <p className="text-slate-400 mt-0.5">
                        {f.ownerDisplayName} · Squad {f.squadCount}/{inspectRoom.rules.maxSquadSize}
                      </p>
                    </div>
                  ))}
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
