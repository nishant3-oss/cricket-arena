import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Building2,
  ClipboardList,
  Coins,
  FileText,
  History,
  Sliders,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useRouter } from '../../lib/router.tsx';
import { renderFranchiseEmblemIcon } from '../game/OnboardingWizard.tsx';

const HQ_TABS = [
  { to: '/franchise', label: 'Overview', icon: Building2 },
  { to: '/franchise/squad', label: 'Squad Roster', icon: Users },
  { to: '/franchise/playing-xi', label: 'Playing XI', icon: ClipboardList },
  { to: '/franchise/training', label: 'Training & Medical', icon: Activity },
  { to: '/franchise/facilities', label: 'Facilities', icon: Wrench },
  { to: '/franchise/contracts', label: 'Contracts', icon: FileText },
  { to: '/franchise/strategy', label: 'Strategy & Chemistry', icon: Sliders },
  { to: '/franchise/finances', label: 'Finances', icon: Coins },
  { to: '/franchise/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/franchise/history', label: 'History', icon: History },
] as const;

export function FranchiseHqHeader({
  leagueLabel,
  rightMeta,
}: {
  leagueLabel?: string;
  rightMeta?: React.ReactNode;
}) {
  const { player } = useAuth();
  const { pathname, navigate } = useRouter();

  if (!player) return null;

  return (
    <div className="shrink-0 bg-[#0B1B33] text-white border border-[#1F3352] rounded-lg overflow-hidden">
      <div className="relative">
        <img
          src="/src/assets/images/hq_boardroom_warroom_1797259582025.jpg"
          alt="Franchise executive war room"
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <div className="relative p-2.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-md bg-[#1E40AF] border-2 border-[#D4AF37] flex items-center justify-center text-[#D4AF37] shrink-0">
              {renderFranchiseEmblemIcon(player.franchiseEmblem || 'crown', 'w-4 h-4 sm:w-6 sm:h-6')}
            </div>
            <div className="min-w-0">
              <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37] truncate">
                Franchise HQ · {leagueLabel || player.preferredRegion}
              </p>
              <h2 className="font-editorial text-base sm:text-xl font-bold text-white truncate">
                {player.franchiseName || 'Unchartered Franchise'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate hidden sm:block">
                {player.franchiseCity || 'Home City'} ·{' '}
                {player.franchiseTagline || 'Own the Team. Control the Auction. Claim the Trophy.'}
              </p>
            </div>
          </div>
          {rightMeta && <div className="shrink-0">{rightMeta}</div>}
        </div>
      </div>

      {/* Horizontal HQ Navigation */}
      <nav
        aria-label="Franchise Headquarters sections"
        className="bg-[#081529] border-t border-[#1F3352] px-2 sm:px-3 py-1 flex items-center gap-1 overflow-x-auto hud-scroll"
      >
        {HQ_TABS.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === '/franchise'
              ? pathname === '/franchise'
              : pathname === item.to ||
                pathname.startsWith(`${item.to}/`) ||
                (item.to === '/franchise/squad' && pathname === '/squad');
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-md text-[11px] font-display-sans font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#D4AF37] text-[#0B1B33]'
                  : 'text-slate-300 hover:bg-[#13294B] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
