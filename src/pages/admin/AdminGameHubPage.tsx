import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarClock,
  LayoutGrid,
  Plus,
  Save,
  Send,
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
} from '../../types/domain.ts';

interface AdminGameHubPayload {
  homeConfig: GameHomeConfig;
  events: GameEventRecord[];
  challenges: ChallengeDefinition[];
}

export function AdminGameHubPage() {
  const [data, setData] = useState<AdminGameHubPayload | null>(null);
  const [configDraft, setConfigDraft] = useState<GameHomeConfig | null>(null);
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
      setConfigDraft(res.homeConfig);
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
                  Main Game Hub Hero &amp; Promotions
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
