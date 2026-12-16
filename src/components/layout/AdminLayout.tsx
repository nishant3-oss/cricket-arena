import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bot,
  Building2,
  ClipboardList,
  Clock,
  Coins,
  Database,
  FileCheck2,
  Gavel,
  Globe2,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Shield,
  Sliders,
  Swords,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Link, useRouter } from '../../lib/router.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { BrandWordmark } from '../ui/BrandMark.tsx';
import { LoadingStateBlock } from '../ui/EditorialPrimitives.tsx';

interface AdminNavGroup {
  group: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    group: 'OVERVIEW',
    items: [
      { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    group: 'GAME MANAGEMENT',
    items: [
      { to: '/admin/players', label: 'Player Database', icon: Database },
      { to: '/admin/player-drafts', label: 'Player Drafts', icon: FileCheck2 },
      { to: '/admin/leagues', label: 'Leagues & Seasons', icon: Globe2 },
      { to: '/admin/franchises', label: 'Franchises & Teams', icon: Building2 },
      { to: '/admin/squad-management', label: 'Squad Compliance', icon: Users },
      { to: '/admin/auctions', label: 'Auction Management', icon: Gavel },
      { to: '/admin/auction-pacing', label: 'Auction Pacing & Analytics', icon: Clock },
      { to: '/admin/ai-management', label: 'AI Management', icon: Bot },
      { to: '/admin/challenges', label: 'Challenge Arena', icon: Swords },
      { to: '/admin/game-hub', label: 'Game Hub Config', icon: LayoutGrid },
      { to: '/admin/tournaments', label: 'Tournament Management', icon: Trophy },
    ],
  },
  {
    group: 'COMMUNITY',
    items: [
      { to: '/admin/users', label: 'Users', icon: Users },
      { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    ],
  },
  {
    group: 'GAME CONFIGURATION',
    items: [
      { to: '/admin/gameplay-systems', label: 'Gameplay Systems', icon: Activity },
      { to: '/admin/squad-rules', label: 'Squad & XI Rules', icon: Sliders },
      { to: '/admin/career-config', label: 'Career Progression', icon: TrendingUp },
      { to: '/admin/achievements', label: 'Achievements & Rewards', icon: Award },
      { to: '/admin/economy', label: 'Game Economy', icon: Coins },
      { to: '/admin/simulation', label: 'Match Simulation Settings', icon: Sliders },
    ],
  },
  {
    group: 'SYSTEM',
    items: [
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: ClipboardList },
      { to: '/admin/roles', label: 'Admin Roles & Permissions', icon: KeyRound },
      { to: '/admin/settings', label: 'General Settings', icon: Settings },
    ],
  },
];

export function AdminLayout({
  sectionTitle,
  breadcrumb,
  children,
}: {
  sectionTitle: string;
  breadcrumb: string;
  children: React.ReactNode;
}) {
  const { admin, adminLoading, logoutAdmin, persistenceMode } = useAuth();
  const { pathname, navigate } = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!adminLoading && !admin) {
      navigate('/admin/login', { replace: true });
    }
  }, [adminLoading, admin, navigate]);

  if (adminLoading) {
    return (
      <div className="min-h-screen bg-[#0B1B33] flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <LoadingStateBlock dark label="Verifying administrator security session..." />
        </div>
      </div>
    );
  }

  if (!admin) {
    return null;
  }

  const handleLogout = async () => {
    await logoutAdmin();
    navigate('/admin/login', { replace: true });
  };

  const renderNav = (onSelect?: () => void) => (
    <div className="space-y-6">
      {ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.group}>
          <p className="px-3 mb-2 font-display-sans text-[10px] font-bold tracking-[0.16em] text-slate-400">
            {group.group}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                pathname === item.to ||
                (item.to === '/admin/ai-management' && pathname.startsWith('/admin/ai-management/')) ||
                (item.to === '/admin/franchises' && pathname.startsWith('/admin/franchises/'));
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onSelect}
                  className={`flex items-center gap-2.5 px-3 py-2 text-xs font-display-sans font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#D4AF37] text-[#0B1B33] font-bold'
                      : 'text-slate-300 hover:bg-[#142642] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#1A2333] text-white flex">
      {/* Desktop Dedicated Admin Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0B1B33] border-r border-[#1F3352]">
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#1F3352]">
          <Link to="/admin" className="whitespace-nowrap shrink-0">
            <BrandWordmark dark compact />
          </Link>
        </div>

        <div className="px-4 py-3 border-b border-[#1F3352] bg-[#0E2240]">
          <div className="flex items-center gap-2 text-xs font-display-sans font-semibold text-[#D4AF37]">
            <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Admin Control Center</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-300 truncate">
            {admin.roleName} · {admin.email}
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto p-3" aria-label="Admin navigation">
          {renderNav()}
        </nav>

        <div className="p-3 border-t border-[#1F3352] text-[11px] text-slate-400 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>{persistenceMode === 'supabase' ? 'Supabase DB' : 'Dev Store'}</span>
          </span>
          <Link to="/" className="hover:text-[#D4AF37] transition-colors">
            Public Site
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex">
          <aside className="w-72 bg-[#0B1B33] border-r border-[#1F3352] flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#1F3352]">
              <BrandWordmark dark compact />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close admin menu"
                className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3">{renderNav(() => setDrawerOpen(false))}</nav>
          </aside>
          <button
            type="button"
            aria-label="Close drawer backdrop"
            className="flex-1"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Admin Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-[#0B1B33] border-b border-[#1F3352] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-xs font-display-sans text-slate-300 truncate">
              Control Center <span className="text-slate-500 mx-1">/</span>{' '}
              <span className="text-white font-semibold">{breadcrumb}</span>
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs font-display-sans text-[#D4AF37] font-semibold">
              {admin.fullName} ({admin.roleName})
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 border border-[#1F3352] hover:border-[#D4AF37] px-3 py-1.5 text-xs font-display-sans font-semibold text-slate-200 hover:text-[#D4AF37] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <div className="mb-7 pb-4 border-b border-[#293852] flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="font-display-sans text-[11px] font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
                Platform Governance
              </p>
              <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-bold text-white">
                {sectionTitle}
              </h1>
            </div>
            <p className="text-xs text-slate-400 font-display-sans">
              Server-Verified RBAC Active
            </p>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
