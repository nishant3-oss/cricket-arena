import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Gavel,
  Play,
  Shield,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest } from '../lib/api.ts';
import { EditorialCard } from '../components/ui/EditorialPrimitives.tsx';
import { LEAGUE_AUCTION_PRESETS } from '../lib/auctionRules.ts';
import type { AuctionRoomSummary, SavedSoloDraftConfig } from '../types/domain.ts';

const STATUS_LABELS: Record<AuctionRoomSummary['status'], { label: string; color: string }> = {
  lobby: { label: 'In Lobby', color: 'text-[#1E40AF] border-[#1E40AF]' },
  in_progress: { label: 'Live Now', color: 'text-[#16A34A] border-[#16A34A]' },
  paused: { label: 'Paused', color: 'text-[#B45309] border-[#F59E0B]' },
  completed: { label: 'Completed', color: 'text-[#475569] border-[#CBD5E1]' },
  cancelled: { label: 'Cancelled', color: 'text-[#B91C1C] border-[#EF4444]' },
};

export function GameModesPage() {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const [auctions, setAuctions] = useState<AuctionRoomSummary[]>([]);
  const [savedSolo, setSavedSolo] = useState<SavedSoloDraftConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [resumingDraft, setResumingDraft] = useState(false);
  const [mobileTab, setMobileTab] = useState<'modes' | 'rooms'>('modes');
  const [roomPage, setRoomPage] = useState(1);

  useEffect(() => {
    let active = true;
    apiRequest<{ auctions: AuctionRoomSummary[]; savedSoloDraft: SavedSoloDraftConfig | null }>(
      '/api/auctions/my',
    )
      .then((res) => {
        if (!active) return;
        setAuctions(res.auctions);
        setSavedSolo(res.savedSoloDraft);
      })
      .catch(() => {
        if (active) {
          setAuctions([]);
          setSavedSolo(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const resumableRooms = auctions.filter(
    (a) => a.status === 'in_progress' || a.status === 'paused' || a.status === 'lobby',
  );
  const completedRooms = auctions.filter((a) => a.status === 'completed');
  const allRooms = [...resumableRooms, ...completedRooms];
  const roomsPerPage = 5;
  const totalRoomPages = Math.max(1, Math.ceil(allRooms.length / roomsPerPage));
  const pagedRooms = allRooms.slice((roomPage - 1) * roomsPerPage, roomPage * roomsPerPage);

  const handleQuickLaunchSavedSolo = async () => {
    if (!savedSolo) {
      navigate('/auctions/solo');
      return;
    }
    setResumingDraft(true);
    try {
      const res = await apiRequest<{ room: { summary: { id: string } } }>('/api/auctions/solo', {
        method: 'POST',
        body: {
          ...savedSolo,
          autoStart: true,
        },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch {
      navigate('/auctions/solo');
    } finally {
      setResumingDraft(false);
    }
  };

  if (!player) return null;

  return (
    <GameLayout title="Auction Modes & Rooms">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5">
        {/* Compact Console Header + Quick Launch Bar */}
        <EditorialCard dark className="shrink-0 rounded-lg p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-bold">
                Live Auction Engine
              </span>
              <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                {resumableRooms.length} Active · {completedRooms.length} Completed
              </span>
            </div>
            <h1 className="font-editorial text-base sm:text-xl font-bold text-white truncate">
              Select Bidding Arena
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {savedSolo && (
              <>
                <div className="hidden md:block text-right pr-2 border-r border-[#243B61]">
                  <p className="text-[10px] uppercase tracking-wider text-[#D4AF37] font-display-sans font-bold">
                    Saved Solo Preset
                  </p>
                  <p className="text-xs text-white font-semibold truncate max-w-[200px]">
                    {savedSolo.franchiseName} · {savedSolo.leagueCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleQuickLaunchSavedSolo}
                  disabled={resumingDraft}
                  className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[38px] sm:min-h-[36px] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{resumingDraft ? 'Launching...' : 'Quick Launch Solo'}</span>
                </button>
              </>
            )}

            {/* Mobile Portrait / Tablet View Switcher */}
            <div className="flex lg:hidden border border-[#243B61] bg-[#081529] rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setMobileTab('modes')}
                className={`px-3 py-1.5 rounded text-[11px] font-display-sans font-bold whitespace-nowrap cursor-pointer ${
                  mobileTab === 'modes' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                }`}
              >
                Select Mode
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('rooms')}
                className={`px-3 py-1.5 rounded text-[11px] font-display-sans font-bold whitespace-nowrap cursor-pointer ${
                  mobileTab === 'rooms' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                }`}
              >
                Rooms ({allRooms.length})
              </button>
            </div>
          </div>
        </EditorialCard>

        {/* Main Viewport Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
          {/* Left 7 cols: 3 Mode Flashcards */}
          <div
            className={`lg:col-span-7 [@media(max-height:500px)]:col-span-7 min-h-0 flex-col gap-2.5 overflow-hidden ${
              mobileTab === 'modes'
                ? 'flex'
                : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-3 [@media(max-height:500px)]:grid-cols-3 gap-2.5 overflow-y-auto hud-scroll">
              {/* Solo Mode */}
              <EditorialCard className="rounded-lg p-3 sm:p-4 flex flex-col justify-between border-[#0B1B33]/20 hover:border-[#1E40AF] transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 bg-[#0B1B33] text-[#D4AF37] rounded-md flex items-center justify-center shrink-0">
                      <Gavel className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                      Casual / Unranked
                    </span>
                  </div>
                  <h2 className="mt-2 font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    Solo Player Auction
                  </h2>
                  <p className="mt-1 text-xs text-[#475569] leading-snug">
                    Compete against tactical AI clubs across Mini, Mega, or custom-rule drafts.
                  </p>
                  <ul className="mt-2.5 space-y-1 text-[11px] text-[#1A2333] border-t border-[#E2DDD3] pt-2 hidden sm:block [@media(max-height:500px)]:hidden">
                    <li>· 4 AI tiers (Easy to Expert)</li>
                    <li>· Pause & save progress anytime</li>
                    <li>· Auto-bid caps & shortlist</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/auctions/solo')}
                  className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs min-h-[38px] px-3 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Configure Solo</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </EditorialCard>

              {/* Multiplayer Mode */}
              <EditorialCard className="rounded-lg p-3 sm:p-4 flex flex-col justify-between border-[#0B1B33]/20 hover:border-[#1E40AF] transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 bg-[#1E40AF] text-white rounded-md flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#16A34A]">
                      Online Ranked
                    </span>
                  </div>
                  <h2 className="mt-2 font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    Online Multiplayer
                  </h2>
                  <p className="mt-1 text-xs text-[#475569] leading-snug">
                    Host private invite tables or join public lobbies with synchronized timers.
                  </p>
                  <ul className="mt-2.5 space-y-1 text-[11px] text-[#1A2333] border-t border-[#E2DDD3] pt-2 hidden sm:block [@media(max-height:500px)]:hidden">
                    <li>· Room codes & invite links</li>
                    <li>· AI backfill for open seats</li>
                    <li>· Mid-auction reconnect</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/auctions/multiplayer')}
                  className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-xs min-h-[38px] px-3 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Multiplayer Lobby</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </EditorialCard>

              {/* Challenge Mode */}
              <EditorialCard className="rounded-lg p-3 sm:p-4 flex flex-col justify-between border-[#D4AF37]/60 hover:border-[#D4AF37] transition-colors">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-8 h-8 bg-[#D4AF37] text-[#0B1B33] rounded-md flex items-center justify-center shrink-0">
                      <Swords className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                      Casual / Unranked
                    </span>
                  </div>
                  <h2 className="mt-2 font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                    Challenge Arena
                  </h2>
                  <p className="mt-1 text-xs text-[#475569] leading-snug">
                    Conquer purse caps and role constraints to earn verified XP and Reputation.
                  </p>
                  <ul className="mt-2.5 space-y-1 text-[11px] text-[#1A2333] border-t border-[#E2DDD3] pt-2 hidden sm:block [@media(max-height:500px)]:hidden">
                    <li>· Curated scenario rules</li>
                    <li>· Server-verified objectives</li>
                    <li>· Unlockable career XP</li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/game-modes/challenges')}
                  className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs min-h-[38px] px-3 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Browse Challenges</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </EditorialCard>
            </div>
            <div className="shrink-0 bg-[#0B1B33] border border-[#1F3352] rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-300 truncate">
                Need warm-up drills without affecting Competitive Rank or Official Leagues?
              </span>
              <button
                type="button"
                onClick={() => navigate('/play?offline=1')}
                className="text-[#D4AF37] font-display-sans font-bold whitespace-nowrap hover:underline cursor-pointer shrink-0"
              >
                Offline Practice Sandbox
              </button>
            </div>
          </div>

          {/* Right 5 cols: Paginated Active & Saved Rooms */}
          <EditorialCard
            className={`lg:col-span-5 [@media(max-height:500px)]:col-span-5 min-h-0 flex-col overflow-hidden ${
              mobileTab === 'rooms'
                ? 'flex'
                : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <div className="shrink-0 px-4 py-2.5 border-b border-[#E2DDD3] bg-[#F8F6F0] flex items-center justify-between gap-2">
              <div>
                <p className="font-display-sans text-[10px] uppercase tracking-wider text-[#1E40AF] font-bold">
                  Your Rooms
                </p>
                <h2 className="font-editorial text-sm sm:text-base font-bold text-[#0B1B33]">
                  Active &amp; Saved Sessions
                </h2>
              </div>

              {totalRoomPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRoomPage((p) => Math.max(1, p - 1))}
                    disabled={roomPage <= 1}
                    aria-label="Previous rooms"
                    className="p-1.5 border border-[#CBD5E1] bg-white text-[#0B1B33] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] text-[#475569] px-1 tabular-nums">
                    {roomPage}/{totalRoomPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRoomPage((p) => Math.min(totalRoomPages, p + 1))}
                    disabled={roomPage >= totalRoomPages}
                    aria-label="Next rooms"
                    className="p-1.5 border border-[#CBD5E1] bg-white text-[#0B1B33] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3 space-y-2">
              {loading ? (
                <p className="text-xs text-[#475569] p-2">Loading your auction rooms...</p>
              ) : pagedRooms.length === 0 ? (
                <div className="p-4 bg-[#F8F6F0] border border-[#E2DDD3] text-center space-y-2.5">
                  <p className="font-display-sans text-xs font-bold text-[#0B1B33]">
                    No active or past auction rooms yet
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    Launch a Solo auction, Challenge scenario, or Multiplayer room.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/auctions/solo')}
                    className="inline-flex items-center gap-1.5 bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer"
                  >
                    <span>Start First Auction</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                pagedRooms.map((room) => {
                  const st = STATUS_LABELS[room.status];
                  const preset = LEAGUE_AUCTION_PRESETS[room.leagueCode];
                  return (
                    <div
                      key={room.id}
                      className="p-2.5 border border-[#E2DDD3] bg-white hover:border-[#0B1B33]/40 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display-sans font-bold text-xs text-[#0B1B33] truncate">
                            {room.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 border text-[10px] font-display-sans font-semibold shrink-0 ${st.color}`}
                          >
                            {st.label}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-[#475569] mt-0.5 truncate tabular-nums">
                          {room.roomCode} · {preset ? preset.leagueCode : room.leagueCode} · {room.completedLots}/
                          {room.totalLots} lots
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate(`/auctions/${room.id}`)}
                        className="inline-flex items-center gap-1 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-[11px] px-2.5 min-h-[36px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {room.status === 'completed' ? (
                          <>
                            <Trophy className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                            <span>Results</span>
                          </>
                        ) : room.status === 'lobby' ? (
                          <>
                            <Shield className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                            <span>Lobby</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                            <span>{room.status === 'paused' ? 'Resume' : 'Enter'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </EditorialCard>
        </div>
      </div>
    </GameLayout>
  );
}
