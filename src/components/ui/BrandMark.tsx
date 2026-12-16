import React from 'react';

export function BrandWordmark({
  dark = false,
  compact = false,
}: {
  dark?: boolean;
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width={compact ? 22 : 26}
        height={compact ? 22 : 26}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M5 12L9.5 19H22.5L27 12L21 15.5L16 8L11 15.5L5 12Z"
          fill="#D4AF37"
        />
        <rect x="8.5" y="21" width="15" height="2.4" rx="1" fill="#D4AF37" />
        <path
          d="M16 4L17.2 6.2L16 7.4L14.8 6.2L16 4Z"
          fill="#D4AF37"
        />
      </svg>
      <span
        className={`font-editorial font-bold tracking-tight ${
          compact ? 'text-base' : 'text-lg sm:text-xl'
        } ${dark ? 'text-white' : 'text-[#0B1B33]'}`}
      >
        Cricket Auction <span className="text-[#D4AF37]">Arena</span>
      </span>
    </span>
  );
}

export function HeroEditorialIllustration() {
  return (
    <div className="relative w-full h-full min-h-[360px] lg:min-h-[480px] bg-[#0B1B33] overflow-hidden border border-[#1E2E48] flex flex-col justify-between p-8 sm:p-10">
      {/* Subtle architectural stadium floodlight arcs */}
      <svg
        viewBox="0 0 640 480"
        className="absolute inset-0 w-full h-full object-cover opacity-90 pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="stadiumGlow" cx="65%" cy="22%" r="68%">
            <stop offset="0%" stopColor="#1E40AF" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#0B1B33" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#060F1F" stopOpacity="1" />
          </radialGradient>
          <linearGradient id="goldRibbon" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.05" />
            <stop offset="50%" stopColor="#D4AF37" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#F5D77F" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <rect width="640" height="480" fill="url(#stadiumGlow)" />
        {/* Architectural bowl arcs */}
        <ellipse cx="320" cy="430" rx="340" ry="150" stroke="#D4AF37" strokeOpacity="0.22" strokeWidth="1" fill="none" />
        <ellipse cx="320" cy="430" rx="260" ry="110" stroke="#FFFFFF" strokeOpacity="0.12" strokeWidth="1" fill="none" />
        <ellipse cx="320" cy="430" rx="170" ry="68" stroke="#D4AF37" strokeOpacity="0.35" strokeWidth="1.2" fill="none" />
        {/* Diagonal editorial gold band inspired by style guide */}
        <polygon points="360,480 495,0 545,0 415,480" fill="url(#goldRibbon)" />
        {/* Cricket stumps + leather seam crest */}
        <g transform="translate(425, 118)" opacity="0.92">
          <rect x="0" y="24" width="6" height="128" rx="2" fill="#E2DDD3" fillOpacity="0.88" />
          <rect x="20" y="24" width="6" height="128" rx="2" fill="#E2DDD3" fillOpacity="0.88" />
          <rect x="40" y="24" width="6" height="128" rx="2" fill="#E2DDD3" fillOpacity="0.88" />
          <rect x="-2" y="18" width="23" height="5" rx="2" fill="#D4AF37" />
          <rect x="25" y="18" width="23" height="5" rx="2" fill="#D4AF37" />
          <circle cx="92" cy="112" r="24" fill="#991B1B" stroke="#D4AF37" strokeWidth="1.5" />
          <path d="M75 96 C90 112, 90 112, 109 128" stroke="#F8F6F0" strokeWidth="1.5" strokeDasharray="3 3" fill="none" />
        </g>
        {/* Auction gavel silhouette */}
        <g transform="translate(80, 128)" opacity="0.22">
          <rect x="0" y="0" width="54" height="22" rx="3" transform="rotate(-25 27 11)" fill="#D4AF37" />
          <rect x="24" y="16" width="8" height="72" rx="3" transform="rotate(-25 24 16)" fill="#FFFFFF" />
        </g>
      </svg>

      {/* Top Editorial Kicker inside card */}
      <div className="relative z-10 flex items-center justify-between text-xs font-display-sans tracking-wider uppercase text-[#D4AF37]">
        <span>Inaugural Franchise Edition</span>
        <span className="text-white/60 tabular-nums">Season I · Global Circuit</span>
      </div>

      {/* Center Sample Auction Ledger Preview (Editorial Magazine Table) */}
      <div className="relative z-10 my-6 bg-[#0E2240]/90 border border-white/15 p-5 sm:p-6">
        <div className="flex items-baseline justify-between border-b border-white/10 pb-3 mb-4">
          <div>
            <p className="text-[11px] font-display-sans uppercase tracking-wider text-[#D4AF37]">
              Auction Room Preview
            </p>
            <h3 className="font-editorial text-xl text-white mt-0.5">
              Marquee All-Rounder Lot
            </h3>
          </div>
          <span className="text-xs font-display-sans text-white/75 tabular-nums">
            Base Price · A$450K
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4 text-left border-b border-white/10 pb-4 mb-4">
          <div>
            <p className="text-[11px] text-white/60 uppercase font-display-sans">Batting</p>
            <p className="font-display-sans font-bold text-lg text-white tabular-nums mt-0.5">91</p>
          </div>
          <div>
            <p className="text-[11px] text-white/60 uppercase font-display-sans">Bowling</p>
            <p className="font-display-sans font-bold text-lg text-white tabular-nums mt-0.5">86</p>
          </div>
          <div>
            <p className="text-[11px] text-white/60 uppercase font-display-sans">OVR Rating</p>
            <p className="font-display-sans font-bold text-lg text-[#D4AF37] tabular-nums mt-0.5">90</p>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-white/75">
          <span>6 Competing Franchises</span>
          <span className="text-[#D4AF37] font-display-sans font-semibold">Phase 03 Engine Ready</span>
        </div>
      </div>

      {/* Bottom editorial caption */}
      <div className="relative z-10 flex items-center justify-between text-xs text-white/70 border-t border-white/10 pt-4">
        <span>Editorial Cricket Strategy</span>
        <span className="font-display-sans text-white/90">Purse · Squad · Trophy</span>
      </div>
    </div>
  );
}
