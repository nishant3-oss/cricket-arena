import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import type {
  FriendRelationRecord,
  MatchmakingTicket,
  MultiplayerInviteRecord,
  OnlinePresenceState,
  OwnerPresenceRecord,
} from '../types/domain.ts';

export interface SocialOverviewState {
  summary: {
    onlineOwnersCount: number;
    friendsOnlineCount: number;
    pendingFriendRequestsCount: number;
    pendingInvitesCount: number;
    unreadSocialCount: number;
  };
  onlineOwners: OwnerPresenceRecord[];
  friends: FriendRelationRecord[];
  incomingRequests: FriendRelationRecord[];
  outgoingRequests: FriendRelationRecord[];
  incomingInvites: MultiplayerInviteRecord[];
  outgoingInvites: MultiplayerInviteRecord[];
  matchmakingTicket: MatchmakingTicket | null;
}

const DEFAULT_SUMMARY: SocialOverviewState['summary'] = {
  onlineOwnersCount: 0,
  friendsOnlineCount: 0,
  pendingFriendRequestsCount: 0,
  pendingInvitesCount: 0,
  unreadSocialCount: 0,
};

interface OnlineStatusContextValue {
  isBrowserOnline: boolean;
  wsConnected: boolean;
  socialOverview: SocialOverviewState;
  refreshSocialOverview: () => Promise<void>;
  setActivityPresence: (status: OnlinePresenceState, activityLabel?: string, roomId?: string | null) => void;
  matchedNotification: MatchmakingTicket | null;
  clearMatchedNotification: () => void;
}

const OnlineStatusContext = createContext<OnlineStatusContextValue | null>(null);

export function OnlineStatusProvider({ children }: { children: React.ReactNode }) {
  const { player } = useAuth();
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [wsConnected, setWsConnected] = useState(false);
  const [socialOverview, setSocialOverview] = useState<SocialOverviewState>({
    summary: DEFAULT_SUMMARY,
    onlineOwners: [],
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    incomingInvites: [],
    outgoingInvites: [],
    matchmakingTicket: null,
  });
  const [matchedNotification, setMatchedNotification] = useState<MatchmakingTicket | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const refreshSocialOverview = useCallback(async () => {
    if (!player) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const data = await apiRequest<SocialOverviewState>('/api/social/overview');
      setSocialOverview(data);
    } catch {
      // ignore transient network errors
    }
  }, [player]);

  const setActivityPresence = useCallback(
    (status: OnlinePresenceState, activityLabel?: string, roomId?: string | null) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'presence:set', status, activityLabel, roomId: roomId ?? null }));
      }
    },
    [],
  );

  useEffect(() => {
    const onOnline = () => {
      setIsBrowserOnline(true);
      void refreshSocialOverview();
    };
    const onOffline = () => {
      setIsBrowserOnline(false);
      setWsConnected(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshSocialOverview]);

  useEffect(() => {
    if (!player) {
      setWsConnected(false);
      setSocialOverview({
        summary: DEFAULT_SUMMARY,
        onlineOwners: [],
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        incomingInvites: [],
        outgoingInvites: [],
        matchmakingTicket: null,
      });
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/lobby`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsConnected(true);
        void refreshSocialOverview();
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            payload?: Record<string, unknown>;
          };
          if (msg.type === 'lobby:ready') {
            void refreshSocialOverview();
          } else if (msg.type === 'presence:update' && msg.payload) {
            const count = Number(msg.payload.onlineOwnersCount ?? 0);
            setSocialOverview((prev) => ({
              ...prev,
              summary: { ...prev.summary, onlineOwnersCount: count },
            }));
          } else if (msg.type === 'friend:update' || msg.type === 'invite:received') {
            void refreshSocialOverview();
          } else if (msg.type === 'matchmaking:matched' && msg.payload?.ticket) {
            const ticket = msg.payload.ticket as MatchmakingTicket;
            setMatchedNotification(ticket);
            void refreshSocialOverview();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    void refreshSocialOverview();

    return () => {
      cancelled = true;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [player, refreshSocialOverview]);

  return (
    <OnlineStatusContext.Provider
      value={{
        isBrowserOnline,
        wsConnected,
        socialOverview,
        refreshSocialOverview,
        setActivityPresence,
        matchedNotification,
        clearMatchedNotification: () => setMatchedNotification(null),
      }}
    >
      {children}
    </OnlineStatusContext.Provider>
  );
}

export function useOnlineStatus() {
  const ctx = useContext(OnlineStatusContext);
  if (!ctx) {
    throw new Error('useOnlineStatus must be used inside OnlineStatusProvider');
  }
  return ctx;
}
