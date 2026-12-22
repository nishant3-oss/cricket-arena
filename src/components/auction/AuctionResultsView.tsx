import React, { useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { EditorialCard, NotificationBanner, type BannerNotice } from '../ui/EditorialPrimitives.tsx';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { auctionSound } from '../../lib/auctionAudio.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import type { AuctionRoomState, ChallengeAttemptRecord } from '../../types/domain.ts';

type ResultsTab = 'summary' | 'squads' | 'ledger';

export function AuctionResultsView({
  room,
  onBackToHub,
  onReplayChallenge,
  onRefreshRoom,
}: {
  room: AuctionRoomState;
  onBackToHub: () => void;
  onReplayChallenge?: (challengeId: string) => void;
  onRefreshRoom: () => Promise<unknown>;
}) {
  const { player, refreshPlayerSession } = useAuth();
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [tab, setTab] = useState<ResultsTab>('summary');
  const [squadPage, setSquadPage] = useState(1);

  const myFranchise = player
    ? room.franchises.find((f) => f.ownerUserId === player.id) ?? room.franchises[0]
    : room.franchises[0];

  const soldLots = room.lots.filter((l) => l.status === 'sold');
  const unsoldLots = room.lots.filter((l) => l.status === 'unsold');
  const topSignings = [...soldLots].sort((a, b) => (b.soldPrice ?? 0) - (a.soldPrice ?? 0)).slice(0, 8);
  const challengeAttempt = room.challengeEvaluation;

  const squadsPerPage = 3;
  const totalSquadPages = Math.max(1, Math.ceil(room.franchises.length / squadsPerPage));
  const pagedFranchises = room.franchises.slice(
    (squadPage - 1) * squadsPerPage,
    squadPage * squadsPerPage,
  );

  const handleClaim = async (attempt: ChallengeAttemptRecord) => {
    setClaiming(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ xpGranted: number; reputationGranted: number }>(
        `/api/challenges/attempts/${attempt.id}/claim`,
        { method: 'POST' },
      );
      await refreshPlayerSession();
      await onRefreshRoom();
      auctionSound.playMilestone();
      setNotice({
        type: 'success',
        title: 'Challenge Reward Credited',
        message: `Added +${res.xpGranted} Career XP and +${res.reputationGranted} Reputation points.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Reward Claim Rejected',
        message: err instanceof ApiError ? err.message : 'Unable to claim reward.',
      });
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5">
      {/* Top Bar + Tabs */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E2DDD3] rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Modes</span>
          </button>
          <span className="font-mono text-[11px] text-[#475569] hidden sm:inline">
            {room.summary.roomCode} · Concluded
          </span>
        </div>

        <div className="flex items-center gap-1 bg-[#F8F6F0] border border-[#E2DDD3] rounded-md p-0.5">
          {(
            [
              { id: 'summary', label: 'Summary' },
              { id: 'squads', label: `Squads (${room.franchises.length})` },
              { id: 'ledger', label: `Signings & Unsold` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded text-xs font-display-sans font-bold cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'bg-[#0B1B33] text-[#D4AF37]' : 'text-[#475569]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="shrink-0">
          <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
        </div>
      )}

      {/* Tab Content */}
      {tab === 'summary' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-y-auto hud-scroll">
          <EditorialCard dark className="shrink-0 rounded-lg p-3.5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div>
              <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-semibold">
                Final Hammer · Official Auction Ledger
              </p>
              <h2 className="mt-1 font-editorial text-lg sm:text-2xl font-bold text-white">
                {room.summary.title}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-300">
                {soldLots.length} players signed across {room.franchises.length} franchises · {unsoldLots.length} unsold.
              </p>
            </div>

            {myFranchise && (
              <div className="bg-[#122645] border border-[#2A4166] p-3.5 sm:min-w-[240px]">
                <p className="font-display-sans text-[10px] uppercase tracking-wider text-[#D4AF37] font-semibold">
                  Your Closing Balance
                </p>
                <p className="font-editorial text-base font-bold text-white mt-0.5 truncate">
                  {myFranchise.franchiseName}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="text-slate-300">Signed</p>
                    <p className="font-mono font-bold text-white tabular-nums">
                      {myFranchise.squadCount} Players
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-300">Purse Left</p>
                    <p className="font-mono font-bold text-[#D4AF37] tabular-nums">
                      {formatAuctionMoney(myFranchise.remainingPurse, room.rules.currency)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </EditorialCard>

          {challengeAttempt ? (
            <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden p-4 border-[#D4AF37]">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD3] pb-3">
                <div>
                  <p className="font-display-sans text-[10px] uppercase tracking-wider text-[#B45309] font-bold">
                    Challenge Verification
                  </p>
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    {challengeAttempt.status === 'completed' || challengeAttempt.status === 'reward_claimed'
                      ? 'Objectives Completed'
                      : 'Objectives Not Met'}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {challengeAttempt.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => void handleClaim(challengeAttempt)}
                      disabled={claiming}
                      className="inline-flex items-center gap-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white font-display-sans font-bold text-xs px-3.5 py-2 cursor-pointer disabled:opacity-60"
                    >
                      <Award className="w-4 h-4" aria-hidden="true" />
                      <span>{claiming ? 'Claiming...' : 'Claim XP & Rep'}</span>
                    </button>
                  )}
                  {challengeAttempt.status === 'reward_claimed' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#16A34A]/10 text-[#15803D] border border-[#16A34A] text-xs font-display-sans font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      +{challengeAttempt.rewardXpGranted} XP Claimed
                    </span>
                  )}
                  {room.summary.challengeId && onReplayChallenge && (
                    <button
                      type="button"
                      onClick={() => onReplayChallenge(room.summary.challengeId!)}
                      className="inline-flex items-center gap-1.5 bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                      <span>Replay</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5 overflow-y-auto hud-scroll">
                {challengeAttempt.objectiveResults.map((res) => (
                  <div
                    key={res.objectiveId}
                    className={`p-3 border flex items-start gap-2 text-xs ${
                      res.passed
                        ? 'border-[#16A34A]/40 bg-[#16A34A]/5 text-[#0B1B33]'
                        : 'border-[#EF4444]/40 bg-[#EF4444]/5 text-[#0B1B33]'
                    }`}
                  >
                    {res.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div>
                      <p className="font-display-sans font-semibold">{res.label}</p>
                      <p className="font-mono text-[11px] text-[#475569] mt-0.5">
                        Actual: {res.actualValue} · Required: {res.targetValue}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </EditorialCard>
          ) : (
            <EditorialCard className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">
              <h3 className="shrink-0 font-editorial text-base font-bold text-[#0B1B33] pb-2 border-b border-[#E2DDD3]">
                Your Signed Roster ({myFranchise?.recentPurchases.length ?? 0})
              </h3>
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs">
                {!myFranchise || myFranchise.recentPurchases.length === 0 ? (
                  <p className="py-3 text-[#475569]">No players signed in this session.</p>
                ) : (
                  myFranchise.recentPurchases.map((p) => (
                    <div key={p.playerId} className="py-2 flex items-center justify-between">
                      <span className="font-display-sans font-semibold text-[#0B1B33]">
                        {p.playerName} <span className="text-[#475569] font-normal">· {p.role}</span>
                      </span>
                      <span className="font-mono font-bold text-[#1E40AF] tabular-nums">
                        {formatAuctionMoney(p.price, room.rules.currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </EditorialCard>
          )}
        </div>
      )}

      {tab === 'squads' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
          <div className="shrink-0 flex items-center justify-between">
            <h3 className="font-editorial text-base font-bold text-[#0B1B33]">
              Franchise Squads &amp; Purse Summary
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSquadPage((p) => Math.max(1, p - 1))}
                disabled={squadPage <= 1}
                className="p-1.5 border border-[#CBD5E1] bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs text-[#475569] tabular-nums">
                {squadPage}/{totalSquadPages}
              </span>
              <button
                type="button"
                onClick={() => setSquadPage((p) => Math.min(totalSquadPages, p + 1))}
                disabled={squadPage >= totalSquadPages}
                className="p-1.5 border border-[#CBD5E1] bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 [@media(max-height:500px)]:grid-cols-3 gap-3 overflow-y-auto hud-scroll">
            {pagedFranchises.map((f) => {
              const isMine = player && f.ownerUserId === player.id;
              return (
                <EditorialCard
                  key={f.id}
                  className={`p-4 flex flex-col overflow-hidden ${isMine ? 'border-[#1E40AF] ring-1 ring-[#1E40AF]/20' : ''}`}
                >
                  <div className="shrink-0 flex items-start justify-between border-b border-[#E2DDD3] pb-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 inline-block shrink-0" style={{ backgroundColor: f.accentHex }} />
                        <h4 className="font-editorial text-sm font-bold text-[#0B1B33] truncate">
                          {f.franchiseName}
                        </h4>
                      </div>
                      <p className="text-[11px] text-[#475569] mt-0.5 truncate">
                        {f.squadCount}/{room.rules.maxSquadSize} signed ({f.overseasCount} OS)
                      </p>
                    </div>
                    <p className="font-mono text-xs font-bold text-[#0B1B33] tabular-nums shrink-0">
                      {formatAuctionMoney(f.remainingPurse, room.rules.currency)}
                    </p>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3]/70 text-xs mt-2">
                    {f.recentPurchases.length === 0 ? (
                      <p className="py-2 text-[#475569]">No players acquired.</p>
                    ) : (
                      f.recentPurchases.map((p) => (
                        <div key={p.playerId} className="py-1.5 flex items-center justify-between gap-2">
                          <span className="font-display-sans font-semibold text-[#0B1B33] truncate">
                            {p.playerName}
                          </span>
                          <span className="font-mono font-semibold text-[#1E40AF] tabular-nums shrink-0">
                            {formatAuctionMoney(p.price, room.rules.currency)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </EditorialCard>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 [@media(max-height:500px)]:grid-cols-2 gap-3 overflow-hidden">
          <EditorialCard className="min-h-0 flex flex-col overflow-hidden p-4">
            <div className="shrink-0 flex items-center gap-2 pb-2 border-b border-[#E2DDD3]">
              <Trophy className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-editorial text-base font-bold text-[#0B1B33]">Headline Acquisitions</h3>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs">
              {topSignings.length === 0 ? (
                <p className="py-3 text-[#475569]">No lots sold.</p>
              ) : (
                topSignings.map((l) => {
                  const buyer = room.franchises.find((f) => f.id === l.soldToFranchiseId);
                  return (
                    <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display-sans font-bold text-[#0B1B33] truncate">{l.player.fullName}</p>
                        <p className="text-[11px] text-[#475569] truncate">
                          {l.player.primaryRole} · {buyer?.franchiseName ?? 'Club'}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#D4AF37] text-xs tabular-nums shrink-0">
                        {formatAuctionMoney(l.soldPrice ?? 0, room.rules.currency)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </EditorialCard>

          <EditorialCard className="min-h-0 flex flex-col overflow-hidden p-4">
            <div className="shrink-0 flex items-center gap-2 pb-2 border-b border-[#E2DDD3]">
              <Gavel className="w-4 h-4 text-[#475569]" aria-hidden="true" />
              <h3 className="font-editorial text-base font-bold text-[#0B1B33]">Unsold Lots ({unsoldLots.length})</h3>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs">
              {unsoldLots.length === 0 ? (
                <p className="py-3 text-[#16A34A] font-display-sans font-semibold">
                  Every player on the auction list found a franchise!
                </p>
              ) : (
                unsoldLots.map((l) => (
                  <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-display-sans font-semibold text-[#0B1B33] truncate">
                      {l.player.fullName} ({l.player.primaryRole})
                    </span>
                    <span className="font-mono text-[#475569] shrink-0">
                      Base {formatAuctionMoney(l.basePrice, room.rules.currency)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </EditorialCard>
        </div>
      )}
    </div>
  );
}
