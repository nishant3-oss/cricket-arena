import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Gavel,
  Globe2,
  Radio,
  Save,
  Shield,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useOnlineStatus } from '../context/OnlineStatusContext.tsx';
import { useRouter } from '../lib/router.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  SectionHeading,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';
import { apiRequest, ApiError } from '../lib/api.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import type { OfficialLeagueSeason, OnlineLeagueStatus } from '../types/domain.ts';

export function DashboardPage() {
  const { player } = useAuth();
  const { navigate } = useRouter();

  if (!player) return null;

  const xpGoal = player.careerLevel * 500;
  const xpPct = Math.min(100, Math.round((player.careerXp / xpGoal) * 100));
  const starterLeague = GLOBAL_LEAGUES_PREVIEW.find((l) => l.status === 'Starter')!;
  const lockedLeagues = GLOBAL_LEAGUES_PREVIEW.filter((l) => l.status === 'Locked');

  return (
    <GameLayout title={`Welcome, ${player.displayName}`}>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-3">
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-3 overflow-y-auto hud-scroll">
          <EditorialCard dark className="lg:col-span-8 [@media(max-height:500px)]:col-span-7 p-4 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs font-display-sans">
                <span className="text-[#D4AF37] uppercase tracking-widest font-semibold">
                  Owner Charter · Active
                </span>
                <span className="text-slate-300">Region: {player.preferredRegion}</span>
              </div>
              <h2 className="mt-2 font-editorial text-2xl font-bold text-white">
                {player.franchiseName
                  ? `${player.franchiseName}${player.franchiseCity ? ` (${player.franchiseCity})` : ''}`
                  : 'Starter Franchise Unclaimed'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                {player.franchiseName
                  ? `Chartered in the ${starterLeague.name} (${starterLeague.purseLabel}).`
                  : 'Personalize your club name and home city before entering your inaugural season.'}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-[#1F3352] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/game-modes')}
                className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 min-h-[38px] sm:min-h-[42px] cursor-pointer"
              >
                <Gavel className="w-4 h-4" aria-hidden="true" />
                <span>Enter Auction Arena</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigate(player.franchiseName ? '/players' : '/franchise')}
                className="inline-flex items-center gap-2 rounded-md border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs px-4 min-h-[38px] sm:min-h-[42px] cursor-pointer"
              >
                <Compass className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>{player.franchiseName ? 'Scout Players' : 'Configure Franchise'}</span>
              </button>
            </div>
          </EditorialCard>

          <EditorialCard className="lg:col-span-4 [@media(max-height:500px)]:col-span-5 p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#1E40AF]">
                Owner Standing
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 pb-3 border-b border-[#E2DDD3]">
                <div>
                  <p className="text-xs text-[#475569]">Level</p>
                  <p className="font-display-sans font-bold text-2xl text-[#0B1B33] tabular-nums">
                    {player.careerLevel}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#475569]">Reputation</p>
                  <p className="font-display-sans font-bold text-2xl text-[#D4AF37] tabular-nums">
                    {player.reputationPoints}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#0B1B33]">XP Progress</span>
                  <span className="text-[#475569] tabular-nums">
                    {player.careerXp} / {xpGoal}
                  </span>
                </div>
                <div className="w-full h-2 bg-[#F8F6F0] border border-[#E2DDD3]">
                  <div className="h-full bg-[#1E40AF]" style={{ width: `${Math.max(4, xpPct)}%` }} />
                </div>
              </div>
            </div>
            <div className="mt-3 pt-2 border-t border-[#E2DDD3] flex justify-between text-xs">
              <span className="text-[#475569]">Starter Circuit</span>
              <span className="font-semibold text-[#16A34A]">Unlocked</span>
            </div>
          </EditorialCard>

          <EditorialCard className="lg:col-span-12 p-4 sm:p-5">
            <SectionHeading
              kicker="Global Circuits"
              title="League Unlocks"
              action={
                <button
                  type="button"
                  onClick={() => navigate('/leagues')}
                  className="text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                >
                  View All Leagues
                </button>
              }
            />
            <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
              {lockedLeagues.slice(0, 4).map((lg) => (
                <div key={lg.id} className="border border-[#E2DDD3] bg-[#F8F6F0] p-3">
                  <div className="flex items-center justify-between text-[11px] font-display-sans">
                    <span className="font-semibold text-[#0B1B33]">{lg.country}</span>
                    <span className="text-[#475569] tabular-nums">Lv. {lg.unlockedAtLevel}</span>
                  </div>
                  <p className="mt-1 font-editorial font-bold text-sm text-[#0B1B33] truncate">{lg.name}</p>
                  <p className="mt-1 text-[11px] text-[#475569] tabular-nums truncate">{lg.purseLabel}</p>
                </div>
              ))}
            </div>
          </EditorialCard>
        </div>
      </div>
    </GameLayout>
  );
}

const LEAGUE_STATUS_META: Record<
  OnlineLeagueStatus,
  { label: string; toneClass: string; isJoinable: boolean }
> = {
  registration_open: { label: 'Registration Open', toneClass: 'text-[#16A34A]', isJoinable: true },
  active: { label: 'Active Season', toneClass: 'text-[#D4AF37]', isJoinable: true },
  playoffs: { label: 'Playoffs Live', toneClass: 'text-[#60A5FA]', isJoinable: false },
  scheduled: { label: 'Scheduled Window', toneClass: 'text-[#F59E0B]', isJoinable: false },
  unavailable: { label: 'Currently Unavailable', toneClass: 'text-[#EF4444]', isJoinable: false },
};

export function LeaguesPage() {
  const { player } = useAuth();
  const { isBrowserOnline } = useOnlineStatus();
  const { navigate } = useRouter();
  const [leagues, setLeagues] = useState<OfficialLeagueSeason[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'scheduled'>('all');
  const [page, setPage] = useState(1);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadLeagues = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ leagues: OfficialLeagueSeason[] }>('/api/leagues/online');
      setLeagues(res.leagues);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to fetch official online leagues.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isBrowserOnline) {
      void loadLeagues();
    } else {
      setLoading(false);
    }
  }, [isBrowserOnline, loadLeagues]);

  const handleRegisterLeague = async (lg: OfficialLeagueSeason) => {
    if (!isBrowserOnline) {
      setNotice({
        type: 'error',
        title: 'Online Connection Required',
        message: 'Official online leagues never fall back to offline AI play.',
      });
      return;
    }
    setBusyCode(lg.code);
    setNotice(null);
    try {
      const res = await apiRequest<{
        league: OfficialLeagueSeason;
        joinedAuctionRoomId: string | null;
        joinedAuctionRoomCode: string | null;
      }>(`/api/leagues/online/${lg.code}/register`, { method: 'POST' });

      setLeagues((prev) => prev.map((x) => (x.code === res.league.code ? res.league : x)));
      setNotice({
        type: 'success',
        title: `${res.league.shortName} Registration Confirmed`,
        message: res.joinedAuctionRoomCode
          ? `Entered franchise into live auction room ${res.joinedAuctionRoomCode}.`
          : `Registered in ${res.league.name} (${res.league.registeredOwners.length}/${res.league.maxFranchises} owners).`,
      });
      if (res.joinedAuctionRoomId) {
        navigate(`/auctions/${res.joinedAuctionRoomId}`);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        title: `${lg.shortName} Registration Status`,
        message:
          err instanceof ApiError
            ? err.message
            : 'Unable to register for this online league right now.',
      });
    } finally {
      setBusyCode(null);
    }
  };

  const items = leagues.filter((lg) => {
    if (filter === 'open') {
      return lg.status === 'registration_open' || lg.status === 'active' || lg.status === 'playoffs';
    }
    if (filter === 'scheduled') {
      return lg.status === 'scheduled' || lg.status === 'unavailable';
    }
    return true;
  });

  const pageSize = 3;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <GameLayout title="Official Online Leagues">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-4 gap-2.5 sm:gap-3">
        <EditorialCard dark className="shrink-0 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-bold">
              Online Competitive Circuit · 11 Official Franchises
            </p>
            <h1 className="font-editorial text-base sm:text-xl font-bold text-white">
              Official Online Leagues &amp; Season Windows
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-[#243B61] bg-[#081529] p-0.5">
              {(
                [
                  { id: 'all', label: `All (${leagues.length})` },
                  { id: 'open', label: 'Open / Active' },
                  { id: 'scheduled', label: 'Scheduled' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setPage(1);
                  }}
                  className={`rounded-sm px-2.5 sm:px-3 min-h-[32px] text-xs font-display-sans font-semibold cursor-pointer ${
                    filter === tab.id ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1 border border-[#243B61] bg-[#122645] px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="p-1 text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Previous leagues"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs text-[#D4AF37] px-1 tabular-nums">
                  {safePage}/{totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  className="p-1 text-white disabled:opacity-40 cursor-pointer"
                  aria-label="Next leagues"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </EditorialCard>

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {!isBrowserOnline ? (
          <EditorialCard dark className="p-6 flex flex-col items-center justify-center text-center gap-3">
            <WifiOff className="w-7 h-7 text-[#EF4444]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-bold text-white">
              Official Online Leagues Require an Active Connection
            </h2>
            <p className="text-xs text-slate-300 max-w-md">
              Competitive global circuits (IPL, WPL, PSL, BBL, SA20, CPL, ILT20, The Hundred, BPL, LPL, MLC) never substitute offline AI tournaments. Use Offline Practice Mode for local drills.
            </p>
            <button
              type="button"
              onClick={() => navigate('/play?offline=1')}
              className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 rounded-md cursor-pointer"
            >
              Open Offline Practice Sandbox
            </button>
          </EditorialCard>
        ) : loading ? (
          <LoadingStateBlock label="Loading official online league windows..." />
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 [@media(max-height:500px)]:grid-cols-3 gap-3 overflow-y-auto hud-scroll">
            {pagedItems.map((lg) => {
              const meta = LEAGUE_STATUS_META[lg.status];
              const isRegistered = Boolean(player && lg.registeredUserIds.includes(player.id));
              const isDarkCard = meta.isJoinable;

              return (
                <EditorialCard
                  key={lg.id}
                  dark={isDarkCard}
                  className="p-4 sm:p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-display-sans">
                      <span
                        className={`font-bold uppercase tracking-wider truncate ${
                          isDarkCard ? 'text-[#D4AF37]' : 'text-[#1E40AF]'
                        }`}
                      >
                        {lg.shortName} · {lg.countryOrRegion}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${meta.toneClass}`}>
                        {meta.isJoinable ? (
                          <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{meta.label}</span>
                      </span>
                    </div>

                    <h2
                      className={`mt-2 font-editorial text-lg sm:text-xl font-bold ${
                        isDarkCard ? 'text-white' : 'text-[#0B1B33]'
                      }`}
                    >
                      {lg.name}
                    </h2>
                    <p className={`mt-1 text-xs ${isDarkCard ? 'text-slate-300' : 'text-[#475569]'}`}>
                      {lg.seasonLabel} · {lg.cricketFormat} · {lg.isRanked ? 'Online Ranked MMR' : 'Online Unranked'}
                    </p>
                    <p className={`mt-2 text-xs leading-relaxed line-clamp-2 ${isDarkCard ? 'text-slate-300' : 'text-[#475569]'}`}>
                      {lg.description}
                    </p>

                    {(lg.status === 'scheduled' || lg.status === 'unavailable') && (
                      <div className="mt-2.5 p-2.5 bg-[#F8F6F0] border border-[#E2DDD3] text-[11px] text-[#0B1B33]">
                        <span className="font-display-sans font-bold uppercase text-[#B45309] block">
                          {lg.status === 'scheduled' ? 'Upcoming Registration Window' : 'Circuit Unavailable'}
                        </span>
                        <span className="text-[#475569]">
                          {lg.unavailableReason || 'Awaiting official multiplayer window. Offline AI fallback disabled.'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className={`pt-3 border-t space-y-2 text-xs ${
                      isDarkCard ? 'border-[#243B61]' : 'border-[#E2DDD3]'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className={isDarkCard ? 'text-slate-300' : 'text-[#475569]'}>Purse Cap</span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          isDarkCard ? 'text-[#D4AF37]' : 'text-[#0B1B33]'
                        }`}
                      >
                        {formatAuctionMoney(lg.purseAmount, lg.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className={isDarkCard ? 'text-slate-300' : 'text-[#475569]'}>Human Owners</span>
                      <span className={`font-mono tabular-nums ${isDarkCard ? 'text-white' : 'text-[#1A2333]'}`}>
                        {lg.registeredOwners.length}/{lg.maxFranchises} (Min {lg.minHumanOwners})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className={isDarkCard ? 'text-slate-300' : 'text-[#475569]'}>Squad Rule</span>
                      <span className={`tabular-nums ${isDarkCard ? 'text-white' : 'text-[#1A2333]'}`}>
                        {lg.minSquadSize}–{lg.maxSquadSize} · Max {lg.maxOverseas} OS
                      </span>
                    </div>

                    <div className="pt-2">
                      {lg.activeTournamentId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/tournaments/${lg.activeTournamentId}`)}
                          className="w-full min-h-[38px] bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                          <span>Open Live League Table</span>
                        </button>
                      ) : isRegistered && lg.activeAuctionRoomId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/auctions/${lg.activeAuctionRoomId}`)}
                          className="w-full min-h-[38px] bg-[#16A34A] hover:bg-[#15803D] text-white font-display-sans font-bold text-xs rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Enter League Auction Hall</span>
                        </button>
                      ) : meta.isJoinable ? (
                        <button
                          type="button"
                          disabled={busyCode === lg.code || isRegistered}
                          onClick={() => void handleRegisterLeague(lg)}
                          className="w-full min-h-[38px] bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-xs rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {busyCode === lg.code
                              ? 'Registering...'
                              : isRegistered
                                ? 'Registered · Waiting for Owners'
                                : 'Register Franchise Online'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full min-h-[38px] bg-[#E2DDD3] text-[#475569] font-display-sans font-semibold text-xs rounded-md cursor-not-allowed"
                        >
                          {lg.status === 'scheduled'
                            ? 'Registration Scheduled'
                            : lg.status === 'playoffs'
                              ? 'Playoffs In Progress'
                              : 'Unavailable Online'}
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
    </GameLayout>
  );
}

export function FranchiseAndSettingsPage({ mode }: { mode: 'franchise' | 'settings' }) {
  const { player, updatePlayerProfile, persistenceMode } = useAuth();
  const [displayName, setDisplayName] = useState(player?.displayName ?? '');
  const [franchiseName, setFranchiseName] = useState(player?.franchiseName ?? '');
  const [franchiseCity, setFranchiseCity] = useState(player?.franchiseCity ?? '');
  const [preferredRegion, setPreferredRegion] = useState(player?.preferredRegion ?? 'Global');
  const [bio, setBio] = useState(player?.bio ?? '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    player?.notificationsEnabled ?? true,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  if (!player) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSaving(true);
    try {
      await updatePlayerProfile({
        displayName,
        franchiseName: franchiseName.trim() ? franchiseName.trim() : null,
        franchiseCity: franchiseCity.trim() ? franchiseCity.trim() : null,
        preferredRegion,
        bio,
        notificationsEnabled,
      });
      setNotice({
        type: 'success',
        message: 'Your franchise charter and owner profile have been saved.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <GameLayout title={mode === 'franchise' ? 'Franchise Charter' : 'Account Settings'}>
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-4 gap-2.5 sm:gap-3">
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
          <EditorialCard className="lg:col-span-8 [@media(max-height:500px)]:col-span-8 min-h-0 flex flex-col overflow-hidden p-3.5 sm:p-6">
            <div className="shrink-0 pb-2.5 border-b border-[#E2DDD3]">
              <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#1E40AF]">
                {mode === 'franchise' ? 'Club Identity' : 'Owner Profile'}
              </p>
              <h1 className="font-editorial text-lg sm:text-xl font-bold text-[#0B1B33]">
                {mode === 'franchise'
                  ? 'Configure Your Starter Franchise'
                  : 'Manage Owner Credentials & Preferences'}
              </h1>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 min-h-0 flex flex-col overflow-hidden pt-3 gap-3"
            >
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-display" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Owner Display Name
                    </label>
                    <input
                      id="prof-display"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-region" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Preferred Region
                    </label>
                    <select
                      id="prof-region"
                      value={preferredRegion}
                      onChange={(e) => setPreferredRegion(e.target.value)}
                      className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm bg-white"
                    >
                      <option value="Global">Global Circuit</option>
                      <option value="India">India</option>
                      <option value="Australia">Australia</option>
                      <option value="England">England</option>
                      <option value="Pakistan">Pakistan</option>
                      <option value="South Africa">South Africa</option>
                      <option value="West Indies">Caribbean</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="prof-franchise" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Franchise Name
                    </label>
                    <input
                      id="prof-franchise"
                      type="text"
                      maxLength={80}
                      value={franchiseName}
                      onChange={(e) => setFranchiseName(e.target.value)}
                      placeholder="e.g., Southern Cavaliers"
                      className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-city" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                      Home City
                    </label>
                    <input
                      id="prof-city"
                      type="text"
                      maxLength={60}
                      value={franchiseCity}
                      onChange={(e) => setFranchiseCity(e.target.value)}
                      placeholder="e.g., Sydney"
                      className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="prof-bio" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Ownership Philosophy / Bio
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={2}
                    maxLength={400}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Describe your scouting focus and auction philosophy..."
                    className="w-full border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs sm:text-sm text-[#1A2333] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notificationsEnabled}
                    onChange={(e) => setNotificationsEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#1E40AF]"
                  />
                  <span>Receive clubhouse dispatches for league auctions and schedules</span>
                </label>
              </div>

              <div className="shrink-0 pt-2 border-t border-[#E2DDD3]">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-display-sans font-semibold text-xs sm:text-sm px-5 min-h-[38px] sm:min-h-[42px] transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>{saving ? 'Saving Changes...' : 'Save Charter & Profile'}</span>
                </button>
              </div>
            </form>
          </EditorialCard>

          <EditorialCard dark className="lg:col-span-4 [@media(max-height:500px)]:col-span-4 p-4 sm:p-5 flex flex-col justify-between overflow-hidden">
            <div>
              <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Account Summary
              </p>
              <dl className="mt-3 space-y-2.5 text-xs sm:text-sm">
                <div className="flex justify-between gap-2 border-b border-[#1F3352] pb-2">
                  <dt className="text-slate-400">Email</dt>
                  <dd className="font-medium text-white truncate">{player.email}</dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-[#1F3352] pb-2">
                  <dt className="text-slate-400">Status</dt>
                  <dd className="font-display-sans font-semibold text-[#16A34A] uppercase text-xs">
                    {player.accountStatus}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-[#1F3352] pb-2">
                  <dt className="text-slate-400">Career Level</dt>
                  <dd className="font-display-sans font-semibold text-[#D4AF37] tabular-nums">
                    Level {player.careerLevel}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-400">Storage</dt>
                  <dd className="text-xs text-slate-300">
                    {persistenceMode === 'supabase' ? 'PostgreSQL' : 'Local Arena Store'}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="pt-3 border-t border-[#1F3352] text-[11px] text-slate-400 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>Reputation: {player.reputationPoints} pts</span>
            </div>
          </EditorialCard>
        </div>
      </div>
    </GameLayout>
  );
}

export function GameModulePlaceholderPage({
  title,
  phaseLabel,
  summary,
  capabilities,
  icon: Icon,
}: {
  title: string;
  phaseLabel: string;
  summary: string;
  capabilities: string[];
  icon: React.ComponentType<{ className?: string }>;
}) {
  const { navigate } = useRouter();

  return (
    <GameLayout title={title}>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden">
        <EditorialCard className="p-6 max-w-2xl w-full">
          <div className="flex items-start justify-between gap-4 border-b border-[#E2DDD3] pb-4">
            <div>
              <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#1E40AF]">
                {phaseLabel}
              </p>
              <h1 className="mt-1 font-editorial text-2xl font-bold text-[#0B1B33]">{title}</h1>
            </div>
            <Icon className="w-6 h-6 text-[#D4AF37] shrink-0" aria-hidden="true" />
          </div>
          <p className="mt-4 text-sm text-[#475569]">{summary}</p>
          <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#1A2333]">
            {capabilities.map((cap) => (
              <li key={cap}>· {cap}</li>
            ))}
          </ul>
          <div className="mt-5 flex gap-3">
            <button
              type="button"
              onClick={() => navigate('/home')}
              className="bg-[#0B1B33] text-white font-display-sans font-semibold text-xs px-4 py-2.5 cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </EditorialCard>
      </div>
    </GameLayout>
  );
}

export function AuctionsPlaceholder() {
  return (
    <GameModulePlaceholderPage
      title="Auction Room"
      phaseLabel="Live Arena"
      summary="Enter the live franchise bidding engine."
      icon={Gavel}
      capabilities={['Lot presentation', 'Dynamic increments', 'AI rivals', 'Anti-sniping timers']}
    />
  );
}

export function SquadPlaceholder() {
  return (
    <GameModulePlaceholderPage
      title="Squad & Playing XI"
      phaseLabel="Franchise HQ"
      summary="Squad depth management and Playing XI tactical selection."
      icon={Users}
      capabilities={['Squad roster inspection', 'Overseas quota', 'Playing XI', 'Captaincy']}
    />
  );
}

export function TournamentsPlaceholder() {
  return (
    <GameModulePlaceholderPage
      title="Tournaments & Fixtures"
      phaseLabel="Tournament Engine"
      summary="Seasonal fixtures, Net Run Rate standings, and playoff brackets."
      icon={Trophy}
      capabilities={['Round-robin & playoffs', 'Ball-by-ball simulation', 'Pitch modeling', 'MVP standings']}
    />
  );
}

export function CareerPlaceholder() {
  return (
    <GameModulePlaceholderPage
      title="Owner Career Progression"
      phaseLabel="Career Mode"
      summary="Multi-season trophies, board objectives, and league unlocks."
      icon={Award}
      capabilities={['Reputation & XP', 'Board expectations', 'Multi-league promotion', 'Dynasty ledger']}
    />
  );
}

export function RecordsPlaceholder() {
  return (
    <GameModulePlaceholderPage
      title="Hall of Records"
      phaseLabel="Records & Analytics"
      summary="All-time auction records, championship winners, and statistical milestones."
      icon={Globe2}
      capabilities={['Highest signings', 'Season leaderboards', 'Championship roll', 'Analytics charts']}
    />
  );
}
