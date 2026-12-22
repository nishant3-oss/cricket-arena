import React from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  Globe2,
  Lock,
  Settings,
  Swords,
  UserCircle2,
  X,
} from 'lucide-react';
import type { GameHubDashboardData, UserProfile } from '../../types/domain.ts';
import { GLOBAL_LEAGUES_PREVIEW } from '../../data/phase01Catalog.ts';

export type LobbyDrawerTab = 'events' | 'inbox' | 'career' | 'activity' | 'leagues';

export function LobbyClubhouseDrawer({
  open,
  activeTab,
  onChangeTab,
  onClose,
  hub,
  player,
  onNavigate,
  onMarkNotificationRead,
  onMarkAllRead,
}: {
  open: boolean;
  activeTab: LobbyDrawerTab;
  onChangeTab: (tab: LobbyDrawerTab) => void;
  onClose: () => void;
  hub: GameHubDashboardData | null;
  player: UserProfile;
  onNavigate: (route: string) => void;
  onMarkNotificationRead: (id: string, route: string | null) => void;
  onMarkAllRead: () => void;
}) {
  if (!open || !hub) return null;

  const visibleCodes = new Set(hub.homeConfig.visibleLeagueCodes ?? []);
  const leaguesToDisplay = GLOBAL_LEAGUES_PREVIEW.filter(
    (l) => visibleCodes.size === 0 || visibleCodes.has(l.code),
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Clubhouse Feed Drawer"
    >
      <button
        type="button"
        aria-label="Close drawer"
        className="flex-1"
        onClick={onClose}
      />
      <div className="w-full max-w-2xl bg-[#0B1B33] text-white border-l border-[#243B61] sm:rounded-l-xl h-full flex flex-col shadow-2xl overflow-hidden">
        <div className="px-3.5 sm:px-5 py-3 sm:py-4 border-b border-[#1F3352] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
              Executive Dispatch
            </p>
            <h2 className="font-editorial text-lg sm:text-xl font-bold text-white truncate">
              Updates, Events &amp; Inbox
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('/profile');
              }}
              aria-label="Owner Profile"
              className="hidden sm:inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] px-2.5 min-h-[34px] rounded text-xs font-display-sans text-slate-200 hover:text-white cursor-pointer"
            >
              <UserCircle2 className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>Profile</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('/settings');
              }}
              aria-label="Game Settings"
              className="hidden sm:inline-flex items-center gap-1.5 border border-[#243B61] hover:border-[#D4AF37] bg-[#081529] px-2.5 min-h-[34px] rounded text-xs font-display-sans text-slate-200 hover:text-white cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close clubhouse drawer"
              className="min-h-[38px] min-w-[38px] rounded flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-3.5 sm:px-5 py-2 border-b border-[#1F3352] flex items-center gap-1.5 overflow-x-auto hud-scroll shrink-0 bg-[#081529]">
          {(
            [
              { key: 'events', label: 'Events & Updates', icon: CalendarClock },
              { key: 'inbox', label: `Inbox (${hub.unreadNotificationsCount})`, icon: Bell },
              { key: 'career', label: 'Career & Honors', icon: Award },
              { key: 'activity', label: 'Activity', icon: Swords },
              { key: 'leagues', label: 'Leagues', icon: Globe2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => onChangeTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[34px] rounded text-xs font-display-sans font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#0B1B33]'
                    : 'text-slate-300 hover:bg-[#13294B] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3.5 sm:p-5 space-y-4">
          {activeTab === 'events' && (
            <div className="space-y-4">
              {(hub.homeConfig.announcementTitle || hub.homeConfig.announcementBody) && (
                <div className="border border-[#D4AF37]/45 bg-[#081529] p-4 rounded-md">
                  <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                    Official Arena Update
                  </p>
                  <h3 className="mt-1 font-editorial text-lg font-bold text-white">
                    {hub.homeConfig.announcementTitle}
                  </h3>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    {hub.homeConfig.announcementBody}
                  </p>
                  {hub.homeConfig.promoBannerText && (
                    <div className="mt-3 pt-2.5 border-t border-[#1F3352] flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-200">{hub.homeConfig.promoBannerText}</span>
                      {hub.homeConfig.promoBannerCtaRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigate(hub.homeConfig.promoBannerCtaRoute);
                          }}
                          className="inline-flex items-center gap-1 bg-[#1E40AF] hover:bg-[#1E3A8A] text-white font-display-sans font-semibold text-[11px] px-3 min-h-[30px] rounded whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>{hub.homeConfig.promoBannerCtaLabel || 'Inspect'}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {hub.activeEvents.length === 0 ? (
                  <p className="text-sm text-slate-400">No active featured events scheduled.</p>
                ) : (
                  hub.activeEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className="border border-[#1F3352] bg-[#081529] rounded-md p-4 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-display-sans">
                          <span className="font-bold uppercase tracking-wider text-[#D4AF37]">
                            {evt.eventType.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono-data text-slate-400">{evt.code}</span>
                        </div>
                        <h3 className="mt-1.5 font-editorial text-lg font-bold text-white">{evt.title}</h3>
                        <p className="text-xs font-display-sans font-semibold text-slate-300 mt-0.5">
                          {evt.subtitle}
                        </p>
                        <p className="mt-2 text-xs text-slate-400 leading-relaxed">{evt.description}</p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-[#1F3352] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-display-sans font-semibold text-emerald-400">
                          {evt.rewardSummary}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigate(evt.targetRoute || '/challenges');
                          }}
                          className="inline-flex items-center gap-1 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-[11px] px-3 min-h-[30px] rounded whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Enter</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'inbox' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">
                  {hub.unreadNotificationsCount} unread dispatches
                </span>
                {hub.unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#081529] rounded-md">
                {hub.notifications.length === 0 ? (
                  <p className="p-5 text-sm text-slate-400">All dispatches cleared.</p>
                ) : (
                  hub.notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-70' : ''}`}
                    >
                      <div className="min-w-0">
                        <p className="font-display-sans font-semibold text-sm text-white truncate">
                          {!n.isRead && <span className="text-[#D4AF37] mr-1.5">NEW ·</span>}
                          {n.title}
                        </p>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{n.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onMarkNotificationRead(n.id, n.actionRoute)}
                        className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {n.actionLabel || (n.isRead ? 'View' : 'Mark read')}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'career' && (
            <div className="space-y-4">
              {hub.activeCareerSave && (
                <div className="bg-[#081529] border border-[#D4AF37]/50 rounded-md p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                      Active Dynasty Save
                    </p>
                    <p className="font-editorial text-lg font-bold text-white truncate">
                      {hub.activeCareerSave.careerName}
                    </p>
                    <p className="text-xs text-slate-300 truncate tabular-nums">
                      {hub.activeCareerSave.franchiseName} · {hub.activeCareerSave.leagueName} · Season{' '}
                      {hub.activeCareerSave.currentSeasonNumber} · {hub.activeCareerSave.totalChampionships}{' '}
                      Titles
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/career');
                    }}
                    className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-3.5 min-h-[34px] rounded whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Resume
                  </button>
                </div>
              )}

              <div className="bg-[#081529] border border-[#1F3352] rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-display-sans font-semibold text-white">
                    Owner Level {hub.careerSummary.level} Progress
                  </span>
                  <span className="font-mono-data text-[#D4AF37] tabular-nums">
                    {hub.careerSummary.xp} / {hub.careerSummary.xpGoal} XP
                  </span>
                </div>
                <div className="w-full h-2.5 bg-[#0B1B33] border border-[#243B61] overflow-hidden">
                  <div
                    className="h-full bg-[#D4AF37]"
                    style={{ width: `${Math.max(4, hub.careerSummary.xpProgressPct)}%` }}
                  />
                </div>
                <div className="flex justify-between pt-2 text-xs text-slate-300">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/career');
                    }}
                    className="text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                  >
                    Open Career Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('/achievements');
                    }}
                    className="text-slate-200 hover:underline cursor-pointer"
                  >
                    All Achievements ({hub.achievementsUnlockedCount}/{hub.achievements.length})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#1F3352] border border-[#1F3352] bg-[#081529] rounded-md">
                {hub.achievements.slice(0, 6).map((ach) => (
                  <div key={ach.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-display-sans font-semibold text-white truncate">{ach.name}</p>
                      <p className="text-slate-400 truncate">{ach.description}</p>
                    </div>
                    {ach.unlocked ? (
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" aria-label="Unlocked" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-label="Locked" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'activity' && (
            <div className="border border-[#1F3352] bg-[#081529] rounded-md divide-y divide-[#1F3352]">
              {hub.recentActivity.length === 0 ? (
                <p className="p-5 text-sm text-slate-400">
                  No auctions or matches recorded yet. Launch a tournament or auction to begin your ledger.
                </p>
              ) : (
                hub.recentActivity.map((act) => (
                  <div key={act.id} className="p-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate(act.route);
                        }}
                        className="font-display-sans font-semibold text-sm text-white hover:text-[#D4AF37] text-left cursor-pointer"
                      >
                        {act.title}
                      </button>
                      <p className="text-xs text-slate-400 mt-0.5">{act.detail}</p>
                    </div>
                    <span className="text-[11px] font-mono-data text-slate-400 shrink-0 tabular-nums">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'leagues' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {leaguesToDisplay.map((lg) => {
                const unlocked = player.careerLevel >= lg.unlockedAtLevel;
                return (
                  <div
                    key={lg.id}
                    className={`border rounded-md p-4 flex flex-col justify-between ${
                      unlocked
                        ? 'bg-[#0E2240] border-[#D4AF37]/50'
                        : 'bg-[#081529] border-[#1F3352] opacity-80'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-display-sans">
                        <span className="text-[#D4AF37] font-bold">
                          {lg.code} · {lg.country}
                        </span>
                        <span className={unlocked ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                          {unlocked ? 'Unlocked' : `Lv. ${lg.unlockedAtLevel}`}
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-editorial text-lg font-bold text-white">{lg.name}</h3>
                      <p className="mt-0.5 text-xs text-slate-400">{lg.tier}</p>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-[#1F3352] flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                      <span>{lg.purseLabel}</span>
                      <span>{lg.squadRule}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
