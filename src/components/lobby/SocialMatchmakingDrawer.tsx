import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Radio,
  Search,
  Send,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../../context/OnlineStatusContext.tsx';
import { apiRequest, ApiError } from '../../lib/api.ts';
import { renderFranchiseEmblemIcon } from '../game/OnboardingWizard.tsx';
import type {
  AuctionFormat,
  MatchmakingTicket,
  MultiplayerInviteRecord,
  PlayerReportCategory,
} from '../../types/domain.ts';

export type SocialDrawerTab = 'friends' | 'invites' | 'queue' | 'report';

interface SearchOwnerResult {
  id: string;
  displayName: string;
  franchiseName: string;
  franchiseCity: string;
  franchiseEmblem: string;
  careerLevel: number;
  competitiveProfile?: {
    rankTier: string;
    division: string;
    rankedRating: number;
  };
}

export function SocialMatchmakingDrawer({
  open,
  initialTab = 'friends',
  onClose,
  onNavigate,
}: {
  open: boolean;
  initialTab?: SocialDrawerTab;
  onClose: () => void;
  onNavigate: (route: string) => void;
}) {
  const {
    isBrowserOnline,
    wsConnected,
    socialOverview,
    refreshSocialOverview,
    matchedNotification,
    clearMatchedNotification,
  } = useOnlineStatus();

  const [tab, setTab] = useState<SocialDrawerTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchOwnerResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Matchmaking queue form
  const [queueType, setQueueType] = useState<MatchmakingTicket['queueType']>('ranked_auction');
  const [leagueCode, setLeagueCode] = useState('IPL');
  const [auctionFormat, setAuctionFormat] = useState<AuctionFormat>('mini');

  // Report form
  const [reportUserId, setReportUserId] = useState('');
  const [reportCategory, setReportCategory] = useState<PlayerReportCategory>('collusion');
  const [reportReason, setReportReason] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setFeedback(null);
      void refreshSocialOverview();
    }
  }, [open, initialTab, refreshSocialOverview]);

  if (!open) return null;

  const handleSearchOwners = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ owners: SearchOwnerResult[] }>(
        `/api/social/owners/search?q=${encodeURIComponent(searchQuery.trim())}`,
      );
      setSearchResults(res.owners);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to search owners.',
      });
    } finally {
      setSearching(false);
    }
  };

  const handleSendFriendRequest = async (targetUserId: string) => {
    setBusyId(targetUserId);
    setFeedback(null);
    try {
      await apiRequest('/api/social/friends/request', {
        method: 'POST',
        body: { targetUserId },
      });
      await refreshSocialOverview();
      setFeedback({ type: 'success', text: 'Friend request sent.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not send friend request.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondFriend = async (id: string, accept: boolean) => {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiRequest(`/api/social/friends/${id}/respond`, {
        method: 'POST',
        body: { accept },
      });
      await refreshSocialOverview();
      setFeedback({ type: 'success', text: accept ? 'Friend added to roster.' : 'Request declined.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to update request.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveFriend = async (peerUserId: string) => {
    setBusyId(peerUserId);
    try {
      await apiRequest(`/api/social/friends/${peerUserId}`, { method: 'DELETE' });
      await refreshSocialOverview();
      setFeedback({ type: 'success', text: 'Friend removed.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to remove friend.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondInvite = async (invite: MultiplayerInviteRecord, accept: boolean) => {
    setBusyId(invite.id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ invite: MultiplayerInviteRecord; routeTo: string | null }>(
        `/api/social/invites/${invite.id}/respond`,
        {
          method: 'POST',
          body: { accept },
        },
      );
      await refreshSocialOverview();
      if (accept && res.routeTo) {
        onClose();
        onNavigate(res.routeTo);
      } else {
        setFeedback({ type: 'success', text: accept ? 'Invitation accepted.' : 'Invitation declined.' });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Could not respond to invitation.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinQueue = async () => {
    setBusyId('queue');
    setFeedback(null);
    try {
      const res = await apiRequest<{ ticket: MatchmakingTicket; matchedNow: boolean }>(
        '/api/social/matchmaking/join',
        {
          method: 'POST',
          body: { queueType, leagueCode, auctionFormat },
        },
      );
      await refreshSocialOverview();
      if (res.matchedNow && res.ticket.matchedRoomId) {
        setFeedback({
          type: 'success',
          text: `Match found! Room ${res.ticket.matchedRoomCode} is ready.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: 'Entered ranked matchmaking queue. Looking for rival franchise owners...',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to join matchmaking queue.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveQueue = async () => {
    setBusyId('queue');
    setFeedback(null);
    try {
      await apiRequest('/api/social/matchmaking/leave', { method: 'POST' });
      await refreshSocialOverview();
      setFeedback({ type: 'success', text: 'Left matchmaking queue.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to leave queue.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportUserId || reportReason.trim().length < 5) return;
    setBusyId('report');
    setFeedback(null);
    try {
      await apiRequest('/api/social/reports', {
        method: 'POST',
        body: {
          reportedUserId: reportUserId,
          category: reportCategory,
          contextType: 'lobby',
          reason: reportReason.trim(),
        },
      });
      setReportReason('');
      setFeedback({
        type: 'success',
        text: 'Report logged for administrative moderation review.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to submit report.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const activeTicket = matchedNotification || socialOverview.matchmakingTicket;
  const reportableOwners = [
    ...socialOverview.onlineOwners.map((o) => ({ id: o.userId, label: `${o.displayName} (${o.franchiseName})` })),
    ...socialOverview.friends
      .filter((f) => !socialOverview.onlineOwners.some((o) => o.userId === f.peerUserId))
      .map((f) => ({ id: f.peerUserId, label: `${f.peerDisplayName} (${f.peerFranchiseName})` })),
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Online Clubhouse, Friends, and Ranked Matchmaking"
    >
      <button type="button" aria-label="Close online drawer" className="flex-1" onClick={onClose} />

      <aside className="w-full max-w-md bg-[#0B1B33] text-white border-l border-[#1F3352] h-full flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 bg-[#081529] border-b border-[#1F3352] flex items-center justify-between gap-2">
          <div>
            <p className="font-display-sans text-[10px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
              Online Multiplayer Network
            </p>
            <h2 className="font-editorial text-lg font-bold text-white">
              Clubhouse Social &amp; Queue
            </h2>
            <p className="text-[11px] font-mono-data text-slate-300 tabular-nums">
              {isBrowserOnline ? (wsConnected ? 'Live Sync Active' : 'Connecting Sync...') : 'Offline'} ·{' '}
              {socialOverview.summary.onlineOwnersCount} Owners Online · {socialOverview.summary.friendsOnlineCount} Friends
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close social drawer"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center border border-[#243B61] rounded-md text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="shrink-0 grid grid-cols-4 border-b border-[#1F3352] bg-[#081529] p-1 gap-1 text-[11px] font-display-sans font-bold">
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={`py-2 rounded-sm cursor-pointer whitespace-nowrap ${
              tab === 'friends' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Friends ({socialOverview.friends.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('invites')}
            className={`py-2 rounded-sm cursor-pointer whitespace-nowrap ${
              tab === 'invites' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Invites ({socialOverview.incomingInvites.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`py-2 rounded-sm cursor-pointer whitespace-nowrap ${
              tab === 'queue' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Matchmaking
          </button>
          <button
            type="button"
            onClick={() => setTab('report')}
            className={`py-2 rounded-sm cursor-pointer whitespace-nowrap ${
              tab === 'report' ? 'bg-[#D4AF37] text-[#0B1B33]' : 'text-slate-300 hover:text-white'
            }`}
          >
            Report
          </button>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`shrink-0 mx-3 mt-2.5 px-3 py-2 border text-xs flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-[#16A34A]/15 border-[#16A34A]/50 text-emerald-200'
                : 'bg-[#DC2626]/15 border-[#DC2626]/50 text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Matched Ticket Banner */}
        {activeTicket?.status === 'matched' && activeTicket.matchedRoomId && (
          <div className="shrink-0 mx-3 mt-2.5 p-3 bg-[#1E40AF]/30 border border-[#D4AF37] rounded-md flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-display-sans font-bold uppercase text-[#D4AF37]">
                Match Found · {activeTicket.leagueCode}
              </p>
              <p className="text-xs font-semibold text-white truncate">
                Room {activeTicket.matchedRoomCode} ready to join
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const rid = activeTicket.matchedRoomId!;
                clearMatchedNotification();
                onClose();
                onNavigate(`/auctions/${rid}`);
              }}
              className="bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs px-3 py-2 rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              Enter Room
            </button>
          </div>
        )}

        {/* Scrollable Tab Content */}
        <div className="flex-1 min-h-0 overflow-y-auto hud-scroll p-3.5 space-y-4">
          {!isBrowserOnline && (
            <div className="p-3 border border-amber-500/50 bg-amber-500/10 text-xs text-amber-200">
              Offline detected. Social roster, direct invitations, and ranked matchmaking require an active internet connection.
            </div>
          )}

          {tab === 'friends' && (
            <>
              {/* Search Owners */}
              <form onSubmit={handleSearchOwners} className="space-y-2">
                <label className="block text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                  Find Rival Owners
                </label>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Owner or franchise name..."
                      className="w-full pl-8 pr-2.5 py-2 bg-[#081529] border border-[#243B61] text-xs text-white focus:border-[#D4AF37] outline-none rounded-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching || !isBrowserOnline}
                    className="px-3 py-2 bg-[#1E40AF] text-white text-xs font-display-sans font-bold rounded-sm cursor-pointer disabled:opacity-50"
                  >
                    {searching ? '...' : 'Search'}
                  </button>
                </div>

                {searchResults.length > 0 && (
                  <div className="border border-[#1F3352] bg-[#081529] divide-y divide-[#1F3352]">
                    {searchResults.map((owner) => (
                      <div key={owner.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-display-sans font-bold text-white truncate">{owner.displayName}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {owner.franchiseName} · Lv.{owner.careerLevel}
                            {owner.competitiveProfile ? ` · ${owner.competitiveProfile.rankTier} ${owner.competitiveProfile.rankedRating}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === owner.id}
                          onClick={() => void handleSendFriendRequest(owner.id)}
                          className="inline-flex items-center gap-1 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-[11px] px-2.5 py-1.5 rounded-sm shrink-0 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Incoming Friend Requests */}
              {socialOverview.incomingRequests.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                    Incoming Friend Requests ({socialOverview.incomingRequests.length})
                  </p>
                  <div className="space-y-1.5">
                    {socialOverview.incomingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="p-2.5 bg-[#081529] border border-[#243B61] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-display-sans font-bold text-white truncate">{req.peerDisplayName}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {req.peerFranchiseName} · {req.peerRankTier} ({req.peerRankedRating})
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleRespondFriend(req.id, true)}
                            className="p-1.5 bg-[#16A34A] text-white rounded-sm cursor-pointer"
                            aria-label="Accept friend request"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleRespondFriend(req.id, false)}
                            className="p-1.5 bg-[#DC2626]/80 text-white rounded-sm cursor-pointer"
                            aria-label="Decline friend request"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Friends Roster */}
              <div className="space-y-2">
                <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-slate-300">
                  Friends Roster ({socialOverview.friends.length})
                </p>
                {socialOverview.friends.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#081529] border border-[#1F3352] p-3">
                    No friends added yet. Search for rival owners above to build your competitive circle.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {socialOverview.friends.map((fr) => (
                      <div
                        key={fr.id}
                        className="p-2.5 bg-[#081529] border border-[#1F3352] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 bg-[#1E40AF] border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37] shrink-0">
                            {renderFranchiseEmblemIcon(fr.peerFranchiseEmblem || 'crown', 'w-3.5 h-3.5')}
                          </div>
                          <div className="min-w-0">
                            <p className="font-display-sans font-bold text-white truncate">
                              {fr.peerDisplayName}
                            </p>
                            <p className="text-[10px] text-slate-300 truncate">
                              {fr.peerOnlineStatus === 'offline' ? 'Offline' : fr.peerActivityLabel} · {fr.peerRankTier} {fr.peerRankedRating}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFriend(fr.peerUserId)}
                          className="text-[10px] text-slate-400 hover:text-rose-300 px-2 py-1 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Online Owners Now */}
              <div className="space-y-2">
                <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-slate-300">
                  Active Owners Online ({socialOverview.onlineOwners.length})
                </p>
                {socialOverview.onlineOwners.length === 0 ? (
                  <p className="text-xs text-slate-400 bg-[#081529] border border-[#1F3352] p-3">
                    No other human owners currently active in the live socket lobby.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {socialOverview.onlineOwners.map((owner) => (
                      <div
                        key={owner.userId}
                        className="p-2.5 bg-[#081529] border border-[#1F3352] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-display-sans font-bold text-white truncate">{owner.displayName}</p>
                          <p className="text-[10px] text-slate-300 truncate">
                            {owner.franchiseName} · {owner.activityLabel} · {owner.rankTier} ({owner.rankedRating})
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === owner.userId}
                          onClick={() => void handleSendFriendRequest(owner.userId)}
                          className="border border-[#243B61] hover:border-[#D4AF37] text-[#D4AF37] text-[10px] font-display-sans font-bold px-2 py-1 rounded-sm cursor-pointer shrink-0"
                        >
                          Add Friend
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'invites' && (
            <div className="space-y-3">
              <p className="text-[10px] font-display-sans font-bold uppercase tracking-wider text-[#D4AF37]">
                Direct Room &amp; League Invitations ({socialOverview.incomingInvites.length})
              </p>
              {socialOverview.incomingInvites.length === 0 ? (
                <div className="p-4 bg-[#081529] border border-[#1F3352] text-xs text-slate-300">
                  No pending invitations. Join a multiplayer room or ranked queue to play with friends.
                </div>
              ) : (
                <div className="space-y-2">
                  {socialOverview.incomingInvites.map((inv) => (
                    <div key={inv.id} className="p-3 bg-[#081529] border border-[#243B61] space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-display-sans font-bold uppercase text-[#D4AF37]">
                            {inv.competitionMode === 'online_ranked' ? 'Online Ranked' : 'Online Casual'} · {inv.leagueCode}
                          </p>
                          <p className="font-display-sans font-bold text-white truncate">{inv.targetTitle}</p>
                          <p className="text-[11px] text-slate-300">
                            From {inv.senderDisplayName} ({inv.senderFranchiseName})
                          </p>
                        </div>
                        {inv.targetCode && (
                          <span className="font-mono text-[11px] text-[#D4AF37] shrink-0">{inv.targetCode}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300">{inv.message}</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleRespondInvite(inv, true)}
                          className="flex-1 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold text-xs py-2 rounded-sm cursor-pointer"
                        >
                          Accept &amp; Enter
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleRespondInvite(inv, false)}
                          className="px-3 py-2 border border-[#243B61] text-slate-300 font-display-sans font-semibold text-xs rounded-sm cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'queue' && (
            <div className="space-y-3.5 text-xs">
              <div className="p-3 bg-[#081529] border border-[#1F3352] space-y-1">
                <p className="font-display-sans font-bold text-[#D4AF37] uppercase text-[10px]">
                  Competitive Online Matchmaking
                </p>
                <p className="text-slate-300 leading-relaxed">
                  Queue with other online franchise owners. Ranked queues auto-create a live multiplayer auction table requiring at least 2 human owners with AI backfill disabled.
                </p>
              </div>

              {socialOverview.matchmakingTicket?.status === 'searching' ? (
                <div className="p-4 bg-[#1E40AF]/20 border border-[#D4AF37] space-y-3">
                  <div className="flex items-center gap-2 text-[#D4AF37] font-display-sans font-bold">
                    <Radio className="w-4 h-4" />
                    <span>Searching for Online Rivals...</span>
                  </div>
                  <p className="text-slate-200 font-mono text-[11px] tabular-nums">
                    Queue: {socialOverview.matchmakingTicket.queueType.replace(/_/g, ' ')} ·{' '}
                    {socialOverview.matchmakingTicket.leagueCode} ·{' '}
                    {socialOverview.matchmakingTicket.auctionFormat.toUpperCase()}
                  </p>
                  <button
                    type="button"
                    disabled={busyId === 'queue'}
                    onClick={() => void handleLeaveQueue()}
                    className="w-full py-2.5 border border-rose-400/60 text-rose-200 font-display-sans font-bold rounded-sm cursor-pointer"
                  >
                    Leave Matchmaking Queue
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                      Queue Mode
                    </label>
                    <select
                      value={queueType}
                      onChange={(e) => setQueueType(e.target.value as MatchmakingTicket['queueType'])}
                      className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm"
                    >
                      <option value="ranked_auction">Online Ranked Auction (MMR Impact)</option>
                      <option value="ranked_league">Ranked Official League Qualifying</option>
                      <option value="casual_auction">Online Casual Multiplayer (Unranked)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                        Official League
                      </label>
                      <select
                        value={leagueCode}
                        onChange={(e) => setLeagueCode(e.target.value)}
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm"
                      >
                        {['IPL', 'WPL', 'PSL', 'BBL', 'SA20', 'CPL', 'ILT20', 'THE_HUNDRED', 'MLC'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                        Auction Format
                      </label>
                      <select
                        value={auctionFormat}
                        onChange={(e) => setAuctionFormat(e.target.value as AuctionFormat)}
                        className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm"
                      >
                        <option value="mini">Mini Auction</option>
                        <option value="mega">Mega Auction</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === 'queue' || !isBrowserOnline}
                    onClick={() => void handleJoinQueue()}
                    className="w-full py-2.5 bg-[#D4AF37] hover:bg-[#B89122] text-[#0B1B33] font-display-sans font-bold rounded-sm cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <Shield className="w-4 h-4" />
                    <span>{busyId === 'queue' ? 'Joining Queue...' : 'Enter Matchmaking Queue'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'report' && (
            <form onSubmit={handleSubmitReport} className="space-y-3 text-xs">
              <div className="p-3 bg-[#081529] border border-[#1F3352] flex items-start gap-2 text-slate-300">
                <AlertTriangle className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>
                  Report suspected bid collusion, match manipulation, or unsporting conduct to Cricket Auction Arena stewards.
                </span>
              </div>

              <div>
                <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                  Target Owner
                </label>
                <select
                  value={reportUserId}
                  onChange={(e) => setReportUserId(e.target.value)}
                  required
                  className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm"
                >
                  <option value="">Select owner...</option>
                  {reportableOwners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={reportCategory}
                  onChange={(e) => setReportCategory(e.target.value as PlayerReportCategory)}
                  className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm"
                >
                  <option value="collusion">Bid Collusion / Price Fixing</option>
                  <option value="match_manipulation">Match Manipulation / Boosting</option>
                  <option value="harassment">Harassment</option>
                  <option value="impersonation">Franchise Impersonation</option>
                  <option value="bug_abuse">Exploit / Bug Abuse</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-display-sans font-bold uppercase text-slate-300 mb-1">
                  Details (Min 5 chars)
                </label>
                <textarea
                  rows={3}
                  minLength={5}
                  maxLength={400}
                  required
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe the room, league, and observed behavior..."
                  className="w-full bg-[#081529] border border-[#243B61] px-2.5 py-2 text-white rounded-sm outline-none focus:border-[#D4AF37]"
                />
              </div>

              <button
                type="submit"
                disabled={busyId === 'report' || !reportUserId || !isBrowserOnline}
                className="w-full py-2.5 bg-[#D4AF37] text-[#0B1B33] font-display-sans font-bold rounded-sm cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busyId === 'report' ? 'Submitting...' : 'Submit Moderation Report'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[#1F3352] bg-[#081529] flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{socialOverview.summary.onlineOwnersCount} Owners Online</span>
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate('/analytics');
            }}
            className="text-[#D4AF37] hover:underline font-display-sans font-semibold cursor-pointer"
          >
            Ranked Leaderboard →
          </button>
        </div>
      </aside>
    </div>
  );
}
