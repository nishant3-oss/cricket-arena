import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  Crown,
  Flame,
  Gavel,
  Globe2,
  Shield,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useRouter } from '../../lib/router.tsx';
import { GLOBAL_LEAGUES_PREVIEW } from '../../data/phase01Catalog.ts';
import type { AuctionRoomState, UserProfile } from '../../types/domain.ts';

export const FRANCHISE_EMBLEMS = [
  { id: 'crown', label: 'Imperial Crown', icon: Crown },
  { id: 'shield', label: 'Club Crest', icon: Shield },
  { id: 'flame', label: 'Strike Flame', icon: Flame },
  { id: 'trophy', label: 'Championship Cup', icon: Trophy },
  { id: 'compass', label: 'Global Navigator', icon: Compass },
];

export function renderFranchiseEmblemIcon(emblemId: string, className = 'w-5 h-5') {
  const found = FRANCHISE_EMBLEMS.find((e) => e.id === emblemId) ?? FRANCHISE_EMBLEMS[0];
  const Icon = found.icon;
  return <Icon className={className} aria-hidden="true" />;
}

export function OnboardingWizard({
  initialStep = 1,
  onComplete,
  onSkip,
}: {
  initialStep?: number;
  onComplete: () => void;
  onSkip: () => void;
}) {
  const { player, refreshPlayerSession } = useAuth();
  const { navigate } = useRouter();

  const [step, setStep] = useState<number>(Math.max(1, Math.min(5, initialStep)));
  const [franchiseName, setFranchiseName] = useState(
    player?.franchiseName || `${player?.displayName || 'Sovereign'} XI`,
  );
  const [franchiseCity, setFranchiseCity] = useState(player?.franchiseCity || 'Sydney');
  const [franchiseEmblem, setFranchiseEmblem] = useState(player?.franchiseEmblem || 'crown');
  const [franchiseTagline, setFranchiseTagline] = useState(
    player?.franchiseTagline || 'Built on discipline, won at the hammer.',
  );
  const [preferredRegion, setPreferredRegion] = useState(player?.preferredRegion || 'Australia');
  const [displayName, setDisplayName] = useState(player?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [launchingAuction, setLaunchingAuction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const starterLeague = GLOBAL_LEAGUES_PREVIEW.find((l) => l.status === 'Starter')!;

  const persistProgress = async (nextStep: number, completed = false) => {
    setError(null);
    setSaving(true);
    try {
      await apiRequest<{ user: UserProfile }>('/api/game/onboarding', {
        method: 'POST',
        body: {
          displayName: displayName.trim().length >= 2 ? displayName.trim() : undefined,
          franchiseName: franchiseName.trim() || null,
          franchiseCity: franchiseCity.trim() || null,
          franchiseEmblem,
          franchiseTagline: franchiseTagline.trim(),
          preferredRegion,
          onboardingStep: nextStep,
          onboardingCompleted: completed,
        },
      });
      await refreshPlayerSession();
      if (completed) {
        onComplete();
      } else {
        setStep(nextStep);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save onboarding progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkipOnboarding = async () => {
    setSaving(true);
    try {
      await apiRequest<{ user: UserProfile }>('/api/game/onboarding', {
        method: 'POST',
        body: {
          onboardingStep: step,
          onboardingCompleted: true,
        },
      });
      await refreshPlayerSession();
      onSkip();
    } catch {
      onSkip();
    } finally {
      setSaving(false);
    }
  };

  const handleLaunchFirstAuction = async () => {
    setError(null);
    setLaunchingAuction(true);
    try {
      await apiRequest<{ user: UserProfile }>('/api/game/onboarding', {
        method: 'POST',
        body: {
          displayName: displayName.trim().length >= 2 ? displayName.trim() : undefined,
          franchiseName: franchiseName.trim() || null,
          franchiseCity: franchiseCity.trim() || null,
          franchiseEmblem,
          franchiseTagline: franchiseTagline.trim(),
          preferredRegion,
          onboardingStep: 5,
          onboardingCompleted: true,
        },
      });
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/solo', {
        method: 'POST',
        body: {
          leagueCode: starterLeague.code,
          seasonLabel: 'Season I',
          franchiseName: franchiseName.trim() || undefined,
          franchiseCity: franchiseCity.trim() || undefined,
          auctionFormat: 'mini',
          playerPoolRule: 'all',
          aiDifficulty: 'Normal',
          speedPreset: 'Normal',
          autoStart: true,
        },
      });
      await refreshPlayerSession();
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to launch inaugural auction.');
      setLaunchingAuction(false);
    }
  };

  const STEP_LABELS = ['Welcome', 'Franchise', 'League', 'Owner', 'Kickoff'];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#071224]/88 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="w-full max-w-3xl max-h-[90dvh] bg-[#0B1B33] border border-[#243B61] rounded-xl text-white shadow-2xl overflow-hidden flex flex-col">
        {/* Progress Header */}
        <div className="shrink-0 bg-[#081529] border-b border-[#1F3352] px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <span className="w-8 h-8 rounded-md bg-[#D4AF37] text-[#0B1B33] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display-sans text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                Franchise Charter Onboarding · Step {step} of 5
              </p>
              <h2 id="onboarding-title" className="font-editorial text-base sm:text-lg font-bold text-white truncate">
                Establish Your Franchise Headquarters
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSkipOnboarding}
            disabled={saving || launchingAuction}
            className="inline-flex items-center gap-1.5 text-xs font-display-sans text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] px-2 rounded-md"
          >
            <span>Skip Setup</span>
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Step Indicator Strip */}
        <div className="shrink-0 grid grid-cols-5 border-b border-[#1F3352] bg-[#0D213E]">
          {STEP_LABELS.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <div
                key={label}
                className={`px-2 sm:px-3 py-2 text-center border-r border-[#1F3352] last:border-r-0 text-[10px] sm:text-[11px] font-display-sans font-semibold flex items-center justify-center gap-1.5 ${
                  active
                    ? 'bg-[#1E40AF] text-white'
                    : done
                      ? 'text-[#D4AF37]'
                      : 'text-slate-400'
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <span>0{num}</span>}
                <span className="hidden sm:inline">{label}</span>
              </div>
            );
          })}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-4 sm:p-6 space-y-4 sm:space-y-5">
          {error && (
            <div className="bg-[#EF4444]/15 border border-[#EF4444]/40 rounded-md px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">
                  Welcome, Owner
                </p>
                <h3 className="mt-1 font-editorial text-xl sm:text-2xl font-bold text-white">
                  Step Inside Cricket Auction Arena
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                  You are taking ownership of a professional cricket franchise. Outbid five distinct
                  AI ownership personalities, manage strict purse and overseas quotas, and ascend the
                  global league ladder.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                {[
                  {
                    icon: Gavel,
                    title: 'Intelligent AI Rivals',
                    desc: 'Face Aggressive Owners, Tactical Managers, Bowling Specialists, Future Builders & Budget Controllers.',
                  },
                  {
                    icon: Trophy,
                    title: 'Challenge Arena',
                    desc: 'Complete scenario auctions under tight purse constraints to earn Career XP & Reputation.',
                  },
                  {
                    icon: Globe2,
                    title: 'Global League Ladder',
                    desc: 'Begin in the Southern Bash Championship and unlock six international cricket circuits.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="bg-[#102341] border border-[#1F3352] rounded-lg p-3.5 sm:p-4">
                      <Icon className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                      <p className="mt-2 font-display-sans font-bold text-sm text-white">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">
                  Step 02 · Club Identity
                </p>
                <h3 className="mt-1 font-editorial text-2xl font-bold text-white">
                  Create Your Franchise Identity
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-fname" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                    Franchise Name
                  </label>
                  <input
                    id="ob-fname"
                    type="text"
                    maxLength={80}
                    value={franchiseName}
                    onChange={(e) => setFranchiseName(e.target.value)}
                    placeholder="e.g., Harbour Sovereigns"
                    className="w-full bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="ob-fcity" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                    Home City
                  </label>
                  <input
                    id="ob-fcity"
                    type="text"
                    maxLength={60}
                    value={franchiseCity}
                    onChange={(e) => setFranchiseCity(e.target.value)}
                    placeholder="e.g., Melbourne"
                    className="w-full bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-display-sans font-semibold text-slate-200 mb-2">
                  Select Club Emblem
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {FRANCHISE_EMBLEMS.map((emb) => {
                    const Icon = emb.icon;
                    const selected = franchiseEmblem === emb.id;
                    return (
                      <button
                        key={emb.id}
                        type="button"
                        onClick={() => setFranchiseEmblem(emb.id)}
                        className={`p-3 border text-center transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#1E40AF] border-[#D4AF37] text-white'
                            : 'bg-[#081529] border-[#243B61] text-slate-300 hover:border-slate-400'
                        }`}
                      >
                        <Icon className={`w-5 h-5 mx-auto ${selected ? 'text-[#D4AF37]' : 'text-slate-300'}`} />
                        <p className="mt-1.5 text-[11px] font-display-sans font-semibold truncate">
                          {emb.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="ob-tag" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Club Motto / Tagline (Optional)
                </label>
                <input
                  id="ob-tag"
                  type="text"
                  maxLength={120}
                  value={franchiseTagline}
                  onChange={(e) => setFranchiseTagline(e.target.value)}
                  className="w-full bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">
                  Step 03 · Starting Circuit
                </p>
                <h3 className="mt-1 font-editorial text-2xl font-bold text-white">
                  Choose Your Starting League &amp; Region
                </h3>
                <p className="mt-1.5 text-xs text-slate-300">
                  Every franchise begins in the Tier 1 Starter Circuit. Raise your Owner Level to unlock higher international competitions.
                </p>
              </div>

              <div className="bg-[#102341] border-2 border-[#D4AF37] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-display-sans text-[11px] font-bold uppercase tracking-widest text-[#D4AF37]">
                    Unlocked Starter League · Level {starterLeague.unlockedAtLevel}
                  </p>
                  <h4 className="mt-1 font-editorial text-xl font-bold text-white">
                    {starterLeague.name} ({starterLeague.code})
                  </h4>
                  <p className="mt-1 text-xs text-slate-300">
                    {starterLeague.country} · {starterLeague.purseLabel} · {starterLeague.squadRule}
                  </p>
                </div>
                <span className="font-display-sans text-xs font-bold uppercase text-[#16A34A] shrink-0">
                  Active Starter Circuit
                </span>
              </div>

              <div>
                <label htmlFor="ob-region" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Home Scouting Region
                </label>
                <select
                  id="ob-region"
                  value={preferredRegion}
                  onChange={(e) => setPreferredRegion(e.target.value)}
                  className="w-full bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="Australia">Australia (Starter Circuit)</option>
                  <option value="India">India</option>
                  <option value="England">England</option>
                  <option value="Pakistan">Pakistan</option>
                  <option value="South Africa">South Africa</option>
                  <option value="Caribbean">Caribbean</option>
                  <option value="Global">Global Circuit</option>
                </select>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#D4AF37]">
                  Step 04 · Owner Profile
                </p>
                <h3 className="mt-1 font-editorial text-2xl font-bold text-white">
                  Confirm Your Executive Identity
                </h3>
              </div>

              <div>
                <label htmlFor="ob-display" className="block text-xs font-display-sans font-semibold text-slate-200 mb-1.5">
                  Owner Display Name
                </label>
                <input
                  id="ob-display"
                  type="text"
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-[#081529] border border-[#243B61] focus:border-[#D4AF37] focus:outline-none px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="bg-[#081529] border border-[#1F3352] p-5 flex items-center gap-4">
                <div className="w-12 h-12 bg-[#1E40AF] border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] shrink-0">
                  {renderFranchiseEmblemIcon(franchiseEmblem, 'w-6 h-6')}
                </div>
                <div className="min-w-0">
                  <p className="font-editorial text-lg font-bold text-white truncate">
                    {franchiseName || 'Unchartered Franchise'}
                  </p>
                  <p className="text-xs text-slate-300 truncate">
                    Owner: {displayName || player?.displayName} · {franchiseCity || 'Global'} · {preferredRegion}
                  </p>
                  {franchiseTagline && (
                    <p className="mt-1 text-xs italic text-[#D4AF37] truncate">“{franchiseTagline}”</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <p className="font-display-sans text-xs font-semibold uppercase tracking-[0.14em] text-[#16A34A]">
                  Charter Verified · Ready For Auction
                </p>
                <h3 className="mt-1 font-editorial text-2xl sm:text-3xl font-bold text-white">
                  {franchiseName || 'Your Franchise'} is Cleared for Kickoff
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Enter your Franchise Headquarters to explore Quick Play, Challenge Arena, and Scout
                  Rooms — or step directly into an inaugural live Solo Mini Auction right now.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleLaunchFirstAuction}
                  disabled={launchingAuction || saving}
                  className="flex items-center justify-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-xs sm:text-sm px-4 min-h-[42px] transition-colors cursor-pointer"
                >
                  <Gavel className="w-4 h-4" aria-hidden="true" />
                  <span>{launchingAuction ? 'Launching Auction...' : 'Launch Inaugural Auction'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => persistProgress(5, true)}
                  disabled={launchingAuction || saving}
                  className="flex items-center justify-center gap-2 rounded-md border border-white/30 hover:border-white text-white font-display-sans font-semibold text-xs sm:text-sm px-4 min-h-[42px] transition-colors cursor-pointer"
                >
                  <span>Enter Franchise HQ</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="shrink-0 bg-[#081529] border-t border-[#1F3352] px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step <= 1 || saving || launchingAuction}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="rounded-md border border-[#243B61] hover:border-white disabled:opacity-40 px-4 min-h-[38px] text-xs font-display-sans font-semibold text-slate-200 cursor-pointer"
          >
            Previous
          </button>

          {step < 5 ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => persistProgress(step + 1, false)}
              className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-xs px-5 min-h-[38px] cursor-pointer"
            >
              <span>{saving ? 'Saving...' : 'Save & Continue'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            <span className="text-xs font-display-sans text-slate-400">
              Setup complete — choose an action above
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
