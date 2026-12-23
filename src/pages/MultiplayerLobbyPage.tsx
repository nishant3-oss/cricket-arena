import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Swords,
  Users,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { SocialMatchmakingDrawer } from '../components/lobby/SocialMatchmakingDrawer.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import {
  EditorialCard,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import {
  formatAuctionMoney,
  getCurrencyMeta,
  getPursePresetsForCurrency,
  LEAGUE_AUCTION_PRESETS,
  PACING_PRESET_TEMPLATES,
  pacingPresetToLegacySpeed,
  SUPPORTED_AUCTION_CURRENCIES,
} from '../lib/auctionRules.ts';
import type {
  AiDifficulty,
  AuctionFormat,
  AuctionPacingPreset,
  AuctionRoomState,
  AuctionRoomSummary,
  CompetitionMode,
  RoomVisibility,
} from '../types/domain.ts';

export function MultiplayerLobbyPage() {
  const { player } = useAuth();
  const { navigate, search } = useRouter();

  const [publicRooms, setPublicRooms] = useState<AuctionRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [joining, setJoining] = useState(false);
  const [mobileTab, setMobileTab] = useState<'join' | 'host'>('join');
  const [socialOpen, setSocialOpen] = useState(false);

  // Create room state
  const [title, setTitle] = useState('');
  const [leagueCode, setLeagueCode] = useState('IPL');
  const [currency, setCurrency] = useState<string>(LEAGUE_AUCTION_PRESETS.IPL?.currency ?? 'INR');
  const [customStartingPurse, setCustomStartingPurse] = useState<number>(
    LEAGUE_AUCTION_PRESETS.IPL?.defaultPurse ?? 1200000000,
  );
  const [auctionFormat, setAuctionFormat] = useState<AuctionFormat>('mini');
  const [competitionMode, setCompetitionMode] = useState<CompetitionMode>('online_ranked');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [maxHumanPlayers, setMaxHumanPlayers] = useState(4);
  const [allowAiBackfill, setAllowAiBackfill] = useState(false);
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('Normal');
  const [pacingPreset, setPacingPreset] = useState<AuctionPacingPreset>('Extended');
  const [customTargetMinutes, setCustomTargetMinutes] = useState(15);
  const [customResponseSeconds, setCustomResponseSeconds] = useState(45);
  const [creating, setCreating] = useState(false);

  const loadPublicRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await apiRequest<{ rooms: AuctionRoomSummary[] }>('/api/auctions/multiplayer/rooms');
      setPublicRooms(res.rooms);
    } catch {
      setPublicRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicRooms();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      apiRequest<{ rooms: AuctionRoomSummary[] }>('/api/auctions/multiplayer/rooms')
        .then((res) => setPublicRooms(res.rooms))
        .catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadPublicRooms]);

  useEffect(() => {
    const params = new URLSearchParams(search);
    const inviteCode = params.get('code');
    if (inviteCode) {
      setJoinCode(inviteCode.toUpperCase());
      setMobileTab('join');
    }
  }, [search]);

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/multiplayer/join', {
        method: 'POST',
        body: { roomCode: joinCode.trim().toUpperCase() },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Could Not Join Room',
        message: err instanceof ApiError ? err.message : 'Check the room code and try again.',
      });
    } finally {
      setJoining(false);
    }
  };

  const handleJoinPublicRoom = async (roomId: string) => {
    setJoining(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/multiplayer/join', {
        method: 'POST',
        body: { roomId },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Unable to Enter Room',
        message: err instanceof ApiError ? err.message : 'This room may be full or already started.',
      });
      void loadPublicRooms();
    } finally {
      setJoining(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/multiplayer/rooms', {
        method: 'POST',
        body: {
          title: title.trim() || undefined,
          leagueCode,
          customCurrency: currency,
          customStartingPurse:
            Number.isFinite(customStartingPurse) && customStartingPurse >= 500000
              ? Math.round(customStartingPurse)
              : undefined,
          auctionFormat,
          competitionMode,
          visibility,
          maxHumanPlayers,
          allowAiBackfill: competitionMode === 'online_ranked' ? false : allowAiBackfill,
          aiDifficulty,
          speedPreset: pacingPresetToLegacySpeed(pacingPreset),
          pacingPreset,
          customPacing:
            pacingPreset === 'Custom'
              ? {
                  targetLotSeconds: customTargetMinutes * 60,
                  bidResponseSeconds: customResponseSeconds,
                }
              : undefined,
        },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Room Creation Failed',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setCreating(false);
    }
  };

  if (!player) return null;

  return (
    <GameLayout title="Multiplayer Auction Lobby">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5">
        {/* Compact Header Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E2DDD3] rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => navigate('/game-modes')}
              className="inline-flex items-center gap-1 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Modes</span>
            </button>
            <h1 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
              Multiplayer Lobby
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex lg:hidden [@media(max-height:500px)]:hidden border border-[#CBD5E1] bg-[#F8F6F0] rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setMobileTab('join')}
                className={`px-2.5 py-1 rounded text-[11px] font-display-sans font-bold cursor-pointer ${
                  mobileTab === 'join' ? 'bg-[#0B1B33] text-[#D4AF37]' : 'text-[#475569]'
                }`}
              >
                Join &amp; Public
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('host')}
                className={`px-2.5 py-1 rounded text-[11px] font-display-sans font-bold cursor-pointer ${
                  mobileTab === 'host' ? 'bg-[#0B1B33] text-[#D4AF37]' : 'text-[#475569]'
                }`}
              >
                Host Room
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSocialOpen(true)}
              className="inline-flex items-center gap-1.5 bg-[#0B1B33] hover:bg-[#1E40AF] text-[#D4AF37] font-display-sans font-bold text-xs px-2.5 sm:px-3 py-1.5 rounded-md whitespace-nowrap cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ranked Queue</span>
            </button>

            <button
              type="button"
              onClick={() => void loadPublicRooms()}
              aria-label="Refresh public rooms"
              className="inline-flex items-center gap-1.5 border border-[#CBD5E1] bg-white hover:bg-[#F8F6F0] text-[#0B1B33] font-display-sans font-semibold text-xs px-2.5 sm:px-3 py-1.5 rounded-md whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        <SocialMatchmakingDrawer
          open={socialOpen}
          initialTab="queue"
          onClose={() => setSocialOpen(false)}
          onNavigate={(route) => navigate(route)}
        />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {/* Dual Column Viewport-Locked Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
          {/* Left: Create Room */}
          <EditorialCard
            className={`lg:col-span-6 [@media(max-height:500px)]:col-span-6 min-h-0 flex-col overflow-hidden rounded-lg p-3 sm:p-5 ${
              mobileTab === 'host' ? 'flex' : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <div className="shrink-0 pb-2 border-b border-[#E2DDD3]">
              <p className="font-display-sans text-[10px] uppercase tracking-wider text-[#1E40AF] font-bold">
                Host a Table
              </p>
              <h2 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                Create Multiplayer Room
              </h2>
            </div>

            <form
              onSubmit={handleCreateRoom}
              className="flex-1 min-h-0 flex flex-col overflow-hidden pt-3 gap-3"
            >
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1 space-y-3">
                <div>
                  <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Room Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`${player.displayName}'s Draft Table`}
                    maxLength={60}
                    className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      League Circuit
                    </label>
                    <select
                      value={leagueCode}
                      onChange={(e) => {
                        const nextCode = e.target.value;
                        setLeagueCode(nextCode);
                        const preset = LEAGUE_AUCTION_PRESETS[nextCode];
                        if (preset) {
                          setCurrency(preset.currency);
                          setCustomStartingPurse(preset.defaultPurse);
                        }
                      }}
                      className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                    >
                      {Object.values(LEAGUE_AUCTION_PRESETS).map((lg) => (
                        <option key={lg.leagueCode} value={lg.leagueCode}>
                          {lg.leagueName} ({lg.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Format
                    </label>
                    <select
                      value={auctionFormat}
                      onChange={(e) => setAuctionFormat(e.target.value as AuctionFormat)}
                      className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                    >
                      <option value="mini">Mini Auction</option>
                      <option value="mega">Mega Auction</option>
                      <option value="custom">Balanced Custom</option>
                    </select>
                  </div>
                </div>

                {/* Purse & Currency Controls */}
                <div className="p-2.5 bg-[#F8F6F0] border border-[#E2DDD3] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#0B1B33]">
                      Purse &amp; Currency
                    </span>
                    <span className="font-mono text-xs font-bold text-[#1E40AF] tabular-nums">
                      {formatAuctionMoney(customStartingPurse, currency)} / team
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-display-sans font-semibold text-[#475569] mb-1">
                        Auction Currency
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => {
                          const nextCurr = e.target.value;
                          setCurrency(nextCurr);
                          setCustomStartingPurse(getCurrencyMeta(nextCurr).defaultPurse);
                        }}
                        className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                      >
                        {SUPPORTED_AUCTION_CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-display-sans font-semibold text-[#475569] mb-1">
                        Starting Purse per Team ({currency})
                      </label>
                      <input
                        type="number"
                        min={500000}
                        max={50000000000}
                        step={currency === 'INR' ? 10000000 : 250000}
                        value={customStartingPurse}
                        onChange={(e) => setCustomStartingPurse(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono text-[#0B1B33]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {getPursePresetsForCurrency(currency).map((preset) => (
                      <button
                        key={preset.amount}
                        type="button"
                        onClick={() => setCustomStartingPurse(preset.amount)}
                        className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                          customStartingPurse === preset.amount
                            ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                            : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0B1B33]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Competition Mode
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCompetitionMode('online_ranked');
                        setAllowAiBackfill(false);
                      }}
                      className={`py-2 px-2.5 border text-xs font-display-sans font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        competitionMode === 'online_ranked'
                          ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                          : 'bg-white text-[#475569] border-[#CBD5E1]'
                      }`}
                    >
                      <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Online Ranked (No AI)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompetitionMode('online_casual')}
                      className={`py-2 px-2.5 border text-xs font-display-sans font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        competitionMode === 'online_casual'
                          ? 'bg-[#1E40AF] text-white border-[#1E40AF]'
                          : 'bg-white text-[#475569] border-[#CBD5E1]'
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Online Casual</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Visibility
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'public', label: 'Public', icon: Globe2 },
                          { id: 'friends', label: 'Friends', icon: Users },
                          { id: 'private', label: 'Private', icon: Lock },
                        ] as const
                      ).map((v) => {
                        const VIcon = v.icon;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setVisibility(v.id)}
                            className={`py-2 px-1.5 border text-[11px] font-display-sans font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                              visibility === v.id
                                ? 'bg-[#0B1B33] text-white border-[#0B1B33]'
                                : 'bg-white text-[#475569] border-[#CBD5E1]'
                            }`}
                          >
                            <VIcon className="w-3 h-3" aria-hidden="true" />
                            <span>{v.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Max Human Owners
                    </label>
                    <select
                      value={maxHumanPlayers}
                      onChange={(e) => setMaxHumanPlayers(Number(e.target.value))}
                      className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                    >
                      {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                        <option key={n} value={n}>
                          Up to {n} human owners
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Pacing Preset
                    </label>
                    <select
                      value={pacingPreset}
                      onChange={(e) => setPacingPreset(e.target.value as AuctionPacingPreset)}
                      className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                    >
                      {(['Extended', 'Standard', 'Quick', 'Custom'] as AuctionPacingPreset[]).map((p) => (
                        <option key={p} value={p}>
                          {PACING_PRESET_TEMPLATES[p].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                      AI Backfill Difficulty
                    </label>
                    <select
                      value={aiDifficulty}
                      onChange={(e) => setAiDifficulty(e.target.value as AiDifficulty)}
                      disabled={!allowAiBackfill}
                      className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33] disabled:opacity-50"
                    >
                      <option value="Easy">Easy</option>
                      <option value="Normal">Normal</option>
                      <option value="Hard">Hard</option>
                      <option value="Expert">Expert</option>
                    </select>
                  </div>
                </div>

                {pacingPreset === 'Custom' && (
                  <div className="grid grid-cols-2 gap-3 p-2.5 bg-[#F8F6F0] border border-[#E2DDD3]">
                    <div>
                      <label className="block text-[10px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Lot Horizon (10–20m)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={20}
                        value={customTargetMinutes}
                        onChange={(e) => setCustomTargetMinutes(Math.max(10, Math.min(20, Number(e.target.value))))}
                        className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Response (30–60s)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={60}
                        value={customResponseSeconds}
                        onChange={(e) => setCustomResponseSeconds(Math.max(30, Math.min(60, Number(e.target.value))))}
                        className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                <label className={`flex items-start gap-2 text-xs ${competitionMode === 'online_ranked' ? 'opacity-60 cursor-not-allowed text-[#475569]' : 'cursor-pointer text-[#1A2333]'}`}>
                  <input
                    type="checkbox"
                    checked={competitionMode === 'online_ranked' ? false : allowAiBackfill}
                    disabled={competitionMode === 'online_ranked'}
                    onChange={(e) => setAllowAiBackfill(e.target.checked)}
                    className="mt-0.5 accent-[#1E40AF]"
                  />
                  <span>
                    {competitionMode === 'online_ranked'
                      ? 'Ranked rooms require at least 2 human owners and disable AI backfill'
                      : 'Auto-fill unclaimed franchise seats with tactical AI owners'}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="shrink-0 w-full inline-flex items-center justify-center gap-2 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-bold text-xs min-h-[40px] sm:min-h-[44px] px-4 rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>{creating ? 'Creating Room...' : 'Create & Open Room Lobby'}</span>
              </button>
            </form>
          </EditorialCard>

          {/* Right: Join by Code + Public Lobby Directory */}
          <div
            className={`lg:col-span-6 [@media(max-height:500px)]:col-span-6 min-h-0 flex-col gap-2.5 sm:gap-3 overflow-hidden ${
              mobileTab === 'join' ? 'flex' : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <EditorialCard dark className="shrink-0 rounded-lg p-3 sm:p-4">
              <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#D4AF37] font-semibold">
                Private Invite
              </p>
              <h3 className="font-editorial text-base sm:text-lg font-bold text-white">
                Join with Room Code
              </h3>
              <form onSubmit={handleJoinByCode} className="mt-2 flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="CAA-XXXX"
                    className="w-full pl-9 pr-3 min-h-[38px] sm:min-h-[42px] bg-[#122645] border border-[#2A4166] rounded-md text-white font-mono text-sm uppercase tracking-wider focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={joining || !joinCode.trim()}
                  className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 sm:px-4 min-h-[38px] sm:min-h-[42px] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {joining ? 'Joining...' : 'Join Room'}
                </button>
              </form>
            </EditorialCard>

            <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-lg p-3 sm:p-4">
              <div className="shrink-0 pb-2 border-b border-[#E2DDD3] flex items-center justify-between">
                <div>
                  <p className="font-display-sans text-[10px] uppercase tracking-wider text-[#1E40AF] font-bold">
                    Open Directory
                  </p>
                  <h3 className="font-editorial text-base font-bold text-[#0B1B33]">
                    Public Multiplayer Rooms
                  </h3>
                </div>
                <span className="font-mono text-xs text-[#475569] tabular-nums">
                  {publicRooms.length} rooms
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pt-2.5 space-y-2">
                {loadingRooms ? (
                  <p className="text-xs text-[#475569] p-2">Searching public rooms...</p>
                ) : publicRooms.length === 0 ? (
                  <div className="p-4 bg-[#F8F6F0] border border-[#E2DDD3] text-xs text-[#475569]">
                    No public rooms open right now. Create a Public room to invite rivals.
                  </div>
                ) : (
                  publicRooms.map((r) => (
                    <div
                      key={r.id}
                      className="p-3 border border-[#E2DDD3] bg-[#F8F6F0]/60 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display-sans font-bold text-xs text-[#0B1B33] truncate">
                            {r.title}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-[#1E40AF] shrink-0">
                            {r.roomCode}
                          </span>
                          <span className="font-display-sans text-[10px] uppercase font-bold text-[#B45309] shrink-0">
                            {r.competitionMode === 'online_ranked' ? 'RANKED' : 'CASUAL'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#475569] truncate">
                          Host: {r.hostDisplayName} · {r.leagueCode} ({r.auctionFormat.toUpperCase()}) ·{' '}
                          {r.visibility.toUpperCase()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-[#0B1B33]">
                          <Users className="w-3.5 h-3.5 text-[#1E40AF]" aria-hidden="true" />
                          {r.humanCount}/{r.maxHumanPlayers}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleJoinPublicRoom(r.id)}
                          disabled={joining || r.status !== 'lobby'}
                          className="bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-3 min-h-[36px] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {r.status === 'lobby' ? 'Enter' : 'Active'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </EditorialCard>
          </div>
        </div>
      </div>
    </GameLayout>
  );
}
