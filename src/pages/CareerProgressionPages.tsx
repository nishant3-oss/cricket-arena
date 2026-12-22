import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Globe2,
  Lock,
  Sparkles,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import {
  OnboardingWizard,
  renderFranchiseEmblemIcon,
} from '../components/game/OnboardingWizard.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
} from '../components/ui/EditorialPrimitives.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatAuctionMoney } from '../lib/auctionRules.ts';
import type {
  CompetitiveRankProfile,
  FranchiseHeadquartersData,
  GameHubDashboardData,
} from '../types/domain.ts';

export function CareerPage() {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'circuits'>('overview');

  useEffect(() => {
    apiRequest<GameHubDashboardData>('/api/game/hub')
      .then(setHub)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (!player) return null;

  return (
    <GameLayout title="Owner Career">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-4 gap-2.5">
        {loading || !hub ? (
          <LoadingStateBlock label="Loading career dossier..." />
        ) : (
          <>
            <EditorialCard dark className="shrink-0 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-bold">
                  Executive Standing
                </p>
                <h1 className="font-editorial text-lg sm:text-xl font-bold text-white">
                  Level {hub.careerSummary.level} → Level {hub.careerSummary.level + 1}
                </h1>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex rounded-md border border-[#243B61] bg-[#081529] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTab('overview')}
                    className={`rounded-sm px-2.5 sm:px-3 min-h-[34px] text-xs font-display-sans font-bold cursor-pointer ${
                      tab === 'overview' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                    }`}
                  >
                    Executive Stats
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('circuits')}
                    className={`rounded-sm px-2.5 sm:px-3 min-h-[34px] text-xs font-display-sans font-bold cursor-pointer ${
                      tab === 'circuits' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                    }`}
                  >
                    Circuit Ladder
                  </button>
                </div>
              </div>
            </EditorialCard>

            {tab === 'overview' ? (
              <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-y-auto lg:overflow-hidden hud-scroll">
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-2.5">
                  {[
                    { label: 'Career Level', val: `Lv. ${hub.careerSummary.level}` },
                    { label: 'Reputation', val: `${hub.careerSummary.reputation}` },
                    { label: 'Auctions', val: `${hub.careerSummary.auctionsPlayed}` },
                    { label: 'Signings', val: `${hub.careerSummary.playersAcquiredTotal}` },
                    { label: 'Challenges', val: `${hub.careerSummary.challengesCompleted}` },
                  ].map((stat) => (
                    <EditorialCard key={stat.label} className="p-2.5 sm:p-3">
                      <p className="text-[10px] font-display-sans uppercase tracking-wider text-[#475569]">
                        {stat.label}
                      </p>
                      <p className="mt-0.5 font-display-sans font-bold text-lg sm:text-xl text-[#0B1B33] tabular-nums">
                        {stat.val}
                      </p>
                    </EditorialCard>
                  ))}
                </div>

                <EditorialCard dark className="flex-1 min-h-0 p-3.5 sm:p-6 flex flex-col justify-between overflow-y-auto hud-scroll">
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <span className="font-display-sans text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                        Level Progress
                      </span>
                      <span className="font-mono text-xs text-[#D4AF37] tabular-nums">
                        {hub.careerSummary.xp} / {hub.careerSummary.xpGoal} XP
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[#081529] border border-[#243B61] overflow-hidden">
                      <div
                        className="h-full bg-[#D4AF37]"
                        style={{ width: `${Math.max(4, hub.careerSummary.xpProgressPct)}%` }}
                      />
                    </div>
                    <p className="mt-3 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                      Complete Challenge Arena scenarios, win franchise seasons, and maintain profitable contract governance to raise your executive rank and unlock top international circuits.
                    </p>
                  </div>

                  <div className="pt-3.5 mt-3.5 border-t border-[#1F3352] flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/challenges')}
                      className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                    >
                      <Trophy className="w-4 h-4" aria-hidden="true" />
                      <span>Challenge Arena</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/achievements')}
                      className="inline-flex items-center gap-2 rounded-md border border-white/30 hover:border-white text-white font-display-sans font-semibold text-xs px-3.5 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                      <span>Achievements</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/career')}
                      className="inline-flex items-center gap-2 rounded-md bg-[#1E40AF] text-white font-display-sans font-semibold text-xs px-3.5 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                    >
                      <span>Open Franchise Career</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </EditorialCard>
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 [@media(max-height:500px)]:grid-cols-3 gap-3 overflow-y-auto hud-scroll">
                {GLOBAL_LEAGUES_PREVIEW.map((lg) => {
                  const unlocked = player.careerLevel >= lg.unlockedAtLevel;
                  return (
                    <div
                      key={lg.id}
                      className={`border rounded-lg p-3.5 sm:p-4 flex flex-col justify-between ${
                        unlocked
                          ? 'bg-[#0B1B33] border-[#D4AF37] text-white'
                          : 'bg-white border-[#E2DDD3] text-[#1A2333]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between text-xs font-display-sans">
                          <span className={unlocked ? 'text-[#D4AF37] font-bold' : 'text-[#1E40AF] font-semibold'}>
                            {lg.code} · {lg.country}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold">
                            {unlocked ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                                <span className="text-[#16A34A]">Unlocked</span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5 text-[#475569]" aria-hidden="true" />
                                <span className="text-[#475569]">Lv. {lg.unlockedAtLevel}</span>
                              </>
                            )}
                          </span>
                        </div>
                        <p className="mt-2 font-editorial text-lg font-bold">{lg.name}</p>
                      </div>
                      <p className={`mt-3 text-xs ${unlocked ? 'text-slate-300' : 'text-[#475569]'}`}>
                        {lg.purseLabel} · {lg.squadRule}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </GameLayout>
  );
}

export function AchievementsPage() {
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'All' | 'Ownership' | 'Auctions' | 'Challenges' | 'Progression'>('All');
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiRequest<GameHubDashboardData>('/api/game/hub')
      .then(setHub)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const items = (hub?.achievements ?? []).filter((a) => filter === 'All' || a.category === filter);
  const unlockedCount = (hub?.achievements ?? []).filter((a) => a.unlocked).length;

  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = items.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <GameLayout title="Achievements">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-4 gap-2.5">
        {loading || !hub ? (
          <LoadingStateBlock label="Evaluating owner honors..." />
        ) : (
          <>
            <EditorialCard dark className="shrink-0 p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display-sans text-[10px] uppercase tracking-[0.2em] text-[#D4AF37] font-bold">
                  Executive Honors
                </p>
                <h1 className="font-editorial text-base sm:text-lg font-bold text-white">
                  {unlockedCount} / {hub.achievements.length} Milestones Unlocked
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-md border border-[#243B61] bg-[#081529] p-0.5 overflow-x-auto max-w-full">
                  {(['All', 'Ownership', 'Auctions', 'Challenges', 'Progression'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setFilter(cat);
                        setPage(1);
                      }}
                      className={`rounded-sm px-2.5 py-1 min-h-[30px] text-[11px] font-display-sans font-semibold whitespace-nowrap cursor-pointer ${
                        filter === cat ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 rounded-md border border-[#243B61] bg-[#122645] px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    aria-label="Previous achievements"
                    className="p-1 text-white disabled:opacity-40 cursor-pointer"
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
                    aria-label="Next achievements"
                    className="p-1 text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </EditorialCard>

            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 [@media(max-height:500px)]:grid-cols-2 gap-3 overflow-y-auto hud-scroll">
              {pagedItems.map((ach) => {
                const pct = Math.min(
                  100,
                  Math.round((ach.progressCurrent / Math.max(1, ach.progressTarget)) * 100),
                );
                return (
                  <EditorialCard
                    key={ach.id}
                    dark={ach.unlocked}
                    className="p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-display-sans">
                        <span
                          className={
                            ach.unlocked ? 'text-[#D4AF37] font-bold uppercase' : 'text-[#1E40AF] font-semibold uppercase'
                          }
                        >
                          {ach.category}
                        </span>
                        {ach.unlocked ? (
                          <span className="inline-flex items-center gap-1 text-[#16A34A] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Unlocked</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#475569]">
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Locked</span>
                          </span>
                        )}
                      </div>
                      <h2
                        className={`mt-1.5 font-editorial text-lg font-bold ${
                          ach.unlocked ? 'text-white' : 'text-[#0B1B33]'
                        }`}
                      >
                        {ach.name}
                      </h2>
                      <p className={`mt-1 text-xs ${ach.unlocked ? 'text-slate-300' : 'text-[#475569]'}`}>
                        {ach.description}
                      </p>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className={ach.unlocked ? 'text-slate-300' : 'text-[#475569]'}>
                          {ach.progressCurrent} / {ach.progressTarget}
                        </span>
                        <span className="text-[#D4AF37] font-semibold">
                          +{ach.xpReward} XP · +{ach.reputationReward} Rep
                        </span>
                      </div>
                      <div className={`w-full h-1.5 overflow-hidden ${ach.unlocked ? 'bg-[#081529]' : 'bg-[#F8F6F0]'}`}>
                        <div
                          className={`h-full ${ach.unlocked ? 'bg-[#D4AF37]' : 'bg-[#1E40AF]'}`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  </EditorialCard>
                );
              })}
            </div>
          </>
        )}
      </div>
    </GameLayout>
  );
}

export function RecordsPage() {
  const { navigate } = useRouter();
  const [hq, setHq] = useState<FranchiseHeadquartersData | null>(null);
  const [hub, setHub] = useState<GameHubDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<FranchiseHeadquartersData>('/api/game/franchise'),
      apiRequest<GameHubDashboardData>('/api/game/hub'),
    ])
      .then(([hqData, hubData]) => {
        setHq(hqData);
        setHub(hubData);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <GameLayout title="Hall of Records">
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-3">
        {loading || !hq || !hub ? (
          <LoadingStateBlock label="Compiling franchise records..." />
        ) : (
          <>
            <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <EditorialCard dark className="p-4">
                <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                  Record Signing
                </p>
                <p className="mt-1 font-editorial text-lg font-bold text-white truncate">
                  {hq.financialSummary.highestSigningName || 'No Signings Yet'}
                </p>
                <p className="font-mono text-xs text-[#D4AF37] tabular-nums">
                  {hq.financialSummary.highestSigningPrice > 0
                    ? formatAuctionMoney(hq.financialSummary.highestSigningPrice, hq.financialSummary.currency)
                    : 'Complete an auction'}
                </p>
              </EditorialCard>
              <EditorialCard className="p-4">
                <p className="font-display-sans text-[10px] font-semibold uppercase tracking-wider text-[#1E40AF]">
                  Total Signings
                </p>
                <p className="mt-1 font-display-sans font-bold text-2xl text-[#0B1B33] tabular-nums">
                  {hq.squadRoster.length}
                </p>
              </EditorialCard>
              <EditorialCard className="p-4">
                <p className="font-display-sans text-[10px] font-semibold uppercase tracking-wider text-[#1E40AF]">
                  Completed Auctions
                </p>
                <p className="mt-1 font-display-sans font-bold text-2xl text-[#0B1B33] tabular-nums">
                  {hub.careerSummary.auctionsCompleted}
                </p>
              </EditorialCard>
            </div>

            <EditorialCard className="flex-1 min-h-0 flex flex-col overflow-hidden p-4">
              <div className="shrink-0 pb-2.5 border-b border-[#E2DDD3] flex items-center justify-between">
                <h2 className="font-editorial text-base font-bold text-[#0B1B33]">Top Signings Ledger</h2>
                <button
                  type="button"
                  onClick={() => navigate('/play')}
                  className="inline-flex items-center gap-1.5 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer"
                >
                  <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Auction</span>
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto hud-scroll divide-y divide-[#E2DDD3]">
                {hq.squadRoster.length === 0 ? (
                  <p className="py-4 text-xs text-[#475569]">No signings archived yet.</p>
                ) : (
                  [...hq.squadRoster]
                    .sort((a, b) => b.purchasePrice - a.purchasePrice)
                    .map((s, i) => (
                      <div key={`${s.auctionId}-${s.player.id}-${i}`} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-display-sans font-bold text-xs sm:text-sm text-[#0B1B33] truncate">
                            #{i + 1} · {s.player.fullName}
                          </p>
                          <p className="text-[11px] text-[#475569] truncate">
                            {s.player.primaryRole} · OVR {s.player.ratings.overallRating} · {s.auctionTitle}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-xs text-[#16A34A] tabular-nums shrink-0">
                          {formatAuctionMoney(s.purchasePrice, s.currency)}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </EditorialCard>
          </>
        )}
      </div>
    </GameLayout>
  );
}

export function ProfilePage() {
  const { player } = useAuth();
  const { navigate } = useRouter();
  const [showSetup, setShowSetup] = useState(false);
  const [rankProfile, setRankProfile] = useState<CompetitiveRankProfile | null>(null);

  useEffect(() => {
    apiRequest<{ profile: CompetitiveRankProfile }>('/api/competitive/rank')
      .then((res) => setRankProfile(res.profile))
      .catch(() => {});
  }, []);

  if (!player) return null;

  return (
    <GameLayout title="Owner Profile">
      {showSetup && (
        <OnboardingWizard
          initialStep={1}
          onComplete={() => setShowSetup(false)}
          onSkip={() => setShowSetup(false)}
        />
      )}

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2 sm:p-4">
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-2.5 sm:gap-3 overflow-y-auto lg:overflow-hidden hud-scroll">
          <EditorialCard dark className="lg:col-span-7 [@media(max-height:500px)]:col-span-7 min-h-0 p-3.5 sm:p-6 flex flex-col justify-between overflow-y-auto hud-scroll">
            <div>
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 bg-[#1E40AF] border-2 border-[#D4AF37] flex items-center justify-center text-[#D4AF37] shrink-0">
                  {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-6 h-6')}
                </div>
                <div className="min-w-0">
                  <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    1 · Owner Profile Standing
                  </p>
                  <h1 className="font-editorial text-xl sm:text-2xl font-bold text-white truncate">
                    {player.displayName}
                  </h1>
                  <p className="text-xs text-slate-300 truncate">{player.email}</p>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:text-sm border-t border-[#1F3352] pt-4">
                <div>
                  <dt className="text-[11px] text-slate-400">Franchise Identity</dt>
                  <dd className="font-display-sans font-semibold text-white mt-0.5 truncate">
                    {player.franchiseName || 'Not Configured'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Home City &amp; Region</dt>
                  <dd className="font-display-sans font-semibold text-white mt-0.5 truncate">
                    {player.franchiseCity || 'Global'} · {player.preferredRegion}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Owner Profile Level</dt>
                  <dd className="font-display-sans font-bold text-[#D4AF37] mt-0.5 tabular-nums">
                    Level {player.careerLevel} ({player.careerXp} XP)
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-400">Owner Reputation</dt>
                  <dd className="font-display-sans font-bold text-[#16A34A] mt-0.5 tabular-nums">
                    {player.reputationPoints} Points
                  </dd>
                </div>
              </dl>

              {player.bio && (
                <p className="mt-4 text-xs text-slate-300 bg-[#081529] border border-[#1F3352] p-3 leading-relaxed">
                  {player.bio}
                </p>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-[#1F3352] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[38px] sm:min-h-[40px] cursor-pointer"
              >
                <UserCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Settings &amp; Preferences</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSetup(true)}
                className="inline-flex items-center gap-2 rounded-md border border-white/30 hover:border-white text-white font-display-sans font-semibold text-xs px-3.5 min-h-[38px] sm:min-h-[40px] cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Club Onboarding</span>
              </button>
            </div>
          </EditorialCard>

          <EditorialCard className="lg:col-span-5 [@media(max-height:500px)]:col-span-5 min-h-0 flex flex-col p-3.5 sm:p-5 overflow-hidden">
            <div className="shrink-0 pb-2 border-b border-[#E2DDD3]">
              <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#1E40AF]">
                2 · Online Competitive Rank
              </p>
              <h2 className="font-editorial text-base sm:text-lg font-bold text-[#0B1B33]">
                {rankProfile
                  ? `${rankProfile.rankTier} ${rankProfile.division} · ${rankProfile.rankedRating} MMR`
                  : 'Loading Rank Tier...'}
              </h2>
              {rankProfile && (
                <p className="text-[11px] font-mono text-[#475569] tabular-nums mt-0.5">
                  {rankProfile.seasonCode} · {rankProfile.rankedWins}W-{rankProfile.rankedLosses}L · Streak{' '}
                  {rankProfile.winStreak} · Peak {rankProfile.peakRating}
                </p>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pt-2.5 space-y-2">
              <div className="p-2.5 bg-[#F8F6F0] border border-[#E2DDD3] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display-sans text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                    3 · Franchise Career &amp; Legacy
                  </p>
                  <p className="text-xs font-semibold text-[#0B1B33] truncate">
                    Multi-Season Saves, Trophies &amp; Retentions
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/career')}
                  className="bg-[#0B1B33] text-[#D4AF37] font-display-sans font-bold text-[11px] px-2.5 py-1.5 rounded cursor-pointer shrink-0"
                >
                  Open
                </button>
              </div>

              {[
                { label: 'Ranked Leaderboards', to: '/analytics', icon: BarChart2 },
                { label: 'Official Online Leagues', to: '/leagues', icon: Globe2 },
                { label: 'Franchise Headquarters', to: '/franchise', icon: Award },
                { label: 'Squad Roster & Medical', to: '/franchise/squad', icon: Trophy },
              ].map((link) => {
                const Icon = link.icon;
                return (
                  <button
                    key={link.to}
                    type="button"
                    onClick={() => navigate(link.to)}
                    className="w-full flex items-center justify-between rounded-md border border-[#E2DDD3] hover:border-[#0B1B33] bg-[#F8F6F0] px-3 min-h-[38px] text-xs font-display-sans font-semibold text-[#0B1B33] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-[#1E40AF]" aria-hidden="true" />
                      <span>{link.label}</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#475569]" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </EditorialCard>
        </div>
      </div>
    </GameLayout>
  );
}
