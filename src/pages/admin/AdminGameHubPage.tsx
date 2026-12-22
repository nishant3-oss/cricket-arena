import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarClock,
  LayoutGrid,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import type {
  ChallengeDefinition,
  GameEventRecord,
  GameEventType,
  GameHomeConfig,
  LobbyModeId,
} from '../../types/domain.ts';

interface AdminAvailablePlayerOption {
  id: string;
  fullName: string;
  nationality: string;
  primaryRole: string;
  overallRating: number;
  tier: string;
}

interface AdminGameHubPayload {
  homeConfig: GameHomeConfig;
  events: GameEventRecord[];
  challenges: ChallengeDefinition[];
  availablePlayers?: AdminAvailablePlayerOption[];
}

const LOBBY_MODE_OPTIONS: Array<{ id: LobbyModeId; label: string }> = [
  { id: 'career', label: 'Career Mode' },
  { id: 'auction', label: 'Auction Arena' },
  { id: 'tournament', label: 'Tournament Mode' },
  { id: 'multiplayer', label: 'Multiplayer' },
  { id: 'challenge', label: 'Challenge Mode' },
  { id: 'custom', label: 'Custom Game' },
  { id: 'franchise', label: 'My Franchise' },
  { id: 'records', label: 'Records & Stats' },
];

const BACKDROP_PRESETS: Array<{ label: string; url: string }> = [
  { label: 'Twilight Cricket Stadium', url: '/src/assets/images/hero_stadium_twilight_1797259581759.jpg' },
  { label: 'Championship Floodlights', url: '/src/assets/images/mode_tournament_stadium_1797409192916.jpg' },
  { label: 'Auction Hall Spotlight', url: '/src/assets/images/quickplay_solo_arena_1797259581511.jpg' },
  { label: 'Executive Franchise Boardroom', url: '/src/assets/images/hq_boardroom_warroom_1797259582025.jpg' },
];

export function AdminGameHubPage() {
  const [data, setData] = useState<AdminGameHubPayload | null>(null);
  const [configDraft, setConfigDraft] = useState<GameHomeConfig | null>(null);
  const [selectedAddPlayerId, setSelectedAddPlayerId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  // Create event fields
  const [evtTitle, setEvtTitle] = useState('');
  const [evtType, setEvtType] = useState<GameEventType>('limited_event');
  const [evtSub, setEvtSub] = useState('');
  const [evtReward, setEvtReward] = useState('+400 XP · +150 Reputation');
  const [evtRoute, setEvtRoute] = useState('/challenges');

  // Broadcast notification fields
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifRoute, setNotifRoute] = useState('/challenges');

  const loadHub = useCallback(async () => {
    try {
      const res = await apiRequest<AdminGameHubPayload>('/api/admin/game-hub');
      setData(res);
      setConfigDraft({
        ...res.homeConfig,
        featuredPlayerIds: res.homeConfig.featuredPlayerIds ?? [],
        visibleLobbyModes:
          res.homeConfig.visibleLobbyModes ?? LOBBY_MODE_OPTIONS.map((m) => m.id),
        heroBackdropUrl:
          res.homeConfig.heroBackdropUrl ??
          '/src/assets/images/hero_stadium_twilight_1797259581759.jpg',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load Game Hub config.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configDraft) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest('/api/admin/game-hub', {
        method: 'PATCH',
        body: configDraft,
      });
      setNotice({ type: 'success', message: 'Game Hub home configuration published live.' });
      void loadHub();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to update Game Hub.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEvent = async (evt: GameEventRecord) => {
    try {
      await apiRequest(`/api/admin/game-hub/events/${evt.id}`, {
        method: 'PATCH',
        body: { isActive: !evt.isActive },
      });
      void loadHub();
    } catch {
      // ignore
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest('/api/admin/game-hub/events', {
        method: 'POST',
        body: {
          title: evtTitle,
          eventType: evtType,
          subtitle: evtSub || 'Special Franchise Event',
          description: evtSub || 'Limited-time auction challenge event.',
          rewardSummary: evtReward,
          targetRoute: evtRoute,
        },
      });
      setEvtTitle('');
      setEvtSub('');
      setNotice({ type: 'success', message: 'Created new live game event.' });
      void loadHub();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to create event.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest('/api/admin/game-hub/notifications/broadcast', {
        method: 'POST',
        body: {
          title: notifTitle,
          message: notifMsg,
          category: 'event',
          actionRoute: notifRoute,
          actionLabel: 'Inspect',
        },
      });
      setNotifTitle('');
      setNotifMsg('');
      setNotice({ type: 'success', message: 'Broadcast notification pushed to all franchise owners.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to send broadcast.',
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleLobbyMode = (modeId: LobbyModeId) => {
    if (!configDraft) return;
    const current = configDraft.visibleLobbyModes ?? LOBBY_MODE_OPTIONS.map((m) => m.id);
    const exists = current.includes(modeId);
    if (exists && current.length <= 1) return; // keep at least one visible mode
    const next = exists ? current.filter((m) => m !== modeId) : [...current, modeId];
    setConfigDraft({ ...configDraft, visibleLobbyModes: next });
  };

  const addFeaturedPlayer = () => {
    if (!configDraft || !selectedAddPlayerId) return;
    const current = configDraft.featuredPlayerIds ?? [];
    if (current.includes(selectedAddPlayerId) || current.length >= 6) return;
    setConfigDraft({ ...configDraft, featuredPlayerIds: [...current, selectedAddPlayerId] });
    setSelectedAddPlayerId('');
  };

  const moveFeaturedPlayer = (index: number, delta: -1 | 1) => {
    if (!configDraft) return;
    const current = [...(configDraft.featuredPlayerIds ?? [])];
    const target = index + delta;
    if (target < 0 || target >= current.length) return;
    const [moved] = current.splice(index, 1);
    current.splice(target, 0, moved);
    setConfigDraft({ ...configDraft, featuredPlayerIds: current });
  };

  const removeFeaturedPlayer = (id: string) => {
    if (!configDraft) return;
    setConfigDraft({
      ...configDraft,
      featuredPlayerIds: (configDraft.featuredPlayerIds ?? []).filter((pid) => pid !== id),
    });
  };

  const availableOptions = data?.availablePlayers ?? [];

  return (
    <AdminLayout sectionTitle="Game Hub & Events Configuration" breadcrumb="Game Management / Game Hub Config">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading || !data || !configDraft ? (
          <LoadingStateBlock dark label="Loading Game Hub configuration..." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Home Screen & Featured Modes Config */}
            <EditorialCard dark className="lg:col-span-7 p-6">
              <div className="flex items-center gap-2 border-b border-[#1F3352] pb-3 mb-5">
                <LayoutGrid className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <h2 className="font-editorial text-xl font-bold text-white">
                  Main Lobby Hero, Featured Players &amp; Mode Visibility
                </h2>
              </div>

              <form onSubmit={handleSaveConfig} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 mb-1">Hero Headline</label>
                  <input
                    type="text"
                    value={configDraft.heroHeadline}
                    onChange={(e) => setConfigDraft({ ...configDraft, heroHeadline: e.target.value })}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Hero Subheadline</label>
                  <input
                    type="text"
                    value={configDraft.heroSubheadline}
                    onChange={(e) => setConfigDraft({ ...configDraft, heroSubheadline: e.target.value })}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-300 mb-1">Announcement Title</label>
                    <input
                      type="text"
                      value={configDraft.announcementTitle}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, announcementTitle: e.target.value })
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Featured Challenge</label>
                    <select
                      value={configDraft.featuredChallengeId || ''}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, featuredChallengeId: e.target.value || null })
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                    >
                      {data.challenges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Promotional Artwork Backdrop</label>
                  <select
                    value={configDraft.heroBackdropUrl || BACKDROP_PRESETS[0].url}
                    onChange={(e) => setConfigDraft({ ...configDraft, heroBackdropUrl: e.target.value })}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  >
                    {BACKDROP_PRESETS.map((p) => (
                      <option key={p.url} value={p.url}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Promotional Banner Text</label>
                  <textarea
                    rows={2}
                    value={configDraft.promoBannerText}
                    onChange={(e) => setConfigDraft({ ...configDraft, promoBannerText: e.target.value })}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-300 mb-1">Banner CTA Label</label>
                    <input
                      type="text"
                      value={configDraft.promoBannerCtaLabel}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, promoBannerCtaLabel: e.target.value })
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Banner CTA Route</label>
                    <input
                      type="text"
                      value={configDraft.promoBannerCtaRoute}
                      onChange={(e) =>
                        setConfigDraft({ ...configDraft, promoBannerCtaRoute: e.target.value })
                      }
                      className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                    />
                  </div>
                </div>

                {/* Lobby Mode Visibility */}
                <div className="pt-2 border-t border-[#1F3352]">
                  <p className="block text-slate-300 font-semibold mb-2">
                    Visible Lobby Game Modes
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {LOBBY_MODE_OPTIONS.map((mode) => {
                      const checked = (configDraft.visibleLobbyModes ?? []).includes(mode.id);
                      return (
                        <label
                          key={mode.id}
                          className={`flex items-center gap-2 px-2.5 py-2 border cursor-pointer ${
                            checked
                              ? 'bg-[#0E2240] border-[#D4AF37]/60 text-white'
                              : 'bg-[#081529] border-[#1F3352] text-slate-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleLobbyMode(mode.id)}
                            className="accent-[#D4AF37]"
                          />
                          <span className="truncate">{mode.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Featured Player Ordering */}
                <div className="pt-2 border-t border-[#1F3352] space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-slate-300 font-semibold">
                      Featured Player Showcase Order (Up to 6; auto-fills remaining slots)
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={selectedAddPlayerId}
                      onChange={(e) => setSelectedAddPlayerId(e.target.value)}
                      className="flex-1 bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                    >
                      <option value="">Select published player to feature...</option>
                      {availableOptions
                        .filter((p) => !(configDraft.featuredPlayerIds ?? []).includes(p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.fullName} ({p.primaryRole} · OVR {p.overallRating} · {p.tier})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={addFeaturedPlayer}
                      disabled={!selectedAddPlayerId || (configDraft.featuredPlayerIds?.length ?? 0) >= 6}
                      className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#1E3A8A] disabled:opacity-50 text-white px-3 py-2 font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                  {(configDraft.featuredPlayerIds ?? []).length > 0 && (
                    <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#081529]">
                      {(configDraft.featuredPlayerIds ?? []).map((pid, idx) => {
                        const info = availableOptions.find((p) => p.id === pid);
                        return (
                          <div key={pid} className="px-3 py-2 flex items-center justify-between gap-2">
                            <span className="text-white truncate">
                              {idx + 1}. {info ? `${info.fullName} · ${info.primaryRole} (OVR ${info.overallRating})` : pid}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveFeaturedPlayer(idx, -1)}
                                disabled={idx === 0}
                                aria-label="Move player up"
                                className="p-1 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveFeaturedPlayer(idx, 1)}
                                disabled={idx === (configDraft.featuredPlayerIds?.length ?? 1) - 1}
                                aria-label="Move player down"
                                className="p-1 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFeaturedPlayer(pid)}
                                aria-label="Remove featured player"
                                className="p-1 text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold px-5 py-2.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Publish Home Configuration</span>
                </button>
              </form>
            </EditorialCard>

            {/* Broadcast Notification */}
            <EditorialCard dark className="lg:col-span-5 p-6">
              <div className="flex items-center gap-2 border-b border-[#1F3352] pb-3 mb-5">
                <Bell className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                <h2 className="font-editorial text-xl font-bold text-white">
                  Broadcast Player Notification
                </h2>
              </div>
              <form onSubmit={handleBroadcast} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 mb-1">Notification Title</label>
                  <input
                    type="text"
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="e.g., Weekend Auction Championship Live"
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Message</label>
                  <textarea
                    rows={3}
                    required
                    value={notifMsg}
                    onChange={(e) => setNotifMsg(e.target.value)}
                    placeholder="Message delivered directly to owner HQ notification drawers..."
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Target Route</label>
                  <input
                    type="text"
                    value={notifRoute}
                    onChange={(e) => setNotifRoute(e.target.value)}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-2 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-bold py-2.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send Global Notification</span>
                </button>
              </form>
            </EditorialCard>

            {/* Active Events Manager */}
            <EditorialCard dark className="lg:col-span-12 p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[#1F3352] pb-3">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  <h2 className="font-editorial text-xl font-bold text-white">
                    Live Game Events ({data.events.length})
                  </h2>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.events.map((evt) => (
                  <div
                    key={evt.id}
                    className="bg-[#0B1B33] border border-[#1F3352] p-4 flex items-start justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-mono-data text-[#D4AF37]">
                        {evt.code} · {evt.eventType}
                      </p>
                      <p className="font-editorial text-base font-bold text-white mt-0.5">
                        {evt.title}
                      </p>
                      <p className="text-slate-300 mt-1">{evt.rewardSummary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleEvent(evt)}
                      className={`px-3 py-1.5 font-display-sans font-bold cursor-pointer shrink-0 ${
                        evt.isActive
                          ? 'bg-[#16A34A]/20 text-emerald-300 border border-[#16A34A]/40'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {evt.isActive ? 'Active' : 'Hidden'}
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateEvent} className="pt-4 border-t border-[#1F3352] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs items-end">
                <div>
                  <label className="block text-slate-300 mb-1">New Event Title</label>
                  <input
                    type="text"
                    required
                    value={evtTitle}
                    onChange={(e) => setEvtTitle(e.target.value)}
                    placeholder="Event title"
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Type</label>
                  <select
                    value={evtType}
                    onChange={(e) => setEvtType(e.target.value as GameEventType)}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  >
                    <option value="daily_challenge">Daily Challenge</option>
                    <option value="weekly_challenge">Weekly Challenge</option>
                    <option value="featured_challenge">Featured Challenge</option>
                    <option value="limited_event">Limited Event</option>
                    <option value="multiplayer_spotlight">Multiplayer Spotlight</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Subtitle / Pitch</label>
                  <input
                    type="text"
                    value={evtSub}
                    onChange={(e) => setEvtSub(e.target.value)}
                    placeholder="Summary"
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Reward Summary</label>
                  <input
                    type="text"
                    value={evtReward}
                    onChange={(e) => setEvtReward(e.target.value)}
                    className="w-full bg-[#0B1B33] border border-[#293852] px-3 py-2 text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold py-2 px-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Event</span>
                </button>
              </form>
            </EditorialCard>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
