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
  WifiOff,
  X,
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
import {
  loadOfflinePracticeHistory,
  runOfflinePracticeSimulation,
  type OfflinePracticeMatchResult,
} from '../lib/offlineSandbox.ts';
import type { AuctionRoomState, GameHubDashboardData } from '../types/domain.ts';

export function PlayHubPage() {
  const { player } = useAuth();
  const { navigate, search } = useRouter();
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [launchingQuick, setLaunchingQuick] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [sideTab, setSideTab] = useState<'rooms' | 'archetypes'>('rooms');

  // Offline Practice Sandbox state (strictly local / unranked)
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [practiceFormat, setPracticeFormat] = useState<'T20' | 'T10'>('T20');
  const [practicePitch, setPracticePitch] =
    useState<OfflinePracticeMatchResult['pitchType']>('Balanced Deck');
  const [practiceAggression, setPracticeAggression] =
    useState<'Balanced' | 'Aggressive' | 'Defensive'>('Balanced');
  const [practiceHistory, setPracticeHistory] = useState<OfflinePracticeMatchResult[]>(() =>
    loadOfflinePracticeHistory(),
  );

  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get('offline') === '1') {
      setOfflineOpen(true);
    }
  }, [search]);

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

  const handleRunOfflineDrill = () => {
    const res = runOfflinePracticeSimulation({
      userTeamName: player?.franchiseName || `${player?.displayName || 'Practice'} XI`,
      format: practiceFormat,
      pitchType: practicePitch,
      aggression: practiceAggression,
    });
    setPracticeHistory((prev) => [res, ...prev].slice(0, 6));
  };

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
      tag: 'Online Competitive',
      desc: 'Server-validated online league schedules, NRR standings, playoffs, and live matches.',
      cta: hub?.activeTournament?.nextMatchId ? 'Play Next Match' : 'Open Tournaments',
      to: hub?.activeTournament?.nextMatchId
        ? `/matches/${hub.activeTournament.nextMatchId}`
        : '/tournaments',
      icon: Shield,
      dark: true,
    },
    {
      title: 'Multiplayer Auction',
      tag: `Online Ranked · ${hub?.publicMultiplayerRoomsCount ?? 0} Rooms`,
      desc: 'Host public, friends, or private rooms and queue against live franchise owners.',
      cta: 'Open Lobby',
      to: '/auctions/multiplayer',
      icon: Radio,
      dark: true,
    },
    {
      title: 'Solo Auction',
      tag: 'Casual / Practice (Unranked)',
      desc: 'Practice Mini, Mega, or Custom auctions vs AI. Does not affect Competitive Rank.',
      cta: 'Setup Solo',
      to: '/auctions/solo',
      icon: Gavel,
      dark: false,
    },
    {
      title: 'Challenge Arena',
      tag: 'Casual / Practice (Unranked)',
      desc: 'Overcome budget caps and Expert AI rivals for Owner XP & Rep only (no MMR change).',
      cta: 'Enter Challenges',
      to: '/challenges',
      icon: Swords,
      dark: true,
    },
    {
      title: 'Offline Practice Sandbox',
      tag: 'Offline Practice · Unranked',
      desc: 'Instant local warm-up simulations with zero rank, career, or online league impact.',
      cta: 'Launch Sandbox',
      to: '#offline-sandbox',
      icon: WifiOff,
      dark: false,
    },
    {
      title: 'Official Online Leagues',
      tag: 'Online Competitive · 11 Circuits',
      desc: 'IPL, WPL, PSL, BBL, SA20, CPL, ILT20, The Hundred, BPL, LPL & MLC season windows.',
      cta: 'View Circuits',
      to: '/leagues',
      icon: Settings2,
      dark: true,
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
        <div className="shrink-0 relative bg-[#0B1B33] text-white border border-[#1F3352] rounded-lg overflow-hidden">
          <img
            src="/src/assets/images/hq_boardroom_warroom_1797259582025.jpg"
            alt="Franchise executive auction war room"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          />
          <div className="relative px-3 sm:px-6 py-2.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                  className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 sm:px-3.5 min-h-[38px] rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resume Room</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleQuickAuction}
                disabled={launchingQuick}
                className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:opacity-60 text-white font-display-sans font-bold text-xs px-3 sm:px-3.5 min-h-[38px] rounded-md whitespace-nowrap cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>{launchingQuick ? 'Starting...' : 'Instant Quick Auction'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Viewport Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
          {/* Left: Mode Flashcards (Horizontal snap rail on mobile / clean grid on desktop) */}
          <div className="lg:col-span-8 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 flex lg:grid lg:grid-cols-3 gap-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto hud-scroll snap-x pb-1 lg:pb-0">
              {modes.map((mode) => {
                const Icon = mode.icon;
                return (
                  <EditorialCard
                    key={mode.title}
                    dark={mode.dark}
                    className="snap-start shrink-0 w-[224px] sm:w-[260px] lg:w-auto rounded-lg p-3 sm:p-4 flex flex-col justify-between"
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
                      onClick={() => {
                        if (mode.to === '#offline-sandbox') {
                          setOfflineOpen(true);
                        } else {
                          navigate(mode.to);
                        }
                      }}
                      className={`mt-2.5 w-full min-h-[38px] px-3 rounded-md text-xs font-display-sans font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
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

        {offlineOpen && (
          <div className="fixed inset-0 z-50 bg-[#050C18]/80 flex items-center justify-center p-3">
            <div className="w-full max-w-2xl max-h-[90dvh] bg-[#0B1B33] border border-[#D4AF37] text-white rounded-lg flex flex-col overflow-hidden">
              <div className="shrink-0 px-4 py-3 border-b border-[#1F3352] flex items-center justify-between gap-2">
                <div>
                  <p className="font-display-sans text-[10px] uppercase tracking-[0.18em] text-[#F59E0B] font-bold">
                    OFFLINE PRACTICE — UNRANKED · NO RANK OR LEAGUE IMPACT
                  </p>
                  <h2 className="font-editorial text-lg font-bold text-white">
                    Local Practice Simulation Sandbox
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOfflineOpen(false)}
                  className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Close offline sandbox"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[10px] uppercase text-slate-300 mb-1 font-display-sans">
                      Format
                    </label>
                    <select
                      value={practiceFormat}
                      onChange={(e) => setPracticeFormat(e.target.value as 'T20' | 'T10')}
                      className="w-full bg-[#122645] border border-[#2A4166] px-2.5 py-2 text-white"
                    >
                      <option value="T20">T20 Practice</option>
                      <option value="T10">T10 Blitz</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-300 mb-1 font-display-sans">
                      Pitch Surface
                    </label>
                    <select
                      value={practicePitch}
                      onChange={(e) =>
                        setPracticePitch(e.target.value as OfflinePracticeMatchResult['pitchType'])
                      }
                      className="w-full bg-[#122645] border border-[#2A4166] px-2.5 py-2 text-white"
                    >
                      <option value="Balanced Deck">Balanced Deck</option>
                      <option value="Batting Paradise">Batting Paradise</option>
                      <option value="Turning Track">Turning Track</option>
                      <option value="Green Seam">Green Seam</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-300 mb-1 font-display-sans">
                      Tactics
                    </label>
                    <select
                      value={practiceAggression}
                      onChange={(e) =>
                        setPracticeAggression(
                          e.target.value as 'Balanced' | 'Aggressive' | 'Defensive',
                        )
                      }
                      className="w-full bg-[#122645] border border-[#2A4166] px-2.5 py-2 text-white"
                    >
                      <option value="Balanced">Balanced</option>
                      <option value="Aggressive">Aggressive</option>
                      <option value="Defensive">Defensive</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRunOfflineDrill}
                  className="w-full min-h-[40px] bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs rounded-md flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>Run Unranked Offline Drill</span>
                </button>

                <div className="space-y-2">
                  <p className="font-display-sans text-[10px] uppercase tracking-wider text-slate-400">
                    Recent Local Practice Results ({practiceHistory.length})
                  </p>
                  {practiceHistory.length === 0 ? (
                    <p className="text-xs text-slate-400 bg-[#081529] border border-[#1F3352] p-3">
                      Run a drill above to test pitch conditions and aggression locally. Results never affect Competitive Rank, Owner Level, or Official Leagues.
                    </p>
                  ) : (
                    practiceHistory.map((item) => (
                      <div
                        key={item.id}
                        className="bg-[#081529] border border-[#1F3352] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display-sans font-bold text-[#D4AF37]">
                            {item.format} · {item.pitchType}
                          </span>
                          <span className="font-mono text-[10px] text-[#F59E0B] uppercase">
                            UNRANKED
                          </span>
                        </div>
                        <p className="font-mono text-white tabular-nums">
                          {item.userTeamName}: {item.userScore} vs {item.aiOpponentName}: {item.aiScore}
                        </p>
                        <p className="text-slate-300">{item.marginSummary}</p>
                        <p className="text-[10px] text-slate-400">{item.topPerformer}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </GameLayout>
  );
}
