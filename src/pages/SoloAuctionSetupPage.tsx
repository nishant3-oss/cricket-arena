import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Gavel, Save, ShieldCheck, Sliders } from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { apiRequest, ApiError } from '../lib/api.ts';
import {
  EditorialCard,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import {
  AI_DIFFICULTY_DESCRIPTIONS,
  buildAuctionRules,
  formatAuctionMoney,
  formatClockDuration,
  getCurrencyMeta,
  getPursePresetsForCurrency,
  LEAGUE_AUCTION_PRESETS,
  PACING_PRESET_TEMPLATES,
  pacingPresetToLegacySpeed,
  speedToPacingPreset,
  SUPPORTED_AUCTION_CURRENCIES,
} from '../lib/auctionRules.ts';
import type {
  AiDifficulty,
  AuctionFormat,
  AuctionPacingPreset,
  AuctionRoomState,
  SavedSoloDraftConfig,
} from '../types/domain.ts';

const FRANCHISE_ACCENTS = [
  { label: 'Royal Blue', hex: '#1E40AF' },
  { label: 'Deep Navy', hex: '#0B1B33' },
  { label: 'Championship Gold', hex: '#B45309' },
  { label: 'Emerald Pitch', hex: '#16A34A' },
  { label: 'Crimson Crown', hex: '#B91C1C' },
];

type SetupStep = 'club' | 'league' | 'ai' | 'review';

export function SoloAuctionSetupPage() {
  const { player } = useAuth();
  const { navigate } = useRouter();

  const [step, setStep] = useState<SetupStep>('club');
  const [leagueCode, setLeagueCode] = useState('IND');
  const [seasonLabel, setSeasonLabel] = useState('Season I');
  const [franchiseName, setFranchiseName] = useState(
    player?.franchiseName || (player ? `${player.displayName} XI` : 'My Franchise XI'),
  );
  const [franchiseCity, setFranchiseCity] = useState(player?.franchiseCity || 'Home City');
  const [franchiseAccentHex, setFranchiseAccentHex] = useState('#1E40AF');
  const [auctionFormat, setAuctionFormat] = useState<AuctionFormat>('mini');
  const [playerPoolRule, setPlayerPoolRule] = useState<'all' | 'elite_rare' | 'balanced'>('all');
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>('Normal');
  const [pacingPreset, setPacingPreset] = useState<AuctionPacingPreset>('Extended');
  const [customTargetMinutes, setCustomTargetMinutes] = useState<number>(15);
  const [customResponseSeconds, setCustomResponseSeconds] = useState<number>(45);
  const [customCurrency, setCustomCurrency] = useState<string>(
    LEAGUE_AUCTION_PRESETS.IND?.currency ?? 'INR',
  );
  const [customStartingPurse, setCustomStartingPurse] = useState<number>(
    LEAGUE_AUCTION_PRESETS.IND?.defaultPurse ?? 1200000000,
  );
  const [customMaxSquad, setCustomMaxSquad] = useState<number>(6);
  const [customMaxOverseas, setCustomMaxOverseas] = useState<number>(3);

  const [notice, setNotice] = useState<BannerNotice | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [loadedDraftAt, setLoadedDraftAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ savedSoloDraft: SavedSoloDraftConfig | null }>('/api/auctions/my')
      .then((res) => {
        if (!active || !res.savedSoloDraft) return;
        const d = res.savedSoloDraft;
        setLeagueCode(d.leagueCode);
        setSeasonLabel(d.seasonLabel);
        setFranchiseName(d.franchiseName);
        setFranchiseCity(d.franchiseCity);
        setFranchiseAccentHex(d.franchiseAccentHex || '#1E40AF');
        setAuctionFormat(d.auctionFormat);
        setPlayerPoolRule(d.playerPoolRule);
        setAiDifficulty(d.aiDifficulty);
        setPacingPreset(speedToPacingPreset(d.speedPreset));
        if (d.customCurrency) setCustomCurrency(d.customCurrency);
        else if (LEAGUE_AUCTION_PRESETS[d.leagueCode]) setCustomCurrency(LEAGUE_AUCTION_PRESETS[d.leagueCode].currency);
        if (d.customStartingPurse) setCustomStartingPurse(d.customStartingPurse);
        if (d.customMaxSquad) setCustomMaxSquad(d.customMaxSquad);
        if (d.customMaxOverseas) setCustomMaxOverseas(d.customMaxOverseas);
        setLoadedDraftAt(d.savedAt);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const speedPreset = pacingPresetToLegacySpeed(pacingPreset);

  const previewRules = useMemo(() => {
    return buildAuctionRules({
      name: `${leagueCode} Solo Auction`,
      leagueCode,
      seasonLabel,
      auctionFormat,
      speedPreset,
      pacingPreset,
      customPacing:
        pacingPreset === 'Custom'
          ? {
              targetLotSeconds: customTargetMinutes * 60,
              bidResponseSeconds: customResponseSeconds,
            }
          : undefined,
      customCurrency,
      customPurse: customStartingPurse,
      customMaxSquad: auctionFormat === 'custom' ? customMaxSquad : undefined,
      customMaxOverseas: auctionFormat === 'custom' ? customMaxOverseas : undefined,
    });
  }, [
    leagueCode,
    seasonLabel,
    auctionFormat,
    speedPreset,
    pacingPreset,
    customTargetMinutes,
    customResponseSeconds,
    customCurrency,
    customStartingPurse,
    customMaxSquad,
    customMaxOverseas,
  ]);

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ savedSoloDraft: SavedSoloDraftConfig }>('/api/auctions/solo/draft', {
        method: 'POST',
        body: {
          leagueCode,
          seasonLabel,
          franchiseName: franchiseName.trim(),
          franchiseCity: franchiseCity.trim(),
          franchiseAccentHex,
          auctionFormat,
          playerPoolRule,
          aiDifficulty,
          speedPreset,
          customCurrency,
          customStartingPurse,
          customMaxSquad: auctionFormat === 'custom' ? customMaxSquad : undefined,
          customMaxOverseas: auctionFormat === 'custom' ? customMaxOverseas : undefined,
        },
      });
      setLoadedDraftAt(res.savedSoloDraft.savedAt);
      setNotice({
        type: 'success',
        title: 'Preset Saved',
        message: 'Solo rulebook and club identity saved for quick launch.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof ApiError ? err.message : 'Unable to save setup.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleStartAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (franchiseName.trim().length < 2) {
      setStep('club');
      setNotice({
        type: 'error',
        title: 'Franchise Name Required',
        message: 'Enter a franchise name with at least 2 characters.',
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>('/api/auctions/solo', {
        method: 'POST',
        body: {
          leagueCode,
          seasonLabel: seasonLabel.trim() || 'Season I',
          franchiseName: franchiseName.trim(),
          franchiseCity: franchiseCity.trim() || 'Home City',
          franchiseAccentHex,
          auctionFormat,
          playerPoolRule,
          aiDifficulty,
          speedPreset,
          pacingPreset,
          customPacing:
            pacingPreset === 'Custom'
              ? {
                  targetLotSeconds: customTargetMinutes * 60,
                  bidResponseSeconds: customResponseSeconds,
                }
              : undefined,
          customCurrency,
          customStartingPurse,
          customMaxSquad: auctionFormat === 'custom' ? customMaxSquad : undefined,
          customMaxOverseas: auctionFormat === 'custom' ? customMaxOverseas : undefined,
          autoStart: true,
        },
      });
      navigate(`/auctions/${res.room.summary.id}`);
    } catch (err) {
      setNotice({
        type: 'error',
        title: 'Unable to Initialize Auction',
        message: err instanceof ApiError ? err.message : 'Verify your rules configuration and try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!player) return null;

  return (
    <GameLayout title="Solo Auction Setup · Casual / Practice (Unranked)">
      <form
        onSubmit={handleStartAuction}
        className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-4 gap-2.5"
      >
        <div className="shrink-0 bg-[#0B1B33] border border-[#1F3352] text-slate-200 px-3 py-1.5 rounded-md text-[11px] flex flex-wrap items-center justify-between gap-2">
          <span className="font-display-sans font-bold uppercase tracking-wider text-[#F59E0B]">
            Casual / Practice vs AI (Unranked)
          </span>
          <span className="text-slate-300">
            Does not alter Competitive Rank MMR or Official Online League standings.
          </span>
        </div>

        {/* Top Step Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E2DDD3] rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/game-modes')}
              className="inline-flex items-center gap-1 text-xs font-display-sans font-semibold text-[#1E40AF] hover:underline cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Modes</span>
            </button>
            <div className="flex items-center gap-1 overflow-x-auto hud-scroll">
              {(
                [
                  { id: 'club', label: '1. Club' },
                  { id: 'league', label: '2. League & Pool' },
                  { id: 'ai', label: '3. AI & Pacing' },
                  { id: 'review', label: 'Review' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStep(t.id)}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-[11px] sm:text-xs font-display-sans font-bold whitespace-nowrap cursor-pointer border ${
                    t.id === 'review' ? 'lg:hidden [@media(max-height:500px)]:hidden' : ''
                  } ${
                    step === t.id
                      ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                      : 'bg-[#F8F6F0] text-[#475569] border-[#E2DDD3] hover:text-[#0B1B33]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {loadedDraftAt && (
            <span className="text-[11px] font-mono text-[#475569] hidden sm:inline">
              Preset · {new Date(loadedDraftAt).toLocaleTimeString()}
            </span>
          )}
        </div>

        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {/* Main 2-Col Viewport Lock */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 [@media(max-height:500px)]:grid-cols-12 gap-2.5 sm:gap-3 overflow-hidden">
          {/* Left Configuration Panel */}
          <EditorialCard
            className={`lg:col-span-8 [@media(max-height:500px)]:col-span-8 min-h-0 flex-col overflow-hidden rounded-lg p-3 sm:p-5 ${
              step === 'review' ? 'hidden lg:flex [@media(max-height:500px)]:flex' : 'flex'
            }`}
          >
            <div className="flex-1 min-h-0 overflow-y-auto hud-scroll pr-1">
              {step === 'club' && (
                <div className="space-y-3.5 sm:space-y-4">
                  <div>
                    <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#1E40AF] font-bold">
                      Step 1 · Franchise Identity
                    </p>
                    <h2 className="font-editorial text-lg sm:text-xl font-bold text-[#0B1B33]">
                      Confirm Your Bidding Club
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Franchise Name
                      </label>
                      <input
                        type="text"
                        value={franchiseName}
                        onChange={(e) => setFranchiseName(e.target.value)}
                        maxLength={50}
                        required
                        className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33] focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Home City
                      </label>
                      <input
                        type="text"
                        value={franchiseCity}
                        onChange={(e) => setFranchiseCity(e.target.value)}
                        maxLength={40}
                        className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33] focus:outline-none focus:border-[#1E40AF]"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-2">
                      Club Accent Color
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {FRANCHISE_ACCENTS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setFranchiseAccentHex(c.hex)}
                          className={`inline-flex items-center gap-2 px-3 py-2 border text-xs font-display-sans font-semibold transition-colors cursor-pointer ${
                            franchiseAccentHex === c.hex
                              ? 'border-[#0B1B33] bg-[#F8F6F0] text-[#0B1B33]'
                              : 'border-[#E2DDD3] bg-white text-[#475569]'
                          }`}
                        >
                          <span className="w-3 h-3 inline-block" style={{ backgroundColor: c.hex }} />
                          <span>{c.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 'league' && (
                <div className="space-y-4">
                  <div>
                    <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#1E40AF] font-bold">
                      Step 2 · League &amp; Format
                    </p>
                    <h2 className="font-editorial text-xl font-bold text-[#0B1B33]">
                      Tournament Context &amp; Pool Rules
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        League Circuit
                      </label>
                      <select
                        value={leagueCode}
                        onChange={(e) => {
                          setLeagueCode(e.target.value);
                          const preset = LEAGUE_AUCTION_PRESETS[e.target.value];
                          if (preset) {
                            setCustomCurrency(preset.currency);
                            setCustomStartingPurse(preset.defaultPurse);
                          }
                        }}
                        className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33]"
                      >
                        {Object.values(LEAGUE_AUCTION_PRESETS).map((lg) => (
                          <option key={lg.leagueCode} value={lg.leagueCode}>
                            {lg.leagueName} ({lg.currency})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-display-sans font-semibold text-[#0B1B33] mb-1">
                        Season Label
                      </label>
                      <input
                        type="text"
                        value={seasonLabel}
                        onChange={(e) => setSeasonLabel(e.target.value)}
                        maxLength={30}
                        className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33]"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Auction Format
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          { id: 'mini', label: 'Mini Auction', desc: 'Compact 4-club tactical draft' },
                          { id: 'mega', label: 'Mega Auction', desc: 'Deep squad rebuild · 6+ clubs' },
                          { id: 'custom', label: 'Custom Rules', desc: 'Override purse & squad limits' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setAuctionFormat(f.id)}
                          className={`p-3 text-left border transition-colors cursor-pointer ${
                            auctionFormat === f.id
                              ? 'border-[#1E40AF] bg-[#1E40AF]/5'
                              : 'border-[#E2DDD3] bg-white'
                          }`}
                        >
                          <p className="font-display-sans text-xs font-bold text-[#0B1B33]">{f.label}</p>
                          <p className="text-[11px] text-[#475569] mt-0.5">{f.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Currency & Starting Purse */}
                  <div className="p-3 bg-[#F8F6F0] border border-[#E2DDD3] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-display-sans font-bold uppercase tracking-wider text-[#0B1B33]">
                        Currency &amp; Starting Purse
                      </p>
                      <span className="font-mono text-xs font-bold text-[#1E40AF] tabular-nums">
                        {formatAuctionMoney(customStartingPurse, customCurrency)} / team
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                          Auction Currency
                        </label>
                        <select
                          value={customCurrency}
                          onChange={(e) => {
                            const nextCurr = e.target.value;
                            setCustomCurrency(nextCurr);
                            setCustomStartingPurse(getCurrencyMeta(nextCurr).defaultPurse);
                          }}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs text-[#0B1B33]"
                        >
                          {SUPPORTED_AUCTION_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                          Purse per Team ({customCurrency})
                        </label>
                        <input
                          type="number"
                          min={500000}
                          max={50000000000}
                          step={customCurrency === 'INR' ? 10000000 : 250000}
                          value={customStartingPurse}
                          onChange={(e) => setCustomStartingPurse(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {getPursePresetsForCurrency(customCurrency).map((preset) => (
                        <button
                          key={preset.amount}
                          type="button"
                          onClick={() => setCustomStartingPurse(preset.amount)}
                          className={`px-2 py-1 text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                            customStartingPurse === preset.amount
                              ? 'bg-[#0B1B33] text-[#D4AF37] border-[#0B1B33]'
                              : 'bg-white text-[#475569] border-[#CBD5E1] hover:border-[#0B1B33]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {auctionFormat === 'custom' && (
                    <div className="p-3 bg-[#F8F6F0] border border-[#E2DDD3] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                          Max Squad
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={15}
                          value={customMaxSquad}
                          onChange={(e) => setCustomMaxSquad(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                          Max Overseas
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={customMaxOverseas}
                          onChange={(e) => setCustomMaxOverseas(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Player Pool Scope
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          { id: 'all', label: 'Full Published Pool', desc: 'All active players' },
                          { id: 'elite_rare', label: 'Marquee Stars', desc: 'Elite & Rare focus' },
                          { id: 'balanced', label: 'Balanced Draft', desc: 'Sorted by OVR rating' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPlayerPoolRule(p.id)}
                          className={`p-2.5 text-left border transition-colors cursor-pointer ${
                            playerPoolRule === p.id
                              ? 'border-[#1E40AF] bg-[#1E40AF]/5'
                              : 'border-[#E2DDD3] bg-white'
                          }`}
                        >
                          <p className="font-display-sans text-xs font-bold text-[#0B1B33]">{p.label}</p>
                          <p className="text-[11px] text-[#475569] mt-0.5">{p.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 'ai' && (
                <div className="space-y-4">
                  <div>
                    <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#1E40AF] font-bold">
                      Step 3 · AI &amp; Pace
                    </p>
                    <h2 className="font-editorial text-xl font-bold text-[#0B1B33]">
                      Rival Intelligence &amp; Lot Timers
                    </h2>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      AI Franchise Difficulty
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(['Easy', 'Normal', 'Hard', 'Expert'] as AiDifficulty[]).map((diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => setAiDifficulty(diff)}
                          className={`p-3 text-left border transition-colors cursor-pointer ${
                            aiDifficulty === diff
                              ? 'border-[#0B1B33] bg-[#0B1B33] text-white'
                              : 'border-[#E2DDD3] bg-white text-[#0B1B33]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display-sans text-xs font-bold">{diff}</span>
                            {aiDifficulty === diff && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                            )}
                          </div>
                          <p
                            className={`text-[11px] mt-1 leading-snug ${
                              aiDifficulty === diff ? 'text-slate-300' : 'text-[#475569]'
                            }`}
                          >
                            {AI_DIFFICULTY_DESCRIPTIONS[diff]}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-display-sans font-semibold text-[#0B1B33] mb-1.5">
                      Auction Pacing Preset
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(['Extended', 'Standard', 'Quick', 'Custom'] as AuctionPacingPreset[]).map((presetKey) => {
                        const tpl = PACING_PRESET_TEMPLATES[presetKey];
                        const selected = pacingPreset === presetKey;
                        return (
                          <button
                            key={presetKey}
                            type="button"
                            onClick={() => setPacingPreset(presetKey)}
                            className={`p-3 text-left border transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#1E40AF] bg-[#1E40AF]/5'
                                : 'border-[#E2DDD3] bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-display-sans text-xs font-bold text-[#0B1B33]">{tpl.label}</p>
                              {presetKey === 'Extended' && (
                                <span className="font-mono text-[10px] font-bold text-[#1E40AF] uppercase">
                                  Rec
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[10px] text-[#0B1B33] mt-1 tabular-nums">
                              {formatClockDuration(tpl.targetLotSeconds)} lot · {tpl.bidResponseSeconds}s response · +{tpl.antiSnipingSeconds}s snipe
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {pacingPreset === 'Custom' && (
                      <div className="mt-3 p-3 bg-[#F8F6F0] border border-[#E2DDD3] grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                            Lot Horizon (10–20 min)
                          </label>
                          <input
                            type="number"
                            min={10}
                            max={20}
                            value={customTargetMinutes}
                            onChange={(e) => setCustomTargetMinutes(Math.max(10, Math.min(20, Number(e.target.value))))}
                            className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-display-sans font-semibold text-[#0B1B33] mb-1">
                            Response (30–60s)
                          </label>
                          <input
                            type="number"
                            min={30}
                            max={60}
                            value={customResponseSeconds}
                            onChange={(e) => setCustomResponseSeconds(Math.max(30, Math.min(60, Number(e.target.value))))}
                            className="w-full px-2.5 py-1.5 border border-[#CBD5E1] bg-white text-xs font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Step Nav Bar */}
            <div className="shrink-0 pt-2.5 sm:pt-3 mt-2 border-t border-[#E2DDD3] flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={step === 'club'}
                onClick={() => setStep(step === 'ai' ? 'league' : 'club')}
                className="px-3 sm:px-3.5 min-h-[38px] border border-[#CBD5E1] rounded-md text-xs font-display-sans font-semibold text-[#0B1B33] disabled:opacity-40 cursor-pointer"
              >
                Previous Step
              </button>
              <div className="flex items-center gap-2">
                {step !== 'ai' && (
                  <button
                    type="button"
                    onClick={() => setStep(step === 'club' ? 'league' : 'ai')}
                    className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[38px] bg-[#1E40AF] text-white rounded-md text-xs font-display-sans font-bold cursor-pointer"
                  >
                    <span>Next Step</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </EditorialCard>

          {/* Right Rules Verification & Launch Panel */}
          <EditorialCard
            dark
            className={`lg:col-span-4 [@media(max-height:500px)]:col-span-4 min-h-0 flex-col justify-between rounded-lg p-3.5 sm:p-5 overflow-hidden ${
              step === 'review'
                ? 'flex'
                : 'hidden lg:flex [@media(max-height:500px)]:flex'
            }`}
          >
            <div className="min-h-0 flex-1 overflow-y-auto hud-scroll">
              <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                <div className="min-w-0">
                  <p className="font-display-sans text-[10px] uppercase tracking-widest text-[#D4AF37] font-semibold">
                    Rules Review
                  </p>
                  <h3 className="font-editorial text-lg font-bold text-white truncate">
                    {franchiseName || 'Your Franchise'}
                  </h3>
                  <p className="text-[11px] text-slate-300 truncate">{previewRules.leagueName}</p>
                </div>
                <Sliders className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />
              </div>

              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">Starting Purse</dt>
                  <dd className="font-mono font-bold text-[#D4AF37] tabular-nums">
                    {formatAuctionMoney(previewRules.startingPurse, previewRules.currency)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">Participating Clubs</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">
                    {previewRules.franchiseCount} (1H + {previewRules.franchiseCount - 1} AI)
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">Squad Size</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">
                    {previewRules.minSquadSize}–{previewRules.maxSquadSize} (Max {previewRules.maxOverseas} OS)
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">Slot Reserve</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">
                    {formatAuctionMoney(previewRules.minReservePerEmptySlot, previewRules.currency)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">Pacing / Clock</dt>
                  <dd className="font-mono font-semibold text-white tabular-nums">
                    {previewRules.pacingPreset ?? pacingPreset} · {previewRules.bidTimerSeconds}s
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-300">AI Difficulty</dt>
                  <dd className="font-display-sans font-semibold text-[#D4AF37]">{aiDifficulty}</dd>
                </div>
              </dl>
            </div>

            <div className="shrink-0 pt-3 mt-3 border-t border-[#1F3352] space-y-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs sm:text-sm min-h-[40px] sm:min-h-[44px] px-4 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Gavel className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Preparing Auction Hall...' : 'Enter Live Auction'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={savingDraft}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white text-white font-display-sans font-semibold text-xs min-h-[36px] sm:min-h-[38px] px-3 rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>{savingDraft ? 'Saving...' : 'Save Preset'}</span>
                </button>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Verified
                </span>
              </div>
            </div>
          </EditorialCard>
        </div>
      </form>
    </GameLayout>
  );
}
