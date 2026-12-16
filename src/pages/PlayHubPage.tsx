import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Gavel,
  Play,
  Radio,
  Settings2,
  Shield,
  Swords,
  Zap,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import type { AuctionRoomState, GameHubDashboardData } from '../types/domain.ts';

export function PlayHubPage() {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [launchingQuick, setLaunchingQuick] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [sideTab, setSideTab] = useState<'rooms' | 'archetypes'>('rooms');

  useEffect(() => {
    let mounted = true;
    apiRequest<GameHubDashboardData>('/api/game/hub')
      .then((res) => {
        if (mounted) setHub(res);
      })
      .catch(() => {
        // optional
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleQuickAuction = async () => {
    setLaunchingQuick(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/solo', {
        method: 'POST',
        body: {
          leagueCode: 'AUS',
          seasonLabel: 'Season I',
          franchiseName: player?.franchiseName || `${player?.displayName || 'Franchise'} XI`,
          franchiseCity: player?.franchiseCity || 'Sydney',
          auctionFormat: 'mini',
          playerPoolRule: 'all',
          aiDifficulty: 'Normal',
          speedPreset: 'Fast',
          autoStart: true,
        },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to start Quick Auction.',
      });
      setLaunchingQuick(false);
    }
  };

  const modes = [
    {
      title: 'Tournament Season',
      tag: hub?.activeTournament ? `${hub.activeTournament.cricketFormat} Active` : 'T20 · ODI · Test',
      desc: 'Full league schedules, NRR standings, playoffs, and live match simulation.',
      cta: hub?.activeTournament?.nextMatchId ? 'Play Next Match' : 'Open Tournaments',
      to: hub?.activeTournament?.nextMatchId
        ? `/matches/${hub.activeTournament.nextMatchId}`
        : '/tournaments',
      icon: Shield,
      dark: true,
    },
    {
      title: 'Solo Auction',
      tag: 'VS Adaptive AI',
      desc: 'Configure Mini, Mega, or Custom auctions across global leagues and AI tiers.',
      cta: 'Setup Solo',
      to: '/auctions/solo',
      icon: Gavel,
      dark: true,
    },
    {
      title: 'Multiplayer Auction',
      tag: `${hub?.publicMultiplayerRoomsCount ?? 0} Public Rooms`,
      desc: 'Host private invite-code or public WebSocket rooms with AI backfill.',
      cta: 'Open Lobby',
      to: '/auctions/multiplayer',
      icon: Radio,
      dark: false,
    },
    {
      title: 'Challenge Arena',
      tag: '8 Curated Scenarios',
      desc: 'Overcome budget caps, role targets, and Expert AI rivals for XP & Rep.',
      cta: 'Enter Challenges',
      to: '/challenges',
      icon: Swords,
      dark: true,
    },
    {
      title: 'Custom Table',
      tag: 'Full Rulebook Control',
      desc: 'Override starting purse, squad limits, overseas quotas, and bidding pace.',
      cta: 'Custom Setup',
      to: '/auctions/solo',
      icon: Settings2,
      dark: false,
    },
  ];

  return (
    <GameLayout
      title="Play Arena"
      subtitle="Launch Solo drafts, online Multiplayer rooms, Tournaments, or Challenge Arena trials."
      viewportLocked
    >
      <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
        {notice && <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />}

        {/* Compact Matchday Command Banner */}
        <div className="shrink-0 relative bg-[#0B1B33] text-white border border-[#1F3352] overflow-hidden">
          <img
            src="/src/assets/images/hq_boardroom_warroom_1797259582025.jpg"
            alt="Franchise executive auction war room"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          />
          <div className="relative px-3.5 sm:px-6 py-2.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                Matchday Command Center
              </p>
              <h2 className="font-editorial text-base sm:text-xl font-bold text-white truncate">
                {hub?.continueAuction
                  ? `Active Session Ready: ${hub.continueAuction.title}`
                  : 'Select Your Competition Format'}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hub?.continueAuction && (
                <button
                  type="button"
                  onClick={() => navigate(`/auctions/${hub.continueAuction!.id}`)}
                  className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[40px] whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resume Room</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleQuickAuction}
                disabled={launchingQuick}
                className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:opacity-60 text-white font-display-sans font-bold text-xs px-3.5 min-h-[40px] whitespace-nowrap cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>{launchingQuick ? 'Starting...' : 'Instant Quick Auction'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Viewport Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
          {/* Left: Mode Flashcards (Horizontal snap rail on mobile / clean grid on desktop) */}
          <div className="lg:col-span-8 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 flex lg:grid lg:grid-cols-3 gap-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto hud-scroll snap-x pb-1 lg:pb-0">
              {modes.map((mode) => {
                const Icon = mode.icon;
                return (
                  <EditorialCard
                    key={mode.title}
                    dark={mode.dark}
                    className="snap-start shrink-0 w-[235px] sm:w-[260px] lg:w-auto p-3.5 sm:p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-display-sans">
                        <span
                          className={
                            mode.dark ? 'text-[#D4AF37] font-bold uppercase' : 'text-[#1E40AF] font-semibold uppercase'
                          }
                        >
                          {mode.tag}
                        </span>
                        <Icon className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
                      </div>
                      <h3 className={`mt-1.5 font-editorial text-base sm:text-lg font-bold ${mode.dark ? 'text-white' : 'text-[#0B1B33]'}`}>
                        {mode.title}
                      </h3>
                      <p className={`mt-1 text-xs leading-snug line-clamp-3 ${mode.dark ? 'text-slate-300' : 'text-[#475569]'}`}>
                        {mode.desc}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(mode.to)}
                      className={`mt-3 w-full min-h-[38px] px-3 text-xs font-display-sans font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        mode.dark
                          ? 'bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33]'
                          : 'bg-[#0B1B33] hover:bg-[#1E40AF] text-white'
                      }`}
                    >
                      <span>{mode.cta}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </EditorialCard>
                );
              })}
            </div>
          </div>

          {/* Right: Tabbed Rooms & AI Archetypes */}
          <EditorialCard className="lg:col-span-4 min-h-0 flex flex-col overflow-hidden">
            <div className="shrink-0 grid grid-cols-2 border-b border-[#E2DDD3] bg-[#F8F6F0] text-xs font-display-sans font-semibold">
              <button
                type="button"
                onClick={() => setSideTab('rooms')}
                className={`py-2.5 text-center cursor-pointer ${
                  sideTab === 'rooms' ? 'bg-[#0B1B33] text-white' : 'text-[#475569] hover:text-[#0B1B33]'
                }`}
              >
                Recent Rooms ({hub?.recentAuctions.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('archetypes')}
                className={`py-2.5 text-center cursor-pointer ${
                  sideTab === 'archetypes' ? 'bg-[#0B1B33] text-white' : 'text-[#475569] hover:text-[#0B1B33]'
                }`}
              >
                AI Rival Styles
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3.5">
              {sideTab === 'rooms' ? (
                loading ? (
                  <LoadingStateBlock label="Loading your rooms..." />
                ) : !hub || hub.recentAuctions.length === 0 ? (
                  <div className="bg-[#F8F6F0] border border-[#E2DDD3] p-4 text-xs text-[#475569]">
                    No auction sessions started yet. Launch Instant Quick Auction above to begin.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2DDD3]">
                    {hub.recentAuctions.map((room) => (
                      <div key={room.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display-sans font-semibold text-xs text-[#0B1B33] truncate">
                            {room.title}
                          </p>
                          <p className="text-[11px] text-[#475569] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                              {room.roomCode} · {room.status.replace('_', ' ')} · {room.completedLots}/{room.totalLots}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(`/auctions/${room.id}`)}
                          className="bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-[11px] px-3 min-h-[34px] shrink-0 cursor-pointer"
                        >
                          {room.status === 'completed' ? 'Results' : 'Enter'}
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div className="divide-y divide-[#E2DDD3] text-xs">
                  {[
                    { name: 'Aggressive Owner', style: 'Star Hunter · Pushes marquee prices & bidding wars' },
                    { name: 'Tactical Manager', style: 'Balanced Strategist · Enforces strict purse discipline' },
                    { name: 'Bowling Specialist', style: 'Attack Architect · Prioritizes fast & spin depth' },
                    { name: 'Future Builder', style: 'Youth Scout · Targets U26 potential & all-rounders' },
                    { name: 'Budget Controller', style: 'Moneyball · Dominates late-round value bargains' },
                  ].map((p) => (
                    <div key={p.name} className="py-2.5 flex items-start gap-2">
                      <Shield className="w-3.5 h-3.5 text-[#1E40AF] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-display-sans font-bold text-[#0B1B33]">{p.name}</p>
                        <p className="text-[#475569]">{p.style}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </EditorialCard>
        </div>
      </div>
    </GameLayout>
  );
}
