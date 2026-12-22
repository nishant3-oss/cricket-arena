import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Gavel } from 'lucide-react';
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
import { formatAuctionMoney } from '../../lib/auctionRules.ts';
import type {
  AuctionRoomSummary,
  FranchisePlayerAssignment,
  FranchisePlayerReleaseRecord,
} from '../../types/domain.ts';

export function FranchiseHistoryPage() {
  const { navigate } = useRouter();
  const [recentAuctions, setRecentAuctions] = useState<AuctionRoomSummary[]>([]);
  const [allAssignments, setAllAssignments] = useState<FranchisePlayerAssignment[]>([]);
  const [releasedHistory, setReleasedHistory] = useState<FranchisePlayerReleaseRecord[]>([]);
  const [objectives, setObjectives] = useState<
    Array<{ id: string; label: string; completed: boolean; progressLabel: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [activeTab, setActiveTab] = useState<'auctions' | 'signings'>('auctions');

  useEffect(() => {
    apiRequest<{
      recentAuctions: AuctionRoomSummary[];
      allAssignments: FranchisePlayerAssignment[];
      releasedHistory: FranchisePlayerReleaseRecord[];
      seasonObjectives: Array<{ id: string; label: string; completed: boolean; progressLabel: string }>;
    }>('/api/franchise/history')
      .then((res) => {
        setRecentAuctions(res.recentAuctions);
        setAllAssignments(res.allAssignments);
        setReleasedHistory(res.releasedHistory);
        setObjectives(res.seasonObjectives);
      })
      .catch((err) => {
        setNotice({
          type: 'error',
          message: err instanceof ApiError ? err.message : 'Unable to load franchise history.',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <GameLayout
      title="Franchise Archive & History"
      subtitle="Permanent record of completed auctions, historical player signings, releases, and season milestones."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader />
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading franchise archives..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-2.5 overflow-hidden">
            <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
              <button
                type="button"
                onClick={() => setActiveTab('auctions')}
                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'auctions' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Auctions &amp; Milestones ({recentAuctions.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('signings')}
                className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'signings' ? 'bg-[#0B1B33] text-white' : 'bg-white border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Signing Provenance ({allAssignments.length})
              </button>
            </div>

            {activeTab === 'auctions' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
                <EditorialCard className="lg:col-span-7 rounded-lg p-3 sm:p-4 flex flex-col lg:min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Auction Chronicle
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                      Franchise Auction Rooms ({recentAuctions.length})
                    </h3>
                  </div>
                  {recentAuctions.length === 0 ? (
                    <p className="text-xs text-[#475569]">No auction rooms recorded yet.</p>
                  ) : (
                    <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] text-xs pr-1">
                      {recentAuctions.map((room) => (
                        <div key={room.id} className="py-2 flex items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-[#0B1B33] truncate">
                              {room.title}
                            </p>
                            <p className="text-[11px] text-[#475569] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
                              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {room.roomCode} · {room.leagueName} · {room.pacingPreset ?? room.speedPreset} ·{' '}
                                {room.status.replace('_', ' ')}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate(`/auctions/${room.id}`)}
                            className="bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold px-3 py-1.5 min-h-[34px] rounded-md shrink-0 cursor-pointer"
                          >
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </EditorialCard>

                <EditorialCard className="lg:col-span-5 rounded-lg p-3 sm:p-4 flex flex-col lg:min-h-0 lg:overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Board Ledger
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Season Milestone Progress</h3>
                  </div>
                  <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll space-y-2 text-xs pr-1">
                    {objectives.map((obj) => (
                      <div key={obj.id} className="flex items-center justify-between gap-2 border-b border-[#E2DDD3] last:border-b-0 pb-2">
                        <span className="flex items-center gap-2 font-display-sans font-medium text-[#0B1B33] min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${obj.completed ? 'text-[#16A34A]' : 'text-[#CBD5E1]'}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{obj.label}</span>
                        </span>
                        <span className="font-mono text-[#475569] tabular-nums shrink-0">{obj.progressLabel}</span>
                      </div>
                    ))}
                  </div>
                </EditorialCard>
              </div>
            )}

            {activeTab === 'signings' && (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Permanent Signing Provenance
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                      All Historical Signings ({allAssignments.length})
                    </h3>
                  </div>
                  {releasedHistory.length > 0 && (
                    <span className="text-[11px] font-mono text-[#475569]">
                      Historical releases logged: {releasedHistory.length}
                    </span>
                  )}
                </div>
                {allAssignments.length === 0 ? (
                  <p className="text-xs text-[#475569]">No historical player signings yet.</p>
                ) : (
                  <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                    <table className="w-full min-w-[560px] text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                          <th className="py-2 pr-3">Player</th>
                          <th className="py-2 pr-3">Role</th>
                          <th className="py-2 pr-3">Origin Auction</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Winning Bid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DDD3]">
                        {allAssignments.map((a) => (
                          <tr key={a.id}>
                            <td className="py-2 pr-3 font-bold text-[#0B1B33]">{a.player.fullName}</td>
                            <td className="py-2 pr-3 text-[#475569]">{a.player.primaryRole}</td>
                            <td className="py-2 pr-3 text-[#475569]">
                              <span className="inline-flex items-center gap-1">
                                <Gavel className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                                {a.auctionTitle}
                              </span>
                            </td>
                            <td className="py-2 pr-3">
                              <span
                                className={`font-mono uppercase font-semibold ${
                                  a.status === 'active' ? 'text-[#16A34A]' : 'text-[#475569]'
                                }`}
                              >
                                {a.status}
                              </span>
                            </td>
                            <td className="py-2 text-right font-mono font-bold text-[#0B1B33] tabular-nums">
                              {formatAuctionMoney(a.purchasePrice, a.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </EditorialCard>
            )}
          </div>
        )}
      </div>
    </GameLayout>
  );
}
