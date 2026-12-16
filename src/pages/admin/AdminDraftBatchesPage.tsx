import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  FileCheck2,
  FolderPlus,
  Plus,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { GLOBAL_LEAGUES_PREVIEW } from '../../data/phase01Catalog.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { PlayerAvatar } from '../../components/players/PlayerAvatar.tsx';
import { AdminPlayerFormModal } from './AdminPlayerFormModal.tsx';
import type {
  PlayerDraftBatch,
  PlayerDraftEntry,
  PlayerPublicationStatus,
  PlayerRecord,
  RatingWeightConfig,
} from '../../types/domain.ts';

function statusTone(status: PlayerPublicationStatus | string): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (status === 'published') return 'success';
  if (status === 'approved') return 'info';
  if (status === 'pending_review') return 'warning';
  if (status === 'rejected') return 'error';
  return 'neutral';
}

export function AdminDraftBatchesPage() {
  const [batches, setBatches] = useState<PlayerDraftBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [batchDetail, setBatchDetail] = useState<{
    batch: PlayerDraftBatch;
    entries: PlayerDraftEntry[];
  } | null>(null);
  const [ratingConfig, setRatingConfig] = useState<RatingWeightConfig | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Create / Edit Batch Modal
  const [batchModalMode, setBatchModalMode] = useState<'create' | 'edit' | null>(null);
  const [batchName, setBatchName] = useState('');
  const [batchDesc, setBatchDesc] = useState('');
  const [batchLeague, setBatchLeague] = useState('Southern Bash Championship');
  const [batchSeason, setBatchSeason] = useState('Season I');
  const [savingBatch, setSavingBatch] = useState(false);

  // Add Players Modal
  const [addPlayersOpen, setAddPlayersOpen] = useState(false);
  const [availablePlayers, setAvailablePlayers] = useState<PlayerRecord[]>([]);
  const [pickedPlayerIds, setPickedPlayerIds] = useState<string[]>([]);
  const [addingPlayers, setAddingPlayers] = useState(false);

  // Reject Modal / Inline
  const [rejectTarget, setRejectTarget] = useState<PlayerDraftEntry | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectNotes, setRejectNotes] = useState('');

  // Publish Confirmation
  const [confirmPublishBatch, setConfirmPublishBatch] = useState(false);
  const [publishing, setPublishing] = useState(false);

  // Inline Edit Player Modal
  const [editingPlayer, setEditingPlayer] = useState<PlayerRecord | null>(null);

  const loadBatches = useCallback(async (keepSelected?: string | null) => {
    setLoadingList(true);
    try {
      const [res, cfgRes] = await Promise.all([
        apiRequest<{ batches: PlayerDraftBatch[] }>('/api/admin/draft-batches'),
        apiRequest<{ config: RatingWeightConfig }>('/api/admin/rating-config'),
      ]);
      setBatches(res.batches);
      setRatingConfig(cfgRes.config);
      const nextId = keepSelected ?? selectedBatchId ?? res.batches[0]?.id ?? null;
      setSelectedBatchId(nextId);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load draft batches.',
      });
    } finally {
      setLoadingList(false);
    }
  }, [selectedBatchId]);

  const loadBatchDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    try {
      const res = await apiRequest<{ batch: PlayerDraftBatch; entries: PlayerDraftEntry[] }>(
        `/api/admin/draft-batches/${id}`,
      );
      setBatchDetail(res);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load batch details.',
      });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    if (selectedBatchId) {
      void loadBatchDetail(selectedBatchId);
    } else {
      setBatchDetail(null);
    }
  }, [selectedBatchId, loadBatchDetail]);

  const openCreateBatch = () => {
    setBatchModalMode('create');
    setBatchName('');
    setBatchDesc('');
    setBatchLeague('Southern Bash Championship');
    setBatchSeason('Season I');
  };

  const openEditBatch = (batch: PlayerDraftBatch) => {
    setBatchModalMode('edit');
    setBatchName(batch.batchName);
    setBatchDesc(batch.description);
    setBatchLeague(batch.associatedLeague);
    setBatchSeason(batch.associatedSeason);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (batchName.trim().length < 2) return;
    setSavingBatch(true);
    try {
      if (batchModalMode === 'create') {
        const res = await apiRequest<{ batch: PlayerDraftBatch }>('/api/admin/draft-batches', {
          method: 'POST',
          body: {
            batchName: batchName.trim(),
            description: batchDesc.trim(),
            associatedLeague: batchLeague,
            associatedSeason: batchSeason,
          },
        });
        setBatchModalMode(null);
        setNotice({ type: 'success', message: `Created draft batch ${res.batch.batchCode}.` });
        await loadBatches(res.batch.id);
      } else if (batchModalMode === 'edit' && batchDetail) {
        const res = await apiRequest<{ batch: PlayerDraftBatch }>(
          `/api/admin/draft-batches/${batchDetail.batch.id}`,
          {
            method: 'PATCH',
            body: {
              batchName: batchName.trim(),
              description: batchDesc.trim(),
              associatedLeague: batchLeague,
              associatedSeason: batchSeason,
            },
          },
        );
        setBatchModalMode(null);
        setNotice({ type: 'success', message: `Updated batch "${res.batch.batchName}".` });
        await loadBatches(res.batch.id);
        await loadBatchDetail(res.batch.id);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save batch.',
      });
    } finally {
      setSavingBatch(false);
    }
  };

  const handleArchiveBatch = async (batch: PlayerDraftBatch) => {
    try {
      await apiRequest(`/api/admin/draft-batches/${batch.id}`, {
        method: 'PATCH',
        body: { status: batch.status === 'archived' ? 'draft' : 'archived' },
      });
      setNotice({
        type: 'info',
        message: `Batch "${batch.batchName}" moved to ${batch.status === 'archived' ? 'draft' : 'archived'}.`,
      });
      await loadBatches(batch.id);
      await loadBatchDetail(batch.id);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to archive batch.',
      });
    }
  };

  const openAddPlayersPicker = async () => {
    if (!batchDetail) return;
    setAddPlayersOpen(true);
    setPickedPlayerIds([]);
    try {
      const res = await apiRequest<{ items: PlayerRecord[] }>('/api/admin/players?pageSize=50');
      const existingInBatch = new Set(batchDetail.entries.map((e) => e.playerId));
      setAvailablePlayers(
        res.items.filter(
          (p) => !existingInBatch.has(p.id) && p.publicationStatus !== 'archived',
        ),
      );
    } catch {
      setAvailablePlayers([]);
    }
  };

  const handleAddPlayers = async () => {
    if (!batchDetail || pickedPlayerIds.length === 0) return;
    setAddingPlayers(true);
    try {
      const res = await apiRequest<{ addedCount: number }>(
        `/api/admin/draft-batches/${batchDetail.batch.id}/players`,
        {
          method: 'POST',
          body: { playerIds: pickedPlayerIds },
        },
      );
      setAddPlayersOpen(false);
      setNotice({
        type: 'success',
        message: `Staged ${res.addedCount} player(s) into ${batchDetail.batch.batchCode}.`,
      });
      await loadBatches(batchDetail.batch.id);
      await loadBatchDetail(batchDetail.batch.id);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to stage players.',
      });
    } finally {
      setAddingPlayers(false);
    }
  };

  const handleReviewDecision = async (
    entry: PlayerDraftEntry,
    decision: 'submit_review' | 'approve' | 'reject' | 'resubmit',
    rejectionReason?: string,
    adminNotes?: string,
  ) => {
    if (!batchDetail) return;
    try {
      await apiRequest(
        `/api/admin/draft-batches/${batchDetail.batch.id}/entries/${entry.id}/review`,
        {
          method: 'POST',
          body: { decision, rejectionReason, adminNotes },
        },
      );
      setRejectTarget(null);
      setRejectReason('');
      setRejectNotes('');
      setNotice({
        type: decision === 'reject' ? 'warning' : 'success',
        message:
          decision === 'approve'
            ? `Approved ${entry.player?.fullName ?? 'player'} (staged as approved — awaiting explicit batch publish).`
            : decision === 'reject'
              ? `Rejected ${entry.player?.fullName ?? 'player'} with review reason.`
              : `Updated review state for ${entry.player?.fullName ?? 'player'}.`,
      });
      await loadBatches(batchDetail.batch.id);
      await loadBatchDetail(batchDetail.batch.id);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to record review decision.',
      });
    }
  };

  const handlePublishApproved = async () => {
    if (!batchDetail) return;
    setPublishing(true);
    try {
      const res = await apiRequest<{ publishedCount: number; batch: PlayerDraftBatch }>(
        `/api/admin/draft-batches/${batchDetail.batch.id}/publish-approved`,
        { method: 'POST' },
      );
      setConfirmPublishBatch(false);
      setNotice({
        type: 'success',
        message: `Explicitly published ${res.publishedCount} approved player(s) from "${res.batch.batchName}" into the live Main Game roster.`,
      });
      await loadBatches(res.batch.id);
      await loadBatchDetail(res.batch.id);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to publish approved players.',
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <AdminLayout sectionTitle="Player Drafts & Publication" breadcrumb="Game Management / Player Drafts">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="bg-[#0B1B33] border border-[#1F3352] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-slate-300 leading-relaxed max-w-2xl">
            <p className="font-display-sans font-semibold text-[#D4AF37] uppercase tracking-wider">
              Two-Stage Publication Governance
            </p>
            <p className="mt-1">
              Draft entries must pass review into <strong className="text-white">Approved</strong> state before they can be released. Approving an entry never auto-publishes it—only explicit publication releases players to Franchise Owners.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateBatch}
            className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New Draft Batch</span>
          </button>
        </div>

        {loadingList ? (
          <LoadingStateBlock dark label="Loading draft batches..." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Batch Selector Column */}
            <div className="lg:col-span-4 space-y-3">
              {batches.length === 0 ? (
                <EditorialCard dark className="p-6 text-center text-xs text-slate-400">
                  No draft batches created yet.
                </EditorialCard>
              ) : (
                batches.map((b) => {
                  const selected = b.id === selectedBatchId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBatchId(b.id)}
                      className={`w-full text-left border p-4 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0B1B33] border-[#D4AF37]'
                          : 'bg-[#101F36] border-[#1F3352] hover:border-[#293852]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-data">
                        <span className="text-[#D4AF37]">{b.batchCode}</span>
                        <StatusText label={b.status.replace('_', ' ')} tone={statusTone(b.status)} />
                      </div>
                      <p className="mt-1.5 font-editorial text-base font-bold text-white">
                        {b.batchName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {b.associatedLeague} · {b.associatedSeason}
                      </p>
                      <div className="mt-3 pt-2.5 border-t border-[#1F3352] grid grid-cols-4 gap-1 text-center text-[11px]">
                        <div>
                          <p className="text-slate-400">Total</p>
                          <p className="font-mono-data text-white">{b.counts.total}</p>
                        </div>
                        <div>
                          <p className="text-amber-300">Review</p>
                          <p className="font-mono-data text-amber-300">{b.counts.pendingReview}</p>
                        </div>
                        <div>
                          <p className="text-blue-300">Appr.</p>
                          <p className="font-mono-data text-blue-300">{b.counts.approved}</p>
                        </div>
                        <div>
                          <p className="text-emerald-300">Pub.</p>
                          <p className="font-mono-data text-emerald-300">{b.counts.published}</p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Batch Inspector */}
            <div className="lg:col-span-8">
              {loadingDetail || !batchDetail ? (
                <LoadingStateBlock dark label="Select a draft batch to inspect..." />
              ) : (
                <EditorialCard dark className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1F3352] pb-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-mono-data">
                        <span className="text-[#D4AF37]">{batchDetail.batch.batchCode}</span>
                        <span className="text-slate-500">·</span>
                        <StatusText
                          label={batchDetail.batch.status.replace('_', ' ')}
                          tone={statusTone(batchDetail.batch.status)}
                        />
                      </div>
                      <h2 className="mt-1 font-editorial text-2xl font-bold text-white">
                        {batchDetail.batch.batchName}
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        {batchDetail.batch.description || 'No batch description provided.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditBatch(batchDetail.batch)}
                        className="border border-[#293852] hover:border-white px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
                      >
                        Edit Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleArchiveBatch(batchDetail.batch)}
                        className="inline-flex items-center gap-1 border border-[#293852] hover:border-amber-400 px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>{batchDetail.batch.status === 'archived' ? 'Restore' : 'Archive'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void openAddPlayersPicker()}
                        className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Players</span>
                      </button>
                      <button
                        type="button"
                        disabled={batchDetail.batch.counts.approved === 0}
                        onClick={() => setConfirmPublishBatch(true)}
                        className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-40 text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          Publish Approved ({batchDetail.batch.counts.approved})
                        </span>
                      </button>
                    </div>
                  </div>

                  {confirmPublishBatch && (
                    <div className="bg-amber-950/60 border border-[#F59E0B]/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
                      <span>
                        Confirm explicit publication of{' '}
                        <strong>{batchDetail.batch.counts.approved} approved player(s)</strong> into
                        the live Main Game Player Discovery?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmPublishBatch(false)}
                          className="border border-amber-300/40 px-3 py-1.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={publishing}
                          onClick={() => void handlePublishApproved()}
                          className="bg-[#D4AF37] text-[#0B1B33] font-bold px-4 py-1.5 cursor-pointer"
                        >
                          {publishing ? 'Publishing...' : 'Confirm & Publish Approved'}
                        </button>
                      </div>
                    </div>
                  )}

                  {batchDetail.entries.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      <FileCheck2 className="w-7 h-7 text-slate-500 mx-auto mb-2" />
                      No players staged in this batch yet. Use "Add Players" or CSV Import to stage candidates.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {batchDetail.entries.map((entry) => {
                        const p = entry.player;
                        if (!p) return null;
                        return (
                          <div
                            key={entry.id}
                            className="bg-[#0B1B33] border border-[#1F3352] p-4 flex flex-col gap-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <PlayerAvatar
                                  photoUrl={p.photoUrl}
                                  name={p.fullName}
                                  role={p.primaryRole}
                                  tier={p.market.playerTier}
                                  size="md"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p className="font-display-sans font-semibold text-sm text-white truncate">
                                      {p.fullName}
                                    </p>
                                    <span className="font-mono-data text-[11px] text-slate-400">
                                      {p.playerCode}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-300">
                                    {p.nationality} · {p.primaryRole} · OVR{' '}
                                    <strong className="text-[#D4AF37]">{p.ratings.overallRating}</strong> ·{' '}
                                    {p.market.playerTier}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <StatusText
                                  label={entry.draftStatus.replace('_', ' ')}
                                  tone={statusTone(entry.draftStatus)}
                                />
                                <button
                                  type="button"
                                  onClick={() => setEditingPlayer(p)}
                                  className="inline-flex items-center gap-1 border border-[#293852] hover:border-white px-2.5 py-1.5 text-xs text-slate-200 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>

                                {entry.draftStatus === 'draft' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleReviewDecision(entry, 'submit_review')}
                                    className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#1E3A8A] px-2.5 py-1.5 text-xs text-white cursor-pointer"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>Submit Review</span>
                                  </button>
                                )}

                                {(entry.draftStatus === 'draft' || entry.draftStatus === 'pending_review') && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleReviewDecision(entry, 'approve')}
                                      className="inline-flex items-center gap-1 bg-[#16A34A] hover:bg-emerald-700 px-2.5 py-1.5 text-xs text-white font-semibold cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Approve</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectTarget(entry);
                                        setRejectReason(entry.rejectionReason || '');
                                        setRejectNotes(entry.adminNotes || '');
                                      }}
                                      className="inline-flex items-center gap-1 border border-red-400/50 hover:bg-red-950/60 px-2.5 py-1.5 text-xs text-red-300 cursor-pointer"
                                    >
                                      <XCircle className="w-3 h-3" />
                                      <span>Reject</span>
                                    </button>
                                  </>
                                )}

                                {entry.draftStatus === 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleReviewDecision(entry, 'resubmit')}
                                    className="inline-flex items-center gap-1 bg-[#F59E0B] text-[#0B1B33] font-semibold px-2.5 py-1.5 text-xs cursor-pointer"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>Resubmit for Review</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {entry.rejectionReason && (
                              <p className="text-xs text-red-200 bg-red-950/40 border border-[#EF4444]/30 px-3 py-2">
                                <strong>Rejection Reason:</strong> {entry.rejectionReason}
                              </p>
                            )}
                            {entry.adminNotes && (
                              <p className="text-[11px] text-slate-400">
                                Notes: {entry.adminNotes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </EditorialCard>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Batch Modal */}
      {batchModalMode && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBatch}
            className="bg-[#101F36] border border-[#293852] text-white w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
              <h3 className="font-editorial text-xl font-bold">
                {batchModalMode === 'create' ? 'Create Draft Batch' : 'Edit Draft Batch'}
              </h3>
              <button
                type="button"
                onClick={() => setBatchModalMode(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-display-sans text-slate-300 mb-1">
                Batch Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="e.g. Season I Overseas Pace Supplement"
                className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-display-sans text-slate-300 mb-1">
                  Associated League
                </label>
                <select
                  value={batchLeague}
                  onChange={(e) => setBatchLeague(e.target.value)}
                  className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
                >
                  <option value="Global">Global Pool</option>
                  {GLOBAL_LEAGUES_PREVIEW.map((lg) => (
                    <option key={lg.code} value={lg.name}>
                      {lg.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-display-sans text-slate-300 mb-1">
                  Season
                </label>
                <input
                  type="text"
                  value={batchSeason}
                  onChange={(e) => setBatchSeason(e.target.value)}
                  className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-display-sans text-slate-300 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={batchDesc}
                onChange={(e) => setBatchDesc(e.target.value)}
                className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBatchModalMode(null)}
                className="border border-[#293852] px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBatch}
                className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
              >
                {savingBatch ? 'Saving...' : 'Save Batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Players Picker Modal */}
      {addPlayersOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-4">
          <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-[#1F3352] bg-[#0B1B33] flex items-center justify-between">
              <h3 className="font-editorial text-lg font-bold">
                Stage Players into {batchDetail?.batch.batchCode}
              </h3>
              <button
                type="button"
                onClick={() => setAddPlayersOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {availablePlayers.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  All non-archived players are already staged in this batch.
                </p>
              ) : (
                availablePlayers.map((p) => {
                  const checked = pickedPlayerIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center justify-between gap-3 p-3 border cursor-pointer ${
                        checked ? 'bg-[#1E40AF]/25 border-[#3B82F6]' : 'bg-[#0B1B33] border-[#1F3352]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setPickedPlayerIds((prev) =>
                              e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id),
                            )
                          }
                          className="accent-[#D4AF37]"
                        />
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {p.fullName} <span className="font-mono-data text-slate-400">({p.playerCode})</span>
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {p.nationality} · {p.primaryRole} · OVR {p.ratings.overallRating}
                          </p>
                        </div>
                      </div>
                      <StatusText label={p.publicationStatus.replace('_', ' ')} tone={statusTone(p.publicationStatus)} />
                    </label>
                  );
                })
              )}
            </div>
            <div className="p-4 border-t border-[#1F3352] bg-[#0B1B33] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddPlayersOpen(false)}
                className="border border-[#293852] px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pickedPlayerIds.length === 0 || addingPlayers}
                onClick={() => void handleAddPlayers()}
                className="bg-[#D4AF37] disabled:opacity-40 text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
              >
                {addingPlayers ? 'Staging...' : `Add ${pickedPlayerIds.length} Player(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-4">
          <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-md p-6 space-y-4">
            <h3 className="font-editorial text-lg font-bold">
              Reject Draft Entry · {rejectTarget.player?.fullName}
            </h3>
            <div>
              <label className="block text-xs font-display-sans text-slate-300 mb-1">
                Required Rejection Reason *
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Explain what attributes, price, or identity fields must be corrected..."
                className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-display-sans text-slate-300 mb-1">
                Internal Admin Notes
              </label>
              <input
                type="text"
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="border border-[#293852] px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectReason.trim().length < 4}
                onClick={() =>
                  void handleReviewDecision(rejectTarget, 'reject', rejectReason, rejectNotes)
                }
                className="bg-[#EF4444] disabled:opacity-40 text-white font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Player Inline from Batch */}
      {editingPlayer && ratingConfig && (
        <AdminPlayerFormModal
          player={editingPlayer}
          ratingConfig={ratingConfig}
          onClose={() => setEditingPlayer(null)}
          onSaved={(_saved, msg) => {
            setEditingPlayer(null);
            setNotice({ type: 'success', message: msg });
            if (selectedBatchId) void loadBatchDetail(selectedBatchId);
            void loadBatches(selectedBatchId);
          }}
        />
      )}
    </AdminLayout>
  );
}
