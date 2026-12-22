import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FastForward,
  Gavel,
  History,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { FRANCHISE_EMBLEMS, renderFranchiseEmblemIcon } from '../components/game/OnboardingWizard.tsx';
import { LoadingStateBlock } from '../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useGameSettings } from '../context/GameSettingsContext.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { auctionSound } from '../lib/auctionAudio.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import { useRouter } from '../lib/router.tsx';
import type {
  AuctionFormat,
  AuctionRoomState,
  BattingApproach,
  BowlingApproach,
  CareerPlayerLifecycleState,
  CareerSaveRecord,
  CareerSaveSlotSummary,
  CareerSeasonStage,
  CricketFormat,
  TeamPhilosophy,
  TournamentRecord,
} from '../types/domain.ts';

type CareerWorkspaceTab = 'hub' | 'players' | 'legacy' | 'objectives';

const STAGE_LABELS: Record<CareerSeasonStage, { short: string; label: string; group: string }> = {
  season_announcement: { short: 'Announce', label: 'Season Announcement', group: 'Pre-Season' },
  pre_season_prep: { short: 'Prep', label: 'Pre-Season Prep', group: 'Pre-Season' },
  retention_release: { short: 'Retain', label: 'Retention & Release', group: 'Auction Prep' },
  auction_preparation: { short: 'Pool', label: 'Auction Preparation', group: 'Auction Prep' },
  player_auction: { short: 'Auction', label: 'Player Auction', group: 'Auction' },
  squad_finalization: { short: 'Squad XI', label: 'Squad & Playing XI', group: 'Squad' },
  tournament_fixtures: { short: 'Fixtures', label: 'Tournament Fixtures', group: 'Competition' },
  league_competition: { short: 'League', label: 'League Competition', group: 'Competition' },
  playoffs: { short: 'Playoffs', label: 'Playoffs Stage', group: 'Competition' },
  championship_final: { short: 'Final', label: 'Championship Final', group: 'Competition' },
  season_awards: { short: 'Awards', label: 'Season Awards', group: 'Post-Season' },
  financial_settlement: { short: 'Settle', label: 'Financial Settlement', group: 'Post-Season' },
  season_review: { short: 'Review', label: 'Season Review', group: 'Post-Season' },
  off_season: { short: 'Off-Season', label: 'Development & Retirements', group: 'Off-Season' },
  next_season_prep: { short: 'Next Szn', label: 'Next Season Prep', group: 'Off-Season' },
};

const STAGE_SEQUENCE: CareerSeasonStage[] = Object.keys(STAGE_LABELS) as CareerSeasonStage[];

const ACCENT_SWATCHES = ['#D4AF37', '#1E40AF', '#16A34A', '#DC2626', '#0F766E', '#B45309'];
const PHILOSOPHIES: TeamPhilosophy[] = [
  'Balanced',
  'Youth development',
  'Star-driven',
  'Experienced',
];

const ACTIVE_CAREER_STORAGE_KEY = 'caa_active_career_id';

export function CareerModePage() {
  const { player, refreshPlayerSession } = useAuth();
  const { navigate } = useRouter();

  const [slots, setSlots] = useState<CareerSaveSlotSummary[]>([]);
  const [leagueRules, setLeagueRules] = useState<
    Array<{
      leagueCode: string;
      leagueName: string;
      conditionType: string;
      targetValue: number;
      description: string;
    }>
  >([]);
  const [activeCareer, setActiveCareer] = useState<CareerSaveRecord | null>(null);
  const [tournament, setTournament] = useState<TournamentRecord | null>(null);
  const [auctionRoom, setAuctionRoom] = useState<AuctionRoomState | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<CareerWorkspaceTab>('hub');
  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [showSlotModal, setShowSlotModal] = useState(false);

  // Create career form
  const [newCareerName, setNewCareerName] = useState('');
  const [newFranchiseName, setNewFranchiseName] = useState('');
  const [newFranchiseCity, setNewFranchiseCity] = useState('');
  const [newShortCode, setNewShortCode] = useState('');
  const [newEmblem, setNewEmblem] = useState('crown');
  const [newAccentHex, setNewAccentHex] = useState('#D4AF37');
  const [newLeagueCode, setNewLeagueCode] = useState('AUS');
  const [newPhilosophy, setNewPhilosophy] = useState<TeamPhilosophy>('Balanced');
  const [newBatApproach, setNewBatApproach] = useState<BattingApproach>('Balanced');
  const [newBowlApproach, setNewBowlApproach] = useState<BowlingApproach>('Balanced');

  // Rename / edit modal state
  const [renameText, setRenameText] = useState('');
  const [editClubName, setEditClubName] = useState('');
  const [editClubCity, setEditClubCity] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Stage interactive states
  const [retentionSelection, setRetentionSelection] = useState<string[]>([]);
  const [selectedXIIds, setSelectedXIIds] = useState<string[]>([]);
  const [captainId, setCaptainId] = useState<string | null>(null);
  const [viceCaptainId, setViceCaptainId] = useState<string | null>(null);
  const [auctionFormatChoice, setAuctionFormatChoice] = useState<AuctionFormat>('mini');
  const [cricketFormatChoice, setCricketFormatChoice] = useState<CricketFormat>('T20');
  const [nextSeasonLeagueChoice, setNextSeasonLeagueChoice] = useState<string>('AUS');

  // Player lifecycle explorer
  const [playerFilter, setPlayerFilter] = useState<'active' | 'all' | 'retired'>('active');
  const [playerSearch, setPlayerSearch] = useState('');
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);

  const hydrateCareerContext = useCallback(async (career: CareerSaveRecord) => {
    setActiveCareer(career);
    try {
      localStorage.setItem(ACTIVE_CAREER_STORAGE_KEY, career.id);
    } catch {
      // ignore storage errors
    }
    setRetentionSelection(
      career.pendingRetentionDecisions.filter((r) => r.retained).map((r) => r.playerId),
    );
    setSelectedXIIds(career.playingXIPlayerIds);
    setCaptainId(career.captainPlayerId);
    setViceCaptainId(career.viceCaptainPlayerId);
    setNextSeasonLeagueChoice(career.leagueCode);
    setRenameText(career.careerName);
    setEditClubName(career.franchiseIdentity.name);
    setEditClubCity(career.franchiseIdentity.city);

    if (career.activeTournamentId) {
      try {
        const res = await apiRequest<{ tournament: TournamentRecord }>(
          `/api/tournaments/${career.activeTournamentId}`,
        );
        setTournament(res.tournament);
      } catch {
        setTournament(null);
      }
    } else {
      setTournament(null);
    }

    if (career.activeAuctionRoomId) {
      try {
        const res = await apiRequest<{ room: AuctionRoomState }>(
          `/api/auctions/${career.activeAuctionRoomId}`,
        );
        setAuctionRoom(res.room);
      } catch {
        setAuctionRoom(null);
      }
    } else {
      setAuctionRoom(null);
    }
  }, []);

  const loadCareers = useCallback(
    async (preferredId?: string) => {
      try {
        const listRes = await apiRequest<{
          careers: CareerSaveSlotSummary[];
          configSummary?: {
            leagueUnlockRules?: Array<{
              leagueCode: string;
              leagueName: string;
              conditionType: string;
              targetValue: number;
              description: string;
            }>;
          };
        }>('/api/careers');
        setSlots(listRes.careers);
        if (listRes.configSummary?.leagueUnlockRules) {
          setLeagueRules(listRes.configSummary.leagueUnlockRules);
        }

        if (listRes.careers.length === 0) {
          setActiveCareer(null);
          setShowCreateWizard(true);
          return;
        }

        const storedId = (() => {
          try {
            return localStorage.getItem(ACTIVE_CAREER_STORAGE_KEY);
          } catch {
            return null;
          }
        })();
        const targetId =
          preferredId ||
          (storedId && listRes.careers.some((c) => c.id === storedId) ? storedId : null) ||
          listRes.careers.find((c) => c.status === 'active')?.id ||
          listRes.careers[0].id;

        const detail = await apiRequest<{ career: CareerSaveRecord }>(`/api/careers/${targetId}`);
        await hydrateCareerContext(detail.career);
        setShowCreateWizard(false);
      } catch (err) {
        setNotice({
          type: 'error',
          text: err instanceof ApiError ? err.message : 'Unable to load career saves.',
        });
      } finally {
        setLoading(false);
      }
    },
    [hydrateCareerContext],
  );

  const { setActiveModeMeta } = useGameSettings();

  useEffect(() => {
    if (!activeCareer) return;
    setActiveModeMeta({
      mode: 'career',
      entityId: activeCareer.id,
      title: `${activeCareer.franchiseIdentity.name} · S${activeCareer.currentSeasonNumber}`,
      route: '/career',
      snapshot: { season: activeCareer.currentSeasonNumber, stage: activeCareer.currentStage },
    });
    return () => setActiveModeMeta(null);
  }, [activeCareer, setActiveModeMeta]);

  useEffect(() => {
    if (player) {
      setNewFranchiseName((prev) => prev || player.franchiseName || `${player.displayName} XI`);
      setNewFranchiseCity((prev) => prev || player.franchiseCity || 'Sydney');
      setNewCareerName((prev) => prev || `${player.franchiseName || player.displayName} Dynasty`);
      void loadCareers();
    }
  }, [player, loadCareers]);

  const handleCreateCareer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('create');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>('/api/careers', {
        method: 'POST',
        body: {
          careerName: newCareerName.trim() || `${newFranchiseName.trim()} Career`,
          franchiseName: newFranchiseName.trim(),
          franchiseCity: newFranchiseCity.trim(),
          shortCode: newShortCode.trim() || undefined,
          emblem: newEmblem,
          accentHex: newAccentHex,
          leagueCode: newLeagueCode,
          philosophy: newPhilosophy,
          battingApproach: newBatApproach,
          bowlingApproach: newBowlApproach,
        },
      });
      await loadCareers(res.career.id);
      setNotice({ type: 'success', text: `Career "${res.career.careerName}" launched in ${res.career.leagueName}.` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to start career.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectSlot = async (careerId: string) => {
    setBusyAction('switch');
    setShowSlotModal(false);
    setShowCreateWizard(false);
    try {
      const detail = await apiRequest<{ career: CareerSaveRecord }>(`/api/careers/${careerId}`);
      await hydrateCareerContext(detail.career);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to switch career save.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenameOrArchive = async (
    careerId: string,
    patch: { careerName?: string; status?: 'active' | 'archived'; updateIdentity?: boolean },
  ) => {
    setBusyAction('slot_edit');
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>(`/api/careers/${careerId}`, {
        method: 'PATCH',
        body: {
          careerName: patch.careerName,
          status: patch.status,
          franchiseIdentity: patch.updateIdentity
            ? { name: editClubName.trim(), city: editClubCity.trim() }
            : undefined,
        },
      });
      await loadCareers(res.career.id);
      setNotice({ type: 'success', text: 'Career save updated.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to update career save.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteSlot = async (careerId: string) => {
    setBusyAction('delete');
    try {
      await apiRequest(`/api/careers/${careerId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice({ type: 'success', text: 'Career save deleted permanently.' });
      await loadCareers();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to delete career save.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdvanceStage = async () => {
    if (!activeCareer) return;
    setBusyAction('advance');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>(
        `/api/careers/${activeCareer.id}/advance`,
        { method: 'POST' },
      );
      await hydrateCareerContext(res.career);
      await refreshPlayerSession();
      if (
        res.career.currentStage === 'season_awards' ||
        res.career.currentStage === 'next_season_prep'
      ) {
        auctionSound.playMilestone();
      }
      setNotice({
        type: 'success',
        text: `Advanced to ${STAGE_LABELS[res.career.currentStage].label} (Season ${res.career.currentSeasonNumber}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Cannot advance stage yet.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRetentions = async () => {
    if (!activeCareer) return;
    setBusyAction('retentions');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>(
        `/api/careers/${activeCareer.id}/retentions`,
        {
          method: 'POST',
          body: { retainedPlayerIds: retentionSelection },
        },
      );
      await hydrateCareerContext(res.career);
      setNotice({ type: 'success', text: `Retentions locked (${retentionSelection.length} player(s) retained).` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save retentions.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLaunchLiveAuction = async () => {
    if (!activeCareer) return;
    setBusyAction('launch_auction');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord; room: AuctionRoomState }>(
        `/api/careers/${activeCareer.id}/auction/launch`,
        {
          method: 'POST',
          body: {
            auctionFormat: auctionFormatChoice,
            pacingPreset: 'Standard',
          },
        },
      );
      await hydrateCareerContext(res.career);
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to launch auction.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickResolveAuction = async () => {
    if (!activeCareer) return;
    setBusyAction('resolve_auction');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord; room: AuctionRoomState }>(
        `/api/careers/${activeCareer.id}/auction/resolve`,
        { method: 'POST' },
      );
      await hydrateCareerContext(res.career);
      setAuctionRoom(res.room);
      setNotice({
        type: 'success',
        text: `Season ${res.career.currentSeasonNumber} Auction completed — ${res.career.squad.filter((m) => m.status === 'active').length} contracted player(s) in squad.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to resolve auction.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSavePlayingXI = async (autoPick = false) => {
    if (!activeCareer) return;
    setBusyAction('playing_xi');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>(
        `/api/careers/${activeCareer.id}/squad/playing-xi`,
        {
          method: 'POST',
          body: autoPick
            ? { autoPick: true }
            : {
                playerIds: selectedXIIds,
                captainPlayerId: captainId,
                viceCaptainPlayerId: viceCaptainId,
              },
        },
      );
      await hydrateCareerContext(res.career);
      setNotice({ type: 'success', text: 'Season Playing XI confirmed.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to save Playing XI.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLaunchTournament = async () => {
    if (!activeCareer) return;
    setBusyAction('launch_tour');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord; tournament: TournamentRecord }>(
        `/api/careers/${activeCareer.id}/tournament/launch`,
        {
          method: 'POST',
          body: {
            cricketFormat: cricketFormatChoice,
            tournamentFormat: 'league_playoffs',
          },
        },
      );
      await hydrateCareerContext(res.career);
      setTournament(res.tournament);
      setNotice({ type: 'success', text: `${res.tournament.name} fixtures generated.` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to generate fixtures.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulateTournament = async (scope: 'next_match' | 'league_stage' | 'playoffs') => {
    if (!activeCareer) return;
    setBusyAction(`sim_${scope}`);
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord; tournament: TournamentRecord }>(
        `/api/careers/${activeCareer.id}/tournament/simulate`,
        {
          method: 'POST',
          body: { scope },
        },
      );
      await hydrateCareerContext(res.career);
      setTournament(res.tournament);
      await refreshPlayerSession();
      if (
        res.tournament.status === 'completed' &&
        res.tournament.championTeamKey === res.tournament.humanTeamKey
      ) {
        auctionSound.playVictoryFanfare();
      } else {
        auctionSound.playMilestone();
      }
      setNotice({
        type: 'success',
        text:
          res.tournament.status === 'completed'
            ? `Tournament complete — Champion: ${res.tournament.championTeamName}.`
            : 'Match simulation updated standings.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to simulate matches.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartNextSeason = async () => {
    if (!activeCareer) return;
    setBusyAction('next_season');
    setNotice(null);
    try {
      const res = await apiRequest<{ career: CareerSaveRecord }>(
        `/api/careers/${activeCareer.id}/next-season`,
        {
          method: 'POST',
          body: { nextLeagueCode: nextSeasonLeagueChoice },
        },
      );
      await hydrateCareerContext(res.career);
      setNotice({
        type: 'success',
        text: `Season ${res.career.currentSeasonNumber} launched in ${res.career.leagueName}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to start next season.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const currentStageIndex = activeCareer
    ? STAGE_SEQUENCE.indexOf(activeCareer.currentStage)
    : 0;

  const activeSquadMembers = useMemo(
    () => (activeCareer ? activeCareer.squad.filter((m) => m.status === 'active') : []),
    [activeCareer],
  );

  const trackedPlayersList = useMemo(() => {
    if (!activeCareer) return [];
    const allStates = Object.values(activeCareer.playerStates);
    const activeIds = new Set(activeSquadMembers.map((m) => m.playerId));
    return allStates
      .filter((ps) => {
        if (playerFilter === 'active') return activeIds.has(ps.playerId) && !ps.isRetired;
        if (playerFilter === 'retired') return ps.isRetired;
        return true;
      })
      .filter((ps) => {
        if (!playerSearch.trim()) return true;
        const q = playerSearch.toLowerCase();
        return ps.playerName.toLowerCase().includes(q) || ps.primaryRole.toLowerCase().includes(q);
      })
      .sort((a, b) => b.currentOverallRating - a.currentOverallRating);
  }, [activeCareer, activeSquadMembers, playerFilter, playerSearch]);

  const inspectedPlayer: CareerPlayerLifecycleState | null = useMemo(() => {
    if (!activeCareer) return null;
    if (inspectedPlayerId && activeCareer.playerStates[inspectedPlayerId]) {
      return activeCareer.playerStates[inspectedPlayerId];
    }
    return trackedPlayersList[0] ?? null;
  }, [activeCareer, inspectedPlayerId, trackedPlayersList]);

  const latestSeasonSummary = useMemo(() => {
    if (!activeCareer || activeCareer.seasonSummaries.length === 0) return null;
    return activeCareer.seasonSummaries[activeCareer.seasonSummaries.length - 1];
  }, [activeCareer]);

  if (!player) return null;

  return (
    <GameLayout
      title="Franchise Career Mode"
      subtitle="Multi-season ownership, retentions, player lifecycle, legacy & league progression."
      darkBackdrop
      hidePageHeader
      viewportLocked
    >
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gradient-to-b from-[#071224] via-[#081529] to-[#0A1930] text-white">
        {/* Top Career Command Bar */}
        <div className="shrink-0 border-b border-[#1D3557] bg-[#071224]/95 px-2.5 sm:px-6 py-2 sm:py-2.5">
          <div className="max-w-[1400px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {activeCareer ? (
                <>
                  <div
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-md border border-[#D4AF37]/60 flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${activeCareer.franchiseIdentity.accentHex}28` }}
                  >
                    {renderFranchiseEmblemIcon(
                      activeCareer.franchiseIdentity.emblem,
                      'w-5 h-5 text-[#D4AF37]',
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="font-editorial text-base sm:text-xl font-bold text-white truncate">
                        {activeCareer.franchiseIdentity.name}
                      </h1>
                      <span className="rounded-sm border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2 py-0.5 text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] whitespace-nowrap shrink-0">
                        {activeCareer.franchiseTier}
                      </span>
                      {activeCareer.status === 'archived' && (
                        <span className="rounded-sm border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-display-sans font-bold uppercase text-amber-300 whitespace-nowrap shrink-0">
                          Archived Save
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                      {activeCareer.careerName} · {activeCareer.leagueName} · Season{' '}
                      <span className="tabular-nums font-semibold text-white">
                        {activeCareer.currentSeasonNumber}
                      </span>{' '}
                      · {STAGE_LABELS[activeCareer.currentStage].label}
                    </p>
                  </div>
                </>
              ) : (
                <div>
                  <h1 className="font-editorial text-lg sm:text-xl font-bold text-white">
                    Franchise Career Mode
                  </h1>
                  <p className="text-xs text-slate-300">
                    Establish a multi-season cricket dynasty across international circuits.
                  </p>
                </div>
              )}
            </div>

            {/* Key Metrics + Slot Switcher */}
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              {activeCareer && (
                <div className="hidden xl:flex items-center gap-4 rounded-lg border border-[#1E3A5F] bg-[#0B1B33] px-3.5 py-2 text-xs">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Purse
                    </span>
                    <span className="font-mono-data font-bold text-[#D4AF37] tabular-nums">
                      {formatAuctionMoney(
                        activeCareer.financialState.currentPurse,
                        activeCareer.financialState.currency,
                      )}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-[#1E3A5F]" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Reputation
                    </span>
                    <span className="font-mono-data font-bold text-white tabular-nums">
                      {activeCareer.reputationScore}
                    </span>
                  </div>
                  <div className="h-6 w-px bg-[#1E3A5F]" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      Titles
                    </span>
                    <span className="font-mono-data font-bold text-[#16A34A] tabular-nums">
                      {activeCareer.legacy.totalChampionships}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowSlotModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2A4A77] hover:border-[#D4AF37] bg-[#0B1B33] px-3 min-h-[36px] sm:min-h-[40px] text-xs font-display-sans font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>Save Slots ({slots.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowCreateWizard((v) => !v);
                  setShowSlotModal(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#071224] px-3.5 min-h-[36px] sm:min-h-[40px] text-xs font-display-sans font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showCreateWizard && activeCareer ? 'Back to Career' : 'New Career'}</span>
              </button>
            </div>
          </div>

          {/* Sub-navigation Tabs */}
          {activeCareer && !showCreateWizard && (
            <div className="max-w-[1400px] mx-auto mt-2 sm:mt-3 pt-2 border-t border-[#162C4A] flex items-center gap-1.5 overflow-x-auto hud-scroll">
              {(
                [
                  { id: 'hub', label: 'Season & Operations', icon: Play },
                  { id: 'players', label: 'Lifecycle & Players', icon: Users },
                  { id: 'legacy', label: 'Legacy & Trophy Cabinet', icon: Trophy },
                  { id: 'objectives', label: 'Objectives & Leagues', icon: Target },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 min-h-[36px] sm:min-h-[38px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#D4AF37] text-[#071224]'
                        : 'bg-[#0B1B33] text-slate-300 hover:text-white border border-[#1E3A5F]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Notice Banner */}
        {notice && (
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 pt-3">
            <div
              className={`border px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                notice.type === 'success'
                  ? 'bg-[#16A34A]/15 border-[#16A34A]/60 text-emerald-200'
                  : 'bg-[#DC2626]/15 border-[#DC2626]/60 text-rose-200'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-current opacity-80 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll">
          <div className="max-w-[1400px] mx-auto p-2.5 sm:p-5">
          {loading ? (
            <LoadingStateBlock label="Loading Career Dynasty..." />
          ) : showCreateWizard || !activeCareer ? (
            /* ================= NEW CAREER WIZARD ================= */
            <form
              onSubmit={handleCreateCareer}
              className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-7"
            >
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Online Career · Server-Validated Franchise Charter
                  </p>
                  <h2 className="mt-1 font-editorial text-2xl font-bold text-white">
                    Launch a New Multi-Season Career
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Each career slot maintains its own multi-season timeline, squad history, player aging, finances, and championship legacy.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Save Slot Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newCareerName}
                      onChange={(e) => setNewCareerName(e.target.value)}
                      placeholder="e.g. Sydney Dynasty"
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Franchise Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newFranchiseName}
                      onChange={(e) => setNewFranchiseName(e.target.value)}
                      placeholder="e.g. Southern Monarchs"
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Home City
                    </label>
                    <input
                      type="text"
                      required
                      value={newFranchiseCity}
                      onChange={(e) => setNewFranchiseCity(e.target.value)}
                      placeholder="e.g. Melbourne"
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-sm text-white focus:border-[#D4AF37] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Short Code (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={newShortCode}
                      onChange={(e) => setNewShortCode(e.target.value.toUpperCase())}
                      placeholder="MON"
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-sm text-white uppercase focus:border-[#D4AF37] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-2">
                    Club Crest &amp; Accent
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    {FRANCHISE_EMBLEMS.map((em) => {
                      const Icon = em.icon;
                      const selected = newEmblem === em.id;
                      return (
                        <button
                          key={em.id}
                          type="button"
                          onClick={() => setNewEmblem(em.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-display-sans border cursor-pointer ${
                            selected
                              ? 'bg-[#D4AF37] text-[#071224] border-[#D4AF37] font-bold'
                              : 'bg-[#071224] text-slate-300 border-[#274670] hover:border-white'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{em.label}</span>
                        </button>
                      );
                    })}
                    <div className="flex items-center gap-1.5 ml-auto">
                      {ACCENT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setNewAccentHex(hex)}
                          aria-label={`Accent ${hex}`}
                          className={`w-7 h-7 border-2 cursor-pointer ${
                            newAccentHex === hex ? 'border-white scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Club Philosophy
                    </label>
                    <select
                      value={newPhilosophy}
                      onChange={(e) => setNewPhilosophy(e.target.value as TeamPhilosophy)}
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-xs text-white"
                    >
                      {PHILOSOPHIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Batting Approach
                    </label>
                    <select
                      value={newBatApproach}
                      onChange={(e) => setNewBatApproach(e.target.value as BattingApproach)}
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-xs text-white"
                    >
                      <option value="Balanced">Balanced</option>
                      <option value="Aggressive">Aggressive</option>
                      <option value="Conservative">Conservative</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans uppercase tracking-wider text-slate-300 mb-1.5">
                      Bowling Approach
                    </label>
                    <select
                      value={newBowlApproach}
                      onChange={(e) => setNewBowlApproach(e.target.value as BowlingApproach)}
                      className="w-full bg-[#071224] border border-[#274670] px-3 py-2.5 text-xs text-white"
                    >
                      <option value="Balanced">Balanced</option>
                      <option value="Pace-focused">Pace-focused</option>
                      <option value="Spin-focused">Spin-focused</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col justify-between bg-[#071224] border border-[#1E3A5F] p-5 space-y-4">
                <div>
                  <p className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                    Starting Circuit Selection
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Begin in unlocked circuits and earn promotions across seasons.
                  </p>

                  <div className="mt-3 space-y-2 max-h-[290px] overflow-y-auto pr-1">
                    {leagueRules.map((lg) => {
                      const unlocked =
                        lg.conditionType === 'starter' ||
                        lg.leagueCode === 'AUS' ||
                        (lg.conditionType === 'career_level' && player.careerLevel >= lg.targetValue);
                      const selected = newLeagueCode === lg.leagueCode;
                      return (
                        <button
                          key={lg.leagueCode}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => setNewLeagueCode(lg.leagueCode)}
                          className={`w-full text-left border p-3 transition-colors ${
                            !unlocked
                              ? 'border-[#162944] bg-[#081529]/60 opacity-60 cursor-not-allowed'
                              : selected
                                ? 'border-[#D4AF37] bg-[#102544] cursor-pointer'
                                : 'border-[#1E3A5F] bg-[#0B1B33] hover:border-[#D4AF37]/60 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-display-sans font-bold">
                            <span className="text-white">
                              {lg.leagueCode} · {lg.leagueName}
                            </span>
                            {unlocked ? (
                              <span className="text-[#16A34A] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                              </span>
                            ) : (
                              <span className="text-slate-400 inline-flex items-center gap-1">
                                <Lock className="w-3.5 h-3.5" /> Locked
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-300">{lg.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1E3A5F] flex items-center justify-end gap-3">
                  {activeCareer && (
                    <button
                      type="button"
                      onClick={() => setShowCreateWizard(false)}
                      className="border border-[#2A4A77] px-4 py-2.5 text-xs font-display-sans font-semibold text-slate-200 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busyAction === 'create'}
                    className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#071224] px-5 py-2.5 text-xs font-display-sans font-bold cursor-pointer"
                  >
                    <span>{busyAction === 'create' ? 'Establishing Charter...' : 'Start Season 1 Career'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </form>
          ) : activeTab === 'hub' ? (
            /* ================= TAB 1: SEASON & OPERATIONS ================= */
            <div className="space-y-3 sm:space-y-4">
              {/* 15-Stage Horizontal Season Stepper */}
              <div className="rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3 sm:p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5 sm:mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-display-sans text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                      Season {activeCareer.currentSeasonNumber} Lifecycle
                    </span>
                    <span className="text-xs text-slate-300 tabular-nums">
                      Stage {currentStageIndex + 1} / {STAGE_SEQUENCE.length} ·{' '}
                      {STAGE_LABELS[activeCareer.currentStage].group}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {activeCareer.currentStage === 'next_season_prep' ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleStartNextSeason}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white px-4 min-h-[36px] text-xs font-display-sans font-bold cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Launch Season {activeCareer.currentSeasonNumber + 1}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!activeCareer.currentStageCondition.canAdvance || busyAction !== null}
                        onClick={handleAdvanceStage}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] disabled:bg-[#23395B] disabled:text-slate-400 text-[#071224] px-4 min-h-[36px] text-xs font-display-sans font-bold cursor-pointer"
                      >
                        <span>
                          {busyAction === 'advance'
                            ? 'Advancing...'
                            : activeCareer.currentStageCondition.recommendedActionLabel}
                        </span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Stage progress rail */}
                <div className="grid grid-cols-5 sm:grid-cols-15 gap-1">
                  {STAGE_SEQUENCE.map((st, idx) => {
                    const done = idx < currentStageIndex;
                    const curr = idx === currentStageIndex;
                    return (
                      <div
                        key={st}
                        title={STAGE_LABELS[st].label}
                        className={`px-1 py-1.5 text-center border text-[10px] font-display-sans truncate ${
                          curr
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#071224] font-bold'
                            : done
                              ? 'bg-[#16A34A]/20 border-[#16A34A]/50 text-emerald-300'
                              : 'bg-[#071224] border-[#1B3152] text-slate-400'
                        }`}
                      >
                        {STAGE_LABELS[st].short}
                      </div>
                    );
                  })}
                </div>

                {!activeCareer.currentStageCondition.canAdvance && (
                  <p className="mt-2.5 text-xs text-amber-300">
                    Required to advance: {activeCareer.currentStageCondition.blockingReasons[0]}
                  </p>
                )}
              </div>

              {/* Main 2-Column Cockpit */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
                {/* Left 8 cols: Active Stage Operations */}
                <div className="lg:col-span-8 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
                  {/* Stage Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1E3A5F]">
                    <div>
                      <p className="text-[11px] font-display-sans uppercase tracking-wider text-[#D4AF37]">
                        Stage {currentStageIndex + 1} · {STAGE_LABELS[activeCareer.currentStage].group}
                      </p>
                      <h2 className="font-editorial text-xl font-bold text-white">
                        {STAGE_LABELS[activeCareer.currentStage].label}
                      </h2>
                    </div>
                    <div className="text-xs font-mono-data text-slate-300 tabular-nums">
                      Squad: <strong className="text-white">{activeSquadMembers.length}</strong> · XI:{' '}
                      <strong className="text-white">{activeCareer.playingXIPlayerIds.length}</strong>
                    </div>
                  </div>

                  {/* Stage-Specific Interactive Views */}
                  {(activeCareer.currentStage === 'season_announcement' ||
                    activeCareer.currentStage === 'pre_season_prep') && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-[#071224] border border-[#1E3A5F] p-3.5">
                          <p className="text-[11px] text-slate-400 uppercase font-display-sans">
                            Circuit &amp; Season
                          </p>
                          <p className="mt-1 font-display-sans font-bold text-sm text-white">
                            {activeCareer.leagueName}
                          </p>
                          <p className="text-xs text-[#D4AF37]">
                            Season {activeCareer.currentSeasonNumber}
                          </p>
                        </div>
                        <div className="bg-[#071224] border border-[#1E3A5F] p-3.5">
                          <p className="text-[11px] text-slate-400 uppercase font-display-sans">
                            Available Purse
                          </p>
                          <p className="mt-1 font-mono-data font-bold text-base text-[#D4AF37] tabular-nums">
                            {formatAuctionMoney(
                              activeCareer.financialState.currentPurse,
                              activeCareer.financialState.currency,
                            )}
                          </p>
                          <p className="text-xs text-slate-300">Philosophy: {activeCareer.franchiseIdentity.philosophy}</p>
                        </div>
                        <div className="bg-[#071224] border border-[#1E3A5F] p-3.5">
                          <p className="text-[11px] text-slate-400 uppercase font-display-sans">
                            Contracted Players
                          </p>
                          <p className="mt-1 font-display-sans font-bold text-base text-white tabular-nums">
                            {activeSquadMembers.length} Active
                          </p>
                          <p className="text-xs text-slate-300">
                            {activeCareer.currentSeasonNumber === 1
                              ? 'Inaugural draft ahead'
                              : `${activeCareer.pendingRetentionDecisions.length} eligible for retention`}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Review your franchise finances, strategic philosophy, and seasonal board objectives on the right, then advance through pre-season preparations into retention and auction operations.
                      </p>
                    </div>
                  )}

                  {activeCareer.currentStage === 'retention_release' && (
                    <div className="space-y-4">
                      {activeCareer.pendingRetentionDecisions.length === 0 ? (
                        <div className="bg-[#071224] border border-[#1E3A5F] p-4 text-xs text-slate-300">
                          Inaugural Season 1 carries no prior squad contracts. Proceed directly to Auction Preparation to build your founding roster.
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-slate-300">
                              Select core players to retain before the auction pool closes. Unselected players enter the auction pool.
                            </span>
                            <button
                              type="button"
                              onClick={handleSaveRetentions}
                              disabled={busyAction === 'retentions'}
                              className="bg-[#1E40AF] hover:bg-[#1D4ED8] text-white px-3.5 py-2 text-xs font-display-sans font-bold cursor-pointer"
                            >
                              {busyAction === 'retentions' ? 'Locking...' : 'Lock Retention Decisions'}
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[320px] overflow-y-auto pr-1">
                            {activeCareer.pendingRetentionDecisions.map((item) => {
                              const checked = retentionSelection.includes(item.playerId);
                              return (
                                <button
                                  key={item.playerId}
                                  type="button"
                                  onClick={() => {
                                    setRetentionSelection((prev) =>
                                      prev.includes(item.playerId)
                                        ? prev.filter((id) => id !== item.playerId)
                                        : [...prev, item.playerId],
                                    );
                                  }}
                                  className={`text-left border p-3 flex items-center justify-between gap-2 cursor-pointer ${
                                    checked
                                      ? 'bg-[#10294E] border-[#D4AF37]'
                                      : 'bg-[#071224] border-[#1E3A5F] hover:border-slate-500'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="font-display-sans font-bold text-xs text-white truncate">
                                      {item.playerName}
                                    </p>
                                    <p className="text-[11px] text-slate-300">
                                      {item.role} · Age {item.effectiveAge} · OVR {item.ovr}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="font-mono-data text-xs font-bold text-[#D4AF37] tabular-nums">
                                      {formatAuctionMoney(
                                        item.retentionCost,
                                        activeCareer.financialState.currency,
                                      )}
                                    </p>
                                    <span
                                      className={`text-[10px] font-display-sans font-bold uppercase ${
                                        checked ? 'text-[#16A34A]' : 'text-slate-400'
                                      }`}
                                    >
                                      {checked ? 'Retain' : 'Release'}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {(activeCareer.currentStage === 'auction_preparation' ||
                    activeCareer.currentStage === 'player_auction') && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-[#071224] border border-[#1E3A5F] p-4">
                          <p className="text-[11px] font-display-sans uppercase text-slate-400">
                            Auction Format
                          </p>
                          <div className="mt-2 flex gap-2">
                            {(['mini', 'mega'] as const).map((fmt) => (
                              <button
                                key={fmt}
                                type="button"
                                onClick={() => setAuctionFormatChoice(fmt)}
                                className={`px-3 py-1.5 text-xs font-display-sans font-bold uppercase border cursor-pointer ${
                                  auctionFormatChoice === fmt
                                    ? 'bg-[#D4AF37] text-[#071224] border-[#D4AF37]'
                                    : 'bg-[#0B1B33] text-slate-300 border-[#274670]'
                                }`}
                              >
                                {fmt} Auction
                              </button>
                            ))}
                          </div>
                          <p className="mt-2 text-[11px] text-slate-300">
                            Retained and retired players are automatically excluded from this season’s pool.
                          </p>
                        </div>
                        <div className="bg-[#071224] border border-[#1E3A5F] p-4 flex flex-col justify-between">
                          <div>
                            <p className="text-[11px] font-display-sans uppercase text-slate-400">
                              Auction Status
                            </p>
                            <p className="mt-1 font-display-sans font-bold text-sm text-white">
                              {auctionRoom
                                ? auctionRoom.summary.status === 'completed'
                                  ? `Completed (${auctionRoom.summary.completedLots} lots settled)`
                                  : `Live Room ${auctionRoom.summary.roomCode}`
                                : 'Ready to Open Auction Table'}
                            </p>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {(!auctionRoom || auctionRoom.summary.status !== 'completed') && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={handleLaunchLiveAuction}
                                  className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1D4ED8] text-white px-3.5 py-2 text-xs font-display-sans font-bold cursor-pointer"
                                >
                                  <Gavel className="w-3.5 h-3.5" />
                                  <span>{auctionRoom ? 'Re-Enter Live Auction' : 'Enter Live Auction'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={handleQuickResolveAuction}
                                  className="inline-flex items-center gap-1.5 border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37]/15 px-3.5 py-2 text-xs font-display-sans font-bold cursor-pointer"
                                >
                                  <FastForward className="w-3.5 h-3.5" />
                                  <span>
                                    {busyAction === 'resolve_auction'
                                      ? 'Resolving...'
                                      : 'Quick-Resolve Auction'}
                                  </span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {activeSquadMembers.length > 0 && (
                        <div>
                          <p className="text-[11px] font-display-sans uppercase tracking-wider text-slate-400 mb-2">
                            Current Season Contracted Roster ({activeSquadMembers.length})
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-[210px] overflow-y-auto">
                            {activeSquadMembers.map((m) => (
                              <div
                                key={m.playerId}
                                className="bg-[#071224] border border-[#1E3A5F] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-display-sans font-bold text-white truncate">
                                    {m.displayName}
                                  </p>
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {m.primaryRole} · OVR {m.overallRating}
                                  </p>
                                </div>
                                <span className="font-mono-data text-[11px] text-[#D4AF37] tabular-nums shrink-0">
                                  {formatAuctionMoney(m.purchasePrice, m.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeCareer.currentStage === 'squad_finalization' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-slate-300">
                          Select up to 11 players for your Season {activeCareer.currentSeasonNumber} Playing XI and assign Captaincy.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSavePlayingXI(true)}
                            disabled={busyAction !== null}
                            className="border border-[#2A4A77] hover:border-[#D4AF37] px-3 py-1.5 text-xs font-display-sans font-semibold text-white cursor-pointer"
                          >
                            Auto-Pick Balanced XI
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSavePlayingXI(false)}
                            disabled={busyAction !== null}
                            className="bg-[#1E40AF] hover:bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-display-sans font-bold text-white cursor-pointer"
                          >
                            Save XI ({selectedXIIds.length}/11)
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pr-1">
                        {activeSquadMembers.map((m) => {
                          const inXI = selectedXIIds.includes(m.playerId);
                          const isCap = captainId === m.playerId;
                          return (
                            <div
                              key={m.playerId}
                              className={`border p-2.5 flex items-center justify-between gap-2 ${
                                inXI
                                  ? 'bg-[#10294E] border-[#D4AF37]'
                                  : 'bg-[#071224] border-[#1E3A5F]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedXIIds((prev) =>
                                    prev.includes(m.playerId)
                                      ? prev.filter((id) => id !== m.playerId)
                                      : prev.length < 11
                                        ? [...prev, m.playerId]
                                        : prev,
                                  );
                                }}
                                className="text-left min-w-0 flex-1 cursor-pointer"
                              >
                                <p className="font-display-sans font-bold text-xs text-white truncate">
                                  {m.displayName} {isCap ? '(C)' : ''}
                                </p>
                                <p className="text-[11px] text-slate-300">
                                  {m.primaryRole} · OVR {m.overallRating} · Age {m.effectiveAge}
                                </p>
                              </button>
                              {inXI && (
                                <button
                                  type="button"
                                  onClick={() => setCaptainId(m.playerId)}
                                  className={`px-2 py-1 text-[10px] font-display-sans font-bold border cursor-pointer shrink-0 ${
                                    isCap
                                      ? 'bg-[#D4AF37] text-[#071224] border-[#D4AF37]'
                                      : 'border-[#2A4A77] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {isCap ? 'Captain' : 'Make C'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(activeCareer.currentStage === 'tournament_fixtures' ||
                    activeCareer.currentStage === 'league_competition' ||
                    activeCareer.currentStage === 'playoffs' ||
                    activeCareer.currentStage === 'championship_final') && (
                    <div className="space-y-4">
                      {!tournament ? (
                        <div className="bg-[#071224] border border-[#1E3A5F] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <p className="font-display-sans font-bold text-sm text-white">
                              Generate Season {activeCareer.currentSeasonNumber} Schedule
                            </p>
                            <p className="text-xs text-slate-300 mt-1">
                              Creates league fixtures &amp; playoff bracket using your evolved squad &amp; 5 AI rivals.
                            </p>
                            <div className="mt-2.5 flex items-center gap-2">
                              {(['T20', 'T10', 'ODI'] as const).map((fmt) => (
                                <button
                                  key={fmt}
                                  type="button"
                                  onClick={() => setCricketFormatChoice(fmt)}
                                  className={`px-3 py-1 text-xs font-display-sans font-bold border cursor-pointer ${
                                    cricketFormatChoice === fmt
                                      ? 'bg-[#D4AF37] text-[#071224] border-[#D4AF37]'
                                      : 'bg-[#0B1B33] text-slate-300 border-[#274670]'
                                  }`}
                                >
                                  {fmt}
                                </button>
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={handleLaunchTournament}
                            className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#071224] px-4 py-2.5 text-xs font-display-sans font-bold cursor-pointer shrink-0"
                          >
                            <Trophy className="w-4 h-4" />
                            <span>Generate Fixtures</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Simulation Action Strip */}
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#071224] border border-[#1E3A5F] p-3">
                            <div className="text-xs">
                              <span className="font-display-sans font-bold text-white">
                                {tournament.name}
                              </span>{' '}
                              <span className="text-slate-400">
                                ({tournament.matches.filter((m) => m.status === 'completed').length}/
                                {tournament.matches.length} matches played)
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {tournament.nextHumanMatchId && (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/matches/${tournament.nextHumanMatchId}`)}
                                  className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1D4ED8] text-white px-3 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  <span>Play Match Live</span>
                                </button>
                              )}
                              {tournament.status !== 'completed' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() => handleSimulateTournament('next_match')}
                                    className="border border-[#2A4A77] hover:border-white px-3 py-1.5 text-xs font-display-sans font-semibold text-white cursor-pointer"
                                  >
                                    Sim Next Match
                                  </button>
                                  {activeCareer.currentStage === 'league_competition' && (
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() => handleSimulateTournament('league_stage')}
                                      className="border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                                    >
                                      Sim League Stage
                                    </button>
                                  )}
                                  {(activeCareer.currentStage === 'playoffs' ||
                                    activeCareer.currentStage === 'championship_final') && (
                                    <button
                                      type="button"
                                      disabled={busyAction !== null}
                                      onClick={() => handleSimulateTournament('playoffs')}
                                      className="bg-[#D4AF37] text-[#071224] px-3 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                                    >
                                      Sim Remaining Playoffs
                                    </button>
                                  )}
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => navigate(`/tournaments/${tournament.id}`)}
                                className="border border-[#2A4A77] px-3 py-1.5 text-xs font-display-sans text-slate-300 hover:text-white cursor-pointer"
                              >
                                Full Hub
                              </button>
                            </div>
                          </div>

                          {/* Compact Standings & Fixtures Grid */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="rounded-lg bg-[#071224] border border-[#1E3A5F] p-3 overflow-x-auto hud-scroll">
                              <p className="text-[11px] font-display-sans uppercase tracking-wider text-[#D4AF37] mb-2">
                                Points Table
                              </p>
                              <table className="w-full min-w-[300px] text-xs">
                                <thead>
                                  <tr className="text-slate-400 border-b border-[#1E3A5F] text-[10px] uppercase">
                                    <th className="py-1.5 text-left"># Team</th>
                                    <th className="py-1.5 text-right">P</th>
                                    <th className="py-1.5 text-right">W</th>
                                    <th className="py-1.5 text-right">NRR</th>
                                    <th className="py-1.5 text-right">Pts</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {tournament.standings.map((row) => (
                                    <tr
                                      key={row.teamKey}
                                      className={`border-b border-[#142642] ${
                                        row.teamKey === tournament.humanTeamKey
                                          ? 'bg-[#D4AF37]/10 text-[#D4AF37] font-bold'
                                          : 'text-slate-200'
                                      }`}
                                    >
                                      <td className="py-1.5 truncate max-w-[140px]">
                                        {row.position}. {row.franchiseName}
                                      </td>
                                      <td className="py-1.5 text-right tabular-nums">{row.matchesPlayed}</td>
                                      <td className="py-1.5 text-right tabular-nums">{row.wins}</td>
                                      <td className="py-1.5 text-right font-mono-data tabular-nums">
                                        {row.netRunRate >= 0 ? `+${row.netRunRate.toFixed(2)}` : row.netRunRate.toFixed(2)}
                                      </td>
                                      <td className="py-1.5 text-right font-bold tabular-nums">{row.points}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                              <p className="text-[11px] font-display-sans uppercase tracking-wider text-[#D4AF37] mb-2">
                                Recent &amp; Upcoming Fixtures
                              </p>
                              <div className="space-y-1.5 max-h-[210px] overflow-y-auto pr-1">
                                {tournament.matches.map((m) => (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => navigate(`/matches/${m.id}`)}
                                    className="w-full text-left border border-[#193050] hover:border-[#D4AF37] bg-[#0B1B33] px-2.5 py-2 text-xs cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                                      <span>
                                        M{m.matchNumber} · {m.stageLabel}
                                      </span>
                                      <span
                                        className={
                                          m.status === 'completed' ? 'text-[#16A34A]' : 'text-[#D4AF37]'
                                        }
                                      >
                                        {m.status === 'completed' ? 'Completed' : 'Scheduled'}
                                      </span>
                                    </div>
                                    <p className="font-display-sans font-semibold text-white truncate">
                                      {m.homeTeamName} vs {m.awayTeamName}
                                    </p>
                                    {m.resultSummary && (
                                      <p className="text-[11px] text-emerald-300 truncate">{m.resultSummary}</p>
                                    )}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {(activeCareer.currentStage === 'season_awards' ||
                    activeCareer.currentStage === 'financial_settlement' ||
                    activeCareer.currentStage === 'season_review') &&
                    latestSeasonSummary && (
                      <div className="space-y-4">
                        <div className="bg-gradient-to-r from-[#13294B] to-[#081529] border border-[#D4AF37]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-display-sans uppercase tracking-wider text-[#D4AF37]">
                              Season {latestSeasonSummary.seasonNumber} Summary
                            </p>
                            <h3 className="font-editorial text-2xl font-bold text-white">
                              {latestSeasonSummary.tournamentResult} · {latestSeasonSummary.leagueName}
                            </h3>
                            <p className="text-xs text-slate-300 mt-1 tabular-nums">
                              Record: {latestSeasonSummary.wins}W - {latestSeasonSummary.losses}L · NRR{' '}
                              {latestSeasonSummary.netRunRate.toFixed(2)} · League Pos #
                              {latestSeasonSummary.leaguePosition ?? '-'}
                            </p>
                          </div>
                          <div className="text-left sm:text-right">
                            <p className="text-[11px] text-slate-400 uppercase">Reputation Shift</p>
                            <p className="font-mono-data text-lg font-bold text-[#D4AF37] tabular-nums">
                              {latestSeasonSummary.reputationDelta >= 0
                                ? `+${latestSeasonSummary.reputationDelta}`
                                : latestSeasonSummary.reputationDelta}{' '}
                              ({latestSeasonSummary.reputationAfter})
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <p className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                              Best Batter
                            </p>
                            <p className="mt-1 font-display-sans font-bold text-xs text-white">
                              {latestSeasonSummary.awards.bestBatter?.playerName ?? '—'}
                            </p>
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              {latestSeasonSummary.awards.bestBatter
                                ? `${latestSeasonSummary.awards.bestBatter.runs} runs (SR ${latestSeasonSummary.awards.bestBatter.strikeRate})`
                                : 'No batting stats'}
                            </p>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <p className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                              Best Bowler
                            </p>
                            <p className="mt-1 font-display-sans font-bold text-xs text-white">
                              {latestSeasonSummary.awards.bestBowler?.playerName ?? '—'}
                            </p>
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              {latestSeasonSummary.awards.bestBowler
                                ? `${latestSeasonSummary.awards.bestBowler.wickets} wkts (Econ ${latestSeasonSummary.awards.bestBowler.economy})`
                                : 'No bowling stats'}
                            </p>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <p className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                              Season MVP
                            </p>
                            <p className="mt-1 font-display-sans font-bold text-xs text-white">
                              {latestSeasonSummary.awards.bestAllRounder?.playerName ?? '—'}
                            </p>
                            <p className="text-[11px] text-slate-300 tabular-nums">
                              {latestSeasonSummary.awards.bestAllRounder
                                ? `${latestSeasonSummary.awards.bestAllRounder.mvpPoints} MVP pts`
                                : '—'}
                            </p>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <p className="text-[10px] uppercase text-[#16A34A] font-display-sans font-bold">
                              Breakthrough Talent
                            </p>
                            <p className="mt-1 font-display-sans font-bold text-xs text-white">
                              {latestSeasonSummary.awards.breakthroughPlayer?.playerName ?? '—'}
                            </p>
                            <p className="text-[11px] text-slate-300 truncate">
                              {latestSeasonSummary.awards.breakthroughPlayer?.summary ?? '—'}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <span className="text-[10px] text-slate-400 uppercase block">Auction Spend</span>
                            <span className="font-mono-data font-bold text-white tabular-nums">
                              {formatAuctionMoney(
                                latestSeasonSummary.financialSummary.auctionSpend,
                                latestSeasonSummary.financialSummary.currency,
                              )}
                            </span>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <span className="text-[10px] text-slate-400 uppercase block">Prize Revenue</span>
                            <span className="font-mono-data font-bold text-[#16A34A] tabular-nums">
                              {formatAuctionMoney(
                                latestSeasonSummary.financialSummary.prizeRevenue,
                                latestSeasonSummary.financialSummary.currency,
                              )}
                            </span>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <span className="text-[10px] text-slate-400 uppercase block">Match Revenue</span>
                            <span className="font-mono-data font-bold text-[#16A34A] tabular-nums">
                              {formatAuctionMoney(
                                latestSeasonSummary.financialSummary.matchRevenue,
                                latestSeasonSummary.financialSummary.currency,
                              )}
                            </span>
                          </div>
                          <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                            <span className="text-[10px] text-slate-400 uppercase block">Ending Purse</span>
                            <span className="font-mono-data font-bold text-[#D4AF37] tabular-nums">
                              {formatAuctionMoney(
                                latestSeasonSummary.financialSummary.endingPurse,
                                latestSeasonSummary.financialSummary.currency,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                  {activeCareer.currentStage === 'off_season' && latestSeasonSummary && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-[#071224] border border-[#1E3A5F] p-3.5">
                          <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2">
                            Off-Season Attribute Shifts
                          </p>
                          {latestSeasonSummary.developmentHighlights.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              Players maintained baseline attributes this cycle.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                              {latestSeasonSummary.developmentHighlights.map((log) => {
                                const diff = log.overallAfter - log.overallBefore;
                                return (
                                  <div
                                    key={log.id}
                                    className="border border-[#193050] bg-[#0B1B33] p-2.5 text-xs"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-display-sans font-bold text-white">
                                        {log.playerName} (Age {log.effectiveAge})
                                      </span>
                                      <span
                                        className={`font-mono-data font-bold tabular-nums ${
                                          diff >= 0 ? 'text-[#16A34A]' : 'text-rose-400'
                                        }`}
                                      >
                                        OVR {log.overallBefore} → {log.overallAfter}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[11px] text-slate-300">{log.explanation}</p>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="bg-[#071224] border border-[#1E3A5F] p-3.5">
                          <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2">
                            Career Retirements ({latestSeasonSummary.retirementsThisSeason.length})
                          </p>
                          {latestSeasonSummary.retirementsThisSeason.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              No players retired at the close of Season {latestSeasonSummary.seasonNumber}.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                              {latestSeasonSummary.retirementsThisSeason.map((ret) => (
                                <div
                                  key={ret.playerId}
                                  className="border border-[#193050] bg-[#0B1B33] p-2.5 text-xs"
                                >
                                  <p className="font-display-sans font-bold text-white">
                                    {ret.playerName} · Retired at Age {ret.ageAtRetirement}
                                  </p>
                                  <p className="mt-1 text-[11px] text-slate-300">{ret.tributeSummary}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeCareer.currentStage === 'next_season_prep' && (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-300">
                        Select your franchise circuit for Season {activeCareer.currentSeasonNumber + 1}. Newly unlocked leagues are ready to enter, while your club retains its trophies, legacy, and contracted squad.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {activeCareer.leagueUnlockStatus.map((lg) => {
                          const selected = nextSeasonLeagueChoice === lg.leagueCode;
                          return (
                            <button
                              key={lg.leagueCode}
                              type="button"
                              disabled={!lg.unlocked}
                              onClick={() => setNextSeasonLeagueChoice(lg.leagueCode)}
                              className={`text-left border p-3 ${
                                !lg.unlocked
                                  ? 'border-[#162944] bg-[#071224]/50 opacity-55 cursor-not-allowed'
                                  : selected
                                    ? 'border-[#D4AF37] bg-[#10294E] cursor-pointer'
                                    : 'border-[#1E3A5F] bg-[#071224] hover:border-slate-400 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs font-display-sans font-bold">
                                <span className="text-white">{lg.leagueCode}</span>
                                {lg.unlocked ? (
                                  <span className="text-[#16A34A]">Unlocked</span>
                                ) : (
                                  <span className="text-slate-400">Locked</span>
                                )}
                              </div>
                              <p className="mt-1 font-display-sans font-semibold text-xs text-slate-200">
                                {lg.leagueName}
                              </p>
                              <p className="mt-1 text-[10px] text-slate-400">{lg.description}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right 4 cols: Compact Objectives, Finances & AI Rivals */}
                <div className="lg:col-span-4 space-y-3 sm:space-y-4">
                  <div className="rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-4">
                    <div className="flex items-center justify-between mb-2.5">
                      <p className="text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                        Board Objectives
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('objectives')}
                        className="text-[11px] text-slate-300 hover:text-white cursor-pointer"
                      >
                        View All
                      </button>
                    </div>
                    <div className="space-y-2">
                      {activeCareer.objectives.slice(0, 4).map((obj) => (
                        <div
                          key={obj.id}
                          className="bg-[#071224] border border-[#193050] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display-sans font-semibold text-white truncate">
                              {obj.title}
                            </span>
                            {obj.completed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                            ) : (
                              <span className="font-mono-data text-[10px] text-[#D4AF37] tabular-nums shrink-0">
                                {obj.currentValue}/{obj.targetValue}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#0B1B33] border border-[#1E3A5F] p-4">
                    <p className="text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] mb-2.5">
                      Rival Franchises ({activeCareer.aiFranchises.length})
                    </p>
                    <div className="space-y-1.5">
                      {activeCareer.aiFranchises.map((ai) => (
                        <div
                          key={ai.franchiseKey}
                          className="bg-[#071224] border border-[#193050] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-white truncate">
                              {ai.franchiseName}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {ai.aiPersonaName} · {ai.squadPlayerIds.length} players
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className="text-[11px] font-mono-data text-[#D4AF37] block">
                              {ai.championships} Title(s)
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {ai.allTimeWins}W-{ai.allTimeLosses}L
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'players' ? (
            /* ================= TAB 2: LIFECYCLE & PLAYERS ================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
              <div className="lg:col-span-5 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex border border-[#1E3A5F] bg-[#071224]">
                    {(
                      [
                        { id: 'active', label: 'Active Squad' },
                        { id: 'all', label: 'All Tracked' },
                        { id: 'retired', label: `Retired (${activeCareer.retiredPlayers.length})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPlayerFilter(f.id)}
                        className={`px-2.5 py-1.5 text-[11px] font-display-sans font-semibold cursor-pointer ${
                          playerFilter === f.id
                            ? 'bg-[#D4AF37] text-[#071224]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={playerSearch}
                    onChange={(e) => setPlayerSearch(e.target.value)}
                    placeholder="Filter player..."
                    className="bg-[#071224] border border-[#1E3A5F] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="space-y-1.5 max-h-[480px] overflow-y-auto pr-1">
                  {trackedPlayersList.length === 0 ? (
                    <p className="text-xs text-slate-400 py-8 text-center">
                      No players match this filter yet. Complete your inaugural auction to populate squad records.
                    </p>
                  ) : (
                    trackedPlayersList.map((ps) => {
                      const selected = inspectedPlayer?.playerId === ps.playerId;
                      return (
                        <button
                          key={ps.playerId}
                          type="button"
                          onClick={() => setInspectedPlayerId(ps.playerId)}
                          className={`w-full text-left border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                            selected
                              ? 'bg-[#10294E] border-[#D4AF37]'
                              : 'bg-[#071224] border-[#193050] hover:border-slate-500'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-xs text-white truncate">
                              {ps.playerName} {ps.isRetired ? '· RETIRED' : ''}
                            </p>
                            <p className="text-[11px] text-slate-300 truncate">
                              {ps.primaryRole} · Age {ps.effectiveAge} · {ps.careerMatches} Mat
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <span className="font-mono-data font-bold text-xs text-[#D4AF37]">
                              OVR {ps.currentOverallRating}
                            </span>
                            <span className="block text-[10px] text-slate-400">
                              POT {ps.potential}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-5">
                {!inspectedPlayer ? (
                  <p className="text-xs text-slate-400">Select a player to inspect multi-season progression and career stats.</p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1E3A5F]">
                      <div>
                        <p className="text-[11px] font-display-sans uppercase text-[#D4AF37]">
                          {inspectedPlayer.nationality} · {inspectedPlayer.primaryRole}
                        </p>
                        <h3 className="font-editorial text-2xl font-bold text-white">
                          {inspectedPlayer.playerName}
                        </h3>
                        <p className="text-xs text-slate-300">
                          Franchises: {inspectedPlayer.franchisesRepresented.join(', ') || 'Free Pool'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <div className="bg-[#071224] border border-[#1E3A5F] px-3 py-2 text-center">
                          <span className="text-[10px] text-slate-400 block">AGE</span>
                          <span className="font-mono-data font-bold text-sm text-white">
                            {inspectedPlayer.effectiveAge}
                          </span>
                        </div>
                        <div className="bg-[#071224] border border-[#D4AF37]/60 px-3 py-2 text-center">
                          <span className="text-[10px] text-[#D4AF37] block">OVR</span>
                          <span className="font-mono-data font-bold text-sm text-[#D4AF37]">
                            {inspectedPlayer.currentOverallRating}
                          </span>
                        </div>
                        <div className="bg-[#071224] border border-[#1E3A5F] px-3 py-2 text-center">
                          <span className="text-[10px] text-slate-400 block">RUNS / WKTS</span>
                          <span className="font-mono-data font-bold text-sm text-white">
                            {inspectedPlayer.careerRuns} / {inspectedPlayer.careerWickets}
                          </span>
                        </div>
                      </div>
                    </div>

                    {inspectedPlayer.isRetired && inspectedPlayer.tributeSummary && (
                      <div className="bg-[#D4AF37]/10 border border-[#D4AF37]/50 p-3.5 text-xs">
                        <p className="font-display-sans font-bold uppercase text-[#D4AF37]">
                          Retired Legend · Season {inspectedPlayer.retiredSeason}
                        </p>
                        <p className="mt-1 text-slate-200">{inspectedPlayer.tributeSummary}</p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                        <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] mb-2">
                          Development &amp; Aging History
                        </p>
                        {inspectedPlayer.developmentLogs.length === 0 ? (
                          <p className="text-xs text-slate-400">No off-season cycles logged yet.</p>
                        ) : (
                          <div className="space-y-2 max-h-[220px] overflow-y-auto">
                            {inspectedPlayer.developmentLogs.map((log) => (
                              <div key={log.id} className="border-b border-[#142642] pb-2 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-white">
                                    S{log.seasonNumber} · {log.phaseLabel}
                                  </span>
                                  <span className="font-mono-data text-[#D4AF37] tabular-nums">
                                    OVR {log.overallBefore} → {log.overallAfter}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-300 mt-0.5">{log.explanation}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-[#071224] border border-[#1E3A5F] p-3">
                        <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] mb-2">
                          Season-by-Season Ledger
                        </p>
                        {inspectedPlayer.seasonHistory.length === 0 ? (
                          <p className="text-xs text-slate-400">No tournament matches played yet.</p>
                        ) : (
                          <div className="space-y-2 max-h-[220px] overflow-y-auto">
                            {inspectedPlayer.seasonHistory.map((sh) => (
                              <div key={`${sh.seasonNumber}-${sh.franchiseName}`} className="border-b border-[#142642] pb-2 text-xs">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-white">
                                    S{sh.seasonNumber} · {sh.franchiseName}
                                  </span>
                                  <span className="font-mono-data text-slate-300 tabular-nums">
                                    {sh.matches}M · {sh.runs}R · {sh.wickets}W
                                  </span>
                                </div>
                                {sh.awards.length > 0 && (
                                  <p className="text-[10px] text-[#D4AF37] mt-0.5">
                                    {sh.awards.join(' · ')}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'legacy' ? (
            /* ================= TAB 3: LEGACY & TROPHY CABINET ================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
              <div className="lg:col-span-6 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold">
                      Trophy Cabinet
                    </p>
                    <h3 className="font-editorial text-xl font-bold text-white">
                      Championship Silverware ({activeCareer.legacy.trophies.length})
                    </h3>
                  </div>
                  <div className="text-right text-xs tabular-nums">
                    <span className="text-slate-400 block">All-Time Record</span>
                    <span className="font-mono-data font-bold text-white">
                      {activeCareer.legacy.allTimeWins}W - {activeCareer.legacy.allTimeLosses}L
                    </span>
                  </div>
                </div>

                {activeCareer.legacy.trophies.length === 0 ? (
                  <div className="bg-[#071224] border border-[#1E3A5F] p-5 text-xs text-slate-300">
                    No championship trophies won yet. Win a Championship Final to engrave permanent silverware linked to the tournament archive.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[280px] overflow-y-auto">
                    {activeCareer.legacy.trophies.map((t) => (
                      <div
                        key={t.id}
                        className="bg-[#071224] border border-[#D4AF37]/60 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-display-sans font-bold text-xs text-[#D4AF37]">
                            Season {t.seasonNumber} · {t.leagueName} ({t.cricketFormat})
                          </p>
                          <p className="font-editorial text-base font-bold text-white mt-0.5">
                            {t.tournamentName}
                          </p>
                          <p className="text-[11px] text-slate-300">
                            Captain: {t.captainName} · Defeated {t.finalOpponent}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(`/tournaments/${t.tournamentId}`)}
                          className="border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37]/15 px-3 py-1.5 text-[11px] font-display-sans font-bold shrink-0 cursor-pointer"
                        >
                          Archive
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2">
                    Historical Standings
                  </p>
                  {activeCareer.legacy.historicalPositions.length === 0 ? (
                    <p className="text-xs text-slate-400">No completed seasons archived yet.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                      {activeCareer.legacy.historicalPositions.map((hp) => (
                        <div
                          key={`${hp.seasonNumber}-${hp.leagueCode}`}
                          className="bg-[#071224] border border-[#193050] px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <span className="font-display-sans font-semibold text-white">
                            S{hp.seasonNumber} · {hp.leagueName}
                          </span>
                          <span className="font-mono-data text-[#D4AF37] tabular-nums">
                            #{hp.position}/{hp.totalTeams} · {hp.result}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-5 space-y-4">
                <div>
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold">
                    Franchise Record Book
                  </p>
                  <h3 className="font-editorial text-xl font-bold text-white">
                    Club Milestones &amp; Identity History
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    {
                      label: 'Highest Individual Score',
                      val: activeCareer.legacy.records.highestIndividualScore
                        ? `${activeCareer.legacy.records.highestIndividualScore.playerName} (${activeCareer.legacy.records.highestIndividualScore.score})`
                        : '—',
                    },
                    {
                      label: 'Best Bowling Figures',
                      val: activeCareer.legacy.records.bestBowlingFigures
                        ? `${activeCareer.legacy.records.bestBowlingFigures.playerName} (${activeCareer.legacy.records.bestBowlingFigures.wickets}/${activeCareer.legacy.records.bestBowlingFigures.runs})`
                        : '—',
                    },
                    {
                      label: 'Most Runs in a Season',
                      val: activeCareer.legacy.records.mostRunsInSeason
                        ? `${activeCareer.legacy.records.mostRunsInSeason.playerName} (${activeCareer.legacy.records.mostRunsInSeason.runs})`
                        : '—',
                    },
                    {
                      label: 'Most Wickets in a Season',
                      val: activeCareer.legacy.records.mostWicketsInSeason
                        ? `${activeCareer.legacy.records.mostWicketsInSeason.playerName} (${activeCareer.legacy.records.mostWicketsInSeason.wickets})`
                        : '—',
                    },
                    {
                      label: 'Highest Team Total',
                      val: activeCareer.legacy.records.highestTeamTotal
                        ? `${activeCareer.legacy.records.highestTeamTotal.scoreDisplay} vs ${activeCareer.legacy.records.highestTeamTotal.opponent}`
                        : '—',
                    },
                    {
                      label: 'Most Consecutive Wins',
                      val: `${activeCareer.legacy.records.mostConsecutiveWins}`,
                    },
                    {
                      label: 'Most Expensive Signing',
                      val: activeCareer.legacy.records.mostExpensiveAcquisition
                        ? `${activeCareer.legacy.records.mostExpensiveAcquisition.playerName} (${formatAuctionMoney(activeCareer.legacy.records.mostExpensiveAcquisition.price, activeCareer.legacy.records.mostExpensiveAcquisition.currency)})`
                        : '—',
                    },
                    {
                      label: 'Best Bargain Signing',
                      val: activeCareer.legacy.records.bestBargainAcquisition
                        ? `${activeCareer.legacy.records.bestBargainAcquisition.playerName} (OVR ${activeCareer.legacy.records.bestBargainAcquisition.ovr})`
                        : '—',
                    },
                  ].map((rec) => (
                    <div key={rec.label} className="bg-[#071224] border border-[#193050] p-3">
                      <span className="text-[10px] uppercase text-slate-400 block">{rec.label}</span>
                      <span className="font-display-sans font-bold text-white mt-0.5 block truncate">
                        {rec.val}
                      </span>
                    </div>
                  ))}
                </div>

                <div>
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2">
                    Identity &amp; Charter Timeline
                  </p>
                  <div className="space-y-1.5 max-h-[120px] overflow-y-auto">
                    {activeCareer.legacy.identityHistory.map((id, i) => (
                      <div
                        key={`${id.seasonNumber}-${i}`}
                        className="bg-[#071224] border border-[#193050] px-3 py-1.5 flex items-center justify-between text-xs"
                      >
                        <span className="text-white font-semibold">
                          S{id.seasonNumber} · {id.name} ({id.city})
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {id.changedAt.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ================= TAB 4: OBJECTIVES, REWARDS & LEAGUES ================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
              <div className="lg:col-span-6 rounded-lg bg-[#0B1B33] border border-[#1E3A5F] p-3.5 sm:p-5 space-y-3">
                <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold">
                  Active &amp; Long-Term Objectives
                </p>
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {activeCareer.objectives.map((obj) => {
                    const pct = Math.min(
                      100,
                      Math.round((obj.currentValue / Math.max(1, obj.targetValue)) * 100),
                    );
                    return (
                      <div key={obj.id} className="bg-[#071224] border border-[#1E3A5F] p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                            {obj.horizon.replace('_', ' ')} · S{obj.seasonNumber}
                          </span>
                          <span className="font-mono-data text-[11px] text-slate-300 tabular-nums">
                            +{obj.rewardXp} XP · +{obj.rewardReputation} Rep
                          </span>
                        </div>
                        <p className="mt-1 font-display-sans font-bold text-white">{obj.title}</p>
                        <p className="text-[11px] text-slate-300">{obj.description}</p>
                        <div className="mt-2 h-1.5 bg-[#0B1B33] overflow-hidden">
                          <div
                            className={`h-full ${obj.completed ? 'bg-[#16A34A]' : 'bg-[#D4AF37]'}`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="bg-[#0B1B33] border border-[#1E3A5F] p-5">
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2.5">
                    Unlocked Career Rewards ({activeCareer.rewards.length})
                  </p>
                  {activeCareer.rewards.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Complete seasonal objectives and win championships to earn franchise honors.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[180px] overflow-y-auto">
                      {activeCareer.rewards.map((rw) => (
                        <div key={rw.id} className="bg-[#071224] border border-[#D4AF37]/40 p-2.5 text-xs">
                          <span className="text-[10px] uppercase text-[#D4AF37] font-bold">
                            {rw.category}
                          </span>
                          <p className="font-display-sans font-bold text-white mt-0.5">{rw.title}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#0B1B33] border border-[#1E3A5F] p-5">
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold mb-2.5">
                    Circuit Unlock Progression
                  </p>
                  <div className="space-y-2 max-h-[220px] overflow-y-auto">
                    {activeCareer.leagueUnlockStatus.map((lg) => (
                      <div
                        key={lg.leagueCode}
                        className="bg-[#071224] border border-[#193050] px-3 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-display-sans font-bold text-white">
                            {lg.leagueCode} · {lg.leagueName}
                          </p>
                          <p className="text-[11px] text-slate-400">{lg.description}</p>
                        </div>
                        {lg.unlocked ? (
                          <span className="text-[#16A34A] font-display-sans font-bold shrink-0">
                            Unlocked
                          </span>
                        ) : (
                          <span className="text-slate-400 font-display-sans shrink-0">Locked</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Save Slot Management Modal */}
        {showSlotModal && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-2.5 sm:p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-2xl bg-[#0B1B33] border border-[#2A4A77] rounded-xl overflow-hidden flex flex-col max-h-[90dvh] shadow-2xl">
              <div className="shrink-0 flex items-center justify-between border-b border-[#1E3A5F] px-4 sm:px-6 py-3 sm:py-4 bg-[#081529]">
                <div>
                  <p className="text-[10px] sm:text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold">
                    Career Save Slots
                  </p>
                  <h2 className="font-editorial text-lg sm:text-xl font-bold text-white">
                    Load, Rename, Archive or Manage Careers
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSlotModal(false)}
                  aria-label="Close save slots modal"
                  className="rounded-md p-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3.5 sm:p-6 space-y-3.5">
              {activeCareer && (
                <div className="rounded-lg bg-[#071224] border border-[#1E3A5F] p-3 sm:p-3.5 space-y-2.5">
                  <p className="text-[11px] font-display-sans uppercase text-[#D4AF37] font-bold">
                    Edit Active Save &amp; Franchise Identity
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      placeholder="Career slot name"
                      className="bg-[#0B1B33] border border-[#274670] px-2.5 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={editClubName}
                      onChange={(e) => setEditClubName(e.target.value)}
                      placeholder="Franchise name"
                      className="bg-[#0B1B33] border border-[#274670] px-2.5 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={editClubCity}
                      onChange={(e) => setEditClubCity(e.target.value)}
                      placeholder="Home city"
                      className="bg-[#0B1B33] border border-[#274670] px-2.5 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      handleRenameOrArchive(activeCareer.id, {
                        careerName: renameText,
                        updateIdentity: true,
                      })
                    }
                    className="bg-[#1E40AF] hover:bg-[#1D4ED8] text-white px-3.5 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                  >
                    Save Identity Changes
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {slots.map((slot) => {
                  const isCurrent = activeCareer?.id === slot.id;
                  return (
                    <div
                      key={slot.id}
                      className={`border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isCurrent
                          ? 'bg-[#10294E] border-[#D4AF37]'
                          : 'bg-[#071224] border-[#1E3A5F]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-display-sans font-bold text-sm text-white truncate">
                            {slot.careerName}
                          </p>
                          {slot.status === 'archived' && (
                            <span className="text-[10px] uppercase text-amber-300 font-bold">
                              Archived
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300">
                          {slot.franchiseName} · {slot.leagueName} · Season {slot.currentSeasonNumber} ·{' '}
                          {slot.totalChampionships} Title(s)
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleSelectSlot(slot.id)}
                            className="bg-[#D4AF37] text-[#071224] px-3 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                          >
                            Load
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleRenameOrArchive(slot.id, {
                              status: slot.status === 'archived' ? 'active' : 'archived',
                            })
                          }
                          className="border border-[#2A4A77] text-slate-200 hover:text-white px-2.5 py-1.5 text-xs font-display-sans cursor-pointer inline-flex items-center gap-1"
                        >
                          {slot.status === 'archived' ? (
                            <>
                              <RotateCcw className="w-3 h-3" /> Restore
                            </>
                          ) : (
                            <>
                              <Archive className="w-3 h-3" /> Archive
                            </>
                          )}
                        </button>
                        {confirmDeleteId === slot.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(slot.id)}
                            className="bg-[#DC2626] text-white px-2.5 py-1.5 text-xs font-display-sans font-bold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(slot.id)}
                            className="border border-rose-500/40 text-rose-300 hover:bg-rose-500/20 px-2.5 py-1.5 text-xs font-display-sans cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </GameLayout>
  );
}
