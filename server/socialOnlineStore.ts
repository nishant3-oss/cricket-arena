import crypto from 'node:crypto';
import type {
  AdminUser,
  AuctionFormat,
  AuctionRoomState,
  CompetitionMode,
  FriendRelationRecord,
  MatchmakingTicket,
  MultiplayerInviteRecord,
  MultiplayerInviteType,
  OfficialLeagueSeason,
  OnlinePresenceState,
  OwnerPresenceRecord,
  PlayerReportCategory,
  PlayerReportRecord,
  PlayerReportStatus,
  TournamentRecord,
  UserProfile,
} from '../src/types/domain.ts';
import { auctionEngine } from './auctionEngine.ts';
import { competitiveRankStore } from './competitiveRankStore.ts';
import { gameHubStore, registerMatchmakingTicketProvider, registerSocialSummaryProvider } from './gameHubStore.ts';
import { onlineLeagueStore } from './onlineLeagueStore.ts';
import { arenaStore } from './store.ts';
import { tournamentStore } from './tournamentStore.ts';

interface StoredFriendRelation {
  id: string;
  requesterUserId: string;
  recipientUserId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  updatedAt: string;
}

export type LobbyPushEvent =
  | { targetUserIds: string[] | 'all'; type: 'presence:update'; payload: { onlineOwnersCount: number } }
  | { targetUserIds: string[]; type: 'friend:update'; payload: { action: string; peerUserId: string } }
  | { targetUserIds: string[]; type: 'invite:received'; payload: { invite: MultiplayerInviteRecord } }
  | { targetUserIds: string[]; type: 'matchmaking:matched'; payload: { ticket: MatchmakingTicket } };

class SocialOnlineStore {
  private presenceMap = new Map<
    string,
    {
      status: OnlinePresenceState;
      activityLabel: string;
      roomId: string | null;
      lastSeenMs: number;
    }
  >();
  private friendRelations = new Map<string, StoredFriendRelation>();
  private invites = new Map<string, MultiplayerInviteRecord>();
  private matchmakingTickets = new Map<string, MatchmakingTicket>(); // keyed by userId
  private reports = new Map<string, PlayerReportRecord>();
  private listeners = new Set<(event: LobbyPushEvent) => void>();

  constructor() {
    registerSocialSummaryProvider((user) => this.getPresenceSummaryForUser(user.id));
    registerMatchmakingTicketProvider((userId) => this.getMyMatchmakingTicket(userId));
  }

  onSocialEvent(listener: (event: LobbyPushEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: LobbyPushEvent) {
    for (const l of this.listeners) {
      try {
        l(event);
      } catch {
        // ignore listener failure
      }
    }
  }

  // ---- Presence ----
  setUserPresence(
    userId: string,
    status: OnlinePresenceState,
    activityLabel?: string,
    roomId?: string | null,
  ) {
    const label =
      activityLabel ??
      (status === 'in_auction'
        ? 'In Live Auction Room'
        : status === 'in_match'
          ? 'In Match Simulation'
          : status === 'in_career'
            ? 'Managing Online Career'
            : status === 'offline'
              ? 'Offline'
              : 'In Online Lobby');

    this.presenceMap.set(userId, {
      status,
      activityLabel: label,
      roomId: roomId ?? null,
      lastSeenMs: Date.now(),
    });

    this.emit({
      targetUserIds: 'all',
      type: 'presence:update',
      payload: { onlineOwnersCount: this.getOnlineUserIds().size },
    });
  }

  heartbeatUser(userId: string) {
    const cur = this.presenceMap.get(userId);
    if (!cur) {
      this.setUserPresence(userId, 'in_lobby', 'In Online Lobby', null);
      return;
    }
    cur.lastSeenMs = Date.now();
    if (cur.status === 'offline') {
      cur.status = 'in_lobby';
      cur.activityLabel = 'In Online Lobby';
    }
  }

  markUserOffline(userId: string) {
    const cur = this.presenceMap.get(userId);
    if (cur) {
      cur.status = 'offline';
      cur.activityLabel = 'Offline';
      cur.roomId = null;
      cur.lastSeenMs = Date.now();
    }
    this.emit({
      targetUserIds: 'all',
      type: 'presence:update',
      payload: { onlineOwnersCount: this.getOnlineUserIds().size },
    });
  }

  getOnlineUserIds(): Set<string> {
    const cutoff = Date.now() - 3 * 60 * 1000;
    const online = new Set<string>();
    for (const [uid, rec] of this.presenceMap.entries()) {
      if (rec.status !== 'offline' && rec.lastSeenMs >= cutoff) {
        online.add(uid);
      }
    }
    return online;
  }

  getUserPresence(userId: string): { status: OnlinePresenceState; activityLabel: string; lastSeenAt: string } {
    const rec = this.presenceMap.get(userId);
    const cutoff = Date.now() - 3 * 60 * 1000;
    if (!rec || rec.status === 'offline' || rec.lastSeenMs < cutoff) {
      return {
        status: 'offline',
        activityLabel: 'Offline',
        lastSeenAt: rec ? new Date(rec.lastSeenMs).toISOString() : new Date(0).toISOString(),
      };
    }
    return {
      status: rec.status,
      activityLabel: rec.activityLabel,
      lastSeenAt: new Date(rec.lastSeenMs).toISOString(),
    };
  }

  listOnlineOwners(excludeUserId?: string): OwnerPresenceRecord[] {
    const onlineIds = this.getOnlineUserIds();
    const out: OwnerPresenceRecord[] = [];
    for (const uid of onlineIds) {
      if (excludeUserId && uid === excludeUserId) continue;
      const player = arenaStore.getPlayerById(uid);
      if (!player || player.accountStatus !== 'active') continue;
      const rank = competitiveRankStore.getSnapshot(uid);
      const pres = this.getUserPresence(uid);
      out.push({
        userId: uid,
        displayName: player.displayName,
        franchiseName: player.franchiseName || `${player.displayName} XI`,
        franchiseCity: player.franchiseCity || player.preferredRegion || 'Global',
        franchiseEmblem: player.franchiseEmblem || 'crown',
        ownerLevel: player.careerLevel,
        rankedRating: rank.rankedRating,
        rankTier: rank.rankTier,
        status: pres.status,
        activityLabel: pres.activityLabel,
        roomId: this.presenceMap.get(uid)?.roomId ?? null,
        lastSeenAt: pres.lastSeenAt,
      });
    }
    return out.sort((a, b) => b.rankedRating - a.rankedRating);
  }

  // ---- Friends ----
  private findFriendRelation(userA: string, userB: string): StoredFriendRelation | undefined {
    for (const rel of this.friendRelations.values()) {
      if (
        (rel.requesterUserId === userA && rel.recipientUserId === userB) ||
        (rel.requesterUserId === userB && rel.recipientUserId === userA)
      ) {
        return rel;
      }
    }
    return undefined;
  }

  private projectFriendRelation(rel: StoredFriendRelation, viewerUserId: string): FriendRelationRecord | null {
    const peerId = rel.requesterUserId === viewerUserId ? rel.recipientUserId : rel.requesterUserId;
    const peer = arenaStore.getPlayerById(peerId);
    if (!peer) return null;
    const rank = competitiveRankStore.getSnapshot(peerId);
    const pres = this.getUserPresence(peerId);
    const direction: FriendRelationRecord['direction'] =
      rel.status === 'accepted'
        ? 'friend'
        : rel.requesterUserId === viewerUserId
          ? 'outgoing'
          : 'incoming';

    return {
      id: rel.id,
      requesterUserId: rel.requesterUserId,
      recipientUserId: rel.recipientUserId,
      status: rel.status,
      peerUserId: peer.id,
      peerDisplayName: peer.displayName,
      peerFranchiseName: peer.franchiseName || `${peer.displayName} XI`,
      peerFranchiseEmblem: peer.franchiseEmblem || 'crown',
      peerOwnerLevel: peer.careerLevel,
      peerRankTier: rank.rankTier,
      peerRankedRating: rank.rankedRating,
      peerOnlineStatus: pres.status,
      peerActivityLabel: pres.activityLabel,
      direction,
      createdAt: rel.createdAt,
      updatedAt: rel.updatedAt,
    };
  }

  areFriends(userA: string, userB: string): boolean {
    const rel = this.findFriendRelation(userA, userB);
    return Boolean(rel && rel.status === 'accepted');
  }

  sendFriendRequest(sender: UserProfile, recipientUserId: string): FriendRelationRecord {
    if (!recipientUserId || recipientUserId === sender.id) {
      throw new Error('INVALID_FRIEND_TARGET');
    }
    const target = arenaStore.getPlayerById(recipientUserId);
    if (!target || target.accountStatus !== 'active') {
      throw new Error('TARGET_USER_NOT_FOUND');
    }

    const now = new Date().toISOString();
    const existing = this.findFriendRelation(sender.id, recipientUserId);
    if (existing) {
      if (existing.status === 'accepted') {
        throw new Error('ALREADY_FRIENDS');
      }
      if (existing.status === 'pending') {
        // Auto-accept reciprocal request!
        if (existing.requesterUserId === recipientUserId) {
          existing.status = 'accepted';
          existing.updatedAt = now;
          this.emit({
            targetUserIds: [sender.id, recipientUserId],
            type: 'friend:update',
            payload: { action: 'accepted', peerUserId: sender.id },
          });
          return this.projectFriendRelation(existing, sender.id)!;
        }
        throw new Error('FRIEND_REQUEST_ALREADY_SENT');
      }
      // Reuse declined slot
      existing.requesterUserId = sender.id;
      existing.recipientUserId = recipientUserId;
      existing.status = 'pending';
      existing.updatedAt = now;
      this.emit({
        targetUserIds: [recipientUserId],
        type: 'friend:update',
        payload: { action: 'incoming', peerUserId: sender.id },
      });
      return this.projectFriendRelation(existing, sender.id)!;
    }

    const rel: StoredFriendRelation = {
      id: `fr-${crypto.randomUUID().slice(0, 10)}`,
      requesterUserId: sender.id,
      recipientUserId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    this.friendRelations.set(rel.id, rel);

    gameHubStore.pushNotification({
      userId: recipientUserId,
      category: 'auction_invite',
      title: 'New Friend Request',
      message: `${sender.displayName} (${sender.franchiseName || 'Owner'}) sent you a franchise owner friend request.`,
      actionRoute: '/home',
      actionLabel: 'Open Friends',
    });

    this.emit({
      targetUserIds: [recipientUserId],
      type: 'friend:update',
      payload: { action: 'incoming', peerUserId: sender.id },
    });

    return this.projectFriendRelation(rel, sender.id)!;
  }

  respondFriendRequest(user: UserProfile, relationId: string, accept: boolean): FriendRelationRecord {
    const rel = this.friendRelations.get(relationId);
    if (!rel) throw new Error('FRIEND_REQUEST_NOT_FOUND');
    if (rel.recipientUserId !== user.id) throw new Error('FRIEND_REQUEST_FORBIDDEN');
    if (rel.status !== 'pending') throw new Error('FRIEND_REQUEST_ALREADY_HANDLED');

    rel.status = accept ? 'accepted' : 'declined';
    rel.updatedAt = new Date().toISOString();

    if (accept) {
      gameHubStore.pushNotification({
        userId: rel.requesterUserId,
        category: 'system',
        title: 'Friend Request Accepted',
        message: `${user.displayName} accepted your friend request. You can now send direct room and league invitations.`,
        actionRoute: '/auctions/multiplayer',
        actionLabel: 'Multiplayer Lobby',
      });
    }

    this.emit({
      targetUserIds: [rel.requesterUserId, rel.recipientUserId],
      type: 'friend:update',
      payload: { action: accept ? 'accepted' : 'declined', peerUserId: user.id },
    });

    return this.projectFriendRelation(rel, user.id)!;
  }

  removeFriend(userId: string, peerUserId: string): boolean {
    const rel = this.findFriendRelation(userId, peerUserId);
    if (!rel) return false;
    this.friendRelations.delete(rel.id);
    this.emit({
      targetUserIds: [userId, peerUserId],
      type: 'friend:update',
      payload: { action: 'removed', peerUserId: userId },
    });
    return true;
  }

  listFriendsAndRequests(userId: string): {
    friends: FriendRelationRecord[];
    incomingRequests: FriendRelationRecord[];
    outgoingRequests: FriendRelationRecord[];
  } {
    const friends: FriendRelationRecord[] = [];
    const incomingRequests: FriendRelationRecord[] = [];
    const outgoingRequests: FriendRelationRecord[] = [];

    for (const rel of this.friendRelations.values()) {
      if (rel.requesterUserId !== userId && rel.recipientUserId !== userId) continue;
      if (rel.status === 'declined') continue;
      const proj = this.projectFriendRelation(rel, userId);
      if (!proj) continue;
      if (proj.status === 'accepted') friends.push(proj);
      else if (proj.direction === 'incoming') incomingRequests.push(proj);
      else if (proj.direction === 'outgoing') outgoingRequests.push(proj);
    }

    friends.sort((a, b) => (a.peerOnlineStatus === 'offline' ? 1 : 0) - (b.peerOnlineStatus === 'offline' ? 1 : 0));
    return { friends, incomingRequests, outgoingRequests };
  }

  // ---- Direct Invitations ----
  sendInvite(
    sender: UserProfile,
    input: {
      recipientUserId: string;
      type: MultiplayerInviteType;
      targetId: string;
      targetCode?: string | null;
      targetTitle: string;
      leagueCode?: string;
      competitionMode?: CompetitionMode;
      message?: string;
    },
  ): MultiplayerInviteRecord {
    if (!input.recipientUserId || input.recipientUserId === sender.id) {
      throw new Error('INVALID_INVITE_TARGET');
    }
    const target = arenaStore.getPlayerById(input.recipientUserId);
    if (!target || target.accountStatus !== 'active') {
      throw new Error('TARGET_USER_NOT_FOUND');
    }

    const invite: MultiplayerInviteRecord = {
      id: `inv-${crypto.randomUUID().slice(0, 10)}`,
      type: input.type,
      senderUserId: sender.id,
      senderDisplayName: sender.displayName,
      senderFranchiseName: sender.franchiseName || `${sender.displayName} XI`,
      recipientUserId: input.recipientUserId,
      targetId: input.targetId,
      targetCode: input.targetCode ?? null,
      targetTitle: input.targetTitle.trim() || 'Online Competition',
      leagueCode: input.leagueCode || 'IPL',
      competitionMode: input.competitionMode ?? 'online_ranked',
      message:
        input.message?.trim() ||
        `${sender.displayName} invited you to join ${input.targetTitle || 'an online room'}.`,
      status: 'pending',
      createdAt: new Date().toISOString(),
      respondedAt: null,
    };

    this.invites.set(invite.id, invite);

    gameHubStore.pushNotification({
      userId: input.recipientUserId,
      category: 'auction_invite',
      title: `Invitation: ${invite.targetTitle}`,
      message: invite.message,
      actionRoute:
        invite.type === 'auction_room'
          ? `/auctions/room/${invite.targetId}`
          : invite.type === 'online_league'
            ? '/leagues'
            : `/tournaments/${invite.targetId}`,
      actionLabel: 'View Invite',
    });

    this.emit({
      targetUserIds: [input.recipientUserId],
      type: 'invite:received',
      payload: { invite },
    });

    return invite;
  }

  respondInvite(
    user: UserProfile,
    inviteId: string,
    accept: boolean,
  ): {
    invite: MultiplayerInviteRecord;
    joinedRoom?: AuctionRoomState | null;
    joinedLeague?: OfficialLeagueSeason | null;
    joinedTournament?: TournamentRecord | null;
  } {
    const invite = this.invites.get(inviteId);
    if (!invite) throw new Error('INVITE_NOT_FOUND');
    if (invite.recipientUserId !== user.id) throw new Error('INVITE_FORBIDDEN');
    if (invite.status !== 'pending') throw new Error('INVITE_ALREADY_RESPONDED');

    invite.status = accept ? 'accepted' : 'declined';
    invite.respondedAt = new Date().toISOString();

    if (!accept) {
      return { invite };
    }

    if (invite.type === 'auction_room') {
      const joinedRoom = auctionEngine.joinMultiplayerRoom(user, {
        roomId: invite.targetId,
        roomCode: invite.targetCode ?? undefined,
        bypassVisibilityCheck: true,
      });
      return { invite, joinedRoom };
    }

    if (invite.type === 'online_league') {
      const res = onlineLeagueStore.registerOwner(invite.leagueCode, user);
      return { invite, joinedLeague: res.league };
    }

    if (invite.type === 'tournament') {
      const joinedTournament = tournamentStore.enrollUserInTournament(invite.targetId, user);
      return { invite, joinedTournament };
    }

    return { invite };
  }

  listMyInvites(userId: string): {
    incoming: MultiplayerInviteRecord[];
    outgoing: MultiplayerInviteRecord[];
  } {
    const incoming: MultiplayerInviteRecord[] = [];
    const outgoing: MultiplayerInviteRecord[] = [];
    for (const inv of this.invites.values()) {
      if (inv.recipientUserId === userId) incoming.push(inv);
      else if (inv.senderUserId === userId) outgoing.push(inv);
    }
    incoming.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    outgoing.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { incoming, outgoing };
  }

  // ---- Ranked Matchmaking Queue ----
  joinMatchmaking(
    user: UserProfile,
    input: {
      queueType: 'ranked_auction' | 'casual_auction' | 'ranked_league';
      leagueCode?: string;
      auctionFormat?: AuctionFormat;
    },
  ): MatchmakingTicket {
    const rank = competitiveRankStore.getSnapshot(user.id);
    const now = new Date().toISOString();
    const leagueCode = (input.leagueCode || 'IPL').toUpperCase();
    const auctionFormat: AuctionFormat = input.auctionFormat || 'mini';

    const existing = this.matchmakingTickets.get(user.id);
    if (existing && existing.status === 'searching') {
      return existing;
    }

    const ticket: MatchmakingTicket = {
      id: `mm-${crypto.randomUUID().slice(0, 10)}`,
      userId: user.id,
      displayName: user.displayName,
      queueType: input.queueType,
      leagueCode,
      auctionFormat,
      rankedRating: rank.rankedRating,
      status: 'searching',
      matchedRoomId: null,
      matchedRoomCode: null,
      joinedAt: now,
      updatedAt: now,
    };
    this.matchmakingTickets.set(user.id, ticket);

    // Try immediate pairing with any other searching owner in the same queueType
    this.tryPairMatchmaking(ticket.queueType);
    return this.matchmakingTickets.get(user.id) ?? ticket;
  }

  private tryPairMatchmaking(queueType: MatchmakingTicket['queueType']) {
    const searching = Array.from(this.matchmakingTickets.values())
      .filter((t) => t.status === 'searching' && t.queueType === queueType)
      .sort((a, b) => a.rankedRating - b.rankedRating);

    if (searching.length < 2) return;

    // Pair closest two ratings (expanding window gracefully for live lobby pairing)
    const t1 = searching[0];
    const t2 = searching[1];
    const u1 = arenaStore.getPlayerById(t1.userId);
    const u2 = arenaStore.getPlayerById(t2.userId);
    if (!u1 || !u2) return;

    const isRanked = queueType !== 'casual_auction';
    const room = auctionEngine.createMultiplayerRoom(u1, {
      title: `${t1.leagueCode} ${isRanked ? 'Ranked' : 'Casual'} Matchmaking Room`,
      leagueCode: t1.leagueCode,
      seasonLabel: 'Online Ranked Season',
      auctionFormat: t1.auctionFormat,
      visibility: 'private',
      maxHumanPlayers: 4,
      allowAiBackfill: !isRanked,
      aiDifficulty: 'Hard',
      pacingPreset: 'Quick',
      playerPoolRule: 'all',
      competitionMode: isRanked ? 'online_ranked' : 'online_casual',
    });

    auctionEngine.joinMultiplayerRoom(u2, {
      roomId: room.summary.id,
      roomCode: room.summary.roomCode,
      bypassVisibilityCheck: true,
    });

    const now = new Date().toISOString();
    for (const t of [t1, t2]) {
      t.status = 'matched';
      t.matchedRoomId = room.summary.id;
      t.matchedRoomCode = room.summary.roomCode;
      t.updatedAt = now;
      this.emit({
        targetUserIds: [t.userId],
        type: 'matchmaking:matched',
        payload: { ticket: t },
      });
    }
  }

  leaveMatchmaking(userId: string): MatchmakingTicket | null {
    const t = this.matchmakingTickets.get(userId);
    if (!t) return null;
    if (t.status === 'searching') {
      t.status = 'cancelled';
      t.updatedAt = new Date().toISOString();
    }
    return t;
  }

  getMyMatchmakingTicket(userId: string): MatchmakingTicket | null {
    const t = this.matchmakingTickets.get(userId);
    if (!t || t.status === 'cancelled') return null;
    return t;
  }

  // ---- Moderation & Reporting ----
  submitReport(
    reporter: UserProfile,
    input: {
      reportedUserId: string;
      category: PlayerReportCategory;
      contextType: 'auction' | 'tournament' | 'lobby' | 'profile';
      contextId?: string | null;
      reason: string;
    },
  ): PlayerReportRecord {
    if (!input.reportedUserId || input.reportedUserId === reporter.id) {
      throw new Error('INVALID_REPORT_TARGET');
    }
    const target = arenaStore.getPlayerById(input.reportedUserId);
    if (!target) {
      throw new Error('TARGET_USER_NOT_FOUND');
    }
    const cleanReason = (input.reason ?? '').trim();
    if (cleanReason.length < 8) {
      throw new Error('REPORT_REASON_TOO_SHORT');
    }

    const now = new Date().toISOString();
    const record: PlayerReportRecord = {
      id: `rep-${crypto.randomUUID().slice(0, 10)}`,
      reporterUserId: reporter.id,
      reporterDisplayName: reporter.displayName,
      reportedUserId: target.id,
      reportedDisplayName: target.displayName,
      category: input.category,
      contextType: input.contextType,
      contextId: input.contextId ?? null,
      reason: cleanReason.slice(0, 500),
      status: 'open',
      adminResolutionNote: null,
      reviewedByEmail: null,
      createdAt: now,
      updatedAt: now,
    };

    this.reports.set(record.id, record);
    return record;
  }

  listReportsForAdmin(status?: PlayerReportStatus): PlayerReportRecord[] {
    return Array.from(this.reports.values())
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  resolveReport(
    reportId: string,
    status: PlayerReportStatus,
    note: string,
    actor: AdminUser,
  ): PlayerReportRecord | null {
    const r = this.reports.get(reportId);
    if (!r) return null;
    r.status = status;
    r.adminResolutionNote = note.trim() || null;
    r.reviewedByEmail = actor.email;
    r.updatedAt = new Date().toISOString();

    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'PLAYER_REPORT_RESOLVED',
      targetType: 'player_report',
      targetId: r.id,
      severity: status === 'resolved' ? 'warning' : 'info',
      summary: `Marked report against ${r.reportedDisplayName} (${r.category}) as ${status}.`,
      metadata: {
        reportedUserId: r.reportedUserId,
        category: r.category,
        status,
      },
    });

    return r;
  }

  // ---- Summary for Lobby ----
  getPresenceSummaryForUser(userId: string) {
    const onlineIds = this.getOnlineUserIds();
    const { friends, incomingRequests } = this.listFriendsAndRequests(userId);
    const friendsOnlineCount = friends.filter((f) => onlineIds.has(f.peerUserId)).length;
    const { incoming: invitesIncoming } = this.listMyInvites(userId);
    const pendingInvitesCount = invitesIncoming.filter((i) => i.status === 'pending').length;

    return {
      onlineOwnersCount: onlineIds.size,
      friendsOnlineCount,
      pendingFriendRequestsCount: incomingRequests.length,
      pendingInvitesCount,
      unreadSocialCount: incomingRequests.length + pendingInvitesCount,
    };
  }
}

export const socialOnlineStore = new SocialOnlineStore();
