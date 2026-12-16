import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Database,
  Gavel,
  Globe2,
  KeyRound,
  Plus,
  Search,
  Settings,
  Shield,
  Trophy,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { useRouter } from '../../lib/router.tsx';
import {
  EditorialCard,
  LoadingStateBlock,
  NotificationBanner,
  StatusText,
  type BannerNotice,
} from '../../components/ui/EditorialPrimitives.tsx';
import type {
  AdminDashboardSummary,
  AdminPermission,
  AdminRole,
  AdminRoleSlug,
  AdminUser,
  AuditLogEntry,
  AuditSeverity,
  SystemSetting,
  UserProfile,
} from '../../types/domain.ts';

export function AdminDashboardPage() {
  const { navigate } = useRouter();
  const [data, setData] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    apiRequest<AdminDashboardSummary>('/api/admin/dashboard')
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch((err) => {
        if (mounted) setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <AdminLayout sectionTitle="Executive Overview" breadcrumb="Dashboard">
      {loading ? (
        <LoadingStateBlock dark label="Loading administrative metrics..." />
      ) : error || !data ? (
        <NotificationBanner dark notice={{ type: 'error', message: error || 'Failed to load data.' }} />
      ) : (
        <div className="space-y-7">
          {data.persistenceMode === 'development' && (
            <NotificationBanner
              dark
              notice={{
                type: 'info',
                title: 'Development Mode Active',
                message:
                  'Live Phase 01 accounts and Phase 02 Player Database & Draft metrics reflect the current server session store. Phase 03–08 module counters remain labeled as preview readiness indicators.',
              }}
            />
          )}

          {/* Core Phase 01 + Phase 02 Live Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { label: 'Total Registered Users', value: data.metrics.totalRegisteredUsers, sub: `${data.metrics.activeUsers} active franchise owners`, icon: Users },
              { label: 'Published Players', value: data.metrics.publishedPlayers, sub: `${data.metrics.totalPlayers} total players in catalog`, icon: Database },
              { label: 'Staged Drafts & Review', value: data.metrics.draftPlayers + data.metrics.pendingReviewPlayers, sub: `${data.metrics.rejectedPlayers} rejected · ${data.metrics.totalDraftBatches} batch(es)`, icon: CheckCircle2 },
              { label: 'Audit Trail Events', value: data.metrics.auditEventsCount, sub: `${data.metrics.totalAdmins} RBAC verified admins`, icon: ClipboardList },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <EditorialCard key={kpi.label} dark className="p-5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-display-sans uppercase tracking-wider">{kpi.label}</span>
                    <Icon className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display-sans font-bold text-3xl text-white tabular-nums">
                    {kpi.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{kpi.sub}</p>
                </EditorialCard>
              );
            })}
          </div>

          {/* Live Player Pipeline + Future Phase Readiness Counters */}
          <EditorialCard dark className="p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#1F3352] pb-4 mb-5">
              <div>
                <h2 className="font-editorial text-xl font-bold text-white">
                  Player Database &amp; Auction Engine Status
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live Phase 02 roster counts alongside Phase 03 auction &amp; challenge counters.
                </p>
              </div>
              <span className="text-xs font-display-sans font-semibold text-[#D4AF37] uppercase">
                Phase 03 Active
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4 text-left">
              {[
                { label: 'Total Players', val: data.metrics.totalPlayers, to: '/admin/players' },
                { label: 'Published Live', val: data.metrics.publishedPlayers, to: '/admin/players' },
                { label: 'Pending Review', val: data.metrics.pendingReviewPlayers, to: '/admin/player-drafts' },
                { label: 'Active Auctions', val: data.metrics.activeAuctions, to: '/admin/auctions' },
                { label: 'Open Lobbies', val: data.metrics.upcomingAuctionsPreview, to: '/admin/auctions' },
                { label: 'Completed Rooms', val: data.metrics.completedAuctions, to: '/admin/auctions' },
                { label: 'Challenges', val: data.metrics.totalChallenges, to: '/admin/challenges' },
                { label: 'Leagues (Preview)', val: data.metrics.totalLeaguesPreview, to: '/admin/leagues' },
              ].map((m) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => navigate(m.to)}
                  className="bg-[#0B1B33] border border-[#1F3352] hover:border-[#D4AF37] p-3.5 text-left transition-colors cursor-pointer"
                >
                  <p className="text-[11px] text-slate-400 font-display-sans truncate">{m.label}</p>
                  <p className="mt-1.5 font-display-sans font-bold text-xl text-white tabular-nums">
                    {m.val}
                  </p>
                </button>
              ))}
            </div>
          </EditorialCard>

          {/* Recently Updated Players & Recent Draft Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <EditorialCard dark className="lg:col-span-6 p-6">
              <div className="flex items-center justify-between border-b border-[#1F3352] pb-3 mb-4">
                <h2 className="font-editorial text-xl font-bold text-white">
                  Recently Added / Updated Players
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/admin/players')}
                  className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Manage Roster
                </button>
              </div>
              <div className="divide-y divide-[#1F3352] text-xs">
                {data.recentPlayers.map((rp) => (
                  <div key={rp.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display-sans font-semibold text-white truncate">
                        {rp.displayName}{' '}
                        <span className="font-mono-data text-slate-400 font-normal">
                          · {rp.playerCode}
                        </span>
                      </p>
                      <p className="text-slate-400 truncate">
                        {rp.nationality} · {rp.primaryRole} · OVR {rp.overallRating}
                      </p>
                    </div>
                    <StatusText
                      label={rp.publicationStatus.replace('_', ' ')}
                      tone={
                        rp.publicationStatus === 'published'
                          ? 'success'
                          : rp.publicationStatus === 'rejected'
                            ? 'error'
                            : rp.publicationStatus === 'pending_review'
                              ? 'warning'
                              : 'neutral'
                      }
                    />
                  </div>
                ))}
              </div>
            </EditorialCard>

            <EditorialCard dark className="lg:col-span-6 p-6">
              <div className="flex items-center justify-between border-b border-[#1F3352] pb-3 mb-4">
                <h2 className="font-editorial text-xl font-bold text-white">
                  Recent Draft &amp; Review Activity
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/admin/player-drafts')}
                  className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Open Draft Batches
                </button>
              </div>
              <div className="divide-y divide-[#1F3352] text-xs">
                {data.recentDraftActivity.map((act) => (
                  <div key={act.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-data text-[#D4AF37]">{act.action}</span>
                      <span className="text-[11px] font-mono-data text-slate-400">
                        {new Date(act.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-slate-200">{act.summary}</p>
                    <p className="text-[11px] text-slate-400">Actor: {act.actorEmail}</p>
                  </div>
                ))}
              </div>
            </EditorialCard>
          </div>

          {/* Platform Activity Chart + System Status */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <EditorialCard dark className="lg:col-span-7 p-6">
              <div className="flex items-center justify-between border-b border-[#1F3352] pb-3 mb-5">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-white">Platform Activity</h2>
                  <p className="text-xs text-slate-400">7-day session &amp; registration summary (Demo baseline + live counts)</p>
                </div>
                <Activity className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
              </div>

              <div className="h-44 flex items-end justify-between gap-3 pt-4">
                {data.platformActivitySeries.map((pt) => {
                  const maxVal = Math.max(...data.platformActivitySeries.map((s) => s.sessions), 5);
                  const heightPct = Math.max(12, Math.round((pt.sessions / maxVal) * 100));
                  return (
                    <div key={pt.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-[11px] font-mono-data text-slate-300 tabular-nums">
                        {pt.sessions}
                      </span>
                      <div className="w-full max-w-[36px] bg-[#1E40AF] border border-[#3B82F6]/40" style={{ height: `${heightPct}%` }} />
                      <span className="text-[11px] font-display-sans text-slate-400">{pt.label}</span>
                    </div>
                  );
                })}
              </div>
            </EditorialCard>

            <EditorialCard dark className="lg:col-span-5 p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-[#1F3352] pb-3 mb-4">
                  <h2 className="font-editorial text-xl font-bold text-white">System Status</h2>
                  <StatusText label="Operational" tone="success" />
                </div>

                <dl className="space-y-3.5 text-sm">
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-2.5">
                    <dt className="text-slate-400">Authentication Service</dt>
                    <dd className="font-display-sans font-semibold text-[#16A34A] text-xs uppercase">
                      {data.systemHealth.authService}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-2.5">
                    <dt className="text-slate-400">Database Engine</dt>
                    <dd className="text-slate-200 text-xs">{data.systemHealth.databaseEngine}</dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#1F3352] pb-2.5">
                    <dt className="text-slate-400">Registration Gate</dt>
                    <dd>
                      <StatusText
                        label={data.systemHealth.registrationOpen ? 'Open' : 'Paused'}
                        tone={data.systemHealth.registrationOpen ? 'success' : 'warning'}
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-400">Maintenance Mode</dt>
                    <dd>
                      <StatusText
                        label={data.systemHealth.maintenanceMode ? 'Locked' : 'Normal'}
                        tone={data.systemHealth.maintenanceMode ? 'warning' : 'success'}
                      />
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 pt-4 border-t border-[#1F3352] flex gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/admin/settings')}
                  className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2 transition-colors cursor-pointer"
                >
                  Configure Settings
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/admin/audit-logs')}
                  className="border border-[#293852] hover:border-white text-slate-200 font-display-sans font-semibold text-xs px-4 py-2 transition-colors cursor-pointer"
                >
                  Inspect Audit Logs
                </button>
              </div>
            </EditorialCard>
          </div>

          {/* Recent Admin Actions */}
          <EditorialCard dark className="p-6">
            <div className="flex items-center justify-between border-b border-[#1F3352] pb-3 mb-4">
              <h2 className="font-editorial text-xl font-bold text-white">Recent Admin Actions</h2>
              <button
                type="button"
                onClick={() => navigate('/admin/audit-logs')}
                className="text-xs font-display-sans font-semibold text-[#D4AF37] hover:underline cursor-pointer"
              >
                Full Audit Log
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                    <th className="py-2.5 pr-4">Timestamp</th>
                    <th className="py-2.5 pr-4">Actor</th>
                    <th className="py-2.5 pr-4">Action</th>
                    <th className="py-2.5">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F3352]">
                  {data.recentAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#0B1B33]/60">
                      <td className="py-3 pr-4 font-mono-data text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-3 pr-4 text-slate-200 whitespace-nowrap">
                        {log.actorEmail}
                      </td>
                      <td className="py-3 pr-4 font-mono-data text-[#D4AF37] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 text-slate-300">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </EditorialCard>
        </div>
      )}
    </AdminLayout>
  );
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ users: UserProfile[] }>(
        `/api/admin/users?search=${encodeURIComponent(q)}`,
      );
      setUsers(res.users);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to load users.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers('');
  }, [loadUsers]);

  const toggleStatus = async (user: UserProfile) => {
    const nextStatus = user.accountStatus === 'active' ? 'suspended' : 'active';
    try {
      const res = await apiRequest<{ user: UserProfile }>(`/api/admin/users/${user.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      setNotice({
        type: 'success',
        message: `Account for ${user.email} updated to ${nextStatus} and logged.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to update status.',
      });
    }
  };

  return (
    <AdminLayout sectionTitle="Registered Franchise Owners" breadcrumb="Community / Users">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadUsers(search);
            }}
            className="flex items-center gap-2 w-full sm:max-w-md"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by owner name, email, or franchise..."
                className="w-full bg-[#0B1B33] border border-[#1F3352] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 cursor-pointer"
            >
              Filter
            </button>
          </form>
          <span className="text-xs text-slate-400 font-display-sans tabular-nums">
            {users.length} Registered Account{users.length === 1 ? '' : 's'}
          </span>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading user directory..." />
        ) : users.length === 0 ? (
          <EditorialCard dark className="p-8 text-center">
            <p className="font-editorial text-lg text-white">No Registered Owners Found</p>
            <p className="mt-1 text-xs text-slate-400">
              Players who register via the public portal will appear here immediately.
            </p>
          </EditorialCard>
        ) : (
          <EditorialCard dark className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                  <th className="p-4">Owner</th>
                  <th className="p-4">Franchise</th>
                  <th className="p-4">Region</th>
                  <th className="p-4 text-right">Level</th>
                  <th className="p-4 text-right">Reputation</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3352]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#0B1B33]/50">
                    <td className="p-4">
                      <p className="font-display-sans font-semibold text-white">{u.displayName}</p>
                      <p className="text-slate-400">{u.email}</p>
                    </td>
                    <td className="p-4 text-slate-200">
                      {u.franchiseName || <span className="text-slate-500">Unclaimed</span>}
                    </td>
                    <td className="p-4 text-slate-300">{u.preferredRegion}</td>
                    <td className="p-4 text-right font-mono-data text-white">{u.careerLevel}</td>
                    <td className="p-4 text-right font-mono-data text-[#D4AF37]">{u.reputationPoints}</td>
                    <td className="p-4">
                      <StatusText
                        label={u.accountStatus}
                        tone={u.accountStatus === 'active' ? 'success' : 'error'}
                      />
                    </td>
                    <td className="p-4 text-right">
                      <button
                        type="button"
                        onClick={() => void toggleStatus(u)}
                        className="border border-[#293852] hover:border-[#D4AF37] px-3 py-1.5 text-xs font-display-sans text-slate-200 hover:text-[#D4AF37] cursor-pointer"
                      >
                        {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </EditorialCard>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminSettingsPage() {
  const { admin } = useAuth();
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, boolean | number | string>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const canManage =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('settings.manage');

  useEffect(() => {
    apiRequest<{ settings: SystemSetting[] }>('/api/admin/settings')
      .then((res) => {
        setSettings(res.settings);
        const map: Record<string, boolean | number | string> = {};
        for (const s of res.settings) map[s.key] = s.value;
        setDraftValues(map);
      })
      .catch((err) => {
        setNotice({
          type: 'error',
          message: err instanceof ApiError ? err.message : 'Unable to load settings.',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (setting: SystemSetting) => {
    setSavingKey(setting.key);
    setNotice(null);
    try {
      const res = await apiRequest<{ setting: SystemSetting }>('/api/admin/settings', {
        method: 'PATCH',
        body: { key: setting.key, value: draftValues[setting.key] },
      });
      setSettings((prev) => prev.map((s) => (s.key === setting.key ? res.setting : s)));
      setNotice({
        type: 'success',
        message: `Updated "${setting.label}" and recorded change in audit logs.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Failed to update setting.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <AdminLayout sectionTitle="System Configuration" breadcrumb="System / General Settings">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading ? (
          <LoadingStateBlock dark label="Loading system configuration..." />
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {settings.map((setting) => {
              const val = draftValues[setting.key];
              const changed = val !== setting.value;
              return (
                <EditorialCard
                  key={setting.id}
                  dark
                  className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="max-w-xl">
                    <div className="flex items-center gap-3 text-xs font-display-sans">
                      <span className="text-[#D4AF37] uppercase tracking-wider font-semibold">
                        {setting.category.replace('_', ' ')}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono-data text-slate-400">{setting.key}</span>
                    </div>
                    <h3 className="mt-1 font-editorial text-lg font-bold text-white">
                      {setting.label}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      {setting.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {setting.valueType === 'boolean' ? (
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() =>
                          setDraftValues((prev) => ({ ...prev, [setting.key]: !Boolean(val) }))
                        }
                        className={`px-4 py-2 text-xs font-display-sans font-bold border transition-colors cursor-pointer ${
                          val
                            ? 'bg-[#16A34A]/20 border-[#16A34A] text-emerald-300'
                            : 'bg-[#0B1B33] border-[#293852] text-slate-300'
                        }`}
                      >
                        {val ? 'Enabled' : 'Disabled'}
                      </button>
                    ) : setting.valueType === 'number' ? (
                      <input
                        type="number"
                        disabled={!canManage}
                        value={Number(val)}
                        onChange={(e) =>
                          setDraftValues((prev) => ({
                            ...prev,
                            [setting.key]: Number(e.target.value),
                          }))
                        }
                        className="w-32 bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm font-mono-data text-white"
                      />
                    ) : (
                      <input
                        type="text"
                        disabled={!canManage}
                        value={String(val)}
                        onChange={(e) =>
                          setDraftValues((prev) => ({ ...prev, [setting.key]: e.target.value }))
                        }
                        className="w-56 bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-sm text-white"
                      />
                    )}

                    <button
                      type="button"
                      disabled={!canManage || !changed || savingKey === setting.key}
                      onClick={() => void handleSave(setting)}
                      className="bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-40 text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 transition-colors cursor-pointer"
                    >
                      {savingKey === setting.key ? 'Saving...' : 'Apply'}
                    </button>
                  </div>
                </EditorialCard>
              );
            })}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [severity, setSeverity] = useState<'all' | AuditSeverity>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (severity !== 'all') params.set('severity', severity);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{ logs: AuditLogEntry[] }>(
        `/api/admin/audit-logs?${params.toString()}`,
      );
      setLogs(res.logs);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to fetch audit logs.',
      });
    } finally {
      setLoading(false);
    }
  }, [severity, search]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <AdminLayout sectionTitle="Administrative Audit Trail" breadcrumb="System / Audit Logs">
      <div className="space-y-6">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actor, action, or summary..."
                className="w-full bg-[#0B1B33] border border-[#1F3352] focus:border-[#D4AF37] focus:outline-none pl-10 pr-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="inline-flex border border-[#1F3352] bg-[#0B1B33] p-1">
            {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverity(sev)}
                className={`px-3 py-1.5 text-xs font-display-sans font-semibold capitalize cursor-pointer ${
                  severity === sev ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <LoadingStateBlock dark label="Loading audit records..." />
        ) : logs.length === 0 ? (
          <EditorialCard dark className="p-8 text-center">
            <p className="font-editorial text-lg text-white">No Matching Audit Records</p>
          </EditorialCard>
        ) : (
          <EditorialCard dark className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F3352] text-slate-400 font-display-sans uppercase">
                  <th className="p-4">Timestamp</th>
                  <th className="p-4">Severity</th>
                  <th className="p-4">Actor</th>
                  <th className="p-4">Action</th>
                  <th className="p-4">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3352]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#0B1B33]/50">
                    <td className="p-4 font-mono-data text-slate-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="p-4">
                      <StatusText
                        label={log.severity}
                        tone={
                          log.severity === 'critical'
                            ? 'error'
                            : log.severity === 'warning'
                              ? 'warning'
                              : 'info'
                        }
                      />
                    </td>
                    <td className="p-4 whitespace-nowrap">
                      <p className="text-white font-medium">{log.actorEmail}</p>
                      <p className="text-slate-400 text-[11px]">{log.actorRole}</p>
                    </td>
                    <td className="p-4 font-mono-data text-[#D4AF37] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="p-4 text-slate-200">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </EditorialCard>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminRolesPage() {
  const { admin } = useAuth();
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<BannerNotice | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoleSlug, setNewRoleSlug] = useState<AdminRoleSlug>('player_manager');
  const [creating, setCreating] = useState(false);

  const canManageRoles =
    admin?.roleSlug === 'super_admin' || admin?.permissions.includes('roles.manage');

  useEffect(() => {
    apiRequest<{ roles: AdminRole[]; permissions: AdminPermission[]; admins: AdminUser[] }>(
      '/api/admin/roles',
    )
      .then((res) => {
        setRoles(res.roles);
        setPermissions(res.permissions);
        setAdmins(res.admins);
      })
      .catch((err) => {
        setNotice({
          type: 'error',
          message: err instanceof ApiError ? err.message : 'Unable to load roles.',
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setCreating(true);
    try {
      const res = await apiRequest<{ admin: AdminUser }>('/api/admin/admins', {
        method: 'POST',
        body: {
          email: newEmail,
          fullName: newName,
          password: newPassword,
          roleSlug: newRoleSlug,
        },
      });
      setAdmins((prev) => [...prev, res.admin]);
      setNewEmail('');
      setNewName('');
      setNewPassword('');
      setNotice({
        type: 'success',
        message: `Provisioned ${res.admin.roleName} account for ${res.admin.email}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to provision admin.',
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <AdminLayout
      sectionTitle="Admin Roles & Access Matrix"
      breadcrumb="System / Admin Roles & Permissions"
    >
      <div className="space-y-7">
        {notice && <NotificationBanner dark notice={notice} onDismiss={() => setNotice(null)} />}

        {loading ? (
          <LoadingStateBlock dark label="Loading RBAC hierarchy..." />
        ) : (
          <>
            {/* Active Provisioned Admins + Provision Form */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <EditorialCard dark className="lg:col-span-7 p-6">
                <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-4">
                  Provisioned Administrators
                </h2>
                <div className="divide-y divide-[#1F3352] text-xs">
                  {admins.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-display-sans font-semibold text-white">{a.fullName}</p>
                        <p className="text-slate-400">{a.email}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-display-sans font-semibold text-[#D4AF37]">
                          {a.roleName}
                        </p>
                        <StatusText label={a.isActive ? 'Active' : 'Disabled'} tone={a.isActive ? 'success' : 'error'} />
                      </div>
                    </div>
                  ))}
                </div>
              </EditorialCard>

              <EditorialCard dark className="lg:col-span-5 p-6">
                <div className="flex items-center gap-2 border-b border-[#1F3352] pb-3 mb-4">
                  <Plus className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  <h2 className="font-editorial text-xl font-bold text-white">
                    Provision Admin Account
                  </h2>
                </div>

                {!canManageRoles ? (
                  <p className="text-xs text-slate-400">
                    Only Super Admin accounts can provision additional administrators.
                  </p>
                ) : (
                  <form onSubmit={handleCreateAdmin} className="space-y-3">
                    <div>
                      <label htmlFor="prov-name" className="block text-xs font-display-sans text-slate-300 mb-1">
                        Full Name
                      </label>
                      <input
                        id="prov-name"
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="prov-email" className="block text-xs font-display-sans text-slate-300 mb-1">
                        Email
                      </label>
                      <input
                        id="prov-email"
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="prov-role" className="block text-xs font-display-sans text-slate-300 mb-1">
                        Assigned Role
                      </label>
                      <select
                        id="prov-role"
                        value={newRoleSlug}
                        onChange={(e) => setNewRoleSlug(e.target.value as AdminRoleSlug)}
                        className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-xs text-white"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.slug}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prov-pw" className="block text-xs font-display-sans text-slate-300 mb-1">
                        Initial Password (min. 8 chars)
                      </label>
                      <input
                        id="prov-pw"
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full bg-[#0B1B33] border border-[#293852] focus:border-[#D4AF37] focus:outline-none px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={creating}
                      className="w-full bg-[#D4AF37] hover:bg-[#B89122] disabled:opacity-60 text-[#0B1B33] font-display-sans font-bold text-xs py-2.5 cursor-pointer"
                    >
                      {creating ? 'Provisioning...' : 'Provision Administrator'}
                    </button>
                  </form>
                )}
              </EditorialCard>
            </div>

            {/* 7 Architectural Roles & Permissions Matrix */}
            <EditorialCard dark className="p-6">
              <h2 className="font-editorial text-xl font-bold text-white border-b border-[#1F3352] pb-3 mb-5">
                Architectural RBAC Roles (7 Tiers)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {roles.map((role) => (
                  <div key={role.id} className="bg-[#0B1B33] border border-[#1F3352] p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display-sans font-bold text-sm text-white">
                        {role.name}
                      </h3>
                      <span className="font-mono-data text-[11px] text-[#D4AF37]">
                        Level {role.hierarchyLevel}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                      {role.description}
                    </p>
                    <p className="mt-3 text-[11px] text-slate-400 font-mono-data">
                      Permissions ({role.permissions.length}/{permissions.length}):{' '}
                      {role.permissions.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            </EditorialCard>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminFutureModulePage({
  title,
  breadcrumb,
  phase,
  permissionCode,
  schemaTables,
  plannedCapabilities,
  icon: Icon = Settings,
}: {
  title: string;
  breadcrumb: string;
  phase: string;
  permissionCode: string;
  schemaTables: string[];
  plannedCapabilities: string[];
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const { navigate } = useRouter();

  return (
    <AdminLayout sectionTitle={title} breadcrumb={breadcrumb}>
      <EditorialCard dark className="p-7 sm:p-9 max-w-4xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#1F3352] pb-5">
          <div>
            <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
              {phase} · Scheduled Management Module
            </p>
            <h2 className="mt-1 font-editorial text-2xl font-bold text-white">{title}</h2>
            <p className="mt-2 text-xs text-slate-400 font-mono-data">
              RBAC Guard: {permissionCode} · Planned Tables: {schemaTables.join(', ')}
            </p>
          </div>
          <Icon className="w-7 h-7 text-[#D4AF37] shrink-0" aria-hidden="true" />
        </div>

        <p className="mt-5 text-sm text-slate-300 leading-relaxed">
          This administrative workspace is structurally registered in the Phase 01 RBAC and routing
          architecture. Its interactive CRUD tools and workflows will be activated in {phase} once
          the underlying domain tables are migrated.
        </p>

        <div className="mt-6 bg-[#0B1B33] border border-[#1F3352] p-5">
          <p className="font-display-sans text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-3">
            Planned {phase} Administrative Capabilities
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-200">
            {plannedCapabilities.map((cap) => (
              <li key={cap} className="flex items-start gap-2">
                <span className="text-[#D4AF37] font-bold">·</span>
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold text-xs px-4 py-2.5 cursor-pointer"
          >
            Back to Admin Dashboard
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/settings')}
            className="border border-[#293852] hover:border-white text-slate-200 font-display-sans font-semibold text-xs px-4 py-2.5 cursor-pointer"
          >
            Open System Settings
          </button>
        </div>
      </EditorialCard>
    </AdminLayout>
  );
}

export const AdminAnalyticsPlaceholder = () => (
  <AdminFutureModulePage
    title="Platform Analytics"
    breadcrumb="Overview / Analytics"
    phase="Phase 08–09"
    permissionCode="analytics.read"
    schemaTables={['user_profiles', 'auctions', 'matches', 'audit_logs']}
    plannedCapabilities={[
      'Owner retention & seasonal cohort funnels',
      'Auction purse efficiency & bid velocity charts',
      'League tier progression distribution',
      'CSV executive report exports',
    ]}
  />
);

export const AdminPlayersPlaceholder = () => (
  <AdminFutureModulePage
    title="Player Database"
    breadcrumb="Game Management / Player Database"
    phase="Phase 02"
    permissionCode="players.manage"
    schemaTables={['players', 'player_attributes']}
    icon={Database}
    plannedCapabilities={[
      'Create, edit, archive & publish cricket players',
      'CSV / bulk player roster import & export',
      'Batting, bowling, fielding & OVR rating controls',
      'Nationality, role, base price, injury & form states',
    ]}
  />
);

export const AdminDraftsPlaceholder = () => (
  <AdminFutureModulePage
    title="Player Drafts"
    breadcrumb="Game Management / Player Drafts"
    phase="Phase 02"
    permissionCode="drafts.manage"
    schemaTables={['player_drafts', 'players']}
    plannedCapabilities={[
      'Create and stage draft player batches',
      'Review, approve, or reject draft submissions',
      'Bulk approve & scheduled player pool releases',
      'Complete draft revision history',
    ]}
  />
);

export const AdminLeaguesPlaceholder = () => (
  <AdminFutureModulePage
    title="Leagues & Seasons"
    breadcrumb="Game Management / Leagues & Seasons"
    phase="Phase 06"
    permissionCode="leagues.manage"
    schemaTables={['leagues', 'league_rules', 'seasons']}
    icon={Globe2}
    plannedCapabilities={[
      'Create & configure international leagues',
      'Versioned season rules (purse, squad, overseas caps)',
      'Retention & Right-to-Match (RTM) rulebooks',
      'Career level unlock gating & enable/disable toggle',
    ]}
  />
);

export const AdminFranchisesPlaceholder = () => (
  <AdminFutureModulePage
    title="Franchises & Teams"
    breadcrumb="Game Management / Franchises & Teams"
    phase="Phase 04–06"
    permissionCode="franchises.manage"
    schemaTables={['franchises', 'seasons']}
    plannedCapabilities={[
      'Create & edit franchise identities and home cities',
      'Assign team color palettes and neutral crests',
      'Configure AI franchise bidding personalities',
      'Manage franchise purse limits and slot availability',
    ]}
  />
);

export const AdminAuctionsPlaceholder = () => (
  <AdminFutureModulePage
    title="Auction Management"
    breadcrumb="Game Management / Auction Management"
    phase="Phase 03"
    permissionCode="auctions.manage"
    schemaTables={['auctions', 'auction_players', 'bids']}
    icon={Gavel}
    plannedCapabilities={[
      'Create seasonal auctions & bind league rules',
      'Configure player pools, bid increments & timers',
      'Monitor live franchise purses & bidding logs',
      'Verify and finalize auction results',
    ]}
  />
);

export const AdminTournamentsPlaceholder = () => (
  <AdminFutureModulePage
    title="Tournament Management"
    breadcrumb="Game Management / Tournament Management"
    phase="Phase 07–08"
    permissionCode="tournaments.manage"
    schemaTables={['tournaments', 'matches', 'deliveries', 'player_statistics']}
    icon={Trophy}
    plannedCapabilities={[
      'Generate fixtures and playoff brackets',
      'Configure points systems & NRR tiebreakers',
      'Inspect match scorecards & tournament standings',
      'Audit season award winners',
    ]}
  />
);

export const AdminAnnouncementsPlaceholder = () => (
  <AdminFutureModulePage
    title="Community Announcements"
    breadcrumb="Community / Announcements"
    phase="Phase 02+"
    permissionCode="announcements.manage"
    schemaTables={['announcements']}
    plannedCapabilities={[
      'Publish editorial clubhouse bulletins',
      'Schedule seasonal auction countdown notices',
      'Target notices by league tier or region',
      'Archive past announcements',
    ]}
  />
);

export const AdminCareerConfigPlaceholder = () => (
  <AdminFutureModulePage
    title="Career Progression Rules"
    breadcrumb="Game Configuration / Career Progression"
    phase="Phase 08"
    permissionCode="settings.manage"
    schemaTables={['system_settings', 'leagues']}
    plannedCapabilities={[
      'Configure XP curves per match, win & trophy',
      'Define reputation rewards & board targets',
      'Tune league unlock level thresholds',
      'Manage seasonal prestige multipliers',
    ]}
  />
);

export const AdminAchievementsPlaceholder = () => (
  <AdminFutureModulePage
    title="Achievements & Rewards"
    breadcrumb="Game Configuration / Achievements & Rewards"
    phase="Phase 08–09"
    permissionCode="settings.manage"
    schemaTables={['achievements', 'user_achievements']}
    plannedCapabilities={[
      'Create milestone achievements & criteria',
      'Configure reputation & trophy badge rewards',
      'Preview achievement unlock rates',
      'Audit player honor rolls',
    ]}
  />
);

export const AdminEconomyPlaceholder = () => (
  <AdminFutureModulePage
    title="Game Economy"
    breadcrumb="Game Configuration / Game Economy"
    phase="Phase 03 & 06"
    permissionCode="settings.manage"
    schemaTables={['system_settings', 'league_rules']}
    plannedCapabilities={[
      'Calibrate currency scales across leagues',
      'Set base price tiers and bid increment ladders',
      'Configure retention fee deductions',
      'Review salary cap inflation bounds',
    ]}
  />
);

export const AdminSimulationPlaceholder = () => (
  <AdminFutureModulePage
    title="Match Simulation Settings"
    breadcrumb="Game Configuration / Match Simulation"
    phase="Phase 07"
    permissionCode="settings.manage"
    schemaTables={['system_settings', 'matches']}
    plannedCapabilities={[
      'Tune batting vs bowling pitch variance',
      'Configure powerplay, middle & death over weights',
      'Calibrate weather, dew & home-ground factors',
      'Manage simulation speed & logging granularity',
    ]}
  />
);
