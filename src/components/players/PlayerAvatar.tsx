import React, { useEffect, useState } from 'react';
import type { PlayerRole, PlayerTier } from '../../types/domain.ts';

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PlayerAvatar({
  photoUrl,
  name,
  role,
  tier = 'Standard',
  size = 'md',
}: {
  photoUrl: string | null;
  name: string;
  role: PlayerRole;
  tier?: PlayerTier;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const dims = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-xs',
    lg: 'w-16 h-16 text-base',
    xl: 'w-24 h-24 text-xl',
  }[size];

  const accentBorder =
    tier === 'Elite'
      ? 'border-[#D4AF37]'
      : tier === 'Rare'
        ? 'border-[#3B82F6]'
        : 'border-[#1F3352]';

  const bgGradient =
    tier === 'Elite'
      ? 'from-[#0B1B33] to-[#23395B]'
      : tier === 'Rare'
        ? 'from-[#0B1B33] to-[#1E40AF]'
        : 'from-[#0B1B33] to-[#1A2333]';

  if (photoUrl && !imgError) {
    return (
      <div className={`${dims} shrink-0 rounded-md border ${accentBorder} bg-[#0B1B33] overflow-hidden`}>
        <img
          src={photoUrl}
          alt={name}
          decoding="async"
          loading="lazy"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const initials = getInitials(name);
  const roleShort =
    role === 'Batter'
      ? 'BAT'
      : role === 'Wicketkeeper Batter'
        ? 'WK'
        : role === 'Batting All-rounder' || role === 'Bowling All-rounder'
          ? 'AR'
          : role === 'Fast Bowler'
            ? 'PACE'
            : 'SPIN';

  return (
    <div
      className={`${dims} shrink-0 rounded-md border ${accentBorder} bg-gradient-to-br ${bgGradient} flex flex-col items-center justify-center relative overflow-hidden select-none`}
      aria-label={`${name} avatar`}
    >
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full opacity-15 pointer-events-none"
        aria-hidden="true"
      >
        <path d="M12 58c0-11 9-18 20-18s20 7 20 18" fill="#FFFFFF" />
        <circle cx="32" cy="24" r="10" fill="#FFFFFF" />
      </svg>
      <span className="relative z-10 font-editorial font-bold text-white tracking-wider leading-none">
        {initials}
      </span>
      {size !== 'sm' && (
        <span className="relative z-10 mt-1 text-[9px] font-display-sans font-semibold tracking-widest text-[#D4AF37] leading-none">
          {roleShort}
        </span>
      )}
    </div>
  );
}
