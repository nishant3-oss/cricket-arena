import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Gavel,
  Info,
  Save,
  Search,
  Shield,
  Sliders,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { FranchiseHqHeader } from '../components/franchise/FranchiseHqShell.tsx';
import { FRANCHISE_EMBLEMS } from '../components/game/OnboardingWizard.tsx';
import { PlayerAvatar } from '../components/players/PlayerAvatar.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import type {
  FranchiseHqOverviewData,
  FranchisePlayerAssignment,
  PlayerRole,
} from '../types/domain.ts';

const PLAYER_ROLES: PlayerRole[] = [
  'Batter',
  'Wicketkeeper Batter',
  'Batting All-rounder',
  'Bowling All-rounder',
  'Fast Bowler',
  'Spin Bowler',
];

const SQUAD_PAGE_SIZE = 6;

export function FranchiseHQPage({
  initialTab = 'overview',
}: {
  initialTab?: 'overview' | 'squad' | 'finances';
}) {
  const { player, updatePlayerProfile } = useAuth();
  const { navigate } = useRouter();
  const [tab, setTab] = useState<'overview' | 'squad' | 'finances'>(initialTab);
  const [overviewSubTab, setOverviewSubTab] = useState<'diagnostics' | 'charter' | 'signings'>('diagnostics');
  const [overview, setOverview] = useState<FranchiseHqOverviewData | null>(null);
  const [filteredSquad, setFilteredSquad] = useState<FranchisePlayerAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Squad query filters + pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [overseasFilter, setOverseasFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'rating' | 'price' | 'age' | 'form' | 'role'>('rating');
  const [squadPage, setSquadPage] = useState(1);

  // Release Modal
  const [releaseTarget, setReleaseTarget] = useState<FranchisePlayerAssignment | null>(null);
  const [releaseReason, setReleaseReason] = useState('Squad balance optimization');
  const [releasing, setReleasing] = useState(false);

  // Identity editor state
  const [franchiseName, setFranchiseName] = useState(player?.franchiseName ?? '');
  const [franchiseCity, setFranchiseCity] = useState(player?.franchiseCity ?? '');
  const [franchiseEmblem, setFranchiseEmblem] = useState(player?.franchiseEmblem ?? 'crown');
  const [franchiseTagline, setFranchiseTagline] = useState(player?.franchiseTagline ?? '');
  const [preferredRegion, setPreferredRegion] = useState(player?.preferredRegion ?? 'Global');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiRequest<FranchiseHqOverviewData>('/api/franchise/overview');
      setOverview(data);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Franchise Headquarters.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFilteredSquad = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (roleFilter !== 'all') params.set('role', roleFilter);
      if (overseasFilter !== 'all') params.set('overseas', overseasFilter);
      if (tierFilter !== 'all') params.set('tier', tierFilter);
      params.set('sortBy', sortBy);
      const res = await apiRequest<{ assignments: FranchisePlayerAssignment[] }>(
        `/api/franchise/squad?${params.toString()}`,
      );
      setFilteredSquad(res.assignments);
      setSquadPage(1);
    } catch {
      // ignore
    }
  }, [searchQuery, roleFilter, overseasFilter, tierFilter, sortBy]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadFilteredSquad();
  }, [loadFilteredSquad, overview?.activeAssignments.length]);

  const totalSquadPages = Math.max(1, Math.ceil(filteredSquad.length / SQUAD_PAGE_SIZE));
  const pagedSquad = useMemo(
    () => filteredSquad.slice((squadPage - 1) * SQUAD_PAGE_SIZE, squadPage * SQUAD_PAGE_SIZE),
    [filteredSquad, squadPage],
  );

  if (!player) return null;

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIdentity(true);
    setNotice(null);
    try {
      await updatePlayerProfile({
        franchiseName: franchiseName.trim() ? franchiseName.trim() : null,
        franchiseCity: franchiseCity.trim() ? franchiseCity.trim() : null,
        franchiseEmblem,
        franchiseTagline: franchiseTagline.trim(),
        preferredRegion,
      });
      setNotice({ type: 'success', message: 'Franchise headquarters identity updated.' });
      await loadOverview();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update franchise.',
      });
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleConfirmRelease = async () => {
    if (!releaseTarget) return;
    setReleasing(true);
    setNotice(null);
    try {
      const res = await apiRequest<{
        release: { playerName: string; refundAmount: number; currency: string };
        overview: FranchiseHqOverviewData;
      }>('/api/franchise/release', {
        method: 'POST',
        body: {
          assignmentId: releaseTarget.id,
          reason: releaseReason.trim() || 'Squad optimization release',
        },
      });
      setOverview(res.overview);
      setReleaseTarget(null);
      setNotice({
        type: 'success',
        title: 'Player Released',
        message: `${res.release.playerName} released. Refunded ${formatAuctionMoney(res.release.refundAmount, res.release.currency)} to your franchise purse.`,
      });
      await loadFilteredSquad();
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Release Rejected',
        message: err instanceof ApiError ? err.message : 'Unable to release player.',
      });
    } finally {
      setReleasing(false);
    }
  };

  const currency = overview?.financialSummary.currency ?? 'USD';

  return (
    <GameLayout
      title={player.franchiseName || 'My Franchise HQ'}
      subtitle="Executive franchise overview, squad balance analysis, Playing XI preparation, and purse management."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        <FranchiseHqHeader
          leagueLabel={overview?.leagueRules.leagueName}
          rightMeta={
            overview && (
              <div className="bg-[#081529]/90 border border-[#243B61] rounded-md px-2.5 sm:px-3 py-1.5 grid grid-cols-3 gap-3 sm:gap-4 text-center">
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Club OVR</p>
                  <p className="font-mono text-xs sm:text-sm font-bold text-[#D4AF37] tabular-nums">
                    {overview.balanceReport.overallStrength || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Chemistry</p>
                  <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                    {overview.chemistryReport.overallScore}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Squad</p>
                  <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                    {overview.balanceReport.squadCount}/{overview.balanceReport.maxSquadSize}
                  </p>
                </div>
              </div>
            )
          }
        />

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {loading || !overview ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Loading Franchise Headquarters..." />
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* TAB 1: FRANCHISE OVERVIEW */}
            {tab === 'overview' && (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                {/* Compact KPI Strip */}
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
                  <EditorialCard className="rounded-lg p-2.5 sm:p-3">
                    <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569]">
                      Remaining Purse
                    </p>
                    <p className="font-mono text-base sm:text-xl font-bold text-[#1E40AF] tabular-nums">
                      {formatAuctionMoney(overview.financialSummary.remainingPurse, currency)}
                    </p>
                    <p className="text-[10px] text-[#475569] tabular-nums truncate">
                      {overview.financialSummary.purseUtilizationPct}% utilized of{' '}
                      {formatAuctionMoney(overview.financialSummary.startingPurse, currency)}
                    </p>
                  </EditorialCard>

                  <EditorialCard className="rounded-lg p-2.5 sm:p-3">
                    <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569]">
                      Squad Completion
                    </p>
                    <p className="font-mono text-base sm:text-xl font-bold text-[#0B1B33] tabular-nums">
                      {overview.balanceReport.completionPct}%
                    </p>
                    <p className="text-[10px] text-[#475569] tabular-nums truncate">
                      {overview.balanceReport.squadCount} active · Min {overview.balanceReport.minSquadSize} · OS{' '}
                      {overview.balanceReport.overseasCount}/{overview.balanceReport.maxOverseas}
                    </p>
                  </EditorialCard>

                  <EditorialCard className="rounded-lg p-2.5 sm:p-3">
                    <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569]">
                      Strength (BAT / BOWL / FLD)
                    </p>
                    <p className="font-mono text-base sm:text-xl font-bold text-[#0B1B33] tabular-nums">
                      {overview.balanceReport.battingStrength} / {overview.balanceReport.bowlingStrength} /{' '}
                      {overview.balanceReport.fieldingStrength}
                    </p>
                    <p className="text-[10px] text-[#475569] truncate">
                      Chemistry: {overview.chemistryReport.label} ({overview.chemistryReport.overallScore}/100)
                    </p>
                  </EditorialCard>

                  <EditorialCard className="rounded-lg p-2.5 sm:p-3 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569]">
                        Playing XI Readiness
                      </p>
                      <p
                        className={`font-display-sans text-xs sm:text-sm font-bold truncate ${
                          overview.activeLineup && overview.activeLineup.validationErrors.length === 0
                            ? 'text-[#16A34A]'
                            : 'text-[#B45309]'
                        }`}
                      >
                        {overview.activeLineup && overview.activeLineup.validationErrors.length === 0
                          ? `Ready (${overview.activeLineup.name})`
                          : 'Lineup Incomplete'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/franchise/playing-xi')}
                      className="inline-flex items-center gap-1 text-[11px] font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      <span>Open Playing XI</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </EditorialCard>
                </div>

                {/* Sub-tabs for sub-768px / compact focus */}
                <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
                  {(
                    [
                      { id: 'diagnostics', label: 'Roster Diagnostics & Objectives' },
                      { id: 'charter', label: 'Club Charter & Crest' },
                      { id: 'signings', label: `Recent Signings (${overview.activeAssignments.length})` },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOverviewSubTab(st.id)}
                      className={`px-3 py-1.5 min-h-[36px] rounded-md text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        overviewSubTab === st.id
                          ? 'bg-[#0B1B33] text-white'
                          : 'bg-white border border-[#E2DDD3] text-[#475569] hover:text-[#0B1B33]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {/* Main Overview Content Pane (bounded internal scroll) */}
                <div className="flex-1 min-h-0 overflow-hidden">
                  {overviewSubTab === 'diagnostics' && (
                    <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 min-h-0 overflow-y-auto lg:overflow-hidden hud-scroll">
                      <EditorialCard className="lg:col-span-7 rounded-lg p-3 sm:p-4 flex flex-col lg:min-h-0 lg:overflow-hidden">
                        <div className="shrink-0 flex items-center justify-between border-b border-[#E2DDD3] pb-2">
                          <div>
                            <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                              Roster Diagnostics
                            </p>
                            <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                              Squad Balance &amp; Rule Alerts
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate('/franchise/squad')}
                            className="text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Manage Squad →
                          </button>
                        </div>

                        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll mt-2.5 space-y-2 pr-1">
                          {overview.balanceReport.alerts.map((al) => {
                            const tone =
                              al.severity === 'critical'
                                ? 'border-[#EF4444] bg-[#EF4444]/5 text-[#991B1B]'
                                : al.severity === 'warning'
                                  ? 'border-[#F59E0B] bg-[#F59E0B]/10 text-[#92400E]'
                                  : al.severity === 'good'
                                    ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#166534]'
                                    : 'border-[#CBD5E1] bg-[#F8F6F0] text-[#1A2333]';
                            return (
                              <div key={al.code} className={`p-2 sm:p-2.5 rounded-md border text-xs flex items-start gap-2 ${tone}`}>
                                {al.severity === 'good' ? (
                                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                ) : al.severity === 'info' ? (
                                  <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                )}
                                <span>{al.message}</span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="shrink-0 mt-2.5 pt-2.5 border-t border-[#E2DDD3] grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="p-2 rounded-md bg-[#F8F6F0] border border-[#E2DDD3]">
                            <p className="text-[10px] uppercase text-[#475569]">Wicketkeepers</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">
                              {overview.balanceReport.depthCounts.wicketkeepers}
                            </p>
                          </div>
                          <div className="p-2 rounded-md bg-[#F8F6F0] border border-[#E2DDD3]">
                            <p className="text-[10px] uppercase text-[#475569]">All-Rounders</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">
                              {overview.balanceReport.depthCounts.allRounders}
                            </p>
                          </div>
                          <div className="p-2 rounded-md bg-[#F8F6F0] border border-[#E2DDD3]">
                            <p className="text-[10px] uppercase text-[#475569]">Pace / Spin</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">
                              {overview.balanceReport.depthCounts.paceBowlers} /{' '}
                              {overview.balanceReport.depthCounts.spinBowlers}
                            </p>
                          </div>
                          <div className="p-2 rounded-md bg-[#F8F6F0] border border-[#E2DDD3]">
                            <p className="text-[10px] uppercase text-[#475569]">PP / Death Bowl</p>
                            <p className="font-mono font-bold text-[#0B1B33] text-sm tabular-nums">
                              {overview.balanceReport.depthCounts.powerplayBowlers} /{' '}
                              {overview.balanceReport.depthCounts.deathBowlers}
                            </p>
                          </div>
                        </div>
                      </EditorialCard>

                      <div className="lg:col-span-5 flex flex-col gap-2.5 sm:gap-3 lg:min-h-0 lg:overflow-hidden">
                        <EditorialCard className="lg:flex-1 lg:min-h-0 rounded-lg p-3 sm:p-4 flex flex-col lg:overflow-hidden">
                          <div className="shrink-0 border-b border-[#E2DDD3] pb-2">
                            <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                              Board Targets
                            </p>
                            <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Season Objectives</h3>
                          </div>
                          <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto hud-scroll mt-2 space-y-2 pr-1">
                            {overview.seasonObjectives.map((obj) => (
                              <div
                                key={obj.id}
                                className="flex items-center justify-between gap-2 border-b border-[#E2DDD3] last:border-b-0 pb-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <CheckCircle2
                                    className={`w-4 h-4 shrink-0 ${
                                      obj.completed ? 'text-[#16A34A]' : 'text-[#CBD5E1]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span className="font-display-sans font-medium text-[#0B1B33] truncate">
                                    {obj.label}
                                  </span>
                                </div>
                                <span className="font-mono text-[#475569] shrink-0 tabular-nums">
                                  {obj.progressLabel}
                                </span>
                              </div>
                            ))}
                          </div>
                        </EditorialCard>

                        <EditorialCard dark className="shrink-0 rounded-lg p-3 sm:p-4 space-y-2.5">
                          <p className="font-display-sans text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                            Quick Operations
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => navigate('/franchise/playing-xi')}
                              className="rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 py-2 min-h-[38px] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Playing XI</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('/franchise/strategy')}
                              className="rounded-md border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs px-3 py-2 min-h-[38px] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Sliders className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                              <span>Strategy</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('/auctions/solo')}
                              className="rounded-md border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs px-3 py-2 min-h-[38px] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Gavel className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                              <span>Enter Auction</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('/franchise/training')}
                              className="rounded-md border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs px-3 py-2 min-h-[38px] flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                              <span>Training &amp; Med</span>
                            </button>
                          </div>
                        </EditorialCard>
                      </div>
                    </div>
                  )}

                  {overviewSubTab === 'charter' && (
                    <EditorialCard className="h-full rounded-lg p-3.5 sm:p-5 overflow-y-auto hud-scroll">
                      <div className="border-b border-[#E2DDD3] pb-2 mb-4">
                        <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                          Club Identity
                        </p>
                        <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">Franchise Charter &amp; Crest</h3>
                      </div>
                      <form onSubmit={handleSaveIdentity} className="space-y-4 max-w-3xl">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="hq-fname" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                              Franchise Name
                            </label>
                            <input
                              id="hq-fname"
                              type="text"
                              maxLength={80}
                              value={franchiseName}
                              onChange={(e) => setFranchiseName(e.target.value)}
                              className="w-full border border-[#E2DDD3] rounded-md focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                            />
                          </div>
                          <div>
                            <label htmlFor="hq-fcity" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                              Home City
                            </label>
                            <input
                              id="hq-fcity"
                              type="text"
                              maxLength={60}
                              value={franchiseCity}
                              onChange={(e) => setFranchiseCity(e.target.value)}
                              className="w-full border border-[#E2DDD3] rounded-md focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">Club Emblem</p>
                          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                            {FRANCHISE_EMBLEMS.map((emb) => {
                              const Icon = emb.icon;
                              const selected = franchiseEmblem === emb.id;
                              return (
                                <button
                                  key={emb.id}
                                  type="button"
                                  onClick={() => setFranchiseEmblem(emb.id)}
                                  className={`p-2 rounded-md border text-center cursor-pointer ${
                                    selected
                                      ? 'bg-[#0B1B33] border-[#D4AF37] text-white'
                                      : 'bg-[#F8F6F0] border-[#E2DDD3] text-[#475569] hover:border-[#0B1B33]'
                                  }`}
                                >
                                  <Icon className={`w-4 h-4 mx-auto ${selected ? 'text-[#D4AF37]' : ''}`} />
                                  <p className="mt-1 text-[10px] font-display-sans font-semibold truncate">{emb.label}</p>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="hq-region" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                              Primary League / Region
                            </label>
                            <select
                              id="hq-region"
                              value={preferredRegion}
                              onChange={(e) => setPreferredRegion(e.target.value)}
                              className="w-full border border-[#E2DDD3] rounded-md focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm bg-white"
                            >
                              <option value="Global">Global Circuit</option>
                              <option value="Australia">Australia</option>
                              <option value="India">India</option>
                              <option value="England">England</option>
                              <option value="Pakistan">Pakistan</option>
                              <option value="South Africa">South Africa</option>
                              <option value="Caribbean">Caribbean</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor="hq-tag" className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                              Club Motto
                            </label>
                            <input
                              id="hq-tag"
                              type="text"
                              maxLength={120}
                              value={franchiseTagline}
                              onChange={(e) => setFranchiseTagline(e.target.value)}
                              className="w-full border border-[#E2DDD3] rounded-md focus:border-[#1E40AF] focus:outline-none px-3 py-2 text-sm"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={savingIdentity}
                          className="inline-flex items-center gap-2 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] disabled:opacity-60 text-white font-display-sans font-semibold text-xs px-5 py-2.5 min-h-[38px] cursor-pointer"
                        >
                          <Save className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                          <span>{savingIdentity ? 'Saving...' : 'Save Franchise Identity'}</span>
                        </button>
                      </form>
                    </EditorialCard>
                  )}

                  {overviewSubTab === 'signings' && (
                    <EditorialCard className="h-full rounded-lg p-3 sm:p-4 flex flex-col min-h-0 overflow-hidden">
                      <div className="shrink-0 flex items-center justify-between border-b border-[#E2DDD3] pb-2 mb-3">
                        <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                          Recent Auction Signings ({overview.activeAssignments.length})
                        </h3>
                        <Shield className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
                      </div>
                      {overview.activeAssignments.length === 0 ? (
                        <p className="text-xs text-[#475569]">
                          No active players signed yet. Enter an auction to populate your permanent franchise squad.
                        </p>
                      ) : (
                        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3] pr-1">
                          {overview.activeAssignments.map((a) => (
                            <div key={a.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => navigate(`/franchise/squad/${a.player.id}`)}
                                className="text-left min-w-0 cursor-pointer hover:text-[#1E40AF]"
                              >
                                <p className="font-display-sans font-bold text-[#0B1B33] truncate">
                                  {a.player.fullName}
                                </p>
                                <p className="text-[11px] text-[#475569]">
                                  {a.player.primaryRole} · OVR {a.player.ratings.overallRating}
                                </p>
                              </button>
                              <span className="font-mono font-bold text-[#16A34A] shrink-0 tabular-nums">
                                {formatAuctionMoney(a.purchasePrice, a.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </EditorialCard>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: FULL SQUAD MANAGEMENT & ROSTER */}
            {tab === 'squad' && (
              <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD3] pb-2.5">
                  <div>
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Active Franchise Squad
                    </p>
                    <h3 className="font-editorial text-base sm:text-xl font-bold text-[#0B1B33]">
                      Squad Roster ({overview.activeAssignments.length} / {overview.leagueRules.maxSquadSize})
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/franchise/playing-xi')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-3 py-1.5 min-h-[36px] cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                      <span>Build Playing XI</span>
                    </button>
                  </div>
                </div>

                {/* Filters Bar */}
                <div className="shrink-0 mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-1.5 sm:gap-2">
                  <div className="relative lg:col-span-2">
                    <Search className="w-3.5 h-3.5 text-[#475569] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search player name, role, country..."
                      className="w-full pl-8 pr-3 py-1.5 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                  >
                    <option value="all">All Roles</option>
                    {PLAYER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={overseasFilter}
                    onChange={(e) => setOverseasFilter(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                  >
                    <option value="all">Domestic &amp; Overseas</option>
                    <option value="Domestic">Domestic Only</option>
                    <option value="Overseas">Overseas Only</option>
                  </select>
                  <div className="flex gap-1.5">
                    <select
                      value={tierFilter}
                      onChange={(e) => setTierFilter(e.target.value)}
                      className="flex-1 px-2 py-1.5 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                    >
                      <option value="all">All Tiers</option>
                      <option value="Elite">Elite</option>
                      <option value="Rare">Rare</option>
                      <option value="Standard">Standard</option>
                    </select>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                      className="flex-1 px-2 py-1.5 border border-[#CBD5E1] rounded-md bg-white text-xs text-[#0B1B33]"
                    >
                      <option value="rating">Sort: OVR</option>
                      <option value="price">Sort: Price</option>
                      <option value="age">Sort: Age</option>
                      <option value="form">Sort: Form</option>
                      <option value="role">Sort: Role</option>
                    </select>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto hud-scroll mt-2.5 pr-1">
                  {overview.activeAssignments.length === 0 ? (
                    <div className="rounded-md bg-[#F8F6F0] border border-[#E2DDD3] p-5 sm:p-6 text-center">
                      <p className="font-editorial text-lg font-bold text-[#0B1B33]">No Players Signed Yet</p>
                      <p className="mt-1 text-xs text-[#475569] max-w-md mx-auto">
                        Complete a Solo, Multiplayer, or Challenge Arena auction to add players to your permanent Franchise HQ squad.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('/auctions/solo')}
                        className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-bold text-xs px-4 py-2 min-h-[38px] cursor-pointer"
                      >
                        <span>Start Solo Auction</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : pagedSquad.length === 0 ? (
                    <div className="rounded-md bg-[#F8F6F0] border border-[#E2DDD3] p-6 text-center text-xs text-[#475569]">
                      No squad players match the current search and filter criteria.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                      {pagedSquad.map((entry) => {
                        const inXI = overview.activeLineup?.slots.some((s) => s.assignmentId === entry.id);
                        return (
                          <div
                            key={entry.id}
                            className="rounded-lg border border-[#E2DDD3] bg-[#F8F6F0]/70 p-2.5 sm:p-3 flex flex-col justify-between"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <PlayerAvatar
                                    photoUrl={entry.player.photoUrl}
                                    name={entry.player.fullName}
                                    role={entry.player.primaryRole}
                                    tier={entry.player.market.playerTier}
                                    size="sm"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-display-sans font-semibold text-[#1E40AF] truncate">
                                      {entry.player.primaryRole}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/franchise/squad/${entry.player.id}`)}
                                      className="font-editorial text-sm sm:text-base font-bold text-[#0B1B33] hover:text-[#1E40AF] text-left truncate block cursor-pointer"
                                    >
                                      {entry.player.fullName}
                                    </button>
                                  </div>
                                </div>
                                <span className="rounded bg-[#0B1B33] text-white font-mono text-[11px] font-bold px-2 py-0.5 tabular-nums shrink-0">
                                  OVR {entry.player.ratings.overallRating}
                                </span>
                              </div>

                              <p className="text-[11px] text-[#475569] mt-1.5 truncate">
                                {entry.player.nationality} · {entry.player.market.overseasClassification} · Age{' '}
                                {entry.player.age} · {entry.player.market.playerTier}
                              </p>

                              <div className="mt-2 grid grid-cols-4 gap-1 text-center rounded bg-white border border-[#E2DDD3] p-1.5 text-[10px]">
                                <div>
                                  <p className="text-[9px] text-[#475569] uppercase">BAT</p>
                                  <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                                    {entry.player.ratings.battingRating}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-[#475569] uppercase">BOWL</p>
                                  <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                                    {entry.player.ratings.bowlingRating}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-[#475569] uppercase">FLD</p>
                                  <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                                    {entry.player.ratings.fieldingRating}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] text-[#475569] uppercase">FORM</p>
                                  <p className="font-mono font-bold text-[#16A34A] tabular-nums">
                                    {entry.player.form.currentForm}
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="mt-2.5 pt-2 border-t border-[#E2DDD3] flex items-center justify-between gap-2 text-xs">
                              <div>
                                <p className="font-mono font-bold text-[#16A34A] tabular-nums">
                                  {formatAuctionMoney(entry.purchasePrice, entry.currency)}
                                </p>
                                {inXI && (
                                  <p className="text-[10px] font-display-sans font-bold text-[#1E40AF]">
                                    In Active Playing XI
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/franchise/squad/${entry.player.id}`)}
                                  className="rounded-md border border-[#0B1B33] hover:bg-[#0B1B33] hover:text-white text-[#0B1B33] font-display-sans font-semibold text-[11px] px-2.5 py-1 cursor-pointer"
                                >
                                  Profile
                                </button>
                                {overview.leagueRules.allowPlayerRelease && (
                                  <button
                                    type="button"
                                    onClick={() => setReleaseTarget(entry)}
                                    aria-label={`Release ${entry.player.fullName}`}
                                    className="rounded-md border border-[#EF4444]/60 hover:bg-[#EF4444] hover:text-white text-[#B91C1C] p-1.5 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {totalSquadPages > 1 && (
                  <div className="shrink-0 mt-2.5 pt-2 border-t border-[#E2DDD3] flex items-center justify-between text-xs">
                    <span className="text-[#475569] font-mono tabular-nums">
                      Page {squadPage} / {totalSquadPages} · {filteredSquad.length} players
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={squadPage <= 1}
                        onClick={() => setSquadPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={squadPage >= totalSquadPages}
                        onClick={() => setSquadPage((p) => Math.min(totalSquadPages, p + 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-white disabled:opacity-40 cursor-pointer"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </EditorialCard>
            )}

            {/* TAB 3: FINANCES OVERVIEW */}
            {tab === 'finances' && (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden">
                <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
                  {[
                    {
                      label: 'Allocated Starting Purse',
                      val: formatAuctionMoney(overview.financialSummary.startingPurse, currency),
                    },
                    {
                      label: 'Total Auction Spend',
                      val: formatAuctionMoney(overview.financialSummary.spentAmount, currency),
                    },
                    {
                      label: 'Release Refunds Credited',
                      val: formatAuctionMoney(overview.financialSummary.refundedAmount, currency),
                    },
                    {
                      label: 'Remaining Available Purse',
                      val: formatAuctionMoney(overview.financialSummary.remainingPurse, currency),
                    },
                  ].map((kpi) => (
                    <EditorialCard key={kpi.label} className="rounded-lg p-2.5 sm:p-3">
                      <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569] truncate">
                        {kpi.label}
                      </p>
                      <p className="mt-1 font-mono font-bold text-base sm:text-xl text-[#0B1B33] tabular-nums">
                        {kpi.val}
                      </p>
                    </EditorialCard>
                  ))}
                </div>

                <EditorialCard className="shrink-0 rounded-lg p-3 sm:p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div>
                      <h3 className="font-editorial text-sm sm:text-base font-bold text-[#0B1B33]">
                        Salary Cap &amp; Purse Utilization ({overview.financialSummary.purseUtilizationPct}%)
                      </h3>
                      <p className="text-[11px] text-[#475569]">
                        Avg Signing: {formatAuctionMoney(overview.financialSummary.avgSigningCost, currency)}
                        {overview.financialSummary.highestSigningName
                          ? ` · Record: ${overview.financialSummary.highestSigningName} (${formatAuctionMoney(
                              overview.financialSummary.highestSigningPrice,
                              currency,
                            )})`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/franchise/transactions')}
                      className="text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                    >
                      Open Full Ledger &amp; Releases →
                    </button>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#E2DDD3] w-full overflow-hidden">
                    <div
                      className="h-full bg-[#1E40AF]"
                      style={{
                        width: `${Math.min(100, Math.max(0, overview.financialSummary.purseUtilizationPct))}%`,
                      }}
                    />
                  </div>
                </EditorialCard>

                <EditorialCard className="flex-1 min-h-0 rounded-lg p-3 sm:p-4 flex flex-col overflow-hidden">
                  <div className="shrink-0 border-b border-[#E2DDD3] pb-2 mb-2">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#1E40AF]">
                      Purse Ledger
                    </p>
                    <h3 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">Recent Financial Activity</h3>
                  </div>
                  {overview.transactions.length === 0 ? (
                    <p className="text-xs text-[#475569]">No financial transactions recorded yet.</p>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                      <table className="w-full min-w-[580px] text-left text-xs border-collapse">
                        <thead className="sticky top-0 bg-white">
                          <tr className="border-b border-[#E2DDD3] font-display-sans uppercase text-[#475569]">
                            <th className="py-2 pr-3">Timestamp</th>
                            <th className="py-2 pr-3">Type</th>
                            <th className="py-2 pr-3">Player / Context</th>
                            <th className="py-2 text-right">Amount</th>
                            <th className="py-2 pl-3 text-right">Balance After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DDD3]">
                          {overview.transactions.slice(0, 20).map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-2 pr-3 font-mono text-[#475569] whitespace-nowrap">
                                {new Date(tx.createdAt).toLocaleString()}
                              </td>
                              <td className="py-2 pr-3 font-display-sans font-semibold text-[#0B1B33] capitalize">
                                {tx.type.replace('_', ' ')}
                              </td>
                              <td className="py-2 pr-3 text-[#1A2333]">
                                {tx.playerName ? `${tx.playerName} (${tx.role})` : tx.notes}
                              </td>
                              <td
                                className={`py-2 text-right font-mono font-bold tabular-nums ${
                                  tx.direction === 'credit' ? 'text-[#16A34A]' : 'text-[#B91C1C]'
                                }`}
                              >
                                {tx.direction === 'credit' ? '+' : '-'}
                                {formatAuctionMoney(tx.amount, tx.currency)}
                              </td>
                              <td className="py-2 pl-3 text-right font-mono text-[#0B1B33] tabular-nums">
                                {formatAuctionMoney(tx.balanceAfter, tx.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </EditorialCard>
              </div>
            )}
          </div>
        )}

        {/* Release Player Confirmation Modal */}
        {releaseTarget && overview && (
          <div
            className="fixed inset-0 z-50 bg-[#0B1B33]/75 flex items-center justify-center p-3 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Player Release"
          >
            <div className="bg-white border border-[#0B1B33] rounded-xl overflow-hidden w-full max-w-md shadow-2xl">
              <div className="bg-[#0B1B33] text-white px-4 sm:px-5 py-3 flex items-center justify-between">
                <h3 className="font-editorial text-base sm:text-lg font-bold">Release Player From Squad</h3>
                <button
                  type="button"
                  onClick={() => setReleaseTarget(null)}
                  aria-label="Close modal"
                  className="text-slate-300 hover:text-white p-1 rounded cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 sm:p-5 space-y-3.5 text-xs">
                <p className="text-[#1A2333] leading-relaxed">
                  Releasing <strong>{releaseTarget.player.fullName}</strong> removes them from your active squad and Playing XI lineups while preserving your original auction history.
                </p>
                <div className="p-3 rounded-md bg-[#F8F6F0] border border-[#E2DDD3] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Acquisition Price</span>
                    <span className="font-mono font-bold text-[#0B1B33] tabular-nums">
                      {formatAuctionMoney(releaseTarget.purchasePrice, releaseTarget.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">
                      Refund Rate ({overview.leagueRules.releaseRefundPct}%)
                    </span>
                    <span className="font-mono font-bold text-[#16A34A] tabular-nums">
                      +
                      {formatAuctionMoney(
                        Math.round(
                          (releaseTarget.purchasePrice * overview.leagueRules.releaseRefundPct) / 100,
                        ),
                        releaseTarget.currency,
                      )}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Release Reason
                  </label>
                  <input
                    type="text"
                    value={releaseReason}
                    onChange={(e) => setReleaseReason(e.target.value)}
                    maxLength={120}
                    className="w-full px-3 py-2 border border-[#CBD5E1] rounded-md text-[#0B1B33]"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2DDD3]">
                  <button
                    type="button"
                    onClick={() => setReleaseTarget(null)}
                    className="px-4 py-2 min-h-[38px] rounded-md border border-[#CBD5E1] text-[#475569] font-display-sans font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={releasing}
                    onClick={() => void handleConfirmRelease()}
                    className="px-4 py-2 min-h-[38px] rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white font-display-sans font-bold cursor-pointer disabled:opacity-50"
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
