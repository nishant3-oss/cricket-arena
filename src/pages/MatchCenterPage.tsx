import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  FastForward,
  Flame,
  Pause,
  Play,
  Shield,
  SkipForward,
  Sliders,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { GameLayout, LandscapeRecommendedBanner } from '../components/layout/GameLayout.tsx';
import {
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { useRouter } from '../lib/router.tsx';
import { useGameSettings } from '../context/GameSettingsContext.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import { auctionSound } from '../lib/auctionAudio.ts';
import type {
  BattingApproach,
  BowlingApproach,
  MatchCenterState,
  MatchPresentationMode,
  TournamentRecord,
  TournamentRewardSummary,
} from '../types/domain.ts';

type MatchViewTab = 'scorecard' | 'commentary' | 'overs';

export function MatchCenterPage({ matchId }: { matchId: string }) {
  const { navigate } = useRouter();
  const { setActiveModeMeta } = useGameSettings();
  const [match, setMatch] = useState<MatchCenterState | null>(null);
  const [tournament, setTournament] = useState<TournamentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [activeInningsTab, setActiveInningsTab] = useState(1);
  const [viewTab, setViewTab] = useState<MatchViewTab>('scorecard');

  // Tactical adjustment state
  const [battingApproach, setBattingApproach] = useState<BattingApproach>('Balanced');
  const [bowlingApproach, setBowlingApproach] = useState<BowlingApproach>('Balanced');
  const [preferredBowlerId, setPreferredBowlerId] = useState<string>('');

  const loadMatch = useCallback(async () => {
    try {
      const res = await apiRequest<{ match: MatchCenterState; tournament: TournamentRecord }>(
        `/api/matches/${matchId}`,
      );
      setMatch(res.match);
      setTournament(res.tournament);
      if (res.match.innings.length > 0) {
        setActiveInningsTab(res.match.currentInningsNumber || res.match.innings.length);
      }
      if (res.match.userTactics) {
        setBattingApproach(res.match.userTactics.battingApproach);
        setBowlingApproach(res.match.userTactics.bowlingApproach);
        setPreferredBowlerId(res.match.userTactics.preferredNextBowlerId ?? '');
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load match center.',
      });
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setAutoPlay(false);
    void loadMatch();
  }, [loadMatch]);

  useEffect(() => {
    if (!match) return;
    setActiveModeMeta({
      mode: 'match',
      entityId: match.id,
      title: `${match.homeTeam.franchiseName} vs ${match.awayTeam.franchiseName}`,
      route: `/matches/${match.id}`,
      snapshot: { status: match.status, innings: match.currentInningsNumber },
    });
    return () => setActiveModeMeta(null);
  }, [match, setActiveModeMeta]);

  const runAction = useCallback(
    async (
      action: 'instant' | 'step_ball' | 'step_over' | 'step_innings' | 'set_mode' | 'set_tactics' | 'skip_to_end',
      opts?: { mode?: MatchPresentationMode },
    ) => {
      const wasScheduled = match?.status === 'scheduled';
      setActing(true);
      try {
        const res = await apiRequest<{
          match: MatchCenterState;
          tournament: TournamentRecord;
          rewardSummary: TournamentRewardSummary | null;
        }>(`/api/matches/${matchId}/simulate`, {
          method: 'POST',
          body: {
            action,
            mode: opts?.mode,
            tactics:
              action === 'set_tactics'
                ? {
                    battingApproach,
                    bowlingApproach,
                    preferredNextBowlerId: preferredBowlerId || null,
                  }
                : undefined,
          },
        });
        setMatch(res.match);
        setTournament(res.tournament);
        if (res.match.innings.length > 0) {
          setActiveInningsTab(res.match.currentInningsNumber || res.match.innings.length);
        }
        if (res.match.status === 'completed') {
          setAutoPlay(false);
          auctionSound.playVictoryFanfare();
        } else if (wasScheduled && action !== 'set_mode' && action !== 'set_tactics') {
          auctionSound.playMatchStart();
        } else if (action === 'step_ball' || action === 'step_over') {
          const ev = res.match.liveSnapshot?.latestEvent;
          if (ev?.isWicket) {
            auctionSound.playWicket();
          } else if (ev?.isBoundarySix) {
            auctionSound.playBoundarySix();
          } else if (ev?.isBoundaryFour) {
            auctionSound.playBoundaryFour();
          }
        }
        if (res.rewardSummary && !res.rewardSummary.alreadyClaimed && res.rewardSummary.xpGranted > 0) {
          setNotice({
            type: 'success',
            title: 'Match Rewards Earned',
            message: `+${res.rewardSummary.xpGranted} XP and +${res.rewardSummary.reputationGranted} Reputation (${res.rewardSummary.reason}).`,
          });
        } else if (action === 'set_tactics') {
          setNotice({
            type: 'success',
            message: 'Tactical instructions applied for upcoming overs.',
          });
        }
      } catch (err) {
        setAutoPlay(false);
        setNotice({
          type: 'error',
          message: err instanceof ApiError ? err.message : 'Unable to update match simulation.',
        });
      } finally {
        setActing(false);
      }
    },
    [match?.status, matchId, battingApproach, bowlingApproach, preferredBowlerId],
  );

  // Auto-play progression loop in live mode
  useEffect(() => {
    if (!autoPlay || !match || match.status === 'completed') return;
    const interval = window.setInterval(() => {
      if (acting) return;
      const stepAction =
        match.presentationMode === 'ball_by_ball' ? 'step_ball' : 'step_over';
      void runAction(stepAction);
    }, match.presentationMode === 'ball_by_ball' ? 850 : 1200);
    return () => window.clearInterval(interval);
  }, [autoPlay, match, acting, runAction]);

  const humanTeam = useMemo(() => {
    if (!match) return null;
    if (match.homeTeam.controllerType === 'human') return match.homeTeam;
    if (match.awayTeam.controllerType === 'human') return match.awayTeam;
    return null;
  }, [match]);

  const humanBowlers = useMemo(() => {
    if (!humanTeam) return [];
    return humanTeam.playingXI.filter((p) => p.isBowlingOption);
  }, [humanTeam]);

  const displayedInnings = useMemo(() => {
    if (!match || match.innings.length === 0) return null;
    return (
      match.innings.find((inn) => inn.inningsNumber === activeInningsTab) ??
      match.innings[match.innings.length - 1]
    );
  }, [match, activeInningsTab]);

  return (
    <GameLayout title="Match Center" hidePageHeader viewportLocked darkBackdrop>
      <div className="flex-1 min-h-0 flex flex-col bg-[#081529] text-white overflow-hidden">
        <LandscapeRecommendedBanner
          storageKey="match_center"
          message="Rotate to landscape for full broadcast scoreboard, live ball ticker, and tactical adjustments."
        />

        {loading || !match ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-md">
              <LoadingStateBlock dark label="Loading Match Broadcast & Lineups..." />
            </div>
          </div>
        ) : (
          <>
            {/* Top Broadcast Scoreboard Header */}
            <div className="shrink-0 bg-[#0B1B33] border-b border-[#1F3352] px-2.5 sm:px-6 lg:px-8 py-2 sm:py-3">
              <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/tournaments/${match.tournamentId}`)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#243B61] hover:border-[#D4AF37] px-2.5 sm:px-3 py-1.5 sm:py-2 min-h-[36px] text-xs font-display-sans font-semibold text-slate-200 shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tournament</span>
                  </button>
                  <div className="min-w-0">
                    <p className="font-display-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-[#D4AF37] truncate">
                      {match.tournamentName} · {match.stageLabel} · Match #{match.matchNumber} · {match.cricketFormat}
                    </p>
                    <h1 className="font-editorial text-base sm:text-2xl font-bold text-white truncate">
                      {match.homeTeam.franchiseName} vs {match.awayTeam.franchiseName}
                    </h1>
                    <p className="text-[11px] text-slate-400 truncate">
                      {match.venue.name}, {match.venue.city} · {match.pitchType} · {match.weatherCondition}
                    </p>
                  </div>
                </div>

                {/* Mode Switcher */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 rounded-md bg-[#081529] border border-[#1F3352] p-1">
                    {(
                      [
                        { key: 'instant', label: 'Instant Result' },
                        { key: 'over_by_over', label: 'Over-by-Over' },
                        { key: 'ball_by_ball', label: 'Ball-by-Ball' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => void runAction('set_mode', { mode: m.key })}
                        className={`px-2.5 py-1.5 rounded text-[11px] font-display-sans font-semibold whitespace-nowrap cursor-pointer ${
                          match.presentationMode === m.key
                            ? 'bg-[#D4AF37] text-[#0B1B33]'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {notice && (
              <div className="shrink-0 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 lg:px-8 pt-2 sm:pt-3">
                <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />
              </div>
            )}

            {/* Main Controlled Match Viewport */}
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll">
              <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 lg:px-8 py-2.5 sm:py-4 space-y-3 sm:space-y-4">
                {/* 1. SCHEDULED PRE-MATCH BRIEFING */}
                {match.status === 'scheduled' && (
                  <div className="space-y-3 sm:space-y-4">
                    <div className="rounded-lg bg-gradient-to-r from-[#0E2240] via-[#13294B] to-[#0E2240] border border-[#D4AF37]/60 p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
                      <div className="space-y-1">
                        <p className="font-display-sans text-[10px] sm:text-xs font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                          Pre-Match Briefing · {match.cricketFormat} Ruleset
                        </p>
                        <h2 className="font-editorial text-xl sm:text-2xl font-bold text-white">
                          Ready for Toss &amp; Opening Delivery
                        </h2>
                        <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                          Pitch Report: <strong className="text-white">{match.pitchType}</strong> (Pace{' '}
                          {match.venue.paceAssist.toFixed(2)}x · Spin {match.venue.spinAssist.toFixed(2)}x · Batting{' '}
                          {match.venue.battingEase.toFixed(2)}x). Weather:{' '}
                          <strong className="text-white">{match.weatherCondition}</strong>.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void runAction('step_ball')}
                          disabled={acting}
                          className="inline-flex items-center gap-1.5 sm:gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 sm:px-4 py-2 sm:py-3 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                        >
                          <Play className="w-4 h-4" aria-hidden="true" />
                          <span>Start Ball-by-Ball</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void runAction('step_over')}
                          disabled={acting}
                          className="inline-flex items-center gap-1.5 sm:gap-2 rounded-md bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs px-3.5 sm:px-4 py-2 sm:py-3 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                        >
                          <SkipForward className="w-4 h-4" aria-hidden="true" />
                          <span>Start Over-by-Over</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void runAction('instant')}
                          disabled={acting}
                          className="inline-flex items-center gap-1.5 sm:gap-2 rounded-md border border-white/35 hover:border-[#D4AF37] text-white font-display-sans font-semibold text-xs px-3.5 sm:px-4 py-2 sm:py-3 min-h-[38px] sm:min-h-[42px] cursor-pointer"
                        >
                          <Zap className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                          <span>Instant Sim</span>
                        </button>
                      </div>
                    </div>

                    {/* Pre-Match Tactics if User is Playing */}
                    {humanTeam && (
                      <TacticsCard
                        title={`Pre-Match Orders · ${humanTeam.franchiseName}`}
                        canAdjust={match.canAdjustTacticsNow}
                        battingApproach={battingApproach}
                        bowlingApproach={bowlingApproach}
                        preferredBowlerId={preferredBowlerId}
                        bowlers={humanBowlers}
                        acting={acting}
                        onChangeBatting={setBattingApproach}
                        onChangeBowling={setBowlingApproach}
                        onChangeBowler={setPreferredBowlerId}
                        onApply={() => void runAction('set_tactics')}
                      />
                    )}

                    {/* Playing XI Head-to-Head */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                      {[match.homeTeam, match.awayTeam].map((tm) => (
                        <div key={tm.teamKey} className="rounded-lg bg-[#0B1B33] border border-[#1F3352] p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                          <div className="flex items-center justify-between border-b border-[#1F3352] pb-2">
                            <div>
                              <p className="font-display-sans font-bold text-sm sm:text-base text-white">
                                {tm.franchiseName}
                                {tm.controllerType === 'human' && (
                                  <span className="ml-2 text-xs text-[#D4AF37]">· Your Club</span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {tm.city} · {tm.battingApproach} / {tm.bowlingApproach}
                              </p>
                            </div>
                            <div className="flex gap-3 font-mono-data text-xs tabular-nums">
                              <span className="text-[#D4AF37] font-bold">OVR {tm.overallRating}</span>
                              <span className="text-emerald-400">CHEM {tm.chemistryScore}</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                            {tm.playingXI.map((p) => (
                              <div
                                key={p.playerId}
                                className="flex items-center justify-between rounded bg-[#081529] px-2.5 py-1.5 border border-[#1F3352]"
                              >
                                <span className="truncate text-slate-200">
                                  <span className="font-mono-data text-slate-500 mr-1.5">{p.battingOrder}.</span>
                                  {p.displayName}
                                  {p.isCaptain ? ' (C)' : ''}
                                  {p.isWicketkeeper ? ' (WK)' : ''}
                                </span>
                                <span className="font-mono-data text-[#D4AF37] ml-2 shrink-0">
                                  {p.overallRating}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. LIVE OR COMPLETED BROADCAST STAGE */}
                {match.status !== 'scheduled' && (
                  <>
                    {/* Completed Match Result Banner */}
                    {match.status === 'completed' && (
                      <div className="rounded-lg bg-gradient-to-r from-[#13294B] via-[#0E2240] to-[#13294B] border border-[#D4AF37] p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
                        <div className="flex items-start sm:items-center gap-3">
                          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-md bg-[#D4AF37] text-[#0B1B33] flex items-center justify-center shrink-0">
                            <Trophy className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] sm:text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                              <span>Final Result</span>
                              {match.superOverPlayed && <span>· Super Over Thriller</span>}
                              {match.isResultLocked && <span>· Result Verified &amp; Locked</span>}
                            </div>
                            <h2 className="font-editorial text-lg sm:text-2xl font-bold text-white mt-0.5">
                              {match.resultSummary}
                            </h2>
                            {match.superOverSummary && (
                              <p className="text-xs text-amber-300 mt-0.5">{match.superOverSummary}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
                          {match.playerOfMatch && (
                            <div className="rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-xs">
                              <p className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                                Player of the Match
                              </p>
                              <p className="font-display-sans font-bold text-white">
                                {match.playerOfMatch.playerName} · {match.playerOfMatch.summary}
                              </p>
                            </div>
                          )}
                          {tournament?.nextPendingMatchId && (
                            <button
                              type="button"
                              onClick={() => navigate(`/matches/${tournament.nextPendingMatchId}`)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 min-h-[38px] cursor-pointer"
                            >
                              <span>Next Fixture</span>
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Live Scoreboard & Delivery Controls */}
                    {match.liveSnapshot && (
                      <div className="rounded-lg bg-[#0B1B33] border border-[#1F3352] p-3 sm:p-4 space-y-3 sm:space-y-4">
                        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-[#1F3352] pb-3">
                          <div>
                            <p className="text-[10px] sm:text-[11px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                              {match.tossWinnerName} won the toss &amp; chose to {match.tossDecision} · Innings{' '}
                              {match.liveSnapshot.inningsNumber}
                            </p>
                            <div className="mt-1 flex flex-wrap items-baseline gap-2.5 sm:gap-3 tabular-nums">
                              <span className="font-editorial text-xl sm:text-3xl font-bold text-white">
                                {match.liveSnapshot.battingTeamName}
                              </span>
                              <span className="font-mono-data text-2xl sm:text-4xl font-bold text-[#D4AF37]">
                                {match.liveSnapshot.scoreDisplay}
                              </span>
                              <span className="font-mono-data text-xs sm:text-sm text-slate-300">
                                ({match.liveSnapshot.oversDisplay} ov · RR {match.liveSnapshot.runRate.toFixed(2)})
                              </span>
                            </div>
                            {match.liveSnapshot.targetRuns !== null && (
                              <p className="mt-1 text-xs font-display-sans font-semibold text-sky-300 tabular-nums">
                                Target {match.liveSnapshot.targetRuns}
                                {match.liveSnapshot.runsNeeded !== null && match.liveSnapshot.runsNeeded > 0
                                  ? ` · Need ${match.liveSnapshot.runsNeeded} runs`
                                  : ''}
                                {match.liveSnapshot.ballsRemaining !== null
                                  ? ` off ${match.liveSnapshot.ballsRemaining} balls`
                                  : ''}
                                {match.liveSnapshot.requiredRunRate !== null
                                  ? ` · RRR ${match.liveSnapshot.requiredRunRate.toFixed(2)}`
                                  : ''}
                              </p>
                            )}
                          </div>

                          {/* Live Controls */}
                          {match.status !== 'completed' && (
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void runAction('step_ball')}
                                disabled={acting}
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3 sm:px-3.5 py-2 min-h-[38px] sm:min-h-[42px] cursor-pointer disabled:opacity-60"
                              >
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Next Ball</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void runAction('step_over')}
                                disabled={acting}
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold text-xs px-3 sm:px-3.5 py-2 min-h-[38px] sm:min-h-[42px] cursor-pointer disabled:opacity-60"
                              >
                                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Next Over</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void runAction('step_innings')}
                                disabled={acting}
                                className="inline-flex items-center gap-1.5 rounded-md border border-[#243B61] hover:border-[#D4AF37] text-white font-display-sans font-semibold text-xs px-2.5 sm:px-3 py-2 min-h-[38px] sm:min-h-[42px] cursor-pointer disabled:opacity-60"
                              >
                                <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Next Innings</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setAutoPlay((v) => !v)}
                                className={`inline-flex items-center gap-1.5 rounded-md font-display-sans font-semibold text-xs px-2.5 sm:px-3 py-2 min-h-[38px] sm:min-h-[42px] border cursor-pointer ${
                                  autoPlay
                                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                    : 'border-[#243B61] text-slate-200 hover:border-white'
                                }`}
                              >
                                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                                <span>{autoPlay ? 'Pause Auto' : 'Auto-Play'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void runAction('skip_to_end')}
                                disabled={acting}
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#081529] border border-[#D4AF37]/60 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1B33] font-display-sans font-bold text-xs px-2.5 sm:px-3 py-2 min-h-[38px] sm:min-h-[42px] cursor-pointer disabled:opacity-60"
                              >
                                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Finish Match</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Striker / Non-Striker / Bowler / Partnership Grid */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 text-xs tabular-nums">
                          <div className="rounded-md bg-[#081529] border border-[#1F3352] p-2.5 sm:p-3">
                            <p className="text-[10px] uppercase text-[#D4AF37] font-display-sans font-bold">
                              Striker
                            </p>
                            {match.liveSnapshot.striker ? (
                              <>
                                <p className="mt-0.5 sm:mt-1 font-display-sans font-bold text-xs sm:text-sm text-white truncate">
                                  {match.liveSnapshot.striker.playerName}*
                                </p>
                                <p className="mt-0.5 font-mono-data text-[11px] sm:text-xs text-slate-300">
                                  {match.liveSnapshot.striker.runs} ({match.liveSnapshot.striker.balls}) · 4s:{' '}
                                  {match.liveSnapshot.striker.fours} · 6s: {match.liveSnapshot.striker.sixes} · SR{' '}
                                  {match.liveSnapshot.striker.strikeRate}
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-slate-500">Innings Break</p>
                            )}
                          </div>

                          <div className="rounded-md bg-[#081529] border border-[#1F3352] p-2.5 sm:p-3">
                            <p className="text-[10px] uppercase text-slate-400 font-display-sans font-bold">
                              Non-Striker
                            </p>
                            {match.liveSnapshot.nonStriker ? (
                              <>
                                <p className="mt-0.5 sm:mt-1 font-display-sans font-bold text-xs sm:text-sm text-white truncate">
                                  {match.liveSnapshot.nonStriker.playerName}
                                </p>
                                <p className="mt-0.5 font-mono-data text-[11px] sm:text-xs text-slate-300">
                                  {match.liveSnapshot.nonStriker.runs} ({match.liveSnapshot.nonStriker.balls}) · SR{' '}
                                  {match.liveSnapshot.nonStriker.strikeRate}
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-slate-500">—</p>
                            )}
                          </div>

                          <div className="rounded-md bg-[#081529] border border-[#1F3352] p-2.5 sm:p-3">
                            <p className="text-[10px] uppercase text-sky-400 font-display-sans font-bold">
                              Current Bowler
                            </p>
                            {match.liveSnapshot.currentBowler ? (
                              <>
                                <p className="mt-0.5 sm:mt-1 font-display-sans font-bold text-xs sm:text-sm text-white truncate">
                                  {match.liveSnapshot.currentBowler.playerName}
                                </p>
                                <p className="mt-0.5 font-mono-data text-[11px] sm:text-xs text-slate-300">
                                  {match.liveSnapshot.currentBowler.oversDisplay}-{match.liveSnapshot.currentBowler.maidens}-
                                  {match.liveSnapshot.currentBowler.runsConceded}-{match.liveSnapshot.currentBowler.wickets} · Econ{' '}
                                  {match.liveSnapshot.currentBowler.economy}
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-slate-500">—</p>
                            )}
                          </div>

                          <div className="rounded-md bg-[#081529] border border-[#1F3352] p-2.5 sm:p-3">
                            <p className="text-[10px] uppercase text-emerald-400 font-display-sans font-bold">
                              Partnership
                            </p>
                            {match.liveSnapshot.currentPartnership ? (
                              <>
                                <p className="mt-0.5 sm:mt-1 font-mono-data font-bold text-xs sm:text-sm text-white">
                                  {match.liveSnapshot.currentPartnership.runs} runs (
                                  {match.liveSnapshot.currentPartnership.balls} balls)
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                                  {match.liveSnapshot.currentPartnership.batter1Name} &amp;{' '}
                                  {match.liveSnapshot.currentPartnership.batter2Name}
                                </p>
                              </>
                            ) : (
                              <p className="mt-1 text-slate-500">—</p>
                            )}
                          </div>
                        </div>

                        {/* Latest Delivery Highlight & Ball Timeline */}
                        {match.liveSnapshot.latestEvent && (
                          <div
                            className={`rounded-md p-2.5 sm:p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
                              match.liveSnapshot.latestEvent.isWicket
                                ? 'bg-[#EF4444]/15 border-[#EF4444]/60'
                                : match.liveSnapshot.latestEvent.isBoundarySix
                                ? 'bg-[#D4AF37]/15 border-[#D4AF37]'
                                : match.liveSnapshot.latestEvent.isBoundaryFour
                                ? 'bg-[#1E40AF]/25 border-[#3B82F6]/60'
                                : 'bg-[#081529] border-[#1F3352]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                              <span
                                className={`w-9 h-9 sm:w-10 sm:h-10 rounded flex items-center justify-center font-mono-data font-bold text-xs sm:text-sm shrink-0 ${
                                  match.liveSnapshot.latestEvent.isWicket
                                    ? 'bg-[#EF4444] text-white'
                                    : match.liveSnapshot.latestEvent.isBoundarySix
                                    ? 'bg-[#D4AF37] text-[#0B1B33]'
                                    : match.liveSnapshot.latestEvent.isBoundaryFour
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'bg-[#13294B] text-white'
                                }`}
                              >
                                {match.liveSnapshot.latestEvent.isWicket
                                  ? 'OUT'
                                  : match.liveSnapshot.latestEvent.isBoundarySix
                                  ? 'SIX'
                                  : match.liveSnapshot.latestEvent.isBoundaryFour
                                  ? 'FOUR'
                                  : match.liveSnapshot.latestEvent.runsBatter +
                                    match.liveSnapshot.latestEvent.runsExtras}
                              </span>
                              <div className="min-w-0">
                                <p className="font-mono-data text-[11px] text-[#D4AF37] truncate">
                                  Over {match.liveSnapshot.latestEvent.overBallLabel} ·{' '}
                                  {match.liveSnapshot.latestEvent.bowlerName} to{' '}
                                  {match.liveSnapshot.latestEvent.strikerName}
                                </p>
                                <p className="text-xs sm:text-sm text-white">
                                  {match.liveSnapshot.latestEvent.commentary}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 overflow-x-auto hud-scroll shrink-0">
                              {match.liveSnapshot.recentBalls.map((b) => {
                                const label = b.isWicket
                                  ? 'W'
                                  : b.extraType === 'wide'
                                  ? `${b.runsExtras}wd`
                                  : b.extraType === 'no_ball'
                                  ? `${b.runsBatter + b.runsExtras}nb`
                                  : String(b.runsBatter + b.runsExtras);
                                return (
                                  <span
                                    key={b.sequenceIndex}
                                    className={`min-w-[28px] h-7 px-1.5 rounded flex items-center justify-center font-mono-data text-[11px] font-bold ${
                                      b.isWicket
                                        ? 'bg-[#EF4444] text-white'
                                        : b.isBoundarySix
                                        ? 'bg-[#D4AF37] text-[#0B1B33]'
                                        : b.isBoundaryFour
                                        ? 'bg-[#1E40AF] text-white'
                                        : 'bg-[#13294B] text-slate-200'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Tactical Adjustments Panel */}
                    {humanTeam && match.status !== 'completed' && (
                      <TacticsCard
                        title={`Live Tactical Control · ${humanTeam.franchiseName}`}
                        canAdjust={match.canAdjustTacticsNow}
                        battingApproach={battingApproach}
                        bowlingApproach={bowlingApproach}
                        preferredBowlerId={preferredBowlerId}
                        bowlers={humanBowlers}
                        acting={acting}
                        onChangeBatting={setBattingApproach}
                        onChangeBowling={setBowlingApproach}
                        onChangeBowler={setPreferredBowlerId}
                        onApply={() => void runAction('set_tactics')}
                      />
                    )}

                    {/* Innings Selector & Detailed Match Tabs */}
                    {match.innings.length > 0 && displayedInnings && (
                      <div className="rounded-lg bg-[#0B1B33] border border-[#1F3352] p-3 sm:p-4 space-y-3 sm:space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-[#1F3352] pb-2.5 sm:pb-3">
                          <div className="flex items-center gap-1 rounded-md bg-[#081529] border border-[#1F3352] p-1 overflow-x-auto hud-scroll">
                            {match.innings.map((inn) => (
                              <button
                                key={inn.inningsNumber}
                                type="button"
                                onClick={() => setActiveInningsTab(inn.inningsNumber)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded text-xs font-display-sans font-semibold whitespace-nowrap cursor-pointer tabular-nums ${
                                  displayedInnings.inningsNumber === inn.inningsNumber
                                    ? 'bg-[#D4AF37] text-[#0B1B33]'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {inn.inningsNumber === 1
                                  ? '1st Inn'
                                  : inn.inningsNumber === 2
                                  ? '2nd Inn'
                                  : inn.inningsNumber === 3
                                  ? '3rd Inn'
                                  : '4th Inn'}{' '}
                                · {inn.battingTeamName} ({inn.totalRuns}/{inn.wicketsLost})
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1 rounded-md bg-[#081529] border border-[#1F3352] p-1 overflow-x-auto hud-scroll">
                            {(
                              [
                                { key: 'scorecard', label: 'Batting & Bowling' },
                                { key: 'commentary', label: 'Ball Commentary' },
                                { key: 'overs', label: 'Overs & FoW' },
                              ] as const
                            ).map((vt) => (
                              <button
                                key={vt.key}
                                type="button"
                                onClick={() => setViewTab(vt.key)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded text-xs font-display-sans font-semibold whitespace-nowrap cursor-pointer ${
                                  viewTab === vt.key
                                    ? 'bg-[#1E40AF] text-white'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {vt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {viewTab === 'scorecard' && (
                          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5">
                            {/* Batting Card */}
                            <div className="xl:col-span-7 overflow-x-auto">
                              <table className="w-full min-w-[460px] text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-[#081529] text-slate-400 font-display-sans uppercase text-[10px] border-b border-[#1F3352]">
                                    <th className="py-2 px-2.5">Batter</th>
                                    <th className="py-2 px-2.5">Dismissal</th>
                                    <th className="py-2 px-2.5 text-right">R</th>
                                    <th className="py-2 px-2.5 text-right">B</th>
                                    <th className="py-2 px-2.5 text-right">4s</th>
                                    <th className="py-2 px-2.5 text-right">6s</th>
                                    <th className="py-2 px-2.5 text-right">SR</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1F3352] tabular-nums">
                                  {displayedInnings.battingCard.map((b) => (
                                    <tr key={b.playerId} className="hover:bg-[#0E2240]">
                                      <td className="py-2 px-2.5 font-display-sans font-bold text-white">
                                        {b.playerName}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-300 text-[11px]">
                                        {b.dismissalText}
                                      </td>
                                      <td className="py-2 px-2.5 text-right font-mono-data font-bold text-[#D4AF37]">
                                        {b.runs}
                                      </td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{b.balls}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{b.fours}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{b.sixes}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{b.strikeRate}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              <div className="mt-2 px-2.5 py-2 bg-[#081529] border border-[#1F3352] flex flex-wrap justify-between text-xs text-slate-300 tabular-nums">
                                <span>
                                  Extras: {displayedInnings.extras.total} (wd {displayedInnings.extras.wides}, nb{' '}
                                  {displayedInnings.extras.noBalls}, b {displayedInnings.extras.byes}, lb{' '}
                                  {displayedInnings.extras.legByes})
                                </span>
                                <span className="font-mono-data font-bold text-white">
                                  Total: {displayedInnings.totalRuns}/{displayedInnings.wicketsLost} (
                                  {displayedInnings.oversDisplay} ov · RR {displayedInnings.runRate.toFixed(2)})
                                </span>
                              </div>
                            </div>

                            {/* Bowling Card */}
                            <div className="xl:col-span-5 overflow-x-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-[#081529] text-slate-400 font-display-sans uppercase text-[10px] border-b border-[#1F3352]">
                                    <th className="py-2 px-2.5">Bowler</th>
                                    <th className="py-2 px-2.5 text-right">O</th>
                                    <th className="py-2 px-2.5 text-right">M</th>
                                    <th className="py-2 px-2.5 text-right">R</th>
                                    <th className="py-2 px-2.5 text-right">W</th>
                                    <th className="py-2 px-2.5 text-right">Econ</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#1F3352] tabular-nums">
                                  {displayedInnings.bowlingCard.map((bw) => (
                                    <tr key={bw.playerId} className="hover:bg-[#0E2240]">
                                      <td className="py-2 px-2.5">
                                        <p className="font-display-sans font-bold text-white">{bw.playerName}</p>
                                        <p className="text-[10px] text-slate-400">{bw.bowlingStyle}</p>
                                      </td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{bw.oversDisplay}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{bw.maidens}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{bw.runsConceded}</td>
                                      <td className="py-2 px-2.5 text-right font-mono-data font-bold text-emerald-400">
                                        {bw.wickets}
                                      </td>
                                      <td className="py-2 px-2.5 text-right font-mono-data">{bw.economy}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {viewTab === 'commentary' && (
                          <div className="max-h-96 overflow-y-auto hud-scroll divide-y divide-[#1F3352] rounded-md bg-[#081529] border border-[#1F3352]">
                            {[...displayedInnings.deliveries]
                              .reverse()
                              .slice(0, 60)
                              .map((d) => (
                                <div key={d.sequenceIndex} className="p-2.5 sm:p-3 flex items-start gap-2.5 sm:gap-3 text-xs">
                                  <span className="font-mono-data font-bold text-[#D4AF37] w-10 sm:w-11 shrink-0 tabular-nums">
                                    {d.overBallLabel}
                                  </span>
                                  <span
                                    className={`w-7 h-6 rounded flex items-center justify-center font-mono-data font-bold shrink-0 ${
                                      d.isWicket
                                        ? 'bg-[#EF4444] text-white'
                                        : d.isBoundarySix
                                        ? 'bg-[#D4AF37] text-[#0B1B33]'
                                        : d.isBoundaryFour
                                        ? 'bg-[#1E40AF] text-white'
                                        : 'bg-[#13294B] text-slate-200'
                                    }`}
                                  >
                                    {d.isWicket ? 'W' : d.runsBatter + d.runsExtras}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-slate-200">{d.commentary}</p>
                                    <p className="text-[11px] text-slate-400 mt-0.5 font-mono-data tabular-nums">
                                      Score: {d.cumulativeRuns}/{d.cumulativeWickets}
                                    </p>
                                  </div>
                                </div>
                              ))}
                          </div>
                        )}

                        {viewTab === 'overs' && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
                            <div className="rounded-md bg-[#081529] border border-[#1F3352] p-3 max-h-80 overflow-y-auto hud-scroll divide-y divide-[#1F3352]">
                              <p className="font-display-sans text-xs font-bold uppercase text-[#D4AF37] pb-2">
                                Over-by-Over Ledger
                              </p>
                              {displayedInnings.overs.map((ov) => (
                                <div key={ov.overNumber} className="py-2 flex items-center justify-between gap-3 text-xs">
                                  <div>
                                    <span className="font-mono-data font-bold text-white mr-2">
                                      Ov {ov.overNumber}
                                    </span>
                                    <span className="text-slate-400">{ov.bowlerName}</span>
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {ov.ballLabels.map((lbl, i) => (
                                        <span
                                          key={i}
                                          className="px-1.5 py-0.5 rounded bg-[#13294B] font-mono-data text-[10px] text-slate-200"
                                        >
                                          {lbl}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                  <span className="font-mono-data font-bold text-[#D4AF37] shrink-0 tabular-nums">
                                    {ov.runsInOver} runs · {ov.scoreAfterOver}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="space-y-3 sm:space-y-4">
                              <div className="rounded-md bg-[#081529] border border-[#1F3352] p-3">
                                <p className="font-display-sans text-xs font-bold uppercase text-[#D4AF37] pb-2 border-b border-[#1F3352]">
                                  Fall of Wickets
                                </p>
                                {displayedInnings.fallOfWickets.length === 0 ? (
                                  <p className="py-3 text-xs text-slate-400">No wickets fallen yet.</p>
                                ) : (
                                  <div className="divide-y divide-[#1F3352] text-xs">
                                    {displayedInnings.fallOfWickets.map((fw) => (
                                      <div key={fw.wicketNumber} className="py-1.5 flex justify-between gap-2">
                                        <span className="text-slate-200">
                                          {fw.wicketNumber}-{fw.scoreAtFall} ({fw.playerName}, {fw.oversDisplay} ov)
                                        </span>
                                        <span className="text-slate-400 text-[11px]">{fw.dismissalText}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-md bg-[#081529] border border-[#1F3352] p-3">
                                <p className="font-display-sans text-xs font-bold uppercase text-emerald-400 pb-2 border-b border-[#1F3352]">
                                  Partnerships
                                </p>
                                <div className="divide-y divide-[#1F3352] text-xs tabular-nums">
                                  {displayedInnings.partnerships.map((pt) => (
                                    <div key={pt.wicketNumber} className="py-1.5 flex justify-between gap-2">
                                      <span className="text-slate-200">
                                        {pt.batter1Name} &amp; {pt.batter2Name}
                                      </span>
                                      <span className="font-mono-data font-bold text-white">
                                        {pt.runs} ({pt.balls})
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </GameLayout>
  );
}

function TacticsCard({
  title,
  canAdjust,
  battingApproach,
  bowlingApproach,
  preferredBowlerId,
  bowlers,
  acting,
  onChangeBatting,
  onChangeBowling,
  onChangeBowler,
  onApply,
}: {
  title: string;
  canAdjust: boolean;
  battingApproach: BattingApproach;
  bowlingApproach: BowlingApproach;
  preferredBowlerId: string;
  bowlers: MatchCenterState['homeTeam']['playingXI'];
  acting: boolean;
  onChangeBatting: (val: BattingApproach) => void;
  onChangeBowling: (val: BowlingApproach) => void;
  onChangeBowler: (val: string) => void;
  onApply: () => void;
}) {
  return (
    <div className="rounded-lg bg-[#0B1B33] border border-[#1F3352] p-3 sm:p-4 space-y-2.5 sm:space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F3352] pb-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
          <h3 className="font-display-sans font-bold text-xs uppercase tracking-wider text-white">
            {title}
          </h3>
        </div>
        <span className={`text-[11px] font-display-sans ${canAdjust ? 'text-emerald-400' : 'text-amber-300'}`}>
          {canAdjust
            ? 'Tactics open for upcoming overs'
            : 'Mid-over lock: tactical adjustments unlock at the end of this over'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 text-xs items-end">
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Batting Approach</label>
          <select
            disabled={!canAdjust}
            value={battingApproach}
            onChange={(e) => onChangeBatting(e.target.value as BattingApproach)}
            className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white disabled:opacity-50"
          >
            <option value="Aggressive">Aggressive (Power Hitting)</option>
            <option value="Balanced">Balanced (Natural Tempo)</option>
            <option value="Conservative">Conservative (Wicket Preservation)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Bowling Approach</label>
          <select
            disabled={!canAdjust}
            value={bowlingApproach}
            onChange={(e) => onChangeBowling(e.target.value as BowlingApproach)}
            className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white disabled:opacity-50"
          >
            <option value="Balanced">Balanced Attack</option>
            <option value="Pace-focused">Pace-focused (Seam &amp; Bounce)</option>
            <option value="Spin-focused">Spin-focused (Choke &amp; Flight)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Preferred Next Bowler</label>
          <select
            disabled={!canAdjust}
            value={preferredBowlerId}
            onChange={(e) => onChangeBowler(e.target.value)}
            className="w-full rounded-md bg-[#081529] border border-[#243B61] px-3 py-2 text-white disabled:opacity-50"
          >
            <option value="">Captain&apos;s Auto Rotation</option>
            {bowlers.map((b) => (
              <option key={b.playerId} value={b.playerId}>
                {b.displayName} ({b.bowlingStyle})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={!canAdjust || acting}
          onClick={onApply}
          className="rounded-md bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-45 text-[#0B1B33] font-display-sans font-bold text-xs py-2.5 px-4 min-h-[38px] cursor-pointer"
        >
          Apply Tactical Orders
        </button>
      </div>
    </div>
  );
}
