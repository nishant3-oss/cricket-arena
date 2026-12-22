import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, UserCheck } from 'lucide-react';
import type { PlayerRole, PublicPlayerProfile } from '../../types/domain.ts';

export type FeaturedShowcaseVariant = 'desktop' | 'portrait' | 'landscape';

const ROLE_PORTRAIT_FALLBACKS: Record<PlayerRole, string> = {
  Batter: '/src/assets/images/featured_batter_portrait_1797409191764.jpg',
  'Wicketkeeper Batter': '/src/assets/images/featured_batter_portrait_1797409191764.jpg',
  'Fast Bowler': '/src/assets/images/featured_bowler_portrait_1797409191786.jpg',
  'Spin Bowler': '/src/assets/images/featured_bowler_portrait_1797409191786.jpg',
  'Batting All-rounder': '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
  'Bowling All-rounder': '/src/assets/images/featured_allrounder_portrait_1797409192380.jpg',
};

function FeaturedPlayerPortrait({ player }: { player: PublicPlayerProfile }) {
  const roleFallback =
    ROLE_PORTRAIT_FALLBACKS[player.primaryRole] ??
    '/src/assets/images/featured_batter_portrait_1797409191764.jpg';
  const [src, setSrc] = useState<string>(player.photoUrl || roleFallback);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setSrc(player.photoUrl || roleFallback);
    setFailedAll(false);
  }, [player.id, player.photoUrl, roleFallback]);

  if (failedAll) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#13294B] to-[#081529] flex flex-col items-center justify-center text-[#D4AF37]">
        <span className="font-editorial text-3xl sm:text-4xl font-bold">
          {player.displayName.slice(0, 2).toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={player.fullName}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (src !== roleFallback) {
          setSrc(roleFallback);
        } else {
          setFailedAll(true);
        }
      }}
      className="w-full h-full object-cover object-top"
    />
  );
}

export function FeaturedPlayerShowcase({
  variant,
  players,
  activeIndex,
  onSelectIndex,
  onInspectPlayer,
  onOpenScouting,
}: {
  variant: FeaturedShowcaseVariant;
  players: PublicPlayerProfile[];
  activeIndex: number;
  onSelectIndex: (nextIndex: number) => void;
  onInspectPlayer: (playerId: string) => void;
  onOpenScouting: () => void;
}) {
  const touchStartX = useRef<number | null>(null);
  const activePlayer = players[activeIndex] ?? null;

  const cycle = (delta: number) => {
    if (players.length <= 1) return;
    onSelectIndex((activeIndex + delta + players.length) % players.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = touchStartX.current - endX;
    touchStartX.current = null;
    if (Math.abs(diff) > 34) {
      cycle(diff > 0 ? 1 : -1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      cycle(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      cycle(1);
    }
  };

  if (!activePlayer) {
    return (
      <section
        aria-label="Featured Player Showcase"
        className="bg-[#081529] border border-[#243B61] rounded-lg p-4 flex-1 min-h-0 flex flex-col items-center justify-center text-center"
      >
        <p className="font-editorial text-base font-bold text-white">Player Scouting Pool</p>
        <p className="mt-1 text-xs text-slate-300 max-w-xs">
          Published cricketers appear here once activated in Player Database.
        </p>
        <button
          type="button"
          onClick={onOpenScouting}
          className="mt-3 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-4 min-h-[36px] rounded-md cursor-pointer"
        >
          Open Scouting Center
        </button>
      </section>
    );
  }

  const isMarquee = activePlayer.market.playerTier === 'Elite';
  const indexLabel = `${String(activeIndex + 1).padStart(2, '0')}/${String(players.length).padStart(2, '0')}`;
  const secondaryRateLabel = activePlayer.primaryRole.includes('Bowler') ? 'Econ' : 'SR';
  const secondaryRateValue = activePlayer.primaryRole.includes('Bowler')
    ? activePlayer.form.careerEconomy.toFixed(2)
    : activePlayer.form.careerStrikeRate.toFixed(1);

  if (variant === 'portrait') {
    return (
      <section
        aria-label="Featured Player Showcase"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="shrink-0 bg-[#081529]/95 border border-[#243B61] rounded-lg overflow-hidden flex h-[150px] sm:h-[168px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
      >
        <div className="w-[106px] sm:w-[132px] h-full relative shrink-0 bg-[#0B1B33] overflow-hidden">
          <FeaturedPlayerPortrait player={activePlayer} />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-[#081529]/85 pointer-events-none"
          />
          <div className="absolute bottom-1.5 left-1.5 bg-[#081529]/90 border border-[#D4AF37]/60 rounded px-1.5 py-0.5 text-[10px] font-mono-data font-bold text-[#D4AF37] tabular-nums">
            {indexLabel}
          </div>
        </div>

        <div className="flex-1 min-w-0 p-2.5 flex flex-col justify-between gap-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-display-sans font-bold uppercase tracking-[0.1em] text-[#D4AF37] truncate">
                {isMarquee ? 'Marquee · ' : ''}
                {activePlayer.market.playerTier} · {activePlayer.nationality}
              </p>
              <h2 className="font-editorial text-base font-bold text-white truncate leading-tight">
                {activePlayer.fullName}
              </h2>
              <p className="text-[11px] font-display-sans text-slate-300 truncate">
                {activePlayer.primaryRole}
              </p>
            </div>

            <div className="bg-[#0E2240] border border-[#D4AF37]/75 rounded px-2 py-0.5 text-center shrink-0">
              <p className="text-[8px] font-display-sans uppercase tracking-wider text-[#D4AF37]">OVR</p>
              <p className="font-mono-data font-bold text-sm leading-none text-white tabular-nums">
                {activePlayer.ratings.overallRating}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-y border-[#1F3352] py-1 text-[10px] font-mono-data tabular-nums text-slate-200">
            <span>BAT {activePlayer.ratings.battingRating}</span>
            <span className="text-slate-500">·</span>
            <span>BOWL {activePlayer.ratings.bowlingRating}</span>
            <span className="text-slate-500">·</span>
            <span>FLD {activePlayer.ratings.fieldingRating}</span>
            <span className="text-slate-500">·</span>
            <span className="text-[#D4AF37]">
              {secondaryRateLabel} {secondaryRateValue}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onInspectPlayer(activePlayer.id)}
              className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-[11px] px-2.5 min-h-[32px] rounded whitespace-nowrap cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>Scouting Profile</span>
            </button>

            {players.length > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => cycle(-1)}
                  aria-label="Previous featured player"
                  className="min-h-[32px] min-w-[32px] bg-[#0E2240] border border-[#243B61] rounded text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => cycle(1)}
                  aria-label="Next featured player"
                  className="min-h-[32px] min-w-[32px] bg-[#0E2240] border border-[#243B61] rounded text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'landscape') {
    return (
      <section
        aria-label="Featured Player Showcase"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="flex-1 min-h-0 bg-[#081529]/95 border border-[#243B61] rounded-lg overflow-hidden flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
      >
        <div className="relative flex-1 min-h-0 bg-[#0B1B33] overflow-hidden">
          <FeaturedPlayerPortrait player={activePlayer} />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#081529] via-[#081529]/45 to-transparent pointer-events-none"
          />

          <div className="absolute top-2 inset-x-2 flex items-center justify-between gap-2">
            <span className="bg-[#081529]/85 border border-[#243B61] rounded px-1.5 py-0.5 text-[9px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] tabular-nums">
              {isMarquee ? 'Marquee · ' : 'Featured · '}
              {indexLabel}
            </span>
            {players.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => cycle(-1)}
                  aria-label="Previous featured player"
                  className="w-7 h-7 bg-[#081529]/85 border border-[#243B61] hover:border-[#D4AF37] rounded text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => cycle(1)}
                  aria-label="Next featured player"
                  className="w-7 h-7 bg-[#081529]/85 border border-[#243B61] hover:border-[#D4AF37] rounded text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="absolute bottom-1.5 inset-x-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[9px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37] truncate">
                {activePlayer.nationality} · {activePlayer.primaryRole}
              </p>
              <h2 className="font-editorial text-base font-bold text-white truncate leading-tight">
                {activePlayer.fullName}
              </h2>
            </div>
            <div className="bg-[#0E2240]/95 border border-[#D4AF37]/75 rounded px-1.5 py-0.5 text-center shrink-0">
              <span className="font-mono-data font-bold text-sm text-white tabular-nums">
                {activePlayer.ratings.overallRating}
              </span>
              <span className="block text-[8px] font-display-sans uppercase text-[#D4AF37] leading-none">
                OVR
              </span>
            </div>
          </div>
        </div>

        <div className="shrink-0 p-2 bg-[#081529] border-t border-[#1F3352] flex items-center justify-between gap-2">
          <div className="text-[10px] font-mono-data text-slate-200 tabular-nums truncate">
            BAT {activePlayer.ratings.battingRating} · BOWL {activePlayer.ratings.bowlingRating} · FLD{' '}
            {activePlayer.ratings.fieldingRating}
          </div>
          <button
            type="button"
            onClick={() => onInspectPlayer(activePlayer.id)}
            className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-[10px] px-2.5 min-h-[30px] rounded whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserCheck className="w-3 h-3 text-[#D4AF37]" aria-hidden="true" />
            <span>Profile</span>
          </button>
        </div>
      </section>
    );
  }

  // Desktop Showcase Variant
  return (
    <section
      aria-label="Featured Player Showcase"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="h-full min-h-0 bg-[#081529] border border-[#243B61] rounded-lg relative overflow-hidden flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
    >
      {/* Top Portrait Stage */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0B1B33]">
        <FeaturedPlayerPortrait player={activePlayer} />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#081529] via-[#081529]/35 to-transparent pointer-events-none"
        />

        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
          <span className="bg-[#081529]/90 border border-[#243B61] rounded px-2.5 py-1 text-[10px] font-display-sans font-bold uppercase tracking-[0.14em] text-[#D4AF37] tabular-nums">
            {isMarquee ? 'Marquee Showcase · ' : 'Featured · '}
            {indexLabel}
          </span>
          {players.length > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => cycle(-1)}
                aria-label="Previous featured player"
                className="w-8 h-8 bg-[#081529]/90 border border-[#243B61] hover:border-[#D4AF37] rounded text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => cycle(1)}
                aria-label="Next featured player"
                className="w-8 h-8 bg-[#081529]/90 border border-[#243B61] hover:border-[#D4AF37] rounded text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Broadcast Dossier */}
      <div className="shrink-0 p-3.5 bg-[#081529] flex flex-col gap-2.5 border-t border-[#1F3352]/70">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-display-sans font-bold uppercase tracking-[0.14em] text-[#D4AF37] truncate">
              {activePlayer.market.playerTier} Tier · {activePlayer.nationality} · {activePlayer.primaryRole}
            </p>
            <h2 className="mt-0.5 font-editorial text-xl xl:text-2xl font-bold text-white truncate leading-tight">
              {activePlayer.fullName}
            </h2>
          </div>

          <div className="bg-[#0E2240] border border-[#D4AF37]/80 rounded px-2.5 py-1 text-center shrink-0">
            <p className="text-[9px] font-display-sans uppercase tracking-wider text-[#D4AF37]">OVR</p>
            <p className="font-mono-data font-bold text-lg leading-none text-white tabular-nums">
              {activePlayer.ratings.overallRating}
            </p>
          </div>
        </div>

        {(activePlayer.description || activePlayer.biography) && (
          <p className="text-xs text-slate-300 leading-snug line-clamp-2">
            {activePlayer.description || activePlayer.biography}
          </p>
        )}

        {/* Rating Disciplines + Career Figures */}
        <div className="grid grid-cols-7 gap-1 border-y border-[#1F3352] py-1.5 text-center">
          <div>
            <p className="text-[9px] uppercase text-slate-400">BAT</p>
            <p className="font-mono-data font-bold text-xs text-white tabular-nums">
              {activePlayer.ratings.battingRating}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase text-slate-400">BOWL</p>
            <p className="font-mono-data font-bold text-xs text-white tabular-nums">
              {activePlayer.ratings.bowlingRating}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase text-slate-400">FLD</p>
            <p className="font-mono-data font-bold text-xs text-white tabular-nums">
              {activePlayer.ratings.fieldingRating}
            </p>
          </div>
          <div className="border-l border-[#1F3352]">
            <p className="text-[9px] uppercase text-slate-400">MAT</p>
            <p className="font-mono-data font-bold text-xs text-slate-200 tabular-nums">
              {activePlayer.form.careerMatches}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase text-slate-400">RUNS</p>
            <p className="font-mono-data font-bold text-xs text-slate-200 tabular-nums">
              {activePlayer.form.careerRuns.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase text-slate-400">WKTS</p>
            <p className="font-mono-data font-bold text-xs text-slate-200 tabular-nums">
              {activePlayer.form.careerWickets}
            </p>
          </div>
          <div>
            <p className="text-[9px] uppercase text-slate-400">{secondaryRateLabel}</p>
            <p className="font-mono-data font-bold text-xs text-[#D4AF37] tabular-nums">
              {secondaryRateValue}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onInspectPlayer(activePlayer.id)}
            className="inline-flex items-center gap-1.5 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-3.5 min-h-[36px] rounded whitespace-nowrap cursor-pointer transition-colors"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
            <span>Scouting Profile</span>
          </button>

          {players.length > 1 && (
            <div className="flex items-center gap-1.5">
              {players.map((fp, idx) => (
                <button
                  key={fp.id}
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  aria-label={`Show featured player ${fp.fullName}`}
                  className={`h-1.5 transition-all cursor-pointer ${
                    idx === activeIndex ? 'w-5 bg-[#D4AF37]' : 'w-2.5 bg-[#243B61] hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
