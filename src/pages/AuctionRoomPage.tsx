import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Gavel,
  Hand,
  Info,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  Save,
  Shield,
  Sliders,
  Star,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { GameLayout, LandscapeRecommendedBanner } from '../components/layout/GameLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useGameSettings } from '../context/GameSettingsContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { useAuctionSocket } from '../lib/useAuctionSocket.ts';
import { apiRequest, ApiError } from '../lib/api.ts';
import { auctionSound } from '../lib/auctionAudio.ts';
import { PlayerAvatar } from '../components/players/PlayerAvatar.tsx';
import { EditorialCard, NotificationBanner, type BannerNotice } from '../components/ui/EditorialPrimitives.tsx';
import { AuctionResultsView } from '../components/auction/AuctionResultsView.tsx';
import { AllTeamSquadsModal } from '../components/auction/AllTeamSquadsModal.tsx';
import {
  computeMaxAllowedBid,
  evaluateBidValidation,
  formatAuctionMoney,
  formatClockDuration,
  getCurrencyMeta,
  getIncrementForBid,
  getNextValidBidAmount,
  getPursePresetsForCurrency,
  LEAGUE_AUCTION_PRESETS,
  PACING_PRESET_TEMPLATES,
  pacingPresetToLegacySpeed,
  SUPPORTED_AUCTION_CURRENCIES,
  TIMELINE_STAGE_LABELS,
} from '../lib/auctionRules.ts';
import type {
  AiDifficulty,
  AuctionFormat,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionLotTimelineStage,
  AuctionPacingPreset,
  AuctionRoomState,
  RoomVisibility,
} from '../types/domain.ts';

function PlayerScoutModal({
  lot,
  currency,
  onClose,
}: {
  lot: AuctionLotState;
  currency: string;
  onClose: () => void;
}) {
  const p = lot.player;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1B33]/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Scouting dossier for ${p.fullName}`}
    >
      <div className="bg-white border border-[#0B1B33] rounded-xl overflow-hidden w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl">
        <div className="bg-[#0B1B33] text-white px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between shrink-0">
          <div>
            <p className="font-mono text-[10px] sm:text-[11px] text-[#D4AF37] uppercase tracking-widest">
              {p.playerCode} · Lot #{lot.lotOrder}
            </p>
            <h3 className="font-editorial text-lg sm:text-xl font-bold mt-0.5">{p.fullName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white p-1.5 rounded-md cursor-pointer"
            aria-label="Close scouting dossier"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-6 space-y-4 overflow-y-auto hud-scroll">
          <div className="flex items-start gap-4">
            <PlayerAvatar
              photoUrl={p.photoUrl}
              name={p.fullName}
              role={p.primaryRole}
              tier={p.market.playerTier}
              size="lg"
            />
            <div className="flex-1 min-w-0">
              <p className="font-display-sans text-sm font-bold text-[#0B1B33]">
                {p.primaryRole}
                {p.secondaryRole ? ` / ${p.secondaryRole}` : ''}
              </p>
              <p className="text-xs text-[#475569] mt-0.5">
                {p.nationality} ({p.market.overseasClassification}) · Age {p.age} · {p.battingHand} · {p.bowlingStyle}
              </p>
              <div className="mt-2 flex flex-wrap gap-3 text-xs font-mono">
                <span className="text-[#0B1B33] font-bold">OVR {p.ratings.overallRating}</span>
                <span className="text-[#1E40AF] font-semibold">Tier: {p.market.playerTier}</span>
                <span className="text-[#475569]">
                  Base: {formatAuctionMoney(lot.basePrice, currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F6F0] border border-[#E2DDD3] p-3 text-xs">
            <div>
              <p className="text-[10px] uppercase text-[#475569]">Batting</p>
              <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">{p.ratings.battingRating}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-[#475569]">Bowling</p>
              <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">{p.ratings.bowlingRating}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-[#475569]">Fielding</p>
              <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">{p.ratings.fieldingRating}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-[#475569]">Form / Pot</p>
              <p className="font-mono font-bold text-[#16A34A] text-sm tabular-nums">
                {p.form.currentForm}/{p.form.potential}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center border border-[#E2DDD3] p-3 text-xs">
            <div>
              <p className="text-[10px] text-[#475569] uppercase">Matches</p>
              <p className="font-mono font-bold text-[#0B1B33] tabular-nums">{p.form.careerMatches}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#475569] uppercase">Runs</p>
              <p className="font-mono font-bold text-[#0B1B33] tabular-nums">{p.form.careerRuns}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#475569] uppercase">Wickets</p>
              <p className="font-mono font-bold text-[#0B1B33] tabular-nums">{p.form.careerWickets}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#475569] uppercase">Strike Rate</p>
              <p className="font-mono font-bold text-[#0B1B33] tabular-nums">{p.form.careerStrikeRate}</p>
            </div>
          </div>

          {p.biography && (
            <div>
              <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#0B1B33] mb-1">
                Scouting Report
              </p>
              <p className="text-xs text-[#475569] leading-relaxed">{p.biography || p.description}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AutoBidModal({
  lot,
  franchise,
  rules,
  currentAutoBidMax,
  onSave,
  onDisable,
  onClose,
}: {
  lot: AuctionLotState;
  franchise: AuctionFranchiseState;
  rules: AuctionRoomState['rules'];
  currentAutoBidMax: number | null;
  onSave: (maxAmount: number) => void;
  onDisable: () => void;
  onClose: () => void;
}) {
  const nextMin = getNextValidBidAmount(lot, rules.bidIncrementTiers);
  const { maxBid, blockedReason } = computeMaxAllowedBid(franchise, lot.player, rules);
  const [ceiling, setCeiling] = useState<number>(
    currentAutoBidMax && currentAutoBidMax >= nextMin
      ? currentAutoBidMax
      : Math.min(maxBid, nextMin + getIncrementForBid(nextMin, rules.bidIncrementTiers) * 3),
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1B33]/75 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Configure Auto-Bid Limit"
    >
      <div className="bg-white border border-[#0B1B33] rounded-xl overflow-hidden w-full max-w-md shadow-2xl">
        <div className="bg-[#0B1B33] text-white px-4 sm:px-5 py-3 sm:py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-editorial text-base sm:text-lg font-bold">Auto-Bid Protection</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auto-bid modal"
            className="text-slate-300 hover:text-white p-1 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 sm:space-y-4">
          <p className="text-xs text-[#475569] leading-relaxed">
            Automatically bid only the minimum required increment for <strong>{lot.player.fullName}</strong> when
            outbid, stopping strictly at your ceiling or server purse/squad reserve limit.
          </p>

          {blockedReason ? (
            <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444] text-xs text-[#B91C1C]">
              {blockedReason}
            </div>
          ) : (
            <>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-display-sans font-semibold text-[#0B1B33]">Maximum Bid Ceiling</span>
                  <span className="font-mono font-bold text-[#1E40AF]">
                    Max Allowed: {formatAuctionMoney(maxBid, rules.currency)}
                  </span>
                </div>
                <input
                  type="number"
                  min={nextMin}
                  max={maxBid}
                  step={50000}
                  value={ceiling}
                  onChange={(e) => setCeiling(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 border border-[#CBD5E1] font-mono text-sm font-bold text-[#0B1B33]"
                />
                <p className="font-mono text-[11px] text-[#475569] mt-1">
                  Configured limit: {formatAuctionMoney(ceiling, rules.currency)}
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-[#E2DDD3]">
                {currentAutoBidMax !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      onDisable();
                      onClose();
                    }}
                    className="px-3.5 py-2 border border-[#EF4444] text-[#B91C1C] font-display-sans font-semibold text-xs cursor-pointer"
                  >
                    Turn Off Auto-Bid
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 border border-[#CBD5E1] text-[#475569] font-display-sans font-semibold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={ceiling < nextMin || ceiling > maxBid}
                  onClick={() => {
                    onSave(ceiling);
                    onClose();
                  }}
                  className="px-4 py-2 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  Activate Auto-Bid
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuctionRoomPage({ auctionId }: { auctionId: string }) {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const { setActiveModeMeta } = useGameSettings();
  const {
    room,
    loading,
    error,
    actionError,
    clearActionError,
    socketStatus,
    remainingSeconds,
    lotRemainingSeconds,
    responseRemainingSeconds,
    refreshHttp,
    placeBid,
    passLot,
    setReady,
    selectFranchise,
    renameFranchise,
    addFranchise,
    toggleShortlist,
    setAutoBid,
    startAuction,
    pauseAuction,
    resumeAuction,
    saveSoloState,
    leaveRoom,
    updateLobbySettings,
  } = useAuctionSocket(auctionId);

  const [mobileTab, setMobileTab] = useState<'stage' | 'clubs' | 'history' | 'queue'>('stage');
  const [desktopRightTab, setDesktopRightTab] = useState<'bids' | 'queue' | 'shortlist'>('bids');
  const [scoutLot, setScoutLot] = useState<AuctionLotState | null>(null);
  const [showAutoBidModal, setShowAutoBidModal] = useState(false);
  const [showAllSquadsModal, setShowAllSquadsModal] = useState(false);
  const [autoShowSquadsAfterLot, setAutoShowSquadsAfterLot] = useState(true);
  const [lastConcludedLotId, setLastConcludedLotId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [saveToast, setSaveToast] = useState<BannerNotice | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => auctionSound.isEnabled());
  const [lobbyPurseDraft, setLobbyPurseDraft] = useState<string>('');
  const [showTeamPurseOverrides, setShowTeamPurseOverrides] = useState(false);
  const [teamPurseDrafts, setTeamPurseDrafts] = useState<Record<string, string>>({});
  const [editingFranchiseId, setEditingFranchiseId] = useState<string | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamCity, setEditTeamCity] = useState('');
  const [showAddTeamForm, setShowAddTeamForm] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamCity, setNewTeamCity] = useState('');

  const prevEventIdRef = React.useRef<string | null>(null);
  const prevSettledCountRef = React.useRef<number | null>(null);

  useEffect(() => {
    prevEventIdRef.current = null;
    prevSettledCountRef.current = null;
    setLastConcludedLotId(null);
    setShowAllSquadsModal(false);
    setShowTeamPurseOverrides(false);
    setEditingFranchiseId(null);
    setShowAddTeamForm(false);
  }, [auctionId]);

  useEffect(() => {
    if (!room || room.summary.status !== 'lobby') return;
    setLobbyPurseDraft(String(room.rules.startingPurse));
    const map: Record<string, string> = {};
    for (const f of room.franchises) {
      map[f.id] = String(f.initialPurse);
    }
    setTeamPurseDrafts(map);
  }, [room?.summary.id, room?.summary.status, room?.rules.startingPurse, room?.rules.currency, room?.franchises]);

  useEffect(() => {
    if (actionError) {
      const t = window.setTimeout(() => clearActionError(), 5000);
      return () => window.clearTimeout(t);
    }
  }, [actionError, clearActionError]);

  useEffect(() => {
    const latest = room?.events?.[0];
    if (!latest || latest.id === prevEventIdRef.current) return;
    prevEventIdRef.current = latest.id;
    if (!soundEnabled) return;
    if (latest.type === 'LOT_INTRODUCED') auctionSound.playLotIntroduced();
    else if (latest.type === 'BID_PLACED') auctionSound.playBidPlaced();
    else if (latest.type === 'FINAL_CALL') auctionSound.playFinalCall();
    else if (latest.type === 'PLAYER_SOLD') auctionSound.playSoldGavel();
    else if (latest.type === 'PLAYER_UNSOLD') auctionSound.playUnsold();
  }, [room?.events, soundEnabled]);

  useEffect(() => {
    if (!room) return;
    const settledLots = room.lots.filter((l) => l.status === 'sold' || l.status === 'unsold');
    const latestSettled =
      settledLots.length > 0
        ? settledLots.reduce((acc, l) => (l.lotOrder > acc.lotOrder ? l : acc), settledLots[0])
        : null;

    if (prevSettledCountRef.current === null) {
      prevSettledCountRef.current = settledLots.length;
      if (latestSettled) {
        setLastConcludedLotId(latestSettled.id);
      }
      return;
    }

    if (settledLots.length > prevSettledCountRef.current && latestSettled) {
      prevSettledCountRef.current = settledLots.length;
      setLastConcludedLotId(latestSettled.id);
      if (room.summary.status !== 'completed' && autoShowSquadsAfterLot) {
        setShowAllSquadsModal(true);
      }
    } else {
      prevSettledCountRef.current = settledLots.length;
    }
  }, [room, autoShowSquadsAfterLot]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    auctionSound.setEnabled(next);
  };

  useEffect(() => {
    if (!room) return;
    setActiveModeMeta({
      mode: 'auction',
      entityId: room.summary.id,
      title: room.summary.title,
      route: `/auctions/${room.summary.id}`,
      snapshot: {
        lotIndex: room.currentLotIndex,
        status: room.summary.status,
      },
    });
    return () => setActiveModeMeta(null);
  }, [room, setActiveModeMeta]);

  const myParticipant = useMemo(() => {
    if (!room || !player) return null;
    return room.participants.find((p) => p.userId === player.id) ?? null;
  }, [room, player]);

  const myFranchise = useMemo(() => {
    if (!room || !player) return null;
    return room.franchises.find((f) => f.ownerUserId === player.id) ?? null;
  }, [room, player]);

  if (!player) return null;

  if (loading && !room) {
    return (
      <GameLayout title="Loading Auction Room">
        <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
          <EditorialCard className="p-8 text-sm text-[#475569] max-w-md w-full text-center">
            Connecting to server-authoritative auction room...
          </EditorialCard>
        </div>
      </GameLayout>
    );
  }

  if (error || !room) {
    return (
      <GameLayout title="Auction Room Unavailable">
        <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
          <EditorialCard className="p-8 space-y-4 max-w-md w-full">
            <p className="font-display-sans font-bold text-[#0B1B33]">
              {error || 'Auction room could not be found or your session does not have access.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/game-modes')}
              className="inline-flex items-center gap-2 bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-4 py-2.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Game Modes Hub</span>
            </button>
          </EditorialCard>
        </div>
      </GameLayout>
    );
  }

  // --------------------------------------------------------------------------
  // 1. POST-AUCTION RESULTS VIEW
  // --------------------------------------------------------------------------
  if (room.summary.status === 'completed') {
    const handleReplayChallenge = async (challengeId: string) => {
      if (replaying) return;
      setReplaying(true);
      try {
        const res = await apiRequest<{ room: AuctionRoomState }>(`/api/challenges/${challengeId}/start`, {
          method: 'POST',
        });
        navigate(`/auctions/${res.room.summary.id}`);
      } catch (err) {
        setSaveToast({
          type: 'error',
          title: 'Replay Failed',
          message: err instanceof ApiError ? err.message : 'Unable to restart challenge.',
        });
      } finally {
        setReplaying(false);
      }
    };

    return (
      <GameLayout title={`Results · ${room.summary.title}`}>
        <AuctionResultsView
          room={room}
          onBackToHub={() => navigate('/game-modes')}
          onReplayChallenge={room.summary.challengeId ? (id) => void handleReplayChallenge(id) : undefined}
          onRefreshRoom={refreshHttp}
        />
      </GameLayout>
    );
  }

  // --------------------------------------------------------------------------
  // 1b. CANCELLED / CLOSED ROOM VIEW
  // --------------------------------------------------------------------------
  if (room.summary.status === 'cancelled') {
    return (
      <GameLayout title={`Room Closed · ${room.summary.roomCode}`}>
        <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
          <EditorialCard className="p-8 space-y-4 max-w-md w-full text-center">
            <p className="font-display-sans text-xs font-bold uppercase tracking-widest text-[#B91C1C]">
              Room Closed
            </p>
            <h2 className="font-editorial text-2xl font-bold text-[#0B1B33]">
              {room.summary.title}
            </h2>
            <p className="text-sm text-[#475569]">
              This auction room ({room.summary.roomCode}) was closed after the host left the lobby.
            </p>
            <button
              type="button"
              onClick={() => navigate('/auctions/multiplayer')}
              className="inline-flex items-center gap-2 bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-4 py-2.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Multiplayer Lobby</span>
            </button>
          </EditorialCard>
        </div>
      </GameLayout>
    );
  }

  // --------------------------------------------------------------------------
  // 2. MULTIPLAYER PRE-START ROOM LOBBY VIEW
  // --------------------------------------------------------------------------
  if (room.summary.status === 'lobby' && room.summary.mode === 'multiplayer') {
    const isHost = room.summary.hostUserId === player.id;
    const activeParticipants = room.participants.filter((p) => p.state !== 'left');
    const allNonHostsReady = activeParticipants.every((p) => p.isHost || p.isReady);
    const enoughHumans =
      (room.summary.allowAiBackfill && room.summary.competitionMode !== 'online_ranked') ||
      activeParticipants.length >= 2;
    const inviteLink = `${window.location.origin}/auctions/multiplayer?code=${room.summary.roomCode}`;

    const handleCopyInvite = () => {
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(inviteLink);
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      }
    };

    const handleLeave = async () => {
      try {
        await leaveRoom();
      } catch {
        // navigate cleanly even if room was already removed
      }
      navigate('/auctions/multiplayer');
    };

    return (
      <GameLayout title={`Room Lobby · ${room.summary.roomCode}`}>
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#B91C1C] hover:underline cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Leave Room</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-mono text-[#475569]">
              <Radio
                className={`w-3.5 h-3.5 ${
                  socketStatus === 'connected' ? 'text-[#16A34A]' : 'text-[#2563EB]'
                }`}
                aria-hidden="true"
              />
              <span>{socketStatus === 'connected' ? 'Live Connected' : 'Live Sync Active'}</span>
            </div>
          </div>

          {actionError && (
            <div className="shrink-0">
              <NotificationBanner
                notice={{ type: 'error', title: 'Lobby Notice', message: actionError }}
                onDismiss={clearActionError}
              />
            </div>
          )}

          {/* Header Invite Card */}
          <EditorialCard dark className="shrink-0 p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#D4AF37] font-semibold">
                {room.summary.visibility} Multiplayer Lobby
              </p>
              <h2 className="font-editorial text-lg sm:text-2xl font-bold text-white truncate">
                {room.summary.title}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Host: {room.summary.hostDisplayName} · {room.rules.leagueName} ({room.rules.auctionFormat.toUpperCase()}) ·{' '}
                Currency <strong className="text-white">{room.rules.currency}</strong> · Starting Purse{' '}
                <strong className="text-[#D4AF37]">
                  {formatAuctionMoney(room.rules.startingPurse, room.rules.currency)}
                </strong>
              </p>
            </div>

            <div className="bg-[#122645] border border-[#2A4166] px-3 py-2 flex items-center gap-3 shrink-0">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-300">Room Code</p>
                <p className="font-mono text-base sm:text-lg font-bold text-[#D4AF37] tracking-widest">
                  {room.summary.roomCode}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 py-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied' : 'Copy Invite'}</span>
              </button>
            </div>
          </EditorialCard>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-3 overflow-hidden">
            {/* Franchise Seat Picker */}
            <EditorialCard className="lg:col-span-7 [@media(max-height:500px)]:col-span-7 min-h-0 flex flex-col overflow-hidden p-4">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD3] pb-3">
                <div>
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    Select Franchise Seat
                  </h3>
                  <p className="text-xs text-[#475569]">
                    Claim a franchise, rename your team{isHost ? ' (or any team)' : ''}, or add new teams up to 20.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#0B1B33]">
                    {room.participants.length}/{room.summary.maxHumanPlayers} Humans · {room.franchises.length}/20 Teams
                  </span>
                  {room.franchises.length < 20 && (
                    <button
                      type="button"
                      onClick={() => setShowAddTeamForm((v) => !v)}
                      className="inline-flex items-center gap-1 bg-[#0B1B33] hover:bg-[#1E40AF] text-[#D4AF37] font-display-sans font-bold text-[11px] px-2.5 py-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{showAddTeamForm ? 'Close' : 'Add Team'}</span>
                    </button>
                  )}
                </div>
              </div>

              {showAddTeamForm && room.franchises.length < 20 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newTeamName.trim();
                    if (trimmed.length < 2) return;
                    void addFranchise({
                      franchiseName: trimmed,
                      city: newTeamCity.trim() || undefined,
                    }).then(() => {
                      setNewTeamName('');
                      setNewTeamCity('');
                      setShowAddTeamForm(false);
                    });
                  }}
                  className="shrink-0 mt-3 p-3 bg-[#F8F6F0] border border-[#E2DDD3] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#475569] mb-1">
                      New Team Name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      placeholder="e.g. Royal Challengers"
                      value={newTeamName}
                      onChange={(e) => setNewTeamName(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#475569] mb-1">
                      City (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      placeholder="e.g. Bengaluru"
                      value={newTeamCity}
                      onChange={(e) => setNewTeamCity(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      disabled={newTeamName.trim().length < 2}
                      className="w-full bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-50 text-[#0B1B33] font-display-sans font-bold text-xs py-1.5 px-3 cursor-pointer"
                    >
                      Add to Lobby
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-3 flex-1 min-h-0 overflow-y-auto hud-scroll pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start">
                {room.franchises.map((f) => {
                  const isMine = f.ownerUserId === player.id;
                  const takenByOther = f.ownerUserId !== null && !isMine;
                  const canRename = isMine || isHost;
                  const isEditing = editingFranchiseId === f.id;

                  return (
                    <div
                      key={f.id}
                      className={`p-3 border text-left transition-colors ${
                        isMine
                          ? 'border-[#1E40AF] bg-[#1E40AF]/5'
                          : takenByOther
                            ? 'border-[#E2DDD3] bg-[#F8F6F0]'
                            : 'border-[#CBD5E1] bg-white hover:border-[#0B1B33]'
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = editTeamName.trim();
                            if (trimmed.length < 2) return;
                            void renameFranchise(f.id, {
                              franchiseName: trimmed,
                              city: editTeamCity.trim() || undefined,
                            }).then(() => setEditingFranchiseId(null));
                          }}
                          className="space-y-2 text-xs"
                        >
                          <div className="grid grid-cols-1 gap-1.5">
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={40}
                              value={editTeamName}
                              aria-label={`Rename ${f.franchiseName}`}
                              onChange={(e) => setEditTeamName(e.target.value)}
                              className="w-full px-2 py-1 border border-[#1E40AF] bg-white text-[#0B1B33] font-semibold"
                              placeholder="Team Name"
                            />
                            <input
                              type="text"
                              maxLength={28}
                              value={editTeamCity}
                              aria-label={`City for ${f.franchiseName}`}
                              onChange={(e) => setEditTeamCity(e.target.value)}
                              className="w-full px-2 py-1 border border-[#CBD5E1] bg-white text-[#0B1B33] text-[11px]"
                              placeholder="City (Optional)"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingFranchiseId(null)}
                              className="px-2 py-1 border border-[#CBD5E1] bg-white text-[#475569] text-[11px] font-display-sans font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={editTeamName.trim().length < 2}
                              className="px-2.5 py-1 bg-[#1E40AF] hover:bg-[#0B1B33] disabled:opacity-50 text-white text-[11px] font-display-sans font-bold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              disabled={takenByOther}
                              onClick={() => void selectFranchise(f.id)}
                              className={`flex-1 min-w-0 text-left ${
                                takenByOther ? 'cursor-not-allowed opacity-75' : isMine ? 'cursor-default' : 'cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-3 h-3 shrink-0" style={{ backgroundColor: f.accentHex }} />
                                  <span className="font-display-sans text-xs font-bold text-[#0B1B33] truncate">
                                    {f.franchiseName}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-[#475569] shrink-0">{f.city}</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-display-sans">
                                <p className="truncate">
                                  {isMine ? (
                                    <span className="text-[#1E40AF] font-bold">Your Selected Club</span>
                                  ) : takenByOther ? (
                                    <span className="text-[#0B1B33] font-semibold">Claimed by {f.ownerDisplayName}</span>
                                  ) : (
                                    <span className="text-[#475569]">
                                      Open ({room.summary.allowAiBackfill ? 'AI Backfill' : 'Human slot'})
                                    </span>
                                  )}
                                </p>
                                <span className="font-mono text-[10px] font-bold text-[#0B1B33] shrink-0 tabular-nums">
                                  {formatAuctionMoney(f.initialPurse, room.rules.currency)}
                                </span>
                              </div>
                            </button>
                            {canRename && (
                              <button
                                type="button"
                                aria-label={`Edit team name for ${f.franchiseName}`}
                                title="Change team name"
                                onClick={() => {
                                  setEditingFranchiseId(f.id);
                                  setEditTeamName(f.franchiseName);
                                  setEditTeamCity(f.city);
                                }}
                                className="shrink-0 p-1.5 border border-[#CBD5E1] bg-white hover:border-[#1E40AF] text-[#475569] hover:text-[#1E40AF] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </EditorialCard>

            {/* Right: Connected Participants + Host Rule Controls + Ready/Start */}
            <div className="lg:col-span-5 [@media(max-height:500px)]:col-span-5 min-h-0 overflow-y-auto hud-scroll space-y-3 pr-1">
              <EditorialCard className="p-6">
                <div className="flex items-center justify-between border-b border-[#E2DDD3] pb-3">
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                    Connected Owners
                  </h3>
                  <Users className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
                </div>

                <ul className="mt-3 divide-y divide-[#E2DDD3] text-xs">
                  {room.participants.map((p) => {
                    const seat = room.franchises.find((f) => f.id === p.franchiseId);
                    return (
                      <li key={p.userId} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-display-sans font-bold text-[#0B1B33]">
                            {p.displayName} {p.isHost ? '· Host' : ''}
                          </p>
                          <p className="text-[11px] text-[#475569]">
                            {seat ? seat.franchiseName : 'Selecting franchise...'}
                          </p>
                        </div>
                        <span
                          className={`font-mono text-[11px] font-semibold px-2 py-0.5 border ${
                            p.state === 'disconnected'
                              ? 'text-[#EF4444] border-[#EF4444]'
                              : p.isReady || p.isHost
                                ? 'text-[#16A34A] border-[#16A34A]'
                                : 'text-[#475569] border-[#CBD5E1]'
                          }`}
                        >
                          {p.state === 'disconnected'
                            ? 'Disconnected'
                            : p.isHost
                              ? 'Host'
                              : p.isReady
                                ? 'Ready'
                                : 'Not Ready'}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-5 pt-4 border-t border-[#E2DDD3] flex flex-col gap-2.5">
                  {!isHost && myParticipant && (
                    <button
                      type="button"
                      onClick={() => void setReady(!myParticipant.isReady)}
                      className={`w-full py-2.5 px-4 font-display-sans font-bold text-xs transition-colors cursor-pointer ${
                        myParticipant.isReady
                          ? 'bg-[#F8F6F0] border border-[#16A34A] text-[#15803D]'
                          : 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                      }`}
                    >
                      {myParticipant.isReady ? 'Marked Ready (Click to Unready)' : 'Mark Ready to Bid'}
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      disabled={!allNonHostsReady || !enoughHumans}
                      onClick={() => void startAuction()}
                      className="w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs py-3 px-4 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Gavel className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {!allNonHostsReady
                          ? 'Waiting for All Players Ready'
                          : !enoughHumans
                            ? 'Need 2+ Humans (AI Backfill Off)'
                            : 'Lock Rules & Start Live Auction'}
                      </span>
                    </button>
                  )}
                </div>
              </EditorialCard>

              {isHost && (
                <EditorialCard className="p-5 space-y-3">
                  <div className="flex items-center gap-2 text-[#0B1B33]">
                    <Sliders className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
                    <h4 className="font-display-sans text-xs font-bold uppercase tracking-wider">
                      Host Lobby Controls (Lock on Start)
                    </h4>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        League
                      </label>
                      <select
                        value={room.rules.leagueCode}
                        onChange={(e) => void updateLobbySettings({ leagueCode: e.target.value })}
                        className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                      >
                        {Object.values(LEAGUE_AUCTION_PRESETS).map((lg) => (
                          <option key={lg.leagueCode} value={lg.leagueCode}>
                            {lg.leagueName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Format
                      </label>
                      <select
                        value={room.rules.auctionFormat}
                        onChange={(e) =>
                          void updateLobbySettings({ auctionFormat: e.target.value as AuctionFormat })
                        }
                        className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                      >
                        <option value="mini">Mini</option>
                        <option value="mega">Mega</option>
                        <option value="custom">Custom</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Pacing Preset
                      </label>
                      <select
                        value={room.rules.pacingPreset ?? room.summary.pacingPreset ?? 'Extended'}
                        onChange={(e) => {
                          const nextPreset = e.target.value as AuctionPacingPreset;
                          void updateLobbySettings({
                            pacingPreset: nextPreset,
                            speedPreset: pacingPresetToLegacySpeed(nextPreset),
                          });
                        }}
                        className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                      >
                        {(['Extended', 'Standard', 'Quick', 'Custom'] as AuctionPacingPreset[]).map((p) => (
                          <option key={p} value={p}>
                            {PACING_PRESET_TEMPLATES[p].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Visibility
                      </label>
                      <select
                        value={room.summary.visibility}
                        onChange={(e) =>
                          void updateLobbySettings({ visibility: e.target.value as RoomVisibility })
                        }
                        className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                      >
                        <option value="private">Private</option>
                        <option value="public">Public</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E2DDD3] space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#0B1B33]">
                        Purse &amp; Currency
                      </span>
                      <span className="font-mono text-[11px] font-bold text-[#1E40AF] tabular-nums">
                        {formatAuctionMoney(room.rules.startingPurse, room.rules.currency)} · {room.rules.currency}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Auction Currency
                        </label>
                        <select
                          value={room.rules.currency}
                          onChange={(e) => {
                            const nextCurr = e.target.value;
                            void updateLobbySettings({
                              currency: nextCurr,
                              customStartingPurse: getCurrencyMeta(nextCurr).defaultPurse,
                            });
                          }}
                          className="w-full px-2.5 py-2 border border-[#CBD5E1] bg-white text-[#0B1B33]"
                        >
                          {SUPPORTED_AUCTION_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Starting Purse ({room.rules.currency})
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={500000}
                            max={50000000000}
                            step={room.rules.currency === 'INR' ? 10000000 : 250000}
                            value={lobbyPurseDraft}
                            onChange={(e) => setLobbyPurseDraft(e.target.value)}
                            className="w-full px-2 py-2 border border-[#CBD5E1] bg-white font-mono text-[#0B1B33]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = Number(lobbyPurseDraft);
                              if (Number.isFinite(parsed) && parsed >= 500000) {
                                void updateLobbySettings({ customStartingPurse: Math.round(parsed) });
                              }
                            }}
                            className="bg-[#0B1B33] hover:bg-[#1E40AF] text-[#D4AF37] font-display-sans font-bold text-[11px] px-2.5 py-2 whitespace-nowrap cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {getPursePresetsForCurrency(room.rules.currency).map((preset) => (
                        <button
                          key={preset.amount}
                          type="button"
                          onClick={() => {
                            setLobbyPurseDraft(String(preset.amount));
                            void updateLobbySettings({ customStartingPurse: preset.amount });
                          }}
                          className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                            room.rules.startingPurse === preset.amount
                              ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                              : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0B1B33]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowTeamPurseOverrides((v) => !v)}
                        className="text-[11px] font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                      >
                        {showTeamPurseOverrides
                          ? 'Hide Per-Team Purse Overrides'
                          : 'Customize Individual Team Purses'}
                      </button>

                      {showTeamPurseOverrides && (
                        <div className="mt-2 p-2.5 bg-[#F8F6F0] border border-[#E2DDD3] space-y-2 max-h-48 overflow-y-auto hud-scroll">
                          {room.franchises.map((f) => (
                            <div key={f.id} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-[#0B1B33] truncate">{f.franchiseName}</span>
                              <input
                                type="number"
                                min={500000}
                                max={50000000000}
                                step={room.rules.currency === 'INR' ? 10000000 : 250000}
                                value={teamPurseDrafts[f.id] ?? String(f.initialPurse)}
                                onChange={(e) =>
                                  setTeamPurseDrafts((prev) => ({ ...prev, [f.id]: e.target.value }))
                                }
                                className="w-28 px-2 py-1 border border-[#CBD5E1] bg-white font-mono text-[11px] text-[#0B1B33]"
                              />
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              const overrides: Record<string, number> = {};
                              for (const f of room.franchises) {
                                const parsed = Number(teamPurseDrafts[f.id]);
                                if (Number.isFinite(parsed) && parsed >= 500000) {
                                  overrides[f.id] = Math.round(parsed);
                                }
                              }
                              if (Object.keys(overrides).length > 0) {
                                void updateLobbySettings({ franchisePurseOverrides: overrides });
                              }
                            }}
                            className="w-full bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-[11px] py-1.5 cursor-pointer"
                          >
                            Apply Per-Team Purses
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#0B1B33] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={room.summary.allowAiBackfill}
                      onChange={(e) => void updateLobbySettings({ allowAiBackfill: e.target.checked })}
                      className="accent-[#1E40AF]"
                    />
                    <span>Allow AI Backfill for empty franchise slots</span>
                  </label>
                </EditorialCard>
              )}
            </div>
          </div>
        </div>
      </GameLayout>
    );
  }

  // --------------------------------------------------------------------------
  // 3. LIVE AUCTION ROOM (DESKTOP 3-COLUMN + DEDICATED MOBILE UX)
  // --------------------------------------------------------------------------
  const currentLot = room.lots[room.currentLotIndex] ?? null;
  const currency = room.rules.currency;
  const isHostOrSolo =
    room.summary.mode === 'solo' ||
    room.summary.mode === 'challenge' ||
    room.summary.hostUserId === player.id;

  const isPaused = room.summary.status === 'paused';
  const nextBidAmount = currentLot ? getNextValidBidAmount(currentLot, room.rules.bidIncrementTiers) : 0;
  const incrementStep = getIncrementForBid(nextBidAmount, room.rules.bidIncrementTiers);
  const raiseStepAmount = nextBidAmount + incrementStep;

  const bidCheck =
    currentLot && myFranchise && room.summary.status === 'in_progress'
      ? evaluateBidValidation({
          franchise: myFranchise,
          lot: currentLot,
          bidAmount: nextBidAmount,
          rules: room.rules,
          nowMs: Date.now(),
          deadlineMs: room.lotDeadlineAt ? new Date(room.lotDeadlineAt).getTime() : null,
        })
      : { ok: false, reason: isPaused ? 'Auction is paused.' : 'Not seated as an active franchise.' };

  const raiseCheck =
    currentLot && myFranchise && room.summary.status === 'in_progress'
      ? evaluateBidValidation({
          franchise: myFranchise,
          lot: currentLot,
          bidAmount: raiseStepAmount,
          rules: room.rules,
          nowMs: Date.now(),
          deadlineMs: room.lotDeadlineAt ? new Date(room.lotDeadlineAt).getTime() : null,
        })
      : { ok: false, reason: '' };

  const myMaxAllowed =
    currentLot && myFranchise
      ? computeMaxAllowedBid(myFranchise, currentLot.player, room.rules)
      : { maxBid: 0, blockedReason: 'Spectator mode' };

  const isShortlisted = currentLot ? room.shortlistedPlayerIds.includes(currentLot.playerId) : false;
  const activeStage: AuctionLotTimelineStage = room.timelineStage ?? 'opening_bidding';
  const stageOrder: AuctionLotTimelineStage[] = [
    'introduction',
    'owner_evaluation',
    'opening_bidding',
    'competitive_bidding',
    'final_call',
  ];
  const activeStageIdx = stageOrder.indexOf(activeStage);
  const effectiveResponseSeconds =
    responseRemainingSeconds > 0 ? responseRemainingSeconds : remainingSeconds;
  const responseWindowMax =
    activeStage === 'final_call'
      ? room.rules.pacingConfig?.finalCallResponseSeconds ?? 15
      : room.rules.pacingConfig?.bidResponseSeconds ?? room.rules.bidTimerSeconds;
  const isFinalCall =
    room.summary.phase === 'final_call' ||
    activeStage === 'final_call' ||
    effectiveResponseSeconds <= 5;
  const timerPct =
    responseWindowMax > 0
      ? Math.min(100, Math.max(0, (effectiveResponseSeconds / responseWindowMax) * 100))
      : 0;

  const upcomingLots = room.lots.filter((l, idx) => idx > room.currentLotIndex);
  const shortlistedUpcoming = room.lots.filter((l) => room.shortlistedPlayerIds.includes(l.playerId));
  const totalSignedCount = room.lots.filter((l) => l.status === 'sold').length;
  const lastConcludedLot = lastConcludedLotId
    ? room.lots.find((l) => l.id === lastConcludedLotId) ?? null
    : null;
  const lastConcludedWinner = lastConcludedLot?.soldToFranchiseId
    ? room.franchises.find((f) => f.id === lastConcludedLot.soldToFranchiseId) ?? null
    : null;

  const handleSaveSolo = async () => {
    await saveSoloState();
    setSaveToast({
      type: 'success',
      title: 'Auction Progress Saved',
      message: 'Your current lot, purses, and squad state are safely saved.',
    });
    window.setTimeout(() => setSaveToast(null), 3500);
  };

  const renderFranchiseCardList = () => (
    <div className="space-y-2.5">
      {room.franchises.map((f) => {
        const isHighest = currentLot?.highestFranchiseId === f.id;
        const isMine = f.ownerUserId === player.id;
        const hasPassed = currentLot?.passedFranchiseIds.includes(f.id) ?? false;
        const participant = f.ownerUserId
          ? room.participants.find((p) => p.userId === f.ownerUserId)
          : null;

        return (
          <div
            key={f.id}
            className={`p-3 border transition-colors ${
              isHighest
                ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                : isMine
                  ? 'border-[#1E40AF] bg-white'
                  : 'border-[#E2DDD3] bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: f.accentHex }} />
                <span className="font-display-sans text-xs font-bold text-[#0B1B33] truncate">
                  {f.franchiseName}
                </span>
              </div>
              {isHighest && (
                <span className="font-mono text-[10px] font-bold uppercase text-[#B45309] shrink-0">
                  Leading
                </span>
              )}
              {!isHighest && hasPassed && (
                <span className="font-mono text-[10px] uppercase text-[#475569] shrink-0">
                  Passed
                </span>
              )}
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#475569]">
              <span className="truncate">
                {f.controllerType === 'ai'
                  ? 'AI Club'
                  : isMine
                    ? 'You'
                    : participant?.state === 'disconnected'
                      ? `${f.ownerDisplayName} (Offline)`
                      : f.ownerDisplayName}
              </span>
              <span className="font-mono font-bold text-[#0B1B33] tabular-nums">
                {formatAuctionMoney(f.remainingPurse, currency)}
              </span>
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#475569]">
              <span>
                Squad {f.squadCount}/{room.rules.maxSquadSize}
              </span>
              <span>
                OS {f.overseasCount}/{room.rules.maxOverseas}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderBidFeed = () => (
    <div className="space-y-3">
      {room.bids.length === 0 ? (
        <p className="text-xs text-[#475569] py-2">No bids placed on the table yet.</p>
      ) : (
        <div className="divide-y divide-[#E2DDD3] text-xs">
          {room.bids.slice(0, 20).map((b) => (
            <div key={b.id} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display-sans font-semibold text-[#0B1B33] truncate">
                  {b.franchiseName}{' '}
                  {b.isAutoBid && <span className="text-[10px] text-[#1E40AF]">(Auto)</span>}
                </p>
                <p className="text-[11px] text-[#475569] truncate">{b.playerName}</p>
              </div>
              <span className="font-mono font-bold text-[#1E40AF] tabular-nums shrink-0">
                {formatAuctionMoney(b.amount, currency)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="pt-3 border-t border-[#E2DDD3]">
        <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-2">
          Auctioneer Ticker
        </p>
        <ul className="space-y-1.5 text-[11px] text-[#1A2333]">
          {room.events.slice(0, 12).map((ev) => (
            <li key={ev.id} className="leading-snug">
              · {ev.message}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  const renderQueuePanel = (onlyShortlist = false) => {
    const list = onlyShortlist ? shortlistedUpcoming : upcomingLots;
    return (
      <div className="divide-y divide-[#E2DDD3] text-xs">
        {list.length === 0 ? (
          <p className="text-xs text-[#475569] py-3">
            {onlyShortlist
              ? 'Star players during the auction to build your shortlist.'
              : 'Final lot on the stage — accelerated round follows if enabled.'}
          </p>
        ) : (
          list.map((l) => {
            const starred = room.shortlistedPlayerIds.includes(l.playerId);
            return (
              <div key={l.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display-sans font-semibold text-[#0B1B33] truncate">
                    #{l.lotOrder} {l.player.displayName}
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    {l.player.primaryRole} · OVR {l.player.ratings.overallRating} · Base{' '}
                    {formatAuctionMoney(l.basePrice, currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleShortlist(l.playerId)}
                  aria-label={starred ? 'Remove from shortlist' : 'Add to shortlist'}
                  className="p-1.5 cursor-pointer shrink-0"
                >
                  <Star
                    className={`w-4 h-4 ${
                      starred ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>
            );
          })
        )}
      </div>
    );
  };

  return (
    <GameLayout title={`Live Auction · ${room.summary.roomCode}`} hidePageHeader viewportLocked>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-3 gap-2">
        <div className="shrink-0">
          <LandscapeRecommendedBanner
            storageKey="auction_room"
            message="Rotate to landscape for side-by-side live bidding controls, rival franchise purses, and lot timeline."
          />
        </div>
        {/* Top Control & Status Bar */}
        <div className="shrink-0 bg-[#0B1B33] text-white border border-[#1F3352] rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/game-modes')}
              className="inline-flex items-center gap-1 text-xs font-display-sans text-slate-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hub</span>
            </button>
            <span className="text-white/25">|</span>
            <div>
              <span className="font-editorial font-bold text-sm sm:text-base">{room.summary.title}</span>
              <span className="ml-2 font-mono text-[11px] text-[#D4AF37]">
                {room.summary.roomCode} · Round {room.currentRound}
                {room.currentRound > 1 ? ' (Accelerated)' : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 px-2 py-1 border border-[#2A4166]">
              <Radio
                className={`w-3 h-3 ${
                  socketStatus === 'connected' ? 'text-[#16A34A]' : 'text-[#F59E0B]'
                }`}
                aria-hidden="true"
              />
              <span>{socketStatus === 'connected' ? 'Live Sync' : socketStatus}</span>
            </span>

            <button
              type="button"
              onClick={() => setShowAllSquadsModal(true)}
              className="inline-flex items-center gap-1.5 border border-[#D4AF37]/70 bg-[#D4AF37]/10 hover:bg-[#D4AF37] hover:text-[#0B1B33] text-[#D4AF37] font-display-sans font-bold text-xs px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All Squads ({totalSignedCount})</span>
            </button>

            <button
              type="button"
              onClick={toggleSound}
              aria-label={soundEnabled ? 'Mute auctioneer audio cues' : 'Enable auctioneer audio cues'}
              className="inline-flex items-center gap-1.5 border border-white/25 hover:border-[#D4AF37] text-white font-display-sans font-semibold text-xs px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Audio On' : 'Audio Muted'}</span>
            </button>

            {room.summary.mode === 'solo' && (
              <button
                type="button"
                onClick={() => void handleSaveSolo()}
                className="inline-flex items-center gap-1.5 border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>Save</span>
              </button>
            )}

            {isHostOrSolo && (
              <button
                type="button"
                onClick={() => (isPaused ? void resumeAuction() : void pauseAuction())}
                className="inline-flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <NotificationBanner notice={saveToast} onDismiss={() => setSaveToast(null)} />
        {actionError && (
          <NotificationBanner
            notice={{ type: 'error', title: 'Bid Notice', message: actionError }}
            onDismiss={clearActionError}
          />
        )}

        {/* Last Completed Player Lot Strip */}
        {lastConcludedLot && (
          <div className="shrink-0 bg-white border border-[#0B1B33]/20 border-l-4 border-l-[#D4AF37] rounded px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 shrink-0 ${
                  lastConcludedLot.status === 'sold'
                    ? 'bg-[#16A34A]/15 text-[#15803D]'
                    : 'bg-[#F59E0B]/15 text-[#B45309]'
                }`}
              >
                {lastConcludedLot.status === 'sold' ? 'SOLD' : 'UNSOLD'}
              </span>
              <span className="font-display-sans font-bold text-[#0B1B33] truncate">
                {lastConcludedLot.player.fullName}
              </span>
              <span className="text-[#475569] truncate">
                {lastConcludedLot.status === 'sold' && lastConcludedWinner
                  ? `→ ${lastConcludedWinner.franchiseName} for ${formatAuctionMoney(lastConcludedLot.soldPrice ?? lastConcludedLot.currentBid, currency)}`
                  : '· Remained unsold'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAllSquadsModal(true)}
              className="inline-flex items-center gap-1.5 bg-[#0B1B33] hover:bg-[#1E40AF] text-[#D4AF37] font-display-sans font-bold text-[11px] px-2.5 py-1 rounded cursor-pointer whitespace-nowrap shrink-0"
            >
              <Users className="w-3 h-3" aria-hidden="true" />
              <span>View Every Team&apos;s Squad</span>
            </button>
          </div>
        )}

        {/* Mobile Quick Purse & Tab Bar (Hidden on lg+ and landscape phone) */}
        <div className="shrink-0 lg:hidden [@media(max-height:500px)]:hidden space-y-1.5">
          {myFranchise && (
            <div className="bg-white border border-[#0B1B33] px-3 py-1.5 flex items-center justify-between text-xs">
              <div className="min-w-0">
                <p className="font-display-sans font-bold text-[#0B1B33] truncate">{myFranchise.franchiseName}</p>
                <p className="font-mono text-[10px] text-[#475569]">
                  Squad {myFranchise.squadCount}/{room.rules.maxSquadSize} · OS {myFranchise.overseasCount}/
                  {room.rules.maxOverseas}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[9px] uppercase text-[#475569]">Purse Left</p>
                <p className="font-mono font-bold text-xs text-[#1E40AF] tabular-nums">
                  {formatAuctionMoney(myFranchise.remainingPurse, currency)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-4 border border-[#CBD5E1] bg-white text-[11px] font-display-sans font-semibold">
            {(
              [
                { id: 'stage', label: 'Stage' },
                { id: 'clubs', label: `Clubs (${room.franchises.length})` },
                { id: 'history', label: 'Bids' },
                { id: 'queue', label: `Queue (${upcomingLots.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMobileTab(t.id)}
                className={`py-2 text-center transition-colors cursor-pointer ${
                  mobileTab === t.id ? 'bg-[#0B1B33] text-white' : 'text-[#475569]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop 3-Column Layout + Mobile Landscape 2-Column + Portrait Tabbed */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-3 overflow-hidden">
          {/* LEFT COLUMN: Franchises & Your Purse */}
          <div
            className={`lg:col-span-3 [@media(max-height:500px)]:hidden min-h-0 flex-col gap-2.5 overflow-hidden ${
              mobileTab === 'clubs' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {myFranchise && (
              <EditorialCard dark className="p-4 hidden lg:block">
                <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#D4AF37] font-semibold">
                  Your Franchise Purse
                </p>
                <p className="font-editorial text-lg font-bold text-white mt-0.5 truncate">
                  {myFranchise.franchiseName}
                </p>
                <p className="font-mono text-xl font-bold text-[#D4AF37] mt-1 tabular-nums">
                  {formatAuctionMoney(myFranchise.remainingPurse, currency)}
                </p>
                <div className="mt-2 pt-2 border-t border-[#1F3352] flex justify-between text-[11px] font-mono text-slate-300">
                  <span>
                    Squad {myFranchise.squadCount}/{room.rules.maxSquadSize}
                  </span>
                  <span>
                    OS {myFranchise.overseasCount}/{room.rules.maxOverseas}
                  </span>
                </div>
                {currentLot && (
                  <p className="mt-1.5 text-[11px] font-mono text-slate-300">
                    Max Valid Bid:{' '}
                    <strong className="text-white">
                      {myMaxAllowed.blockedReason
                        ? 'Blocked'
                        : formatAuctionMoney(myMaxAllowed.maxBid, currency)}
                    </strong>
                  </p>
                )}
                <div className="mt-2.5 pt-2.5 border-t border-[#1F3352] grid grid-cols-3 gap-1.5 text-[10px] font-mono text-slate-300 tabular-nums">
                  <span>BAT {myFranchise.roleCounts['Batter'] ?? 0}</span>
                  <span>WK {myFranchise.roleCounts['Wicketkeeper Batter'] ?? 0}</span>
                  <span>
                    AR {(myFranchise.roleCounts['Batting All-rounder'] ?? 0) + (myFranchise.roleCounts['Bowling All-rounder'] ?? 0)}
                  </span>
                  <span>PACE {myFranchise.roleCounts['Fast Bowler'] ?? 0}</span>
                  <span>SPIN {myFranchise.roleCounts['Spin Bowler'] ?? 0}</span>
                  <span>MIN {room.rules.minSquadSize}</span>
                </div>
              </EditorialCard>
            )}

            <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden p-3.5">
              <h3 className="shrink-0 font-display-sans text-xs font-bold uppercase tracking-wider text-[#0B1B33] mb-2">
                Franchise Standings ({room.franchises.length})
              </h3>
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1">
                {renderFranchiseCardList()}
              </div>
            </EditorialCard>
          </div>

          {/* CENTER COLUMN: Active Lot Stage */}
          <div
            className={`lg:col-span-6 [@media(max-height:500px)]:col-span-7 min-h-0 flex-col overflow-hidden ${
              mobileTab === 'stage' ? 'flex' : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            {currentLot ? (
              <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden border-[#0B1B33]">
                {/* Lot Dual Clocks & Stage Header */}
                <div
                  className={`px-3 sm:px-5 py-2 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-white ${
                    isPaused
                      ? 'bg-[#B45309]'
                      : isFinalCall
                        ? 'bg-[#B91C1C]'
                        : 'bg-[#0B1B33]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-mono">
                    <span className="font-bold text-[#D4AF37]">
                      LOT #{currentLot.lotOrder} OF {room.lots.length}
                    </span>
                    <span className="opacity-70">·</span>
                    <span className="uppercase">
                      {isPaused ? 'PAUSED' : TIMELINE_STAGE_LABELS[activeStage].label}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 sm:gap-4 font-mono tabular-nums">
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-wider text-slate-300">Lot Horizon</p>
                      <p className="text-[11px] sm:text-xs font-semibold text-white">
                        {isPaused ? '--:--' : formatClockDuration(lotRemainingSeconds)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] uppercase tracking-wider text-[#D4AF37]">
                        {activeStage === 'final_call' ? 'Final Call' : 'Bid Window'}
                      </p>
                      <p className="text-sm sm:text-lg font-bold leading-none">
                        {isPaused ? 'PAUSED' : `${effectiveResponseSeconds.toFixed(1)}s`}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 5-Stage Timeline Stepper */}
                <div className="grid grid-cols-5 border-b border-[#E2DDD3] bg-[#F8F6F0] text-[10px] font-display-sans">
                  {stageOrder.map((st, idx) => {
                    const meta = TIMELINE_STAGE_LABELS[st];
                    const isCurrent = idx === activeStageIdx;
                    const isDone = idx < activeStageIdx;
                    return (
                      <div
                        key={st}
                        className={`py-1.5 px-2 text-center border-r last:border-r-0 border-[#E2DDD3] ${
                          isCurrent
                            ? 'bg-[#1E40AF] text-white font-bold'
                            : isDone
                              ? 'bg-[#E2DDD3]/60 text-[#0B1B33] font-semibold'
                              : 'text-[#475569]'
                        }`}
                      >
                        <span className="hidden sm:inline">
                          {meta.step}. {meta.shortLabel}
                        </span>
                        <span className="sm:hidden">{meta.step}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Response Countdown Progress Bar */}
                <div className="h-1.5 bg-[#E2DDD3] w-full">
                  <div
                    className={`h-full transition-all duration-200 ${
                      isFinalCall ? 'bg-[#EF4444]' : 'bg-[#D4AF37]'
                    }`}
                    style={{ width: `${timerPct}%` }}
                  />
                </div>

                {/* Auctioneer Presentation & AI Deliberation Cue */}
                <div className="px-3 sm:px-5 py-2 bg-[#F8F6F0] border-b border-[#E2DDD3] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <p className="font-editorial italic font-semibold text-[#0B1B33] text-xs sm:text-sm">
                    “{room.auctioneerCall || TIMELINE_STAGE_LABELS[activeStage].description}”
                  </p>
                  {typeof room.aiThinkingCount === 'number' && room.aiThinkingCount > 0 && (
                    <span className="font-mono text-[11px] text-[#1E40AF] font-semibold tabular-nums">
                      {room.aiThinkingCount} rival {room.aiThinkingCount === 1 ? 'franchise' : 'franchises'} evaluating
                    </span>
                  )}
                </div>

                {/* Player Stage Content */}
                <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3 sm:p-5 space-y-3 sm:space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                    <div className="flex items-start gap-3 sm:gap-4">
                      <PlayerAvatar
                        photoUrl={currentLot.player.photoUrl}
                        name={currentLot.player.fullName}
                        role={currentLot.player.primaryRole}
                        tier={currentLot.player.market.playerTier}
                        size="xl"
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-[#1E40AF] font-semibold">
                          {currentLot.player.market.playerTier} Tier · {currentLot.player.market.overseasClassification}
                        </p>
                        <h2 className="font-editorial text-xl sm:text-2xl lg:text-3xl font-bold text-[#0B1B33] mt-0.5 truncate">
                          {currentLot.player.fullName}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#475569] mt-0.5 sm:mt-1">
                          {currentLot.player.primaryRole} · {currentLot.player.nationality} · Age{' '}
                          {currentLot.player.age}
                        </p>
                        <p className="text-[11px] sm:text-xs text-[#475569] mt-0.5">
                          {currentLot.player.battingHand} · {currentLot.player.bowlingStyle}
                        </p>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <div className="bg-[#0B1B33] text-white rounded-md px-3 sm:px-4 py-1.5 sm:py-2 text-center">
                        <p className="text-[9px] sm:text-[10px] font-display-sans uppercase tracking-widest text-[#D4AF37]">
                          OVR Rating
                        </p>
                        <p className="font-mono text-lg sm:text-2xl font-bold tabular-nums">
                          {currentLot.player.ratings.overallRating}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void toggleShortlist(currentLot.playerId)}
                          className="inline-flex items-center gap-1 border border-[#CBD5E1] hover:border-[#D4AF37] rounded-md px-2.5 py-1.5 text-xs font-display-sans font-semibold text-[#0B1B33] cursor-pointer"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              isShortlisted ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-[#475569]'
                            }`}
                          />
                          <span>{isShortlisted ? 'Shortlisted' : 'Shortlist'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setScoutLot(currentLot)}
                          className="inline-flex items-center gap-1 border border-[#CBD5E1] hover:border-[#0B1B33] rounded-md px-2.5 py-1.5 text-xs font-display-sans font-semibold text-[#0B1B33] cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5 text-[#1E40AF]" />
                          <span>Dossier</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Key Skill Metrics */}
                  <div className="grid grid-cols-4 gap-2 sm:gap-2.5 bg-[#F8F6F0] border border-[#E2DDD3] rounded-lg p-2.5 sm:p-3 text-center">
                    <div>
                      <p className="text-[10px] uppercase text-[#475569]">Batting</p>
                      <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                        {currentLot.player.ratings.battingRating}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#475569]">Bowling</p>
                      <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                        {currentLot.player.ratings.bowlingRating}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#475569]">Fielding</p>
                      <p className="font-mono text-sm sm:text-base font-bold text-[#0B1B33] tabular-nums">
                        {currentLot.player.ratings.fieldingRating}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#475569]">Form</p>
                      <p className="font-mono text-sm sm:text-base font-bold text-[#16A34A] tabular-nums">
                        {currentLot.player.form.currentForm}
                      </p>
                    </div>
                  </div>

                  {/* Current Bid Banner */}
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4 border-t border-[#E2DDD3] pt-3 sm:pt-4">
                    <div className="p-2.5 sm:p-4 bg-[#F8F6F0] border border-[#E2DDD3] rounded-lg">
                      <p className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#475569] font-display-sans font-semibold">
                        Base Reserve
                      </p>
                      <p className="font-mono text-base sm:text-xl font-bold text-[#0B1B33] mt-0.5 sm:mt-1 tabular-nums">
                        {formatAuctionMoney(currentLot.basePrice, currency)}
                      </p>
                    </div>

                    <div className="p-2.5 sm:p-4 bg-[#0B1B33] text-white rounded-lg">
                      <p className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#D4AF37] font-display-sans font-semibold">
                        {currentLot.currentBid > 0 ? 'Highest Bid' : 'Opening Bid'}
                      </p>
                      <p className="font-mono text-base sm:text-xl font-bold text-white mt-0.5 sm:mt-1 tabular-nums">
                        {formatAuctionMoney(
                          currentLot.currentBid > 0 ? currentLot.currentBid : currentLot.basePrice,
                          currency,
                        )}
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">
                        {currentLot.highestBidderName
                          ? `Held by ${currentLot.highestBidderName}`
                          : 'No bids placed yet'}
                      </p>
                    </div>
                  </div>

                  {/* Desktop Interactive Bid Console */}
                  {myFranchise && (
                    <div className="hidden lg:block border-t border-[#E2DDD3] pt-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={!bidCheck.ok}
                          onClick={() => void placeBid(nextBidAmount)}
                          className="flex-1 inline-flex items-center justify-center gap-2 bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-bold text-sm py-3.5 px-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed"
                        >
                          <Gavel className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {currentLot.currentBid === 0
                              ? `Open Bid · ${formatAuctionMoney(nextBidAmount, currency)}`
                              : `Bid ${formatAuctionMoney(nextBidAmount, currency)}`}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={!raiseCheck.ok}
                          onClick={() => void placeBid(raiseStepAmount)}
                          className="inline-flex items-center justify-center gap-1.5 border border-[#0B1B33] hover:bg-[#0B1B33] hover:text-white text-[#0B1B33] font-display-sans font-bold text-xs py-3.5 px-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <span>+{formatAuctionMoney(incrementStep * 2, currency)} Jump</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowAutoBidModal(true)}
                          className={`inline-flex items-center justify-center gap-1.5 border font-display-sans font-semibold text-xs py-3.5 px-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            room.myAutoBid?.isActive
                              ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#15803D]'
                              : 'border-[#CBD5E1] text-[#0B1B33] hover:border-[#0B1B33]'
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {room.myAutoBid?.isActive
                              ? `Auto <= ${formatAuctionMoney(room.myAutoBid.maxAmount, currency)}`
                              : 'Auto-Bid'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={
                            room.summary.status !== 'in_progress' ||
                            currentLot.highestFranchiseId === myFranchise.id
                          }
                          onClick={() => void passLot()}
                          className="inline-flex items-center justify-center gap-1.5 border border-[#CBD5E1] hover:border-[#EF4444] hover:text-[#B91C1C] text-[#475569] font-display-sans font-semibold text-xs py-3.5 px-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pass</span>
                        </button>
                      </div>

                      {!bidCheck.ok && bidCheck.reason && (
                        <p className="flex items-center gap-1.5 text-xs text-[#B45309] font-display-sans">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{bidCheck.reason}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </EditorialCard>
            ) : (
              <EditorialCard className="p-8 text-sm text-[#475569]">
                Finalizing auction lots...
              </EditorialCard>
            )}
          </div>

          {/* RIGHT COLUMN: Live Bid Feed, Queue & Shortlist */}
          <div
            className={`lg:col-span-3 [@media(max-height:500px)]:col-span-5 min-h-0 flex-col overflow-hidden ${
              mobileTab === 'history' || mobileTab === 'queue'
                ? 'flex'
                : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden p-3.5">
              <div className="shrink-0 hidden lg:grid [@media(max-height:500px)]:grid grid-cols-3 border-b border-[#E2DDD3] pb-2 mb-2 text-xs font-display-sans font-semibold">
                <button
                  type="button"
                  onClick={() => setDesktopRightTab('bids')}
                  className={`py-1 text-center cursor-pointer ${
                    desktopRightTab === 'bids'
                      ? 'text-[#0B1B33] border-b-2 border-[#0B1B33]'
                      : 'text-[#475569]'
                  }`}
                >
                  Bids
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopRightTab('queue')}
                  className={`py-1 text-center cursor-pointer ${
                    desktopRightTab === 'queue'
                      ? 'text-[#0B1B33] border-b-2 border-[#0B1B33]'
                      : 'text-[#475569]'
                  }`}
                >
                  Queue ({upcomingLots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopRightTab('shortlist')}
                  className={`py-1 text-center cursor-pointer ${
                    desktopRightTab === 'shortlist'
                      ? 'text-[#0B1B33] border-b-2 border-[#0B1B33]'
                      : 'text-[#475569]'
                  }`}
                >
                  Stars ({shortlistedUpcoming.length})
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1">
                {mobileTab === 'history' && (
                  <div className="lg:hidden [@media(max-height:500px)]:hidden">{renderBidFeed()}</div>
                )}
                {mobileTab === 'queue' && (
                  <div className="lg:hidden [@media(max-height:500px)]:hidden">{renderQueuePanel(false)}</div>
                )}
                <div className="hidden lg:block [@media(max-height:500px)]:block">
                  {desktopRightTab === 'bids'
                    ? renderBidFeed()
                    : desktopRightTab === 'queue'
                      ? renderQueuePanel(false)
                      : renderQueuePanel(true)}
                </div>
              </div>
            </EditorialCard>
          </div>
        </div>

        {/* Mobile Touch Action Bar (Pinned inside flex layout, never overlaps bottom nav) */}
        {myFranchise && currentLot && (
          <div className="shrink-0 lg:hidden bg-[#0B1B33] border border-[#D4AF37] rounded-lg px-2.5 py-2">
            {!bidCheck.ok && bidCheck.reason && (
              <p className="text-[10px] text-[#F59E0B] font-display-sans truncate mb-1">
                {bidCheck.reason}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!bidCheck.ok}
                onClick={() => void placeBid(nextBidAmount)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs min-h-[42px] px-3 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:bg-slate-600 disabled:text-slate-300"
              >
                <Gavel className="w-4 h-4" aria-hidden="true" />
                <span>
                  {currentLot.currentBid === 0
                    ? `Open ${formatAuctionMoney(nextBidAmount, currency)}`
                    : `Bid ${formatAuctionMoney(nextBidAmount, currency)}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowAutoBidModal(true)}
                className="inline-flex items-center justify-center border border-[#2A4166] bg-[#122645] text-white font-display-sans font-semibold text-xs min-h-[42px] px-3 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                aria-label="Configure Auto-Bid"
              >
                <Zap className={`w-4 h-4 ${room.myAutoBid?.isActive ? 'text-[#16A34A]' : 'text-[#D4AF37]'}`} />
              </button>

              <button
                type="button"
                disabled={
                  room.summary.status !== 'in_progress' ||
                  currentLot.highestFranchiseId === myFranchise.id
                }
                onClick={() => void passLot()}
                className="inline-flex items-center justify-center border border-white/25 text-white font-display-sans font-semibold text-xs min-h-[42px] px-3 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              >
                Pass
              </button>
            </div>
          </div>
        )}

        {/* Modals */}
        {scoutLot && (
          <PlayerScoutModal
            lot={scoutLot}
            currency={currency}
            onClose={() => setScoutLot(null)}
          />
        )}

        {showAutoBidModal && currentLot && myFranchise && (
          <AutoBidModal
            lot={currentLot}
            franchise={myFranchise}
            rules={room.rules}
            currentAutoBidMax={room.myAutoBid?.isActive ? room.myAutoBid.maxAmount : null}
            onSave={(maxAmt) => void setAutoBid(currentLot.id, maxAmt)}
            onDisable={() => void setAutoBid(currentLot.id, null)}
            onClose={() => setShowAutoBidModal(false)}
          />
        )}

        {showAllSquadsModal && (
          <AllTeamSquadsModal
            room={room}
            myUserId={player.id}
            concludedLot={lastConcludedLot}
            autoShowAfterLot={autoShowSquadsAfterLot}
            onToggleAutoShow={setAutoShowSquadsAfterLot}
            onClose={() => setShowAllSquadsModal(false)}
          />
        )}
      </div>
    </GameLayout>
  );
}
