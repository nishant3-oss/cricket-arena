import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, ImagePlus, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiRequest, ApiError } from '../../lib/api.ts';
import {
  BATTING_HANDS,
  BOWLING_ARMS,
  BOWLING_STYLES,
  calculateAge,
  calculatePlayerRatings,
  computeAgeCategory,
  computeDefaultAttributesForRole,
  CRICKET_COUNTRIES,
  CRICKET_FORMATS,
  PLAYER_ROLES,
  PLAYER_TIERS,
  SECONDARY_ROLES,
} from '../../lib/ratingsEngine.ts';
import { GLOBAL_LEAGUES_PREVIEW } from '../../data/phase01Catalog.ts';
import type {
  BattingHand,
  BowlingArm,
  ExpectedAuctionDemand,
  OverseasClassification,
  PlayerAttributes,
  PlayerFormProfile,
  PlayerMarketProfile,
  PlayerPublicationStatus,
  PlayerRecord,
  PlayerRevisionEntry,
  PlayerRole,
  PlayerSeasonOverride,
  PlayerTier,
  RatingWeightConfig,
} from '../../types/domain.ts';
import { PlayerAvatar } from '../../components/players/PlayerAvatar.tsx';

type FormSection =
  | 'basic'
  | 'role'
  | 'batting'
  | 'bowling'
  | 'fielding'
  | 'mental'
  | 'market'
  | 'form'
  | 'leagues'
  | 'publication'
  | 'revisions';

const SECTIONS: Array<{ id: FormSection; label: string; editOnly?: boolean }> = [
  { id: 'basic', label: '1. Basic Info' },
  { id: 'role', label: '2. Role & Style' },
  { id: 'batting', label: '3. Batting' },
  { id: 'bowling', label: '4. Bowling' },
  { id: 'fielding', label: '5. Fielding' },
  { id: 'mental', label: '6. Physical & Mental' },
  { id: 'market', label: '7. Market' },
  { id: 'form', label: '8. Form & Potential' },
  { id: 'leagues', label: '9. League Eligibility' },
  { id: 'publication', label: '10. Publication' },
  { id: 'revisions', label: 'Revision History', editOnly: true },
];

const BATTING_FIELDS: Array<{ key: keyof PlayerAttributes; label: string }> = [
  { key: 'battingSkill', label: 'Batting Skill' },
  { key: 'powerHitting', label: 'Power Hitting' },
  { key: 'battingConsistency', label: 'Batting Consistency' },
  { key: 'timing', label: 'Timing' },
  { key: 'againstPace', label: 'Against Pace' },
  { key: 'againstSpin', label: 'Against Spin' },
  { key: 'finishingAbility', label: 'Finishing Ability' },
  { key: 'runningBetweenWickets', label: 'Running Between Wickets' },
];

const BOWLING_FIELDS: Array<{ key: keyof PlayerAttributes; label: string }> = [
  { key: 'bowlingSkill', label: 'Bowling Skill' },
  { key: 'paceOrSpinQuality', label: 'Pace / Spin Quality' },
  { key: 'bowlingAccuracy', label: 'Bowling Accuracy' },
  { key: 'swing', label: 'Swing' },
  { key: 'seam', label: 'Seam' },
  { key: 'variations', label: 'Variations' },
  { key: 'yorkerAbility', label: 'Yorker Ability' },
  { key: 'deathBowling', label: 'Death Bowling' },
  { key: 'powerplayBowling', label: 'Powerplay Bowling' },
  { key: 'economyControl', label: 'Economy Control' },
  { key: 'wicketTakingAbility', label: 'Wicket-Taking Ability' },
];

const FIELDING_FIELDS: Array<{ key: keyof PlayerAttributes; label: string }> = [
  { key: 'fieldingSkill', label: 'Fielding Skill' },
  { key: 'catching', label: 'Catching' },
  { key: 'groundFielding', label: 'Ground Fielding' },
  { key: 'throwingAccuracy', label: 'Throwing Accuracy' },
  { key: 'wicketkeepingSkill', label: 'Wicketkeeping Skill' },
];

const MENTAL_FIELDS: Array<{ key: keyof PlayerAttributes; label: string }> = [
  { key: 'fitness', label: 'Fitness' },
  { key: 'stamina', label: 'Stamina' },
  { key: 'experience', label: 'Experience' },
  { key: 'pressureHandling', label: 'Pressure Handling' },
  { key: 'leadership', label: 'Leadership' },
];

export function AdminPlayerFormModal({
  player,
  ratingConfig,
  onClose,
  onSaved,
}: {
  player: PlayerRecord | null;
  ratingConfig: RatingWeightConfig;
  onClose: () => void;
  onSaved: (saved: PlayerRecord, message: string) => void;
}) {
  const isEditing = Boolean(player);
  const [activeSection, setActiveSection] = useState<FormSection>('basic');
  const [revisions, setRevisions] = useState<PlayerRevisionEntry[]>([]);

  // Section 1: Basic Info
  const [fullName, setFullName] = useState(player?.fullName ?? '');
  const [displayName, setDisplayName] = useState(player?.displayName ?? '');
  const [photoUrl, setPhotoUrl] = useState<string | null>(player?.photoUrl ?? null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [dateOfBirth, setDateOfBirth] = useState(player?.dateOfBirth ?? '1999-05-15');
  const [nationality, setNationality] = useState(player?.nationality ?? 'India');
  const [countryOfOrigin, setCountryOfOrigin] = useState(player?.countryOfOrigin ?? 'India');

  // Section 2: Role & Style
  const [primaryRole, setPrimaryRole] = useState<PlayerRole>(player?.primaryRole ?? 'Batter');
  const [secondaryRole, setSecondaryRole] = useState<string>(player?.secondaryRole ?? '');
  const [battingHand, setBattingHand] = useState<BattingHand>(player?.battingHand ?? 'Right-handed');
  const [bowlingArm, setBowlingArm] = useState<BowlingArm>(player?.bowlingArm ?? 'Right-arm');
  const [bowlingStyle, setBowlingStyle] = useState<string>(player?.bowlingStyle ?? 'None');
  const [description, setDescription] = useState(player?.description ?? '');
  const [biography, setBiography] = useState(player?.biography ?? '');

  // Sections 3-6: Attributes
  const [attributes, setAttributes] = useState<PlayerAttributes>(
    player?.attributes ?? computeDefaultAttributesForRole('Batter'),
  );

  // Section 7: Market
  const [market, setMarket] = useState<PlayerMarketProfile>(
    player?.market ?? {
      basePriceAmount: 300000,
      basePriceCurrency: 'USD',
      estimatedMarketValue: 550000,
      reservePrice: null,
      expectedAuctionDemand: 'Moderate',
      playerTier: 'Standard',
      auctionAvailable: true,
      preferredFormats: ['T20'],
      overseasClassification: 'Domestic',
      contractEligibilityNote: '',
    },
  );

  // Section 8: Form & Potential
  const [form, setForm] = useState<PlayerFormProfile>(
    player?.form ?? {
      currentForm: 70,
      recentPerformance: 68,
      potential: 80,
      injuryRisk: 'Low',
      fitnessCondition: 'Match Fit',
      ageCategory: 'Prime',
      experienceLevel: 'Franchise Regular',
      developmentTrajectory: 'Peak Window',
      careerMatches: 0,
      careerRuns: 0,
      careerWickets: 0,
      careerStrikeRate: 0,
      careerEconomy: 0,
    },
  );

  // Section 9: League Eligibility
  const [eligibleLeagues, setEligibleLeagues] = useState<string[]>(
    player?.eligibleLeagues ?? ['IND', 'AUS'],
  );
  const [seasonOverrides, setSeasonOverrides] = useState<PlayerSeasonOverride[]>(
    player?.seasonOverrides ?? [],
  );

  // Section 10: Publication Settings
  const [isActive, setIsActive] = useState<boolean>(player?.isActive ?? true);
  const [publicationStatus, setPublicationStatus] = useState<PlayerPublicationStatus>(
    player?.publicationStatus ?? 'published',
  );
  const [adminNotes, setAdminNotes] = useState(player?.adminNotes ?? '');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'publish' | 'archive' | null>(null);

  useEffect(() => {
    if (!player) return;
    apiRequest<{ player: PlayerRecord; revisions: PlayerRevisionEntry[] }>(
      `/api/admin/players/${player.id}`,
    )
      .then((res) => setRevisions(res.revisions))
      .catch(() => undefined);
  }, [player]);

  const computedAge = useMemo(() => calculateAge(dateOfBirth), [dateOfBirth]);
  const computedAgeCategory = useMemo(() => computeAgeCategory(computedAge), [computedAge]);
  const liveRatings = useMemo(
    () => calculatePlayerRatings(primaryRole, attributes, ratingConfig),
    [primaryRole, attributes, ratingConfig],
  );

  const isBattingPrimary =
    primaryRole === 'Batter' ||
    primaryRole === 'Wicketkeeper Batter' ||
    primaryRole === 'Batting All-rounder' ||
    primaryRole === 'Bowling All-rounder';
  const isBowlingPrimary =
    primaryRole === 'Fast Bowler' ||
    primaryRole === 'Spin Bowler' ||
    primaryRole === 'Bowling All-rounder' ||
    primaryRole === 'Batting All-rounder';

  const setAttr = (key: keyof PlayerAttributes, val: number) => {
    const clamped = Number.isNaN(val) ? 0 : Math.max(0, Math.min(100, Math.round(val)));
    setAttributes((prev) => ({ ...prev, [key]: clamped }));
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Upload a PNG, JPEG, or WebP photograph.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Photograph file size must be 2 MB or smaller.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ photoUrl: string }>('/api/admin/players/photo', {
        method: 'POST',
        body: { imageDataUrl: dataUrl },
      });
      setPhotoUrl(res.photoUrl);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to upload photograph.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const submitWithStatus = async (targetStatus: PlayerPublicationStatus) => {
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      setActiveSection('basic');
      return;
    }
    if (displayName.trim().length < 2) {
      setErrorMsg('Display name must be at least 2 characters.');
      setActiveSection('basic');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
      setErrorMsg('Valid date of birth (YYYY-MM-DD) is required.');
      setActiveSection('basic');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        displayName: displayName.trim(),
        photoUrl,
        dateOfBirth,
        nationality,
        countryOfOrigin: countryOfOrigin.trim() || nationality,
        primaryRole,
        secondaryRole: secondaryRole.trim() || null,
        battingHand,
        bowlingArm,
        bowlingStyle,
        description: description.trim(),
        biography: biography.trim(),
        isActive: targetStatus === 'archived' ? false : isActive,
        publicationStatus: targetStatus,
        adminNotes: adminNotes.trim(),
        attributes,
        market: {
          ...market,
          auctionAvailable: targetStatus === 'published' ? market.auctionAvailable : false,
        },
        form: {
          ...form,
          ageCategory: computedAgeCategory,
        },
        eligibleLeagues,
        seasonOverrides,
      };

      if (isEditing && player) {
        const res = await apiRequest<{ player: PlayerRecord }>(`/api/admin/players/${player.id}`, {
          method: 'PATCH',
          body: payload,
        });
        onSaved(res.player, `Saved updates for ${res.player.fullName} (${res.player.publicationStatus}).`);
      } else {
        const res = await apiRequest<{ player: PlayerRecord }>('/api/admin/players', {
          method: 'POST',
          body: payload,
        });
        onSaved(res.player, `Created player ${res.player.fullName} (${res.player.playerCode}) as ${res.player.publicationStatus}.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to save player record.');
    } finally {
      setSaving(false);
      setConfirmAction(null);
    }
  };

  const renderSliderGrid = (fields: Array<{ key: keyof PlayerAttributes; label: string }>) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {fields.map(({ key, label }) => {
        const val = attributes[key];
        return (
          <div key={key} className="bg-[#0B1B33] border border-[#1F3352] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor={`attr-${key}`} className="text-xs font-display-sans font-medium text-slate-200">
                {label}
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={val}
                onChange={(e) => setAttr(key, Number(e.target.value))}
                className="w-16 bg-[#101F36] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-2 py-1 text-right text-xs font-mono-data text-[#D4AF37]"
              />
            </div>
            <input
              id={`attr-${key}`}
              type="range"
              min={0}
              max={100}
              value={val}
              onChange={(e) => setAttr(key, Number(e.target.value))}
              className="w-full accent-[#D4AF37] cursor-pointer"
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#0B1B33]/85 flex items-center justify-center p-3 sm:p-6">
      <div className="bg-[#101F36] border border-[#293852] text-white w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl">
        {/* Top Modal Header + Live Calculated Ratings Bar */}
        <div className="px-5 py-4 border-b border-[#1F3352] bg-[#0B1B33] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerAvatar
              photoUrl={photoUrl}
              name={displayName || fullName || 'New Player'}
              role={primaryRole}
              tier={market.playerTier}
              size="md"
            />
            <div className="min-w-0">
              <p className="font-display-sans text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                {isEditing ? `Edit Player · ${player!.playerCode}` : 'Create New Player Record'}
              </p>
              <h2 className="font-editorial text-xl font-bold text-white truncate">
                {fullName || 'Untitled Cricketer Profile'}
              </h2>
            </div>
          </div>

          {/* Live Calculated Discipline Ratings */}
          <div className="flex items-center gap-4 sm:gap-6 bg-[#101F36] border border-[#1F3352] px-4 py-2">
            <div className="text-center">
              <p className="text-[10px] font-display-sans uppercase text-[#D4AF37]">OVR</p>
              <p className="font-display-sans font-bold text-xl text-white tabular-nums">
                {liveRatings.overallRating}
              </p>
            </div>
            <div className="h-7 w-px bg-[#1F3352]" />
            <div className="text-center">
              <p className="text-[10px] font-display-sans uppercase text-slate-400">BAT</p>
              <p className="font-mono-data text-sm text-slate-200 tabular-nums">{liveRatings.battingRating}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-display-sans uppercase text-slate-400">BOWL</p>
              <p className="font-mono-data text-sm text-slate-200 tabular-nums">{liveRatings.bowlingRating}</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-display-sans uppercase text-slate-400">FLD</p>
              <p className="font-mono-data text-sm text-slate-200 tabular-nums">{liveRatings.fieldingRating}</p>
            </div>
            <div className="hidden sm:block text-center">
              <p className="text-[10px] font-display-sans uppercase text-slate-400">FIT</p>
              <p className="font-mono-data text-sm text-slate-200 tabular-nums">{liveRatings.fitnessRating}</p>
            </div>
            <span className="hidden md:inline text-[10px] font-mono-data text-slate-400">
              {liveRatings.ratingVersion}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player form"
            className="p-2 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Warning Strip for Missing Role-Critical Attributes or Validation Error */}
        {(errorMsg || liveRatings.warnings.length > 0) && (
          <div className="px-5 py-2.5 bg-[#0B1B33] border-b border-[#1F3352] space-y-1">
            {errorMsg && (
              <p className="text-xs text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                <span>{errorMsg}</span>
              </p>
            )}
            {liveRatings.warnings.map((w) => (
              <p key={w} className="text-xs text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        )}

        {/* Body: 10-Section Sidebar + Form Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          <nav
            aria-label="Player form sections"
            className="md:w-56 shrink-0 bg-[#0B1B33] border-b md:border-b-0 md:border-r border-[#1F3352] p-2 md:p-3 flex md:flex-col gap-1 overflow-x-auto"
          >
            {SECTIONS.filter((s) => !s.editOnly || isEditing).map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`px-3 py-2 text-left text-xs font-display-sans font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  activeSection === sec.id
                    ? 'bg-[#1E40AF] text-white font-semibold'
                    : 'text-slate-300 hover:bg-[#101F36] hover:text-white'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {activeSection === 'basic' && (
              <div className="space-y-5">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 1 · Player Identity &amp; Photograph
                </h3>

                {/* Real Photo Upload */}
                <div className="bg-[#0B1B33] border border-[#1F3352] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <PlayerAvatar
                      photoUrl={photoUrl}
                      name={displayName || fullName || 'Player'}
                      role={primaryRole}
                      tier={market.playerTier}
                      size="lg"
                    />
                    <div>
                      <p className="font-display-sans text-xs font-semibold text-white">
                        Profile Photograph
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Upload PNG, JPEG, or WebP (max 2 MB). Stored securely on server.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-2 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-3.5 py-2 cursor-pointer">
                      {uploadingPhoto ? <Upload className="w-3.5 h-3.5 animate-pulse" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handlePhotoSelect(e)}
                        className="sr-only"
                      />
                    </label>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl(null)}
                        className="border border-[#293852] hover:border-red-400 text-slate-300 hover:text-red-300 text-xs px-3 py-2 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (!isEditing && !displayName) {
                          const parts = e.target.value.trim().split(/\s+/);
                          if (parts.length >= 2) {
                            setDisplayName(`${parts[0][0]}. ${parts[parts.length - 1]}`);
                          }
                        }
                      }}
                      placeholder="e.g. Aarav Kulkarni"
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Display Name *
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. A. Kulkarni"
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Date of Birth * (Age: {computedAge} yrs · {computedAgeCategory})
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Nationality *
                    </label>
                    <select
                      value={nationality}
                      onChange={(e) => {
                        setNationality(e.target.value);
                        if (!countryOfOrigin || countryOfOrigin === nationality) {
                          setCountryOfOrigin(e.target.value);
                        }
                      }}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {CRICKET_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Country of Origin
                    </label>
                    <input
                      type="text"
                      value={countryOfOrigin}
                      onChange={(e) => setCountryOfOrigin(e.target.value)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'role' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F3352] pb-2">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Section 2 · Role &amp; Playing Style
                  </h3>
                  <button
                    type="button"
                    onClick={() => setAttributes(computeDefaultAttributesForRole(primaryRole))}
                    className="border border-[#293852] hover:border-[#D4AF37] text-xs font-display-sans text-[#D4AF37] px-3 py-1.5 cursor-pointer"
                  >
                    Apply {primaryRole} Baseline Attributes
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Primary Playing Role *
                    </label>
                    <select
                      value={primaryRole}
                      onChange={(e) => setPrimaryRole(e.target.value as PlayerRole)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {PLAYER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Secondary Classification (Optional)
                    </label>
                    <select
                      value={secondaryRole}
                      onChange={(e) => setSecondaryRole(e.target.value)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      <option value="">None</option>
                      {SECONDARY_ROLES.map((sr) => (
                        <option key={sr} value={sr}>
                          {sr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Batting Hand
                    </label>
                    <select
                      value={battingHand}
                      onChange={(e) => setBattingHand(e.target.value as BattingHand)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {BATTING_HANDS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Bowling Arm
                    </label>
                    <select
                      value={bowlingArm}
                      onChange={(e) => setBowlingArm(e.target.value as BowlingArm)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {BOWLING_ARMS.map((arm) => (
                        <option key={arm} value={arm}>
                          {arm}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Bowling Style
                    </label>
                    <select
                      value={bowlingStyle}
                      onChange={(e) => setBowlingStyle(e.target.value)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {BOWLING_STYLES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Editorial Scouting Summary
                    </label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Concise one-line tactical summary shown on player discovery cards"
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Player Biography
                    </label>
                    <textarea
                      rows={3}
                      value={biography}
                      onChange={(e) => setBiography(e.target.value)}
                      placeholder="Career context, tactical strengths, and international/domestic pedigree..."
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'batting' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-2">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Section 3 · Batting Technical Attributes (0–100)
                  </h3>
                  <span className="text-xs font-display-sans text-[#D4AF37]">
                    {isBattingPrimary ? 'Primary Role Emphasis' : 'Secondary Discipline'}
                  </span>
                </div>
                {renderSliderGrid(BATTING_FIELDS)}
              </div>
            )}

            {activeSection === 'bowling' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-2">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Section 4 · Bowling Technical Attributes (0–100)
                  </h3>
                  <span className="text-xs font-display-sans text-[#D4AF37]">
                    {isBowlingPrimary ? 'Primary Role Emphasis' : 'Secondary Discipline'}
                  </span>
                </div>
                {renderSliderGrid(BOWLING_FIELDS)}
              </div>
            )}

            {activeSection === 'fielding' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-2">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Section 5 · Fielding &amp; Wicketkeeping (0–100)
                  </h3>
                  <span className="text-xs font-display-sans text-[#D4AF37]">
                    {primaryRole === 'Wicketkeeper Batter' ? 'Wicketkeeping Weighted' : 'Standard Fielding'}
                  </span>
                </div>
                {renderSliderGrid(FIELDING_FIELDS)}
              </div>
            )}

            {activeSection === 'mental' && (
              <div className="space-y-4">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 6 · Physical &amp; Mental Attributes (0–100)
                </h3>
                {renderSliderGrid(MENTAL_FIELDS)}
              </div>
            )}

            {activeSection === 'market' && (
              <div className="space-y-5">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 7 · Auction &amp; Market Valuation
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Base Price Amount
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={25000}
                      value={market.basePriceAmount}
                      onChange={(e) =>
                        setMarket((m) => ({ ...m, basePriceAmount: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Currency
                    </label>
                    <select
                      value={market.basePriceCurrency}
                      onChange={(e) => setMarket((m) => ({ ...m, basePriceCurrency: e.target.value }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="INR">INR (₹)</option>
                      <option value="AUD">AUD (A$)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Estimated Market Value
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={25000}
                      value={market.estimatedMarketValue}
                      onChange={(e) =>
                        setMarket((m) => ({ ...m, estimatedMarketValue: Math.max(0, Number(e.target.value)) }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Internal Reserve Price (Admin Only)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={25000}
                      value={market.reservePrice ?? ''}
                      onChange={(e) =>
                        setMarket((m) => ({
                          ...m,
                          reservePrice: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                        }))
                      }
                      placeholder="Optional"
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Player Tier
                    </label>
                    <select
                      value={market.playerTier}
                      onChange={(e) => setMarket((m) => ({ ...m, playerTier: e.target.value as PlayerTier }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      {PLAYER_TIERS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label} ({t.subtitle})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Expected Auction Demand
                    </label>
                    <select
                      value={market.expectedAuctionDemand}
                      onChange={(e) =>
                        setMarket((m) => ({
                          ...m,
                          expectedAuctionDemand: e.target.value as ExpectedAuctionDemand,
                        }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      <option value="Low">Low</option>
                      <option value="Moderate">Moderate</option>
                      <option value="High">High</option>
                      <option value="Marquee">Marquee</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Overseas Classification
                    </label>
                    <select
                      value={market.overseasClassification}
                      onChange={(e) =>
                        setMarket((m) => ({
                          ...m,
                          overseasClassification: e.target.value as OverseasClassification,
                        }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      <option value="Domestic">Domestic</option>
                      <option value="Overseas">Overseas</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Preferred Formats
                    </label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {CRICKET_FORMATS.map((fmt) => {
                        const selected = market.preferredFormats.includes(fmt);
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() =>
                              setMarket((m) => ({
                                ...m,
                                preferredFormats: selected
                                  ? m.preferredFormats.filter((x) => x !== fmt)
                                  : [...m.preferredFormats, fmt],
                              }))
                            }
                            className={`px-3 py-1.5 text-xs font-display-sans border cursor-pointer ${
                              selected
                                ? 'bg-[#1E40AF] border-[#3B82F6] text-white'
                                : 'bg-[#0B1B33] border-[#293852] text-slate-300'
                            }`}
                          >
                            {fmt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Contract / Eligibility Note (Admin Only)
                    </label>
                    <input
                      type="text"
                      value={market.contractEligibilityNote}
                      onChange={(e) =>
                        setMarket((m) => ({ ...m, contractEligibilityNote: e.target.value }))
                      }
                      placeholder="Internal notes on availability windows or NOC status"
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'form' && (
              <div className="space-y-5">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 8 · Form, Potential &amp; Career Baseline
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Current Form (0–100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={form.currentForm}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, currentForm: Math.max(0, Math.min(100, Number(e.target.value))) }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Recent Performance (0–100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={form.recentPerformance}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          recentPerformance: Math.max(0, Math.min(100, Number(e.target.value))),
                        }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Ceiling Potential (0–100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={form.potential}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, potential: Math.max(0, Math.min(100, Number(e.target.value))) }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Injury Risk
                    </label>
                    <select
                      value={form.injuryRisk}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          injuryRisk: e.target.value as PlayerFormProfile['injuryRisk'],
                        }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm text-white"
                    >
                      <option value="Low">Low</option>
                      <option value="Moderate">Moderate</option>
                      <option value="Elevated">Elevated</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Fitness Condition
                    </label>
                    <select
                      value={form.fitnessCondition}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          fitnessCondition: e.target.value as PlayerFormProfile['fitnessCondition'],
                        }))
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm text-white"
                    >
                      <option value="Match Fit">Match Fit</option>
                      <option value="Managed Workload">Managed Workload</option>
                      <option value="Recovering">Recovering</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Development Trajectory
                    </label>
                    <input
                      type="text"
                      value={form.developmentTrajectory}
                      onChange={(e) => setForm((f) => ({ ...f, developmentTrajectory: e.target.value }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1F3352] grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-display-sans text-slate-400 mb-1">Matches</label>
                    <input
                      type="number"
                      min={0}
                      value={form.careerMatches}
                      onChange={(e) => setForm((f) => ({ ...f, careerMatches: Math.max(0, Number(e.target.value)) }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans text-slate-400 mb-1">Career Runs</label>
                    <input
                      type="number"
                      min={0}
                      value={form.careerRuns}
                      onChange={(e) => setForm((f) => ({ ...f, careerRuns: Math.max(0, Number(e.target.value)) }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans text-slate-400 mb-1">Strike Rate</label>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={form.careerStrikeRate}
                      onChange={(e) => setForm((f) => ({ ...f, careerStrikeRate: Math.max(0, Number(e.target.value)) }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans text-slate-400 mb-1">Wickets</label>
                    <input
                      type="number"
                      min={0}
                      value={form.careerWickets}
                      onChange={(e) => setForm((f) => ({ ...f, careerWickets: Math.max(0, Number(e.target.value)) }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-sm font-mono-data text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-display-sans text-slate-400 mb-1">Economy</label>
                    <input
                      type="number"
                      min={0}
                      step={0.05}
                      value={form.careerEconomy}
                      onChange={(e) => setForm((f) => ({ ...f, careerEconomy: Math.max(0, Number(e.target.value)) }))}
                      className="w-full bg-[#0B1B33] border border-[#293852] px-2.5 py-1.5 text-sm font-mono-data text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'leagues' && (
              <div className="space-y-5">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 9 · League Eligibility &amp; Season Overrides
                </h3>

                <div>
                  <p className="text-xs font-display-sans text-slate-300 mb-2">
                    Eligible Competitions
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {GLOBAL_LEAGUES_PREVIEW.map((lg) => {
                      const active = eligibleLeagues.includes(lg.code);
                      return (
                        <button
                          key={lg.code}
                          type="button"
                          onClick={() =>
                            setEligibleLeagues((prev) =>
                              active ? prev.filter((c) => c !== lg.code) : [...prev, lg.code],
                            )
                          }
                          className={`p-3 border text-left flex items-center justify-between cursor-pointer ${
                            active
                              ? 'bg-[#1E40AF]/25 border-[#3B82F6] text-white'
                              : 'bg-[#0B1B33] border-[#1F3352] text-slate-300'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-display-sans font-semibold">{lg.name}</p>
                            <p className="text-[11px] text-slate-400">{lg.country} · {lg.code}</p>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1F3352] space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-display-sans font-semibold text-white">
                      Season-Specific Overrides
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSeasonOverrides((prev) => [
                          ...prev,
                          {
                            leagueCode: eligibleLeagues[0] ?? 'AUS',
                            seasonLabel: 'Season I',
                            basePriceAmount: market.basePriceAmount,
                            basePriceCurrency: market.basePriceCurrency,
                            auctionAvailable: true,
                            overseasForLeague: market.overseasClassification === 'Overseas',
                            notes: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 border border-[#293852] hover:border-[#D4AF37] text-xs font-display-sans text-[#D4AF37] px-3 py-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Season Override</span>
                    </button>
                  </div>

                  {seasonOverrides.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No league-specific overrides configured; default market valuation applies across eligible leagues.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {seasonOverrides.map((ov, idx) => (
                        <div key={idx} className="bg-[#0B1B33] border border-[#1F3352] p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">League</label>
                            <select
                              value={ov.leagueCode}
                              onChange={(e) =>
                                setSeasonOverrides((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, leagueCode: e.target.value } : row)),
                                )
                              }
                              className="w-full bg-[#101F36] border border-[#293852] px-2 py-1.5 text-xs text-white"
                            >
                              {GLOBAL_LEAGUES_PREVIEW.map((lg) => (
                                <option key={lg.code} value={lg.code}>
                                  {lg.code}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Season</label>
                            <input
                              type="text"
                              value={ov.seasonLabel}
                              onChange={(e) =>
                                setSeasonOverrides((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, seasonLabel: e.target.value } : row)),
                                )
                              }
                              className="w-full bg-[#101F36] border border-[#293852] px-2 py-1.5 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Base Price</label>
                            <input
                              type="number"
                              value={ov.basePriceAmount}
                              onChange={(e) =>
                                setSeasonOverrides((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, basePriceAmount: Math.max(0, Number(e.target.value)) } : row,
                                  ),
                                )
                              }
                              className="w-full bg-[#101F36] border border-[#293852] px-2 py-1.5 text-xs font-mono-data text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">Overseas Rule</label>
                            <select
                              value={ov.overseasForLeague ? 'overseas' : 'domestic'}
                              onChange={(e) =>
                                setSeasonOverrides((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, overseasForLeague: e.target.value === 'overseas' } : row,
                                  ),
                                )
                              }
                              className="w-full bg-[#101F36] border border-[#293852] px-2 py-1.5 text-xs text-white"
                            >
                              <option value="domestic">Domestic</option>
                              <option value="overseas">Overseas</option>
                            </select>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setSeasonOverrides((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                              aria-label="Remove season override"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === 'publication' && (
              <div className="space-y-5">
                <h3 className="font-editorial text-lg font-bold text-white border-b border-[#1F3352] pb-2">
                  Section 10 · Publication Governance &amp; Internal Notes
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Publication Lifecycle Status
                    </label>
                    <select
                      value={publicationStatus}
                      onChange={(e) => setPublicationStatus(e.target.value as PlayerPublicationStatus)}
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    >
                      <option value="draft">Draft (Hidden from Main Game)</option>
                      <option value="pending_review">Pending Review (Staged)</option>
                      <option value="approved">Approved (Ready for Publication)</option>
                      <option value="rejected">Rejected</option>
                      <option value="published">Published (Live in Main Game)</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Active Roster Status
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsActive((v) => !v)}
                      className={`w-full px-3 py-2 text-sm font-display-sans font-semibold border text-left cursor-pointer ${
                        isActive
                          ? 'bg-[#16A34A]/20 border-[#16A34A] text-emerald-300'
                          : 'bg-[#0B1B33] border-[#293852] text-slate-400'
                      }`}
                    >
                      {isActive ? 'Active (Eligible when Published)' : 'Inactive (Hidden from Discovery)'}
                    </button>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-display-sans text-slate-300 mb-1.5">
                      Internal Administrator Notes (Never exposed to players)
                    </label>
                    <textarea
                      rows={4}
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      placeholder="Review comments, scouting sources, or balance calibration notes..."
                      className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'revisions' && isEditing && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 border-b border-[#1F3352] pb-2">
                  <History className="w-4 h-4 text-[#D4AF37]" />
                  <h3 className="font-editorial text-lg font-bold text-white">
                    Player Revision History
                  </h3>
                </div>
                {revisions.length === 0 ? (
                  <p className="text-xs text-slate-400">No revision history recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#0B1B33]">
                    {revisions.map((rev) => (
                      <div key={rev.id} className="p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="font-mono-data text-[#D4AF37]">{rev.action}</p>
                          <p className="text-slate-200 mt-0.5">{rev.summary}</p>
                        </div>
                        <div className="text-left sm:text-right text-slate-400 shrink-0">
                          <p>{rev.actorEmail}</p>
                          <p className="font-mono-data text-[11px]">
                            {new Date(rev.createdAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Explicit Confirmation Banner before Publish / Archive */}
        {confirmAction && (
          <div className="px-5 py-3 bg-amber-950/60 border-t border-[#F59E0B]/50 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-amber-100">
              {confirmAction === 'publish'
                ? 'Confirm Publication: Publishing makes this player immediately visible to franchise owners in the Main Game Player Discovery.'
                : 'Confirm Archive: Archiving removes this player from Main Game visibility while retaining historical records.'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="border border-amber-300/40 text-amber-100 text-xs px-3 py-1.5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void submitWithStatus(confirmAction === 'publish' ? 'published' : 'archived')
                }
                className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-1.5 cursor-pointer"
              >
                {saving
                  ? 'Processing...'
                  : confirmAction === 'publish'
                    ? 'Confirm & Publish'
                    : 'Confirm Archive'}
              </button>
            </div>
          </div>
        )}

        {/* Footer Action Bar */}
        <div className="px-5 py-3.5 border-t border-[#1F3352] bg-[#0B1B33] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="border border-[#293852] hover:border-white text-slate-300 font-display-sans text-xs font-semibold px-4 py-2 cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void submitWithStatus('draft')}
              className="border border-[#293852] hover:border-[#D4AF37] text-slate-200 font-display-sans font-semibold text-xs px-4 py-2 cursor-pointer"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                if (publicationStatus === 'published' && player?.publicationStatus !== 'published') {
                  setConfirmAction('publish');
                } else if (publicationStatus === 'archived' && player?.publicationStatus !== 'archived') {
                  setConfirmAction('archive');
                } else {
                  void submitWithStatus(publicationStatus);
                }
              }}
              className="bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-xs px-4 py-2 cursor-pointer"
            >
              {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Player'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmAction('publish')}
              className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 cursor-pointer"
            >
              Publish Player
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
