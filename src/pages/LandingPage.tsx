import React from 'react';
import {
  ArrowRight,
  Award,
  Compass,
  Gavel,
  Globe2,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { BrandWordmark, HeroEditorialIllustration } from '../components/ui/BrandMark.tsx';
import { EditorialCard, SectionHeading } from '../components/ui/EditorialPrimitives.tsx';
import { GAME_HOW_IT_WORKS, GLOBAL_LEAGUES_PREVIEW } from '../data/phase01Catalog.ts';

export function LandingPage() {
  const { player, persistenceMode } = useAuth();
  const { navigate } = useRouter();

  return (
    <div className="min-h-screen bg-[#F8F6F0] text-[#1A2333] flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-[#F8F6F0]/95 backdrop-blur-sm border-b border-[#E2DDD3]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <BrandWordmark />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-display-sans font-medium text-[#475569]">
            <a
              href="#features"
              className="hover:text-[#0B1B33] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#0B1B33] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#leagues"
              className="hover:text-[#0B1B33] transition-colors whitespace-nowrap shrink-0"
            >
              Leagues
            </a>
            <Link
              to={player ? '/home' : '/login'}
              className="hover:text-[#0B1B33] transition-colors whitespace-nowrap shrink-0"
            >
              {player ? 'Dashboard' : 'Sign In'}
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => navigate(player ? '/home' : '/register')}
              className="inline-flex items-center gap-2 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-xs sm:text-sm px-4 py-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{player ? 'Enter Clubroom' : 'Start Your Career'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.16em] text-[#1E40AF] mb-4">
                  Cricket Franchise &amp; Auction Simulation
                </p>
                <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.5rem] font-bold text-[#0B1B33] leading-[1.08] tracking-tight text-balance">
                  Own the Team. Control the Auction. Claim the Trophy.
                </h1>
                <p className="mt-6 text-base sm:text-lg text-[#475569] leading-relaxed max-w-xl">
                  Step into the boardroom of international franchise cricket. Scout global talent,
                  command high-stakes player auctions against tactical AI rivals, balance overseas
                  quotas, and guide your club through championship seasons.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate(player ? '/home' : '/register')}
                    className="inline-flex items-center gap-2.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-sm px-6 py-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{player ? 'Continue Your Career' : 'Start Your Career'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <a
                    href="#leagues"
                    className="inline-flex items-center gap-2 border border-[#0B1B33]/30 hover:border-[#0B1B33] bg-white text-[#0B1B33] font-display-sans font-semibold text-sm px-6 py-3.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Explore Leagues</span>
                  </a>
                </div>
              </div>

              {/* Clean unboxed editorial metadata strip */}
              <div className="mt-10 pt-6 border-t border-[#E2DDD3] grid grid-cols-3 gap-6">
                <div>
                  <p className="font-display-sans font-bold text-xl sm:text-2xl text-[#0B1B33] tabular-nums">
                    6
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">Global League Tiers</p>
                </div>
                <div>
                  <p className="font-display-sans font-bold text-xl sm:text-2xl text-[#0B1B33] tabular-nums">
                    100 Cr
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">Top Circuit Purse Cap</p>
                </div>
                <div>
                  <p className="font-display-sans font-bold text-xl sm:text-2xl text-[#0B1B33] tabular-nums">
                    XI
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">Tactical Matchday Selection</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <HeroEditorialIllustration />
            </div>
          </div>
        </section>

        {/* Feature Highlights — Asymmetric Editorial Bento */}
        <section id="features" className="bg-white border-y border-[#E2DDD3] py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              kicker="The Ownership Mandate"
              title="Built for Tactical Cricket Minds"
              description="Every decision in the auction room echoes across the season. Balance marquee star power with specialist depth and financial discipline."
            />

            <div className="mt-10 grid grid-cols-1 md:grid-cols-12 gap-6">
              <EditorialCard className="md:col-span-7 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <Gavel className="w-5 h-5 text-[#1E40AF]" aria-hidden="true" />
                    <span className="font-display-sans text-xs uppercase tracking-wider text-[#475569]">
                      Auction Room Strategy
                    </span>
                  </div>
                  <h3 className="font-editorial text-2xl font-bold text-[#0B1B33]">
                    High-Tension Bidding &amp; Purse Discipline
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-[#475569] leading-relaxed">
                    Navigate marquee sets, capped specialists, and accelerated uncapped rounds.
                    Track rival franchise purses in real time, exercise Right-to-Match cards, and
                    refuse overpaying when a bidding war threatens your middle-order depth.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-[#E2DDD3] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]">
                  <span>Dynamic Bid Increments</span>
                  <span aria-hidden="true">·</span>
                  <span>Right-to-Match Logic</span>
                  <span aria-hidden="true">·</span>
                  <span>AI Owner Archetypes</span>
                </div>
              </EditorialCard>

              <EditorialCard dark className="md:col-span-5 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <Users className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                    <span className="font-display-sans text-xs uppercase tracking-wider text-[#D4AF37]">
                      Squad Architecture
                    </span>
                  </div>
                  <h3 className="font-editorial text-2xl font-bold text-white">
                    Playing XI &amp; Overseas Quotas
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                    Construct balanced 18-to-25 player rosters while respecting strict overseas
                    limits, wicketkeeper coverage, powerplay strike bowlers, and death-over
                    finishers.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-white/10 text-xs text-slate-300">
                  Condition-aware tactics across pace, spin, and batting decks
                </div>
              </EditorialCard>

              <EditorialCard className="md:col-span-5 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <Trophy className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                    <span className="font-display-sans text-xs uppercase tracking-wider text-[#475569]">
                      Tournament Simulation
                    </span>
                  </div>
                  <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">
                    Full-Season Tables &amp; Playoffs
                  </h3>
                  <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                    Compete across double round-robin fixtures, Net Run Rate tiebreakers, and
                    Qualifier/Eliminator finals to hoist championship silverware.
                  </p>
                </div>
              </EditorialCard>

              <EditorialCard className="md:col-span-7 p-7 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <Award className="w-5 h-5 text-[#1E40AF]" aria-hidden="true" />
                    <span className="font-display-sans text-xs uppercase tracking-wider text-[#475569]">
                      Owner Progression
                    </span>
                  </div>
                  <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">
                    Build Reputation Across Global Circuits
                  </h3>
                  <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                    Begin your career in starter domestic leagues, earn reputation through smart
                    acquisitions and playoff finishes, and unlock premier global T20 franchises.
                  </p>
                </div>
              </EditorialCard>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <SectionHeading
            kicker="Career Progression"
            title="From Franchise Charter to Championship Silverware"
            description="Four structured pillars define every season inside Cricket Auction Arena."
          />

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {GAME_HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="border-t-2 border-[#0B1B33] pt-5">
                <p className="font-display-sans font-bold text-xs tracking-widest text-[#D4AF37]">
                  CHAPTER {item.step}
                </p>
                <h3 className="mt-2 font-editorial text-xl font-bold text-[#0B1B33]">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Global League Ecosystem Preview */}
        <section id="leagues" className="bg-[#0B1B33] text-white py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              dark
              kicker="League Ecosystem"
              title="Six Franchise Circuits Await Your Bid"
              description="Each cricket circuit enforces distinct purse regulations, overseas quotas, and qualification standards."
              action={
                <button
                  type="button"
                  onClick={() => navigate(player ? '/leagues' : '/register')}
                  className="inline-flex items-center gap-2 border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1B33] font-display-sans font-semibold text-xs px-4 py-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Globe2 className="w-4 h-4" aria-hidden="true" />
                  <span>{player ? 'Open League Directory' : 'Claim Starter Charter'}</span>
                </button>
              }
            />

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {GLOBAL_LEAGUES_PREVIEW.map((league) => (
                <div
                  key={league.id}
                  className="bg-[#101F36] border border-[#1F3352] p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs font-display-sans">
                      <span className="text-[#D4AF37] font-semibold tracking-wider uppercase">
                        {league.code} · {league.country}
                      </span>
                      <span
                        className={
                          league.status === 'Starter'
                            ? 'text-[#16A34A] font-semibold uppercase'
                            : 'text-slate-400 uppercase'
                        }
                      >
                        {league.status === 'Starter'
                          ? 'Starter Unlocked'
                          : `Unlock Lv. ${league.unlockedAtLevel}`}
                      </span>
                    </div>
                    <h3 className="mt-3 font-editorial text-xl font-bold text-white">
                      {league.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">{league.tier}</p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[#1F3352] space-y-1 text-xs text-slate-300 tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Purse Cap</span>
                      <span className="font-display-sans font-semibold text-white">
                        {league.purseLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Roster Rules</span>
                      <span className="text-slate-200">{league.squadRule}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final Call to Action */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="bg-white border border-[#E2DDD3] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-2xl">
              <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#1E40AF]">
                Begin Your Ownership Charter
              </p>
              <h2 className="mt-2 font-editorial text-3xl sm:text-4xl font-bold text-[#0B1B33] text-balance">
                Ready to take your seat at the auction table?
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#475569] leading-relaxed">
                Create your franchise owner account to track career reputation, reserve your club
                identity, and prepare for upcoming seasonal auctions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => navigate(player ? '/home' : '/register')}
                className="inline-flex items-center gap-2 bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-semibold text-sm px-6 py-3.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>{player ? 'Go to Dashboard' : 'Create Owner Account'}</span>
              </button>
              {!player && (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 border border-[#E2DDD3] hover:border-[#0B1B33] text-[#0B1B33] font-display-sans font-semibold text-sm px-5 py-3.5 transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Footer */}
      <footer className="bg-[#0B1B33] text-slate-300 border-t border-[#1F3352]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-[#1F3352]">
            <div className="md:col-span-2">
              <BrandWordmark dark />
              <p className="mt-3 text-sm text-slate-400 max-w-md leading-relaxed">
                Own the Team. Control the Auction. Claim the Trophy. A strategic cricket franchise
                simulation built around disciplined purse management and seasonal tactics.
              </p>
              <p className="mt-4 text-xs text-slate-400">
                Environment: {persistenceMode === 'supabase' ? 'Supabase PostgreSQL' : 'Development Preview Mode'}
              </p>
            </div>

            <div>
              <h4 className="font-display-sans text-xs font-semibold uppercase tracking-wider text-white mb-3">
                Game Navigation
              </h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/register" className="hover:text-[#D4AF37] transition-colors">
                    Start Career
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-[#D4AF37] transition-colors">
                    Owner Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/home" className="hover:text-[#D4AF37] transition-colors">
                    Clubhouse Dashboard
                  </Link>
                </li>
                <li>
                  <Link to="/leagues" className="hover:text-[#D4AF37] transition-colors">
                    League Directory
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display-sans text-xs font-semibold uppercase tracking-wider text-white mb-3">
                Governance &amp; Legal
              </h4>
              <ul className="space-y-2 text-sm">
                <li>
                  <a href="#features" className="hover:text-[#D4AF37] transition-colors">
                    Fair Play Charter
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-[#D4AF37] transition-colors">
                    Simulation Rules
                  </a>
                </li>
                <li>
                  <Link
                    to="/admin/login"
                    className="inline-flex items-center gap-1.5 text-slate-300 hover:text-[#D4AF37] transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Admin Control Center</span>
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} Cricket Auction Arena. All rights reserved.</p>
            <p>Phase 01 Foundation · Editorial &amp; Franchise Architecture</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
