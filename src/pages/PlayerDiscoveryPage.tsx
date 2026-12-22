import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitCompare,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Target,
  X,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import { useRouter } from '../lib/router.tsx';
import { PLAYER_ROLES, PLAYER_TIERS } from '../lib/ratingsEngine.ts';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { PlayerAvatar } from '../components/players/PlayerAvatar.tsx';
import type {
  PlayerAttributes,
  PurseSnapshot,
  ScoutedPlayerView,
  ScoutingOverviewData,
} from '../types/domain.ts';

type HubTab = 'pool' | 'shortlist' | 'compare';

const ATTR_LABELS: Array<{ key: keyof PlayerAttributes; label: string; group: 'Batting' | 'Bowling & Fielding' }> = [
  { key: 'battingSkill', label: 'Batting Skill', group: 'Batting' },
  { key: 'powerHitting', label: 'Power Hitting', group: 'Batting' },
  { key: 'battingConsistency', label: 'Consistency', group: 'Batting' },
  { key: 'timing', label: 'Timing', group: 'Batting' },
  { key: 'againstPace', label: 'Against Pace', group: 'Batting' },
  { key: 'againstSpin', label: 'Against Spin', group: 'Batting' },
  { key: 'finishingAbility', label: 'Finishing Ability', group: 'Batting' },
  { key: 'runningBetweenWickets', label: 'Running Wickets', group: 'Batting' },
  { key: 'bowlingSkill', label: 'Bowling Skill', group: 'Bowling & Fielding' },
  { key: 'paceOrSpinQuality', label: 'Pace / Spin Quality', group: 'Bowling & Fielding' },
  { key: 'bowlingAccuracy', label: 'Accuracy & Control', group: 'Bowling & Fielding' },
  { key: 'variations', label: 'Variations', group: 'Bowling & Fielding' },
  { key: 'deathBowling', label: 'Death Bowling', group: 'Bowling & Fielding' },
  { key: 'fieldingSkill', label: 'Fielding', group: 'Bowling & Fielding' },
  { key: 'catching', label: 'Catching', group: 'Bowling & Fielding' },
  { key: 'fitness', label: 'Match Fitness', group: 'Bowling & Fielding' },
  { key: 'pressureHandling', label: 'Pressure Handling', group: 'Bowling & Fielding' },
  { key: 'experience', label: 'Experience', group: 'Bowling & Fielding' },
];

const PAGE_SIZE = 6;

export function PlayerDiscoveryPage() {
  const { search: routerSearch, navigate } = useRouter();
  const [scouting, setScouting] = useState<ScoutingOverviewData | null>(null);
  const [purse, setPurse] = useState<PurseSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null);
  const [refreshingCycle, setRefreshingCycle] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const [tab, setTab] = useState<HubTab>('pool');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [tier, setTier] = useState('all');
  const [accuracyFilter, setAccuracyFilter] = useState<'all' | 'unscouted' | 'scouted'>('all');
  const [page, setPage] = useState(1);

  // Selection for dossier & comparison
  const [selectedReport, setSelectedReport] = useState<ScoutedPlayerView | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareViews, setCompareViews] = useState<ScoutedPlayerView[]>([]);
  const [targetBidDraft, setTargetBidDraft] = useState('');
  const [scoutNotesDraft, setScoutNotesDraft] = useState('');
  const [savingFlags, setSavingFlags] = useState(false);

  const loadScouting = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ scouting: ScoutingOverviewData; purse: PurseSnapshot }>('/api/game/scouting');
      setScouting(res.scouting);
      setPurse(res.purse);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Scouting Network.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadScouting();
  }, [loadScouting]);

  // Open player from ?playerId query param if present
  useEffect(() => {
    if (!scouting) return;
    const params = new URLSearchParams(routerSearch);
    const pid = params.get('playerId');
    if (pid) {
      const found = scouting.reports.find((r) => r.player.id === pid);
      if (found) {
        setSelectedReport(found);
        setTargetBidDraft(found.targetMaxBid !== null ? String(found.targetMaxBid) : '');
        setScoutNotesDraft(found.scoutNotes ?? '');
      }
    }
  }, [routerSearch, scouting]);

  // Keep selected dossier synced after scouting updates
  useEffect(() => {
    if (!scouting || !selectedReport) return;
    const fresh = scouting.reports.find((r) => r.player.id === selectedReport.player.id);
    if (fresh) setSelectedReport(fresh);
  }, [scouting, selectedReport]);

  const handleRunScout = async (playerId: string, mode: 'standard' | 'deep') => {
    setBusyPlayerId(playerId);
    setNotice(null);
    try {
      const res = await apiRequest<{
        report: ScoutedPlayerView;
        overview: ScoutingOverviewData;
        purse: PurseSnapshot;
      }>('/api/game/scouting/scout', {
        method: 'POST',
        body: { playerId, mode },
      });
      setScouting(res.overview);
      setPurse(res.purse);
      if (selectedReport?.player.id === playerId) {
        setSelectedReport(res.report);
      }
      setNotice({
        type: 'success',
        message: `${mode === 'deep' ? 'Deep dossier' : 'Standard scouting'} completed for ${res.report.player.fullName} (${res.report.accuracyPct}% accuracy).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Scouting operation failed.',
      });
    } finally {
      setBusyPlayerId(null);
    }
  };

  const handleRefreshCycle = async () => {
    setRefreshingCycle(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ scouting: ScoutingOverviewData }>('/api/game/scouting/refresh', {
        method: 'POST',
        body: {},
      });
      setScouting(res.scouting);
      setNotice({
        type: 'success',
        message: `Scouting cycle refreshed (${res.scouting.scoutingPointsRemaining}/${res.scouting.scoutingPointsMax} points restored).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to refresh scouting cycle.',
      });
    } finally {
      setRefreshingCycle(false);
    }
  };

  const handleToggleFlag = async (
    playerId: string,
    patch: { shortlisted?: boolean; watchlisted?: boolean; targetMaxBid?: number | null; scoutNotes?: string },
  ) => {
    setSavingFlags(true);
    try {
      const res = await apiRequest<{ scouting: ScoutingOverviewData }>('/api/game/scouting/flags', {
        method: 'PATCH',
        body: { playerId, ...patch },
      });
      setScouting(res.scouting);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to update player flag.',
      });
    } finally {
      setSavingFlags(false);
    }
  };

  const toggleCompare = async (playerId: string) => {
    let next: string[];
    if (compareIds.includes(playerId)) {
      next = compareIds.filter((id) => id !== playerId);
    } else {
      if (compareIds.length >= 3) {
        setNotice({ type: 'warning', message: 'You can compare up to 3 players side-by-side.' });
        return;
      }
      next = [...compareIds, playerId];
    }
    setCompareIds(next);
    if (next.length > 0) {
      try {
        const res = await apiRequest<{ players: ScoutedPlayerView[] }>('/api/game/scouting/compare', {
          method: 'POST',
          body: { playerIds: next },
        });
        setCompareViews(res.players);
      } catch {
        // fallback to local list
      }
    } else {
      setCompareViews([]);
    }
  };

  const openDossier = (report: ScoutedPlayerView) => {
    setSelectedReport(report);
    setTargetBidDraft(report.targetMaxBid !== null ? String(report.targetMaxBid) : '');
    setScoutNotesDraft(report.scoutNotes ?? '');
  };

  const closeDossier = () => {
    setSelectedReport(null);
    const params = new URLSearchParams(routerSearch);
    if (params.has('playerId')) navigate('/players', { replace: true });
  };

  const filteredReports = useMemo(() => {
    const list = scouting?.reports ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((r) => {
      if (tab === 'shortlist' && !r.shortlisted && !r.watchlisted) return false;
      if (q) {
        const hay = `${r.player.fullName} ${r.player.nationality} ${r.player.primaryRole}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (role !== 'all' && r.player.primaryRole !== role) return false;
      if (tier !== 'all' && r.player.market.playerTier !== tier) return false;
      if (accuracyFilter === 'unscouted' && r.scoutingTier > 0) return false;
      if (accuracyFilter === 'scouted' && r.scoutingTier === 0) return false;
      return true;
    });
  }, [scouting, tab, search, role, tier, accuracyFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / PAGE_SIZE));
  const pagedReports = useMemo(
    () => filteredReports.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredReports, page],
  );

  return (
    <GameLayout
      title="Scouting Network & Prospect Hub"
      subtitle="Investigate auction targets, unlock hidden technical attributes, manage shortlists, and compare prospects."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {/* Scouting Network Telemetry Banner */}
        <div className="shrink-0 rounded-lg bg-[#0B1B33] text-white border border-[#1F3352] p-2.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            <div>
              <p className="text-[10px] font-display-sans font-bold uppercase tracking-widest text-[#D4AF37]">
                Scouting Network Lv.{scouting?.scoutingLevel ?? 1}
              </p>
              <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                Max Accuracy Cap: {scouting?.accuracyCapPct ?? 60}%
              </p>
            </div>
            <div className="h-7 w-px bg-[#1F3352] hidden sm:block" />
            <div>
              <p className="text-[10px] uppercase text-slate-400">Scouting Points</p>
              <p className="font-mono text-xs sm:text-sm font-bold text-[#D4AF37] tabular-nums">
                {scouting?.scoutingPointsRemaining ?? 0} / {scouting?.scoutingPointsMax ?? 0}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-400">Shortlist</p>
              <p className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                {scouting?.shortlistCount ?? 0} / {scouting?.maxShortlist ?? 15}
              </p>
            </div>
            {purse && (
              <div>
                <p className="text-[10px] uppercase text-slate-400">Purse</p>
                <p className="font-mono text-xs sm:text-sm font-bold text-[#16A34A] tabular-nums">
                  {formatAuctionMoney(purse.remainingPurse, purse.currency)}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/franchise/facilities')}
              className="rounded-md border border-white/25 hover:border-[#D4AF37] text-white font-display-sans font-semibold text-xs px-3 min-h-[36px] cursor-pointer whitespace-nowrap"
            >
              Upgrade Network
            </button>
            <button
              type="button"
              disabled={refreshingCycle}
              onClick={() => void handleRefreshCycle()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 min-h-[36px] cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingCycle ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh Cycle</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs + Filters */}
        <EditorialCard className="shrink-0 p-2.5 sm:p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto hud-scroll">
              <button
                type="button"
                onClick={() => {
                  setTab('pool');
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'pool' ? 'bg-[#0B1B33] text-white' : 'bg-[#F8F6F0] border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Scouting Pool ({scouting?.reports.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('shortlist');
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'shortlist'
                    ? 'bg-[#0B1B33] text-white'
                    : 'bg-[#F8F6F0] border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                Shortlist &amp; Watchlist ({(scouting?.shortlistCount ?? 0) + (scouting?.watchlistCount ?? 0)})
              </button>
              <button
                type="button"
                onClick={() => setTab('compare')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'compare'
                    ? 'bg-[#1E40AF] text-white'
                    : 'bg-[#F8F6F0] border border-[#E2DDD3] text-[#475569]'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Compare ({compareIds.length}/3)</span>
              </button>
            </div>

            {tab !== 'compare' && (
              <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                {filteredReports.length} matches
              </span>
            )}
          </div>

          {tab !== 'compare' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#475569] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search player, country, role..."
                  className="w-full rounded-md bg-[#F8F6F0] border border-[#E2DDD3] focus:border-[#1E40AF] focus:outline-none pl-8 pr-2.5 py-1.5 min-h-[36px] text-xs text-[#0B1B33]"
                />
              </div>

              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
                className="rounded-md bg-[#F8F6F0] border border-[#E2DDD3] px-2.5 py-1.5 min-h-[36px] text-xs text-[#0B1B33]"
              >
                <option value="all">All Playing Roles</option>
                {PLAYER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <select
                value={tier}
                onChange={(e) => {
                  setTier(e.target.value);
                  setPage(1);
                }}
                className="rounded-md bg-[#F8F6F0] border border-[#E2DDD3] px-2.5 py-1.5 min-h-[36px] text-xs text-[#0B1B33]"
              >
                <option value="all">All Player Tiers</option>
                {PLAYER_TIERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>

              <select
                value={accuracyFilter}
                onChange={(e) => {
                  setAccuracyFilter(e.target.value as typeof accuracyFilter);
                  setPage(1);
                }}
                className="rounded-md bg-[#F8F6F0] border border-[#E2DDD3] px-2.5 py-1.5 min-h-[36px] text-xs text-[#0B1B33]"
              >
                <option value="all">All Scouting Tiers</option>
                <option value="scouted">Scouted Dossiers Only</option>
                <option value="unscouted">Unscouted Prospects Only</option>
              </select>
            </div>
          )}
        </EditorialCard>

        {/* Main Content Viewport */}
        {loading ? (
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <LoadingStateBlock label="Synchronizing global scouting reports..." />
          </div>
        ) : tab === 'compare' ? (
          <EditorialCard className="flex-1 min-h-0 p-4 flex flex-col overflow-hidden">
            <div className="shrink-0 flex items-center justify-between border-b border-[#E2DDD3] pb-2 mb-3">
              <div>
                <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                  Side-by-Side Prospect Comparison
                </h3>
                <p className="text-xs text-[#475569]">
                  Unscouted attributes remain masked as ?? until scouted.
                </p>
              </div>
              {compareIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCompareIds([]);
                    setCompareViews([]);
                  }}
                  className="text-xs font-display-sans font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                >
                  Clear Selection
                </button>
              )}
            </div>

            {compareViews.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                <GitCompare className="w-8 h-8 text-[#1E40AF] mb-2" aria-hidden="true" />
                <p className="font-editorial text-lg font-bold text-[#0B1B33]">No Prospects Selected</p>
                <p className="text-xs text-[#475569] mt-1 max-w-sm">
                  Use the Compare toggle on any player card in the Scouting Pool to compare up to 3 targets side-by-side.
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-auto hud-scroll">
                <table className="w-full min-w-[540px] text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-[#E2DDD3] font-display-sans">
                      <th className="py-2 pr-3 text-[#475569] uppercase">Metric</th>
                      {compareViews.map((cv) => (
                        <th key={cv.player.id} className="py-2 px-3 text-[#0B1B33] font-bold">
                          {cv.player.fullName}
                          <span className="block text-[10px] font-normal text-[#475569]">
                            {cv.player.primaryRole} · {cv.accuracyLabel} ({cv.accuracyPct}%)
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DDD3]">
                    <tr>
                      <td className="py-2 pr-3 font-semibold text-[#475569]">OVR Range</td>
                      {compareViews.map((cv) => (
                        <td key={cv.player.id} className="py-2 px-3 font-mono font-bold text-[#0B1B33] tabular-nums">
                          {cv.revealedTrueOvrRange}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 font-semibold text-[#475569]">Est. Auction Value</td>
                      {compareViews.map((cv) => (
                        <td key={cv.player.id} className="py-2 px-3 font-mono text-[#16A34A] tabular-nums">
                          {formatAuctionMoney(cv.estimatedPriceMin, cv.player.market.basePriceCurrency)} –{' '}
                          {formatAuctionMoney(cv.estimatedPriceMax, cv.player.market.basePriceCurrency)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 font-semibold text-[#475569]">Expected Demand</td>
                      {compareViews.map((cv) => (
                        <td key={cv.player.id} className="py-2 px-3 font-semibold text-[#1E40AF]">
                          {cv.expectedDemandLabel}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="py-2 pr-3 font-semibold text-[#475569]">Potential Ceiling</td>
                      {compareViews.map((cv) => (
                        <td key={cv.player.id} className="py-2 px-3 font-mono font-bold tabular-nums">
                          {cv.revealedPotential !== null ? cv.revealedPotential : '??'}
                        </td>
                      ))}
                    </tr>
                    {ATTR_LABELS.map((attr) => (
                      <tr key={attr.key}>
                        <td className="py-1.5 pr-3 text-[#475569]">{attr.label}</td>
                        {compareViews.map((cv) => {
                          const v = cv.revealedAttributes[attr.key];
                          return (
                            <td key={cv.player.id} className="py-1.5 px-3 font-mono font-semibold text-[#0B1B33] tabular-nums">
                              {typeof v === 'number' ? v : '??'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </EditorialCard>
        ) : (
          <EditorialCard className="flex-1 min-h-0 p-3 sm:p-4 flex flex-col overflow-hidden">
            {pagedReports.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                <Sparkles className="w-7 h-7 text-[#1E40AF] mb-2" aria-hidden="true" />
                <h3 className="font-editorial text-lg font-bold text-[#0B1B33]">
                  {tab === 'shortlist'
                    ? 'Your Shortlist & Watchlist Are Empty'
                    : 'No Published Prospects Match Your Filters'}
                </h3>
                <p className="text-xs text-[#475569] mt-1">
                  {tab === 'shortlist'
                    ? 'Star or bookmark players in the Scouting Pool to track auction targets.'
                    : 'Reset filters to inspect the full global scouting pool.'}
                </p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 content-start">
                {pagedReports.map((rep) => {
                  const p = rep.player;
                  const isBusy = busyPlayerId === p.id;
                  const isCompared = compareIds.includes(p.id);
                  const batVal = rep.revealedAttributes.battingSkill;
                  const bowlVal = rep.revealedAttributes.bowlingSkill;
                  return (
                    <div
                      key={p.id}
                      className="rounded-lg border border-[#E2DDD3] bg-[#F8F6F0]/60 p-2.5 sm:p-3 flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 border-b border-[#E2DDD3] pb-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              photoUrl={p.photoUrl}
                              name={p.displayName}
                              role={p.primaryRole}
                              tier={p.market.playerTier}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-[10px] font-display-sans font-semibold uppercase tracking-wider text-[#1E40AF] truncate">
                                {p.market.playerTier} · {p.market.overseasClassification}
                              </p>
                              <h3 className="font-editorial text-base font-bold text-[#0B1B33] truncate">
                                {p.fullName}
                              </h3>
                              <p className="text-[11px] text-[#475569] truncate">
                                {p.nationality} · {p.primaryRole} · Age {p.age}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`inline-block px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                rep.scoutingTier >= 4
                                  ? 'bg-[#16A34A]/15 text-[#166534]'
                                  : rep.scoutingTier >= 1
                                    ? 'bg-[#1E40AF]/15 text-[#1E40AF]'
                                    : 'bg-[#E2DDD3] text-[#475569]'
                              }`}
                            >
                              {rep.accuracyLabel} {rep.accuracyPct}%
                            </span>
                            <p className="font-mono text-xs font-bold text-[#0B1B33] mt-0.5 tabular-nums">
                              OVR {rep.revealedTrueOvrRange}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2 grid grid-cols-3 gap-1.5 bg-white border border-[#E2DDD3] p-1.5 text-center text-[10px]">
                          <div>
                            <p className="text-[9px] text-[#475569] uppercase">BAT</p>
                            <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                              {typeof batVal === 'number' ? batVal : '??'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] text-[#475569] uppercase">BOWL</p>
                            <p className="font-mono font-bold text-[#0B1B33] tabular-nums">
                              {typeof bowlVal === 'number' ? bowlVal : '??'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[9px] text-[#475569] uppercase">POT</p>
                            <p className="font-mono font-bold text-[#1E40AF] tabular-nums">
                              {rep.revealedPotential !== null ? rep.revealedPotential : '??'}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#475569]">
                          <span className="truncate">
                            Demand: <strong className="text-[#0B1B33]">{rep.expectedDemandLabel}</strong>
                          </span>
                          <span className="font-mono font-semibold text-[#16A34A] tabular-nums shrink-0">
                            {formatAuctionMoney(rep.estimatedPriceMin, p.market.basePriceCurrency)}–
                            {formatAuctionMoney(rep.estimatedPriceMax, p.market.basePriceCurrency)}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#E2DDD3] flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={savingFlags}
                            onClick={() => void handleToggleFlag(p.id, { shortlisted: !rep.shortlisted })}
                            title={rep.shortlisted ? 'Remove from Shortlist' : 'Add to Shortlist'}
                            className={`rounded-md p-1.5 border cursor-pointer ${
                              rep.shortlisted
                                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0B1B33]'
                                : 'bg-white border-[#CBD5E1] text-[#475569]'
                            }`}
                          >
                            <Star className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={savingFlags}
                            onClick={() => void handleToggleFlag(p.id, { watchlisted: !rep.watchlisted })}
                            title={rep.watchlisted ? 'Remove Watchlist' : 'Watchlist Player'}
                            className={`rounded-md p-1.5 border cursor-pointer ${
                              rep.watchlisted
                                ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                                : 'bg-white border-[#CBD5E1] text-[#475569]'
                            }`}
                          >
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleCompare(p.id)}
                            title="Toggle Compare"
                            className={`rounded-md p-1.5 border cursor-pointer ${
                              isCompared
                                ? 'bg-[#0B1B33] border-[#0B1B33] text-[#D4AF37]'
                                : 'bg-white border-[#CBD5E1] text-[#475569]'
                            }`}
                          >
                            <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRunScout(p.id, 'standard')}
                            className="rounded-md bg-white border border-[#0B1B33] hover:bg-[#0B1B33] hover:text-white text-[#0B1B33] font-display-sans font-semibold text-[11px] px-2.5 py-1 min-h-[30px] cursor-pointer disabled:opacity-40"
                          >
                            {isBusy ? '...' : 'Scout'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRunScout(p.id, 'deep')}
                            className="rounded-md bg-[#1E40AF] hover:bg-[#0B1B33] text-white font-display-sans font-semibold text-[11px] px-2.5 py-1 min-h-[30px] cursor-pointer disabled:opacity-40"
                          >
                            Deep
                          </button>
                          <button
                            type="button"
                            onClick={() => openDossier(rep)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-[11px] px-2.5 py-1 min-h-[30px] cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
                            <span>Dossier</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {totalPages > 1 && (
              <div className="shrink-0 mt-2.5 pt-2 border-t border-[#E2DDD3] flex items-center justify-between text-xs text-[#475569]">
                <span className="font-mono tabular-nums">
                  Page {page} / {totalPages} ({filteredReports.length} players)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 bg-white border border-[#CBD5E1] disabled:opacity-40 px-2.5 py-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 bg-white border border-[#CBD5E1] disabled:opacity-40 px-2.5 py-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </EditorialCard>
        )}
      </div>

      {/* Scouting Dossier Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 bg-[#0B1B33]/80 flex items-center justify-center p-2.5 sm:p-5" role="dialog" aria-modal="true">
          <div className="bg-[#F8F6F0] border border-[#0B1B33] rounded-xl overflow-hidden text-[#1A2333] w-full max-w-4xl max-h-[90dvh] flex flex-col shadow-2xl">
            <div className="shrink-0 bg-[#0B1B33] text-white p-3.5 sm:p-5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <PlayerAvatar
                  photoUrl={selectedReport.player.photoUrl}
                  name={selectedReport.player.fullName}
                  role={selectedReport.player.primaryRole}
                  tier={selectedReport.player.market.playerTier}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="font-display-sans text-[10px] sm:text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                    {selectedReport.player.playerCode} · {selectedReport.accuracyLabel} ({selectedReport.accuracyPct}% Accuracy)
                  </p>
                  <h2 className="font-editorial text-lg sm:text-2xl font-bold text-white truncate">
                    {selectedReport.player.fullName}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {selectedReport.player.nationality} · {selectedReport.player.primaryRole} · Age{' '}
                    {selectedReport.player.age}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-md bg-[#101F36] border border-[#293852] px-3 py-1.5 text-center">
                  <p className="text-[9px] uppercase text-[#D4AF37]">OVR Range</p>
                  <p className="font-mono font-bold text-sm sm:text-base text-white tabular-nums">
                    {selectedReport.revealedTrueOvrRange}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeDossier}
                  aria-label="Close scouting dossier"
                  className="rounded-md p-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
              {/* Target Bid + Scout Actions */}
              <div className="rounded-lg bg-white border border-[#E2DDD3] p-3 sm:p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                    <Target className="w-3 h-3 inline mr-1 text-[#1E40AF]" />
                    Target Max Bid ({selectedReport.player.market.basePriceCurrency})
                  </label>
                  <input
                    type="number"
                    value={targetBidDraft}
                    onChange={(e) => setTargetBidDraft(e.target.value)}
                    placeholder={String(selectedReport.estimatedPriceMax)}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] text-xs font-mono"
                  />
                </div>
                <div className="md:col-span-5">
                  <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Scout Notes
                  </label>
                  <input
                    type="text"
                    value={scoutNotesDraft}
                    onChange={(e) => setScoutNotesDraft(e.target.value)}
                    placeholder="Bid ceiling, tactical fit, backup notes..."
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] text-xs"
                  />
                </div>
                <div className="md:col-span-3 flex gap-1.5">
                  <button
                    type="button"
                    disabled={savingFlags}
                    onClick={() =>
                      void handleToggleFlag(selectedReport.player.id, {
                        targetMaxBid: targetBidDraft.trim() ? Number(targetBidDraft) : null,
                        scoutNotes: scoutNotesDraft,
                      })
                    }
                    className="flex-1 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs py-1.5 px-3 cursor-pointer"
                  >
                    Save Notes
                  </button>
                </div>
              </div>

              {/* Hidden Attributes Warning / Action */}
              {selectedReport.hiddenAttributesCount > 0 && (
                <div className="bg-[#0B1B33] text-white p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    <strong>{selectedReport.hiddenAttributesCount}</strong> technical attributes remain concealed.
                    Commission a Standard or Deep Dossier report to uncover true ratings.
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyPlayerId === selectedReport.player.id}
                      onClick={() => void handleRunScout(selectedReport.player.id, 'standard')}
                      className="bg-white text-[#0B1B33] font-display-sans font-bold px-3 py-1.5 cursor-pointer"
                    >
                      Standard Scout
                    </button>
                    <button
                      type="button"
                      disabled={busyPlayerId === selectedReport.player.id}
                      onClick={() => void handleRunScout(selectedReport.player.id, 'deep')}
                      className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold px-3 py-1.5 cursor-pointer"
                    >
                      Deep Dossier
                    </button>
                  </div>
                </div>
              )}

              {/* Attribute Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['Batting', 'Bowling & Fielding'] as const).map((group) => (
                  <div key={group} className="bg-white border border-[#E2DDD3] p-4 space-y-2.5">
                    <h3 className="font-editorial text-base font-bold text-[#0B1B33] border-b border-[#E2DDD3] pb-1.5">
                      {group} Intelligence
                    </h3>
                    {ATTR_LABELS.filter((a) => a.group === group).map((attr) => {
                      const val = selectedReport.revealedAttributes[attr.key];
                      const revealed = typeof val === 'number';
                      return (
                        <div key={attr.key} className="space-y-0.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-[#475569]">{attr.label}</span>
                            <span className="font-mono font-bold text-[#0B1B33] tabular-nums">
                              {revealed ? val : '?? (Unscouted)'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#E2DDD3]">
                            {revealed && (
                              <div
                                className="h-full bg-[#1E40AF]"
                                style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="shrink-0 bg-white border-t border-[#E2DDD3] px-5 py-3 flex items-center justify-between text-xs">
              <span className="text-[#475569]">
                Est. Auction Price:{' '}
                <strong className="font-mono text-[#0B1B33]">
                  {formatAuctionMoney(selectedReport.estimatedPriceMin, selectedReport.player.market.basePriceCurrency)} –{' '}
                  {formatAuctionMoney(selectedReport.estimatedPriceMax, selectedReport.player.market.basePriceCurrency)}
                </strong>
              </span>
              <button
                type="button"
                onClick={closeDossier}
                className="rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold px-4 min-h-[36px] cursor-pointer"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}
    </GameLayout>
  );
}
