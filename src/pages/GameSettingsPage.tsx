import React, { useState } from 'react';
import { Bell, Building2, Eye, Save, Volume2, VolumeX } from 'lucide-react';
import { GameLayout } from '../components/layout/GameLayout.tsx';
import {
  EditorialCard,
  NotificationBanner,
  type BannerNotice,
} from '../components/ui/EditorialPrimitives.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useGameSettings } from '../context/GameSettingsContext.tsx';
import type { AnimationLevel, InterfaceScale } from '../types/domain.ts';

type SettingsTab = 'audio' | 'display' | 'notifications' | 'franchise';

export function GameSettingsPage() {
  const { player, updatePlayerProfile } = useAuth();
  const { settings, updateSettings } = useGameSettings();
  const [tab, setTab] = useState<SettingsTab>('audio');
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Franchise Charter draft
  const [franchiseName, setFranchiseName] = useState(player?.franchiseName ?? '');
  const [franchiseCity, setFranchiseCity] = useState(player?.franchiseCity ?? '');
  const [franchiseTagline, setFranchiseTagline] = useState(player?.franchiseTagline ?? '');
  const [preferredRegion, setPreferredRegion] = useState(player?.preferredRegion ?? 'Global');
  const [savingProfile, setSavingProfile] = useState(false);

  if (!player) return null;

  const s = settings ?? {
    userId: player.id,
    musicVolume: 40,
    sfxVolume: 75,
    soundMuted: false,
    commentaryEnabled: true,
    animationLevel: 'full' as AnimationLevel,
    reducedMotion: false,
    interfaceScale: 'standard' as InterfaceScale,
    highContrastHud: false,
    language: 'en' as const,
    notifyAuctionAlerts: true,
    notifyMatchResults: true,
    notifyMedicalReports: true,
    notifyContractExpiry: true,
    updatedAt: '',
  };

  const handlePatch = async (patch: Parameters<typeof updateSettings>[0], label: string) => {
    const updated = await updateSettings(patch);
    if (updated) {
      setNotice({ type: 'success', message: `${label} updated.` });
    } else {
      setNotice({ type: 'error', message: `Unable to update ${label}.` });
    }
  };

  const handleSaveFranchise = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      await updatePlayerProfile({
        franchiseName: franchiseName.trim() || null,
        franchiseCity: franchiseCity.trim() || null,
        franchiseTagline: franchiseTagline.trim(),
        preferredRegion,
      });
      setNotice({ type: 'success', message: 'Franchise charter updated.' });
    } catch {
      setNotice({ type: 'error', message: 'Unable to save franchise charter.' });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <GameLayout
      title="Game & Clubhouse Settings"
      subtitle="Calibrate arena audio, commentary, HUD scale, accessibility options, alerts, and franchise charter."
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
        {notice && (
          <div className="shrink-0">
            <NotificationBanner notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        )}

        {/* Section Tabs */}
        <div className="shrink-0 flex items-center gap-1.5 border-b border-[#E2DDD3] pb-1.5 overflow-x-auto hud-scroll">
          {(
            [
              { id: 'audio', label: 'Audio & Commentary', icon: Volume2 },
              { id: 'display', label: 'Display & Accessibility', icon: Eye },
              { id: 'notifications', label: 'Notifications', icon: Bell },
              { id: 'franchise', label: 'Franchise Charter', icon: Building2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 min-h-[36px] text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#0B1B33] text-white'
                    : 'bg-white border border-[#E2DDD3] text-[#475569] hover:text-[#0B1B33]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <EditorialCard className="flex-1 min-h-0 p-3.5 sm:p-5 overflow-y-auto hud-scroll">
          {tab === 'audio' && (
            <div className="space-y-4 sm:space-y-5 max-w-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E2DDD3] pb-3">
                <div>
                  <h3 className="font-editorial text-lg sm:text-xl font-bold text-[#0B1B33]">Arena Audio Engine</h3>
                  <p className="text-xs text-[#475569]">
                    Control ambient stadium soundscapes, auction gavel SFX, and speech commentary.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePatch({ soundMuted: !s.soundMuted }, 'Master Mute')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 min-h-[36px] text-xs font-display-sans font-bold border cursor-pointer ${
                    s.soundMuted
                      ? 'bg-[#EF4444]/10 border-[#EF4444] text-[#B91C1C]'
                      : 'bg-[#16A34A]/10 border-[#16A34A] text-[#166534]'
                  }`}
                >
                  {s.soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  <span>{s.soundMuted ? 'Sound Muted' : 'Sound Active'}</span>
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <div className="flex justify-between font-display-sans font-semibold text-[#0B1B33] mb-1">
                    <span>Auction &amp; Match SFX Volume</span>
                    <span className="font-mono tabular-nums text-[#1E40AF]">{s.sfxVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={s.sfxVolume}
                    onChange={(e) => void updateSettings({ sfxVolume: Number(e.target.value) })}
                    className="w-full accent-[#1E40AF]"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-display-sans font-semibold text-[#0B1B33] mb-1">
                    <span>Ambient Stadium &amp; Menu Bed</span>
                    <span className="font-mono tabular-nums text-[#1E40AF]">{s.musicVolume}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={s.musicVolume}
                    onChange={(e) => void updateSettings({ musicVolume: Number(e.target.value) })}
                    className="w-full accent-[#1E40AF]"
                  />
                </div>

                <label className="flex items-center justify-between p-3 bg-[#F8F6F0] border border-[#E2DDD3] cursor-pointer">
                  <div>
                    <p className="font-display-sans font-bold text-[#0B1B33]">Live Auctioneer &amp; Match Commentary</p>
                    <p className="text-[11px] text-[#475569]">
                      Enable broadcast commentary callouts during live bidding and simulated overs.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={s.commentaryEnabled}
                    onChange={(e) =>
                      void handlePatch({ commentaryEnabled: e.target.checked }, 'Commentary preference')
                    }
                    className="accent-[#1E40AF] w-4 h-4"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'display' && (
            <div className="space-y-5 max-w-2xl text-xs">
              <div className="border-b border-[#E2DDD3] pb-2">
                <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">Display &amp; Accessibility</h3>
                <p className="text-xs text-[#475569]">
                  Customize HUD scaling, animation intensity, contrast, and regional localization.
                </p>
              </div>

              <div>
                <p className="font-display-sans font-semibold text-[#0B1B33] mb-1.5">Interface Scale</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['compact', 'standard', 'comfortable'] as InterfaceScale[]).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => void handlePatch({ interfaceScale: sc }, 'Interface Scale')}
                      className={`rounded-md p-2 min-h-[38px] border capitalize cursor-pointer ${
                        s.interfaceScale === sc
                          ? 'bg-[#0B1B33] border-[#0B1B33] text-white font-bold'
                          : 'bg-white border-[#CBD5E1] text-[#475569]'
                      }`}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="font-display-sans font-semibold text-[#0B1B33] mb-1.5">Animation Density</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['full', 'reduced', 'minimal'] as AnimationLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => void handlePatch({ animationLevel: lvl }, 'Animation Density')}
                      className={`rounded-md p-2 min-h-[38px] border capitalize cursor-pointer ${
                        s.animationLevel === lvl
                          ? 'bg-[#0B1B33] border-[#0B1B33] text-white font-bold'
                          : 'bg-white border-[#CBD5E1] text-[#475569]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between rounded-md p-3 bg-[#F8F6F0] border border-[#E2DDD3] cursor-pointer">
                  <span className="font-display-sans font-semibold text-[#0B1B33]">Reduced Motion Mode</span>
                  <input
                    type="checkbox"
                    checked={s.reducedMotion}
                    onChange={(e) => void handlePatch({ reducedMotion: e.target.checked }, 'Reduced Motion')}
                    className="accent-[#1E40AF] w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between rounded-md p-3 bg-[#F8F6F0] border border-[#E2DDD3] cursor-pointer">
                  <span className="font-display-sans font-semibold text-[#0B1B33]">High-Contrast HUD</span>
                  <input
                    type="checkbox"
                    checked={s.highContrastHud}
                    onChange={(e) => void handlePatch({ highContrastHud: e.target.checked }, 'High Contrast HUD')}
                    className="accent-[#1E40AF] w-4 h-4"
                  />
                </label>
              </div>

              <div>
                <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                  Broadcast Dialect &amp; Localization
                </label>
                <select
                  value={s.language}
                  onChange={(e) =>
                    void handlePatch(
                      { language: e.target.value as typeof s.language },
                      'Broadcast Language',
                    )
                  }
                  className="w-full sm:w-64 rounded-md px-3 py-2 min-h-[38px] border border-[#CBD5E1] bg-white text-[#0B1B33]"
                >
                  <option value="en">International English (USD)</option>
                  <option value="en-GB">British English</option>
                  <option value="en-AU">Australian English</option>
                  <option value="hi-LATN">Indian Premier Broadcast (Latin)</option>
                </select>
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="space-y-3 max-w-2xl text-xs">
              <div className="border-b border-[#E2DDD3] pb-2 mb-3">
                <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">Alert &amp; Dispatch Channels</h3>
                <p className="text-xs text-[#475569]">
                  Choose which operational alerts trigger inside your Clubhouse Notification Feed.
                </p>
              </div>

              {(
                [
                  {
                    key: 'notifyAuctionAlerts',
                    title: 'Auction Room & Outbid Alerts',
                    desc: 'Live gavel notifications, AI counterbids, and room phase transitions.',
                    val: s.notifyAuctionAlerts,
                  },
                  {
                    key: 'notifyMatchResults',
                    title: 'Match Simulation & Facility Completion',
                    desc: 'Final scorecards, tournament progression, and department upgrade confirmations.',
                    val: s.notifyMatchResults,
                  },
                  {
                    key: 'notifyMedicalReports',
                    title: 'Sports Medicine & Injury Reports',
                    desc: 'Training overload knocks, match injuries, and physiotherapy clearances.',
                    val: s.notifyMedicalReports,
                  },
                  {
                    key: 'notifyContractExpiry',
                    title: 'Contract Expiry & Retention Windows',
                    desc: 'Alerts when key starters approach final contract season.',
                    val: s.notifyContractExpiry,
                  },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-4 p-3.5 bg-[#F8F6F0] border border-[#E2DDD3] cursor-pointer"
                >
                  <div>
                    <p className="font-display-sans font-bold text-[#0B1B33]">{item.title}</p>
                    <p className="text-[11px] text-[#475569] mt-0.5">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={item.val}
                    onChange={(e) => void handlePatch({ [item.key]: e.target.checked }, item.title)}
                    className="accent-[#1E40AF] w-4 h-4 shrink-0"
                  />
                </label>
              ))}
            </div>
          )}

          {tab === 'franchise' && (
            <form onSubmit={handleSaveFranchise} className="space-y-4 max-w-xl text-xs">
              <div className="border-b border-[#E2DDD3] pb-2">
                <h3 className="font-editorial text-xl font-bold text-[#0B1B33]">Franchise Identity Charter</h3>
                <p className="text-xs text-[#475569]">
                  Update your franchise title, home city, motto, and primary regional league.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Franchise Name
                  </label>
                  <input
                    type="text"
                    value={franchiseName}
                    onChange={(e) => setFranchiseName(e.target.value)}
                    maxLength={80}
                    className="w-full px-3 py-2 border border-[#CBD5E1] text-sm text-[#0B1B33]"
                  />
                </div>
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Home City
                  </label>
                  <input
                    type="text"
                    value={franchiseCity}
                    onChange={(e) => setFranchiseCity(e.target.value)}
                    maxLength={60}
                    className="w-full px-3 py-2 border border-[#CBD5E1] text-sm text-[#0B1B33]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Preferred Region
                  </label>
                  <select
                    value={preferredRegion}
                    onChange={(e) => setPreferredRegion(e.target.value)}
                    className="w-full px-3 py-2 border border-[#CBD5E1] bg-white text-sm text-[#0B1B33]"
                  >
                    <option value="Global">Global Circuit</option>
                    <option value="Australia">Australia</option>
                    <option value="India">India</option>
                    <option value="England">England</option>
                    <option value="Pakistan">Pakistan</option>
                    <option value="South Africa">South Africa</option>
                    <option value="Caribbean">Caribbean</option>
                  </select>
                </div>
                <div>
                  <label className="block font-display-sans font-semibold text-[#0B1B33] mb-1">
                    Club Motto
                  </label>
                  <input
                    type="text"
                    value={franchiseTagline}
                    onChange={(e) => setFranchiseTagline(e.target.value)}
                    maxLength={120}
                    className="w-full rounded-md px-3 py-2 min-h-[38px] border border-[#CBD5E1] text-sm text-[#0B1B33]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-md bg-[#0B1B33] hover:bg-[#1E40AF] text-white font-display-sans font-bold text-xs px-5 min-h-[38px] cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <span>{savingProfile ? 'Saving...' : 'Save Charter'}</span>
              </button>
            </form>
          )}
        </EditorialCard>
      </div>
    </GameLayout>
  );
}
