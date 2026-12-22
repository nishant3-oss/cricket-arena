import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Play,
  RotateCcw,
  Swords,
  XCircle,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { auctionSound } from '../lib/auctionAudio.ts';
import {
  EditorialCard,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import type { ChallengeAttemptRecord, ChallengeDefinition } from '../types/domain.ts';

const THEME_ACCENTS: Record<ChallengeDefinition['coverTheme'], string> = {
  'navy-gold': 'bg-[#0B1B33] text-[#D4AF37]',
  'royal-blue': 'bg-[#1E40AF] text-white',
  emerald: 'bg-[#14532D] text-white',
  crimson: 'bg-[#7F1D1D] text-white',
  slate: 'bg-[#1E293B] text-[#D4AF37]',
};

export function ChallengeArenaPage() {
  const { player, refreshPlayerSession } = useAuth();
  const { navigate } = useRouter();
  const [challenges, setChallenges] = useState<ChallengeDefinition[]>([]);
  const [attempts, setAttempts] = useState<ChallengeAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [page, setPage] = useState(1);

  const loadChallenges = useCallback(async () => {
    try {
      const res = await apiRequest<{
        challenges: ChallengeDefinition[];
        attempts: ChallengeAttemptRecord[];
      }>('/api/challenges');
      setChallenges(res.challenges);
      setAttempts(res.attempts);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Unable to Load Challenges',
        message: err instanceof ApiError ? err.message : 'Please try refreshing.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const handleStartChallenge = async (challengeId: string) => {
    setBusyId(challengeId);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: { summary: { id: string } } }>(
        `/api/challenges/${challengeId}/start`,
        { method: 'POST' },
      );
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Cannot Start Challenge',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimReward = async (attemptId: string) => {
    setBusyId(attemptId);
    setNotice(null);
    try {
      const res = await apiRequest<{
        xpGranted: number;
        reputationGranted: number;
      }>(`/api/challenges/attempts/${attemptId}/claim`, { method: 'POST' });
      await refreshPlayerSession();
      await loadChallenges();
      auctionSound.playMilestone();
      setNotice({
        type: 'success',
        title: 'Challenge Reward Credited',
        message: `Earned +${res.xpGranted} Career XP and +${res.reputationGranted} Reputation.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Claim Rejected',
        message: err instanceof ApiError ? err.message : 'Unable to claim reward.',
      });
    } finally {
      setBusyId(null);
    }
  };

  if (!player) return null;

  const latestAttemptByChallenge = new Map<string, ChallengeAttemptRecord>();
  for (const att of attempts) {
    if (!latestAttemptByChallenge.has(att.challengeId)) {
      latestAttemptByChallenge.set(att.challengeId, att);
    }
  }

  const completedCount = challenges.filter((c) => {
    const a = latestAttemptByChallenge.get(c.id);
    return a?.status === 'completed' || a?.status === 'reward_claimed';
  }).length;

  const filteredChallenges = challenges.filter((c) => {
    const st = latestAttemptByChallenge.get(c.id)?.status ?? 'not_started';
    const isDone = st === 'completed' || st === 'reward_claimed';
    if (filter === 'completed') return isDone;
    if (filter === 'pending') return !isDone;
    return true;
  });

  const pageSize = 2;
  const totalPages = Math.max(1, Math.ceil(filteredChallenges.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedChallenges = filteredChallenges.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <GameLayout title="Challenge Arena">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5">
        {/* Compact Header & Filter/Pagination Bar */}
        <EditorialCard dark className="shrink-0 rounded-lg p-2.5 sm:p-3.5 flex flex-wrap items-center justify-between gap-2 sm:gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/game-modes')}
              className="inline-flex items-center gap-1 text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Modes</span>
            </button>
            <div className="min-w-0">
              <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#F59E0B] font-bold">
                Casual / Practice (Unranked) · Owner XP &amp; Rep Only
              </p>
              <h1 className="font-editorial text-base sm:text-lg font-bold text-white truncate">
                Challenge Arena · {completedCount}/{challenges.length} Cleared
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex border border-[#243B61] bg-[#081529] rounded-md p-0.5">
              {(['all', 'pending', 'completed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setFilter(tab);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-display-sans font-bold capitalize cursor-pointer ${
                    filter === tab ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-[#122645] border border-[#243B61] rounded-md px-1.5 py-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                aria-label="Previous challenges"
                className="p-1 text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-xs text-[#D4AF37] px-1.5 tabular-nums">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next challenges"
                className="p-1 text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </EditorialCard>

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {/* Paginated Challenge Cards Grid */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {loading ? (
            <EditorialCard className="rounded-lg p-5 text-sm text-[#475569]">
              Loading Challenge Arena scenarios...
            </EditorialCard>
          ) : pagedChallenges.length === 0 ? (
            <EditorialCard className="rounded-lg p-5 text-sm text-[#475569]">
              No challenges match the selected filter.
            </EditorialCard>
          ) : (
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 [@media(max-height:500px)]:grid-cols-2 gap-2.5 sm:gap-3 overflow-y-auto hud-scroll">
              {pagedChallenges.map((chal) => {
                const attempt = latestAttemptByChallenge.get(chal.id);
                const status = attempt?.status ?? 'not_started';
                const canClaim = status === 'completed';
                const inProgress = status === 'in_progress' && attempt;

                return (
                  <EditorialCard key={chal.id} className="rounded-lg flex flex-col justify-between min-h-0 overflow-hidden">
                    <div className="min-h-0 flex-1 flex flex-col overflow-hidden">
                      <div className={`shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between ${THEME_ACCENTS[chal.coverTheme]}`}>
                        <div className="min-w-0">
                          <p className="font-mono text-[10px] uppercase tracking-widest opacity-85 truncate">
                            {chal.code} · {chal.difficulty} AI
                          </p>
                          <h2 className="font-editorial text-base sm:text-lg font-bold truncate">
                            {chal.name}
                          </h2>
                        </div>
                        <Swords className="w-4 h-4 opacity-80 shrink-0" aria-hidden="true" />
                      </div>

                      <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3 sm:p-3.5 space-y-2.5 sm:space-y-3">
                        <p className="text-xs text-[#475569] leading-relaxed">{chal.description}</p>

                        <div className="grid grid-cols-4 gap-1.5 sm:gap-2 bg-[#F8F6F0] border border-[#E2DDD3] rounded-md p-2 sm:p-2.5 text-xs">
                          <div>
                            <p className="text-[9px] uppercase text-[#475569]">Purse</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-[11px] tabular-nums">
                              {formatAuctionMoney(chal.startingPurse, chal.currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] uppercase text-[#475569]">Squad</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-[11px] tabular-nums">
                              {chal.minSquadSize}–{chal.maxSquadSize}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] uppercase text-[#475569]">Rivals</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-[11px] tabular-nums">
                              {chal.franchiseCount - 1} AI
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] uppercase text-[#475569]">Timer</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-[11px] tabular-nums">
                              {chal.bidTimerSeconds}s
                            </p>
                          </div>
                        </div>

                        <div>
                          <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#0B1B33] mb-1.5">
                            Victory Objectives
                          </p>
                          <ul className="space-y-1">
                            {chal.objectives.map((obj) => {
                              const evalObj = attempt?.objectiveResults.find((r) => r.objectiveId === obj.id);
                              const passed = evalObj?.passed;
                              return (
                                <li key={obj.id} className="flex items-start gap-1.5 text-xs text-[#1A2333]">
                                  {status === 'completed' || status === 'reward_claimed' || passed ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                                  ) : status === 'failed' ? (
                                    <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                                  ) : (
                                    <Clock className="w-3.5 h-3.5 text-[#475569] shrink-0 mt-0.5" aria-hidden="true" />
                                  )}
                                  <span>{obj.label}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 px-4 py-2.5 bg-[#F8F6F0] border-t border-[#E2DDD3] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 text-xs">
                        <span className="inline-flex items-center gap-1 font-display-sans font-bold text-[#0B1B33]">
                          <Award className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                          +{chal.rewardXp} XP
                        </span>
                        <span className="font-display-sans font-semibold text-[#1E40AF]">
                          +{chal.rewardReputation} Rep
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {canClaim && attempt && (
                          <button
                            type="button"
                            onClick={() => handleClaimReward(attempt.id)}
                            disabled={busyId === attempt.id}
                            className="inline-flex items-center gap-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white font-display-sans font-bold text-xs px-3 min-h-[38px] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            <Award className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{busyId === attempt.id ? 'Claiming...' : 'Claim'}</span>
                          </button>
                        )}

                        {inProgress && (
                          <button
                            type="button"
                            onClick={() => navigate(`/auctions/${attempt.auctionId}`)}
                            className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-3 min-h-[38px] whitespace-nowrap cursor-pointer"
                          >
                            <span>Resume</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {(status === 'not_started' ||
                          status === 'failed' ||
                          (chal.isReplayable && (status === 'completed' || status === 'reward_claimed'))) && (
                          <button
                            type="button"
                            onClick={() => handleStartChallenge(chal.id)}
                            disabled={busyId === chal.id}
                            className="inline-flex items-center gap-1.5 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-3.5 min-h-[38px] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                          >
                            {status === 'not_started' ? (
                              <Play className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                            )}
                            <span>
                              {busyId === chal.id
                                ? 'Starting...'
                                : status === 'not_started'
                                  ? 'Start Challenge'
                                  : 'Replay'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </EditorialCard>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </GameLayout>
  );
}
