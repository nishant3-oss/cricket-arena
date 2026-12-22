import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardList, Shield, Trash2, X } from 'lucide-react';
import { GameLayout } from '../../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../../components/franchise/FranchiseHqShell.tsx';
import { PlayerAvatar } from '../../components/players/PlayerAvatar.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { useRouter } from '../../lib/router.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type { FranchisePlayerAssignment, LeagueSquadRuleConfig } from '../../types/domain.ts';

export function FranchiseSquadDetailPage({ playerId }: { playerId: string }) {
  const { navigate } = useRouter();
  const [assignment, setAssignment] = useState<FranchisePlayerAssignment | null>(null);
  const [leagueRules, setLeagueRules] = useState<LeagueSquadRuleConfig | null>(null);
  const [inDefaultLineup, setInDefaultLineup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [showReleaseModal, setShowReleaseModal] = useState(false);
  const [releaseReason, setReleaseReason] = useState('Purse restructuring');
  const [releasing, setReleasing] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        assignment: FranchisePlayerAssignment;
        leagueRules: LeagueSquadRuleConfig;
        inDefaultLineup: boolean;
      }>(`/api/franchise/squad/${encodeURIComponent(playerId)}`);
      setAssignment(res.assignment);
      setLeagueRules(res.leagueRules);
      setInDefaultLineup(res.inDefaultLineup);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load franchise player dossier.',
      });
    } finally {
      setLoading(false);
    }
  }, [playerId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleRelease = async () => {
    if (!assignment) return;
    setReleasing(true);
    try {
      const res = await apiRequest<{
        release: { playerName: string; refundAmount: number; currency: string };
      }>('/api/franchise/release', {
        method: 'POST',
        body: { assignmentId: assignment.id, reason: releaseReason },
      });
      setShowReleaseModal(false);
      setNotice({
        type: 'success',
        message: `${res.release.playerName} released with ${formatAuctionMoney(
          res.release.refundAmount,
          res.release.currency,
        )} purse refund.`,
      });
      await loadDetail();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Release failed.',
      });
    } finally {
      setReleasing(false);
    }
  };

  return (
    <GameLayout
      title={assignment ? assignment.player.fullName : 'Squad Player Dossier'}
      subtitle="Permanent player attributes, auction contract provenance, and squad status."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader leagueLabel={leagueRules?.leagueName} />

        <div className="shrink-0 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/franchise/squad')}
            className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Squad Roster</span>
          </button>
        </div>

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading player dossier..." />
          </div>
        ) : !assignment ? (
          <EditorialCard className="rounded-lg p-6 sm:p-8 text-center">
            <p className="font-editorial text-lg sm:text-xl font-bold text-[#0B1B33]">Player Not Found in Franchise</p>
            <button
              type="button"
              onClick={() => navigate('/franchise/squad')}
              className="mt-4 rounded-md bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-4 py-2 min-h-[38px] cursor-pointer"
            >
              Return to Squad
            </button>
          </EditorialCard>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
            <EditorialCard className="lg:col-span-8 rounded-lg p-3 sm:p-5 flex flex-col gap-3 sm:gap-4 lg:min-h-0 lg:overflow-y-auto hud-scroll">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3 border-b border-[#E2DDD3] pb-3 sm:pb-4">
                <div className="flex items-start gap-3">
                  <PlayerAvatar
                    photoUrl={assignment.player.photoUrl}
                    name={assignment.player.fullName}
                    role={assignment.player.primaryRole}
                    tier={assignment.player.market.playerTier}
                    size="lg"
                  />
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#1E40AF] font-semibold">
                      {assignment.player.playerCode} · {assignment.player.market.playerTier} ·{' '}
                      {assignment.player.market.overseasClassification}
                    </p>
                    <h2 className="font-editorial text-xl sm:text-3xl font-bold text-[#0B1B33] mt-0.5">
                      {assignment.player.fullName}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
                      {assignment.player.primaryRole}
                      {assignment.player.secondaryRole ? ` / ${assignment.player.secondaryRole}` : ''} ·{' '}
                      {assignment.player.nationality} · Age {assignment.player.age}
                    </p>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {assignment.player.battingHand} · {assignment.player.bowlingStyle}
                    </p>
                  </div>
                </div>

                <div className="bg-[#0B1B33] text-white rounded-md px-3.5 sm:px-4 py-2 text-center shrink-0 self-start">
                  <p className="text-[10px] uppercase tracking-widest text-[#D4AF37]">Overall Rating</p>
                  <p className="font-mono text-xl sm:text-2xl font-bold tabular-nums">
                    {assignment.player.ratings.overallRating}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 rounded-md bg-[#F8F6F0] border border-[#E2DDD3] p-2.5 sm:p-3 text-center">
                <div>
                  <p className="text-[10px] uppercase text-[#475569]">Batting</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#0B1B33] tabular-nums">
                    {assignment.player.ratings.battingRating}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-[#475569]">Bowling</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#0B1B33] tabular-nums">
                    {assignment.player.ratings.bowlingRating}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-[#475569]">Fielding</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#0B1B33] tabular-nums">
                    {assignment.player.ratings.fieldingRating}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-[#475569]">Form / Potential</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#16A34A] tabular-nums">
                    {assignment.player.form.currentForm} / {assignment.player.form.potential}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#0B1B33] mb-2">
                  T20 &amp; Franchise Career Numbers
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 text-xs rounded-md border border-[#E2DDD3] p-2.5 sm:p-3">
                  <div>
                    <p className="text-[#475569]">Matches</p>
                    <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                      {assignment.player.form.careerMatches}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#475569]">Career Runs</p>
                    <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                      {assignment.player.form.careerRuns}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#475569]">Career Wickets</p>
                    <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                      {assignment.player.form.careerWickets}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#475569]">Strike Rate / Econ</p>
                    <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                      {assignment.player.form.careerStrikeRate} / {assignment.player.form.careerEconomy}
                    </p>
                  </div>
                </div>
              </div>

              {assignment.player.biography && (
                <div>
                  <h3 className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#0B1B33] mb-1">
                    Scouting Dossier
                  </h3>
                  <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                    {assignment.player.biography || assignment.player.description}
                  </p>
                </div>
              )}
            </EditorialCard>

            <div className="lg:col-span-4 flex flex-col gap-3">
              <EditorialCard dark className="rounded-lg p-3.5 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Franchise Contract
                  </p>
                  <Shield className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                </div>

                <div>
                  <p className="text-xs text-slate-300">Acquisition Price</p>
                  <p className="font-mono text-xl sm:text-2xl font-bold text-[#D4AF37] tabular-nums">
                    {formatAuctionMoney(assignment.purchasePrice, assignment.currency)}
                  </p>
                </div>

                <dl className="space-y-2 text-xs border-t border-[#1F3352] pt-3">
                  <div className="flex justify-between">
                    <dt className="text-slate-300">Contract Status</dt>
                    <dd className="font-semibold uppercase text-white">{assignment.status}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-300">Origin Auction</dt>
                    <dd className="text-white text-right truncate max-w-[170px]">{assignment.auctionTitle}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-300">Signed On</dt>
                    <dd className="font-mono text-white">
                      {new Date(assignment.acquiredAt).toLocaleDateString()}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-slate-300">Playing XI Status</dt>
                    <dd className={inDefaultLineup ? 'text-[#16A34A] font-bold' : 'text-slate-300'}>
                      {inDefaultLineup ? 'Selected in Default XI' : 'Bench / Reserve'}
                    </dd>
                  </div>
                </dl>

                {assignment.status === 'active' ? (
                  <div className="pt-3 border-t border-[#1F3352] space-y-2">
                    <button
                      type="button"
                      onClick={() => navigate('/franchise/playing-xi')}
                      className="w-full rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs py-2.5 min-h-[38px] px-4 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ClipboardList className="w-4 h-4" aria-hidden="true" />
                      <span>Configure in Playing XI</span>
                    </button>
                    {leagueRules?.allowPlayerRelease && (
                      <button
                        type="button"
                        onClick={() => setShowReleaseModal(true)}
                        className="w-full rounded-md border border-[#EF4444] hover:bg-[#EF4444] text-white font-display-sans font-semibold text-xs py-2.5 min-h-[38px] px-4 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Release Player ({leagueRules.releaseRefundPct}% Refund)</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-md bg-[#122645] border border-[#2A4166] text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-[#D4AF37] font-semibold">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Released from Active Roster</span>
                    </div>
                    <p className="text-slate-300">
                      Refund credited: {formatAuctionMoney(assignment.refundAmount, assignment.currency)}
                    </p>
                  </div>
                )}
              </EditorialCard>
            </div>
          </div>
        )}

        {showReleaseModal && assignment && leagueRules && (
          <div className="fixed inset-0 z-50 bg-[#0B1B33]/75 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true">
            <div className="bg-white border border-[#0B1B33] rounded-xl overflow-hidden w-full max-w-md shadow-2xl">
              <div className="bg-[#0B1B33] text-white px-4 sm:px-5 py-3 flex items-center justify-between">
                <h3 className="font-editorial text-base sm:text-lg font-bold">Confirm Player Release</h3>
                <button type="button" onClick={() => setShowReleaseModal(false)} aria-label="Close modal" className="text-slate-300 hover:text-white p-1 rounded cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 sm:p-5 space-y-3.5 text-xs">
                <p className="text-[#1A2333]">
                  Release <strong>{assignment.player.fullName}</strong> for{' '}
                  <strong>
                    {formatAuctionMoney(
                      Math.round((assignment.purchasePrice * leagueRules.releaseRefundPct) / 100),
                      assignment.currency,
                    )}
                  </strong>{' '}
                  ({leagueRules.releaseRefundPct}% purse refund).
                </p>
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">Reason</label>
                  <input
                    type="text"
                    value={releaseReason}
                    onChange={(e) => setReleaseReason(e.target.value)}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-[#0B1B33]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2DDD3]">
                  <button
                    type="button"
                    onClick={() => setShowReleaseModal(false)}
                    className="px-4 py-2 min-h-[38px] rounded-md border border-[#CBD5E1] text-[#475569] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={releasing}
                    onClick={() => void handleRelease()}
                    className="px-4 py-2 min-h-[38px] rounded-md bg-[#B91C1C] text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {releasing ? 'Releasing...' : 'Confirm Release'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
