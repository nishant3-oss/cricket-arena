import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { CRICKET_COUNTRIES, PLAYER_ROLES, PLAYER_TIERS } from '../../lib/ratingsEngine.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { PlayerAvatar } from '../../components/players/PlayerAvatar.tsx';
import { AdminPlayerFormModal } from './AdminPlayerFormModal.tsx';
import { AdminImportExportModal } from './AdminImportExportModal.tsx';
import type {
  PlayerPublicationStatus,
  PlayerRecord,
  PlayerRole,
  RatingWeightConfig,
  RoleRatingWeights,
} from '../../types/domain.ts';

function statusTone(status: PlayerPublicationStatus): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (status === 'published') return 'success';
  if (status === 'approved') return 'info';
  if (status === 'pending_review') return 'warning';
  if (status === 'rejected') return 'error';
  return 'neutral';
}

export function AdminPlayersPage() {
  const { admin } = useAuth();
  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    published: 0,
    draft: 0,
    pendingReview: 0,
    approved: 0,
    rejected: 0,
    archived: 0,
  });
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, totalItems: 0, totalPages: 1 });
  const [ratingConfig, setRatingConfig] = useState<RatingWeightConfig | null>(null);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('all');
  const [role, setRole] = useState('all');
  const [tier, setTier] = useState('all');
  const [status, setStatus] = useState('all');
  const [minRating, setMinRating] = useState('');
  const [maxRating, setMaxRating] = useState('');
  const [sortBy, setSortBy] = useState<'updatedAt' | 'overallRating' | 'basePrice' | 'fullName' | 'age'>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Modals
  const [editingPlayer, setEditingPlayer] = useState<PlayerRecord | null | 'new'>(null);
  const [inspectingPlayer, setInspectingPlayer] = useState<PlayerRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [draftWeights, setDraftWeights] = useState<Record<PlayerRole, RoleRatingWeights> | null>(null);
  const [savingWeights, setSavingWeights] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PlayerRecord | null>(null);
  const [pendingBulkConfirm, setPendingBulkConfirm] = useState<PlayerPublicationStatus | null>(null);

  const canDelete =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('roles.manage');
  const canEditWeights =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('settings.manage');

  const loadPlayers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (country !== 'all') params.set('country', country);
      if (role !== 'all') params.set('role', role);
      if (tier !== 'all') params.set('tier', tier);
      if (status !== 'all') params.set('status', status);
      if (minRating.trim()) params.set('minRating', minRating.trim());
      if (maxRating.trim()) params.set('maxRating', maxRating.trim());
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      params.set('page', String(page));
      params.set('pageSize', '10');

      const [listRes, cfgRes] = await Promise.all([
        apiRequest<{
          items: PlayerRecord[];
          pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
          counts: typeof counts;
        }>(`/api/admin/players?${params.toString()}`),
        apiRequest<{ config: RatingWeightConfig }>('/api/admin/rating-config'),
      ]);

      setPlayers(listRes.items);
      setPagination(listRes.pagination);
      setCounts(listRes.counts);
      setRatingConfig(cfgRes.config);
      setSelectedIds([]);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load player database.',
      });
    } finally {
      setLoading(false);
    }
  }, [search, country, role, tier, status, minRating, maxRating, sortBy, sortDir, page]);

  useEffect(() => {
    void loadPlayers();
  }, [loadPlayers]);

  const handleDuplicate = async (player: PlayerRecord) => {
    try {
      const res = await apiRequest<{ player: PlayerRecord }>(`/api/admin/players/${player.id}/duplicate`, {
        method: 'POST',
      });
      setNotice({
        type: 'success',
        message: `Duplicated ${player.displayName} into new draft ${res.player.playerCode}.`,
      });
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to duplicate player.',
      });
    }
  };

  const handleArchiveToggle = async (player: PlayerRecord) => {
    const nextStatus: PlayerPublicationStatus =
      player.publicationStatus === 'archived' ? 'draft' : 'archived';
    try {
      await apiRequest<{ player: PlayerRecord }>(`/api/admin/players/${player.id}`, {
        method: 'PATCH',
        body: {
          publicationStatus: nextStatus,
          isActive: nextStatus !== 'archived',
        },
      });
      setNotice({
        type: 'success',
        message: `${player.fullName} moved to ${nextStatus}.`,
      });
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to update archive state.',
      });
    }
  };

  const handleDelete = async (player: PlayerRecord) => {
    try {
      await apiRequest<{ ok: boolean }>(`/api/admin/players/${player.id}`, { method: 'DELETE' });
      setPendingDelete(null);
      setNotice({
        type: 'warning',
        message: `Permanently deleted ${player.fullName} (${player.playerCode}).`,
      });
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to delete player.',
      });
    }
  };

  const handleBulkStatus = async (targetStatus: PlayerPublicationStatus) => {
    try {
      const res = await apiRequest<{ updatedCount: number }>('/api/admin/players/bulk-status', {
        method: 'POST',
        body: { playerIds: selectedIds, status: targetStatus },
      });
      setPendingBulkConfirm(null);
      setNotice({
        type: 'success',
        message: `Updated ${res.updatedCount} selected player(s) to ${targetStatus}.`,
      });
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Bulk action failed.',
      });
    }
  };

  const handlePublishAllUnlisted = async () => {
    try {
      const res = await apiRequest<{ updatedCount: number; persistence?: { mode: string; saved: boolean; error?: string } }>(
        '/api/admin/players/publish-all',
        { method: 'POST' },
      );
      if (res.persistence?.mode === 'supabase' && !res.persistence.saved) {
        setNotice({
          type: 'error',
          message: `Published ${res.updatedCount} player(s) locally, but Supabase sync failed: ${res.persistence.error || 'Unknown error.'}`,
        });
      } else {
        setNotice({
          type: 'success',
          message: `Published ${res.updatedCount} player(s) directly to the live auction pool.`,
        });
      }
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to publish players.',
      });
    }
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (country !== 'all') params.set('country', country);
    if (role !== 'all') params.set('role', role);
    if (tier !== 'all') params.set('tier', tier);
    if (status !== 'all') params.set('status', status);

    try {
      const res = await fetch(`/api/admin/players/export?${params.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'cricket_auction_arena_players_export.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice({ type: 'info', message: 'Exported filtered player catalog CSV.' });
    } catch {
      setNotice({ type: 'error', message: 'Unable to export CSV.' });
    }
  };

  const handleSaveWeights = async () => {
    if (!draftWeights) return;
    setSavingWeights(true);
    try {
      const res = await apiRequest<{ config: RatingWeightConfig }>('/api/admin/rating-config', {
        method: 'PATCH',
        body: { roleWeights: draftWeights },
      });
      setRatingConfig(res.config);
      setWeightsOpen(false);
      setNotice({
        type: 'success',
        message: `Updated role rating weights to ${res.config.versionTag} and recalculated player pool ratings.`,
      });
      void loadPlayers();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save rating weights.',
      });
    } finally {
      setSavingWeights(false);
    }
  };

  const allOnPageSelected = players.length > 0 && players.every((p) => selectedIds.includes(p.id));

  return (
    <AdminLayout sectionTitle="Player Database" breadcrumb="Game Management / Player Database">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total Roster', val: counts.total, tone: 'text-white' },
            { label: 'Published Live', val: counts.published, tone: 'text-[#16A34A]' },
            {
              label: 'Unlisted / Legacy',
              val: counts.draft + counts.pendingReview + counts.approved + counts.rejected,
              tone: 'text-[#F59E0B]',
            },
            { label: 'Archived', val: counts.archived, tone: 'text-slate-400' },
          ].map((k) => (
            <EditorialCard key={k.label} dark className="p-4">
              <p className="text-[11px] font-display-sans uppercase tracking-wider text-slate-400">
                {k.label}
              </p>
              <p className={`mt-1.5 font-display-sans font-bold text-2xl tabular-nums ${k.tone}`}>
                {k.val}
              </p>
            </EditorialCard>
          ))}
        </div>

        {/* Action & Filter Toolbar */}
        <EditorialCard dark className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F3352] pb-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setEditingPlayer('new')}
                className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Player</span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-2 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-4 py-2.5 whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-2 border border-[#293852] hover:border-white text-slate-200 font-display-sans font-semibold text-xs px-3.5 py-2.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
              {counts.draft + counts.pendingReview + counts.approved + counts.rejected > 0 && (
                <button
                  type="button"
                  onClick={() => void handlePublishAllUnlisted()}
                  className="inline-flex items-center gap-2 bg-[#16A34A] hover:bg-[#15803D] text-white font-display-sans font-bold text-xs px-4 py-2.5 whitespace-nowrap cursor-pointer"
                >
                  <span>
                    Publish All Live ({counts.draft + counts.pendingReview + counts.approved + counts.rejected})
                  </span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (ratingConfig) {
                  setDraftWeights(JSON.parse(JSON.stringify(ratingConfig.roleWeights)));
                  setWeightsOpen(true);
                }
              }}
              className="inline-flex items-center gap-2 border border-[#293852] hover:border-[#D4AF37] text-[#D4AF37] font-display-sans font-semibold text-xs px-3.5 py-2 whitespace-nowrap cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Rating Weights ({ratingConfig?.versionTag ?? 'v1.0'})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, code (CAA-1001), country..."
                className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none pl-9 pr-3 py-2 text-xs text-white"
              />
            </div>
            <select
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
              }}
              className="bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
            >
              <option value="all">All Countries</option>
              {CRICKET_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
              className="bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
            >
              <option value="all">All Roles</option>
              {PLAYER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={tier}
              onChange={(e) => {
                setTier(e.target.value);
                setPage(1);
              }}
              className="bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
            >
              <option value="all">All Tiers</option>
              {PLAYER_TIERS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="approved">Approved</option>
              <option value="pending_review">Pending Review</option>
              <option value="draft">Draft</option>
              <option value="rejected">Rejected</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400 font-display-sans">OVR Range:</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Min"
                value={minRating}
                onChange={(e) => {
                  setMinRating(e.target.value);
                  setPage(1);
                }}
                className="w-16 bg-[#0B1B33] border border-[#293852] px-2 py-1 text-xs font-mono-data text-white"
              />
              <span className="text-slate-500">–</span>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Max"
                value={maxRating}
                onChange={(e) => {
                  setMaxRating(e.target.value);
                  setPage(1);
                }}
                className="w-16 bg-[#0B1B33] border border-[#293852] px-2 py-1 text-xs font-mono-data text-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-display-sans">Sort:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="bg-[#0B1B33] border border-[#293852] px-2.5 py-1 text-xs text-white"
              >
                <option value="updatedAt">Recently Updated</option>
                <option value="overallRating">Overall Rating (OVR)</option>
                <option value="basePrice">Base Price</option>
                <option value="fullName">Player Name</option>
                <option value="age">Age</option>
              </select>
              <button
                type="button"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                className="border border-[#293852] px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
              >
                {sortDir === 'desc' ? 'Desc' : 'Asc'}
              </button>
            </div>
          </div>
        </EditorialCard>

        {/* Bulk Selection Bar */}
        {selectedIds.length > 0 && (
          <div className="bg-[#0B1B33] border border-[#D4AF37]/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-display-sans font-semibold text-white">
              {selectedIds.length} player(s) selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleBulkStatus('draft')}
                className="border border-[#293852] hover:border-white px-3 py-1.5 text-slate-200 cursor-pointer"
              >
                Move to Draft
              </button>
              <button
                type="button"
                onClick={() => void handleBulkStatus('pending_review')}
                className="border border-[#293852] hover:border-amber-400 px-3 py-1.5 text-amber-300 cursor-pointer"
              >
                Submit Review
              </button>
              <button
                type="button"
                onClick={() => setPendingBulkConfirm('published')}
                className="bg-[#16A34A] hover:bg-emerald-700 px-3 py-1.5 text-white font-semibold cursor-pointer"
              >
                Publish Selected
              </button>
              <button
                type="button"
                onClick={() => setPendingBulkConfirm('archived')}
                className="border border-red-400/50 hover:bg-red-950/60 px-3 py-1.5 text-red-300 cursor-pointer"
              >
                Archive Selected
              </button>
            </div>
          </div>
        )}

        {pendingBulkConfirm && (
          <div className="bg-amber-950/60 border border-[#F59E0B]/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
            <span>
              Confirm bulk transition of {selectedIds.length} player(s) to{' '}
              <strong className="uppercase">{pendingBulkConfirm}</strong>?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingBulkConfirm(null)}
                className="border border-amber-300/40 px-3 py-1 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleBulkStatus(pendingBulkConfirm)}
                className="bg-[#D4AF37] text-[#0B1B33] font-bold px-3.5 py-1 cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        )}

        {pendingDelete && (
          <div className="bg-red-950/70 border border-[#EF4444]/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-100">
            <span>
              Permanently delete <strong>{pendingDelete.fullName}</strong> ({pendingDelete.playerCode})? This cannot be undone.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="border border-red-300/40 px-3 py-1 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(pendingDelete)}
                className="bg-[#EF4444] text-white font-bold px-3.5 py-1 cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        )}

        {/* Data Table */}
        {loading ? (
          <LoadingStateBlock dark label="Querying player catalog..." />
        ) : players.length === 0 ? (
          <EditorialCard dark className="p-8 text-center">
            <p className="font-editorial text-lg text-white">No Matching Players Found</p>
            <p className="mt-1 text-xs text-slate-400">
              Adjust your filters or add a new cricketer to the database.
            </p>
          </EditorialCard>
        ) : (
          <EditorialCard dark className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                  <th className="p-3.5 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all players on page"
                      checked={allOnPageSelected}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? players.map((p) => p.id) : [])
                      }
                      className="accent-[#D4AF37] cursor-pointer"
                    />
                  </th>
                  <th className="p-3.5">Player</th>
                  <th className="p-3.5">Nationality</th>
                  <th className="p-3.5">Role</th>
                  <th className="p-3.5 text-right">Age</th>
                  <th className="p-3.5 text-right">OVR</th>
                  <th className="p-3.5">Tier</th>
                  <th className="p-3.5 text-right">Base Price</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3352]">
                {players.map((p) => {
                  const checked = selectedIds.includes(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-[#0B1B33]/60">
                      <td className="p-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.fullName}`}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                            )
                          }
                          className="accent-[#D4AF37] cursor-pointer"
                        />
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <PlayerAvatar
                            photoUrl={p.photoUrl}
                            name={p.displayName}
                            role={p.primaryRole}
                            tier={p.market.playerTier}
                            size="sm"
                          />
                          <div>
                            <p className="font-display-sans font-semibold text-white">
                              {p.fullName}
                            </p>
                            <p className="text-[11px] font-mono-data text-slate-400">
                              {p.playerCode}
                              {p.isDemoSample ? ' · Demo Sample' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-200 whitespace-nowrap">{p.nationality}</td>
                      <td className="p-3.5 text-slate-200 whitespace-nowrap">
                        <p>{p.primaryRole}</p>
                        {p.secondaryRole && (
                          <p className="text-[11px] text-slate-400">{p.secondaryRole}</p>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-mono-data text-slate-300 tabular-nums">
                        {p.age}
                      </td>
                      <td className="p-3.5 text-right">
                        <span className="font-display-sans font-bold text-sm text-[#D4AF37] tabular-nums">
                          {p.ratings.overallRating}
                        </span>
                        <p className="text-[10px] font-mono-data text-slate-400 tabular-nums">
                          B:{p.ratings.battingRating} · W:{p.ratings.bowlingRating}
                        </p>
                      </td>
                      <td className="p-3.5 text-slate-200 whitespace-nowrap">
                        {p.market.playerTier}
                      </td>
                      <td className="p-3.5 text-right font-mono-data text-slate-200 whitespace-nowrap tabular-nums">
                        {p.market.basePriceCurrency} {p.market.basePriceAmount.toLocaleString()}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <StatusText
                          label={p.publicationStatus.replace('_', ' ')}
                          tone={statusTone(p.publicationStatus)}
                        />
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Inspect profile"
                            onClick={() => setInspectingPlayer(p)}
                            className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Edit player"
                            onClick={() => setEditingPlayer(p)}
                            className="p-1.5 text-slate-300 hover:text-[#D4AF37] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Duplicate to draft"
                            onClick={() => void handleDuplicate(p)}
                            className="p-1.5 text-slate-300 hover:text-blue-300 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={p.publicationStatus === 'archived' ? 'Restore to draft' : 'Archive player'}
                            onClick={() => void handleArchiveToggle(p)}
                            className="p-1.5 text-slate-300 hover:text-amber-300 cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              title="Delete permanently"
                              onClick={() => setPendingDelete(p)}
                              className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Pagination Footer */}
            <div className="p-4 border-t border-[#1F3352] flex items-center justify-between text-xs text-slate-300">
              <span className="tabular-nums">
                Showing page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} players)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="border border-[#293852] disabled:opacity-40 px-3 py-1.5 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="border border-[#293852] disabled:opacity-40 px-3 py-1.5 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </EditorialCard>
        )}
      </div>

      {/* Add / Edit 10-Section Modal */}
      {editingPlayer && ratingConfig && (
        <AdminPlayerFormModal
          player={editingPlayer === 'new' ? null : editingPlayer}
          ratingConfig={ratingConfig}
          onClose={() => setEditingPlayer(null)}
          onSaved={(_saved, msg) => {
            setEditingPlayer(null);
            setNotice({ type: 'success', message: msg });
            void loadPlayers();
          }}
        />
      )}

      {/* CSV Import Wizard */}
      {importOpen && (
        <AdminImportExportModal
          onClose={() => setImportOpen(false)}
          onImported={(job, persistence) => {
            setImportOpen(false);
            const baseMsg = `Published ${job.createdCount} player(s) live from ${job.fileName} (${job.duplicateCount} duplicates skipped, ${job.errorCount} errors).`;
            if (persistence?.mode === 'supabase' && persistence.saved) {
              setNotice({
                type: 'success',
                message: `${baseMsg} Saved to Supabase PostgreSQL.`,
              });
            } else if (persistence?.mode === 'supabase' && !persistence.saved) {
              setNotice({
                type: 'error',
                message: `${baseMsg} Failed to save to Supabase: ${persistence.error || 'Unknown error.'}`,
              });
            } else if (persistence?.mode === 'local-file') {
              setNotice({
                type: 'warning',
                message: `${baseMsg} Saved locally only (not in Supabase) because NEXT_PUBLIC_OG_SUPABASE_URL / OG_SUPABASE_SERVICE_ROLE_KEY are not configured on the server.`,
              });
            } else if (persistence && !persistence.saved) {
              setNotice({
                type: 'warning',
                message: `${baseMsg} Data is only in temporary memory: ${persistence.error || 'Persistent storage is not configured.'}`,
              });
            } else {
              setNotice({
                type: 'success',
                message: baseMsg,
              });
            }
            void loadPlayers();
          }}
        />
      )}

      {/* Inspect Player Modal */}
      {inspectingPlayer && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-4">
          <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-2xl max-h-[88vh] flex flex-col">
            <div className="p-5 border-b border-[#1F3352] bg-[#0B1B33] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <PlayerAvatar
                  photoUrl={inspectingPlayer.photoUrl}
                  name={inspectingPlayer.fullName}
                  role={inspectingPlayer.primaryRole}
                  tier={inspectingPlayer.market.playerTier}
                  size="lg"
                />
                <div>
                  <p className="font-mono-data text-xs text-[#D4AF37]">
                    {inspectingPlayer.playerCode} · {inspectingPlayer.publicationStatus.toUpperCase()}
                  </p>
                  <h3 className="font-editorial text-2xl font-bold text-white">
                    {inspectingPlayer.fullName}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {inspectingPlayer.nationality} · {inspectingPlayer.primaryRole} · Age {inspectingPlayer.age}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingPlayer(null)}
                className="p-2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-5 gap-2 bg-[#0B1B33] border border-[#1F3352] p-3 text-center">
                <div>
                  <p className="text-slate-400">OVR</p>
                  <p className="text-lg font-bold text-[#D4AF37]">{inspectingPlayer.ratings.overallRating}</p>
                </div>
                <div>
                  <p className="text-slate-400">BAT</p>
                  <p className="text-lg font-mono-data">{inspectingPlayer.ratings.battingRating}</p>
                </div>
                <div>
                  <p className="text-slate-400">BOWL</p>
                  <p className="text-lg font-mono-data">{inspectingPlayer.ratings.bowlingRating}</p>
                </div>
                <div>
                  <p className="text-slate-400">FLD</p>
                  <p className="text-lg font-mono-data">{inspectingPlayer.ratings.fieldingRating}</p>
                </div>
                <div>
                  <p className="text-slate-400">FIT</p>
                  <p className="text-lg font-mono-data">{inspectingPlayer.ratings.fitnessRating}</p>
                </div>
              </div>
              <p className="text-slate-200 leading-relaxed">{inspectingPlayer.biography || inspectingPlayer.description}</p>
              <div className="grid grid-cols-2 gap-3 bg-[#0B1B33] border border-[#1F3352] p-3">
                <p>Base Price: <strong>{inspectingPlayer.market.basePriceCurrency} {inspectingPlayer.market.basePriceAmount.toLocaleString()}</strong></p>
                <p>Reserve Price: <strong>{inspectingPlayer.market.reservePrice ? `${inspectingPlayer.market.basePriceCurrency} ${inspectingPlayer.market.reservePrice.toLocaleString()}` : 'None'}</strong></p>
                <p>Tier: <strong>{inspectingPlayer.market.playerTier}</strong></p>
                <p>Leagues: <strong>{inspectingPlayer.eligibleLeagues.join(', ') || 'None'}</strong></p>
              </div>
              {inspectingPlayer.adminNotes && (
                <div className="bg-amber-950/30 border border-[#F59E0B]/40 p-3">
                  <p className="font-semibold text-amber-300 mb-1">Internal Admin Notes</p>
                  <p className="text-slate-200">{inspectingPlayer.adminNotes}</p>
                </div>
              )}
            </div>
            <div className="p-4 border-t border-[#1F3352] bg-[#0B1B33] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = inspectingPlayer;
                  setInspectingPlayer(null);
                  setEditingPlayer(target);
                }}
                className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
              >
                Edit Full Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Configurable Role Rating Weights Modal */}
      {weightsOpen && draftWeights && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-4">
          <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="p-5 border-b border-[#1F3352] bg-[#0B1B33] flex items-center justify-between">
              <div>
                <p className="text-[11px] font-display-sans uppercase tracking-widest text-[#D4AF37]">
                  Rating Engine Calibration
                </p>
                <h3 className="font-editorial text-xl font-bold text-white">
                  Role-Weighted Rating Formula ({ratingConfig?.versionTag})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWeightsOpen(false)}
                className="p-2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              <p className="text-xs text-slate-300">
                Adjust discipline weights per playing role. Applying changes increments the formula version and recalculates OVR across all players in the database.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                      <th className="py-2 pr-3">Playing Role</th>
                      <th className="py-2 px-2">Batting</th>
                      <th className="py-2 px-2">Bowling</th>
                      <th className="py-2 px-2">Fielding</th>
                      <th className="py-2 px-2">Keeping</th>
                      <th className="py-2 px-2">Fit/Mental</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F3352]">
                    {PLAYER_ROLES.map((r) => {
                      const w = draftWeights[r];
                      const fields: Array<keyof RoleRatingWeights> = [
                        'batting',
                        'bowling',
                        'fielding',
                        'wicketkeeping',
                        'fitnessAndMental',
                      ];
                      return (
                        <tr key={r}>
                          <td className="py-2.5 pr-3 font-semibold text-white whitespace-nowrap">{r}</td>
                          {fields.map((f) => (
                            <td key={f} className="py-2.5 px-2">
                              <input
                                type="number"
                                step="0.02"
                                min="0"
                                max="1"
                                disabled={!canEditWeights}
                                value={w[f]}
                                onChange={(e) =>
                                  setDraftWeights((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          [r]: {
                                            ...prev[r],
                                            [f]: Math.max(0, Math.min(1, Number(e.target.value))),
                                          },
                                        }
                                      : prev,
                                  )
                                }
                                className="w-20 bg-[#0B1B33] border border-[#293852] px-2 py-1 font-mono-data text-xs text-[#D4AF37]"
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="p-4 border-t border-[#1F3352] bg-[#0B1B33] flex justify-between items-center">
              <span className="text-xs text-slate-400">
                {canEditWeights ? 'Normalized automatically during calculation.' : 'Requires settings.manage permission to modify.'}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setWeightsOpen(false)}
                  className="border border-[#293852] px-4 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Close
                </button>
                {canEditWeights && (
                  <button
                    type="button"
                    disabled={savingWeights}
                    onClick={() => void handleSaveWeights()}
                    className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
                  >
                    {savingWeights ? 'Recalculating...' : 'Save & Recalculate Pool'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
