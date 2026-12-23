import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest, ApiError } from './api.ts';
import type {
  AiDifficulty,
  AuctionFormat,
  AuctionRoomState,
  AuctionSpeed,
  RoomVisibility,
} from '../types/domain.ts';

export type SocketConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useAuctionSocket(auctionId: string | undefined) {
  const [room, setRoom] = useState<AuctionRoomState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketConnectionStatus>('connecting');
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const hasRoomRef = useRef(false);
  const consecutive404Ref = useRef(0);

  const applyRoomSnapshot = useCallback((next: AuctionRoomState) => {
    hasRoomRef.current = true;
    consecutive404Ref.current = 0;
    setRoom(next);
    if (next.serverTimeAt) {
      const serverMs = new Date(next.serverTimeAt).getTime();
      if (!Number.isNaN(serverMs)) {
        setClockOffsetMs(serverMs - Date.now());
      }
    }
    setError(null);
  }, []);

  const refreshHttp = useCallback(async () => {
    if (!auctionId) return null;
    try {
      const res = await apiRequest<{ room: AuctionRoomState }>(`/api/auctions/${auctionId}`);
      if (!unmountedRef.current) {
        applyRoomSnapshot(res.room);
      }
      return res.room;
    } catch (err) {
      if (!unmountedRef.current) {
        const isNotFound = err instanceof ApiError && err.status === 404;
        if (isNotFound) {
          consecutive404Ref.current += 1;
        }
        // Only show a fatal room-unavailable screen if we have never loaded the room
        // OR the server confirms 404 three times in a row. Never kick players on a transient blip.
        if (!hasRoomRef.current || (isNotFound && consecutive404Ref.current >= 3)) {
          setError(err instanceof ApiError ? err.message : 'Unable to load auction room.');
        }
      }
      return null;
    } finally {
      if (!unmountedRef.current) setLoading(false);
    }
  }, [auctionId, applyRoomSnapshot]);

  useEffect(() => {
    unmountedRef.current = false;
    hasRoomRef.current = false;
    consecutive404Ref.current = 0;
    if (!auctionId) return;

    setLoading(true);
    void refreshHttp();

    // Resilient HTTP polling fallback whenever WebSocket is unavailable (e.g., serverless/mobile/proxy)
    const startPolling = () => {
      if (pollTimerRef.current !== null || unmountedRef.current) return;
      pollTimerRef.current = window.setInterval(() => {
        if (document.visibilityState === 'hidden') return;
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;
        void refreshHttp();
      }, 2000);
    };

    const connectSocket = () => {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/auction?auctionId=${encodeURIComponent(auctionId)}`;

      setSocketStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        setSocketStatus('reconnecting');
        startPolling();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) return;
        reconnectAttemptRef.current = 0;
        setSocketStatus('connected');
      };

      ws.onmessage = (event) => {
        if (unmountedRef.current) return;
        try {
          const payload = JSON.parse(event.data as string);
          if (payload.type === 'auction:state' || payload.type === 'auction:ack') {
            if (payload.state) applyRoomSnapshot(payload.state as AuctionRoomState);
          } else if (payload.type === 'auction:error' && payload.message) {
            setActionError(String(payload.message));
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        wsRef.current = null;
        setSocketStatus('reconnecting');
        startPolling();
        const delay = Math.min(10000, 1000 * Math.pow(1.6, Math.min(reconnectAttemptRef.current, 6)));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          connectSocket();
        }, delay);
      };

      ws.onerror = () => {
        // close event will handle reconnect + polling cleanly
      };
    };

    connectSocket();
    startPolling();

    // Smooth 200ms timer tick for live lot countdowns
    const timerInterval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);

    return () => {
      unmountedRef.current = true;
      window.clearInterval(timerInterval);
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [auctionId, applyRoomSnapshot, refreshHttp]);

  const restAction = useCallback(
    async (path: string, method: 'POST' | 'PATCH' = 'POST', body?: unknown) => {
      if (!auctionId) return;
      setActionError(null);
      try {
        const res = await apiRequest<{ room?: AuctionRoomState }>(`/api/auctions/${auctionId}${path}`, {
          method,
          body,
        });
        if (res.room) applyRoomSnapshot(res.room);
      } catch (err) {
        setActionError(err instanceof ApiError ? err.message : 'Action rejected by auction server.');
      }
    },
    [auctionId, applyRoomSnapshot],
  );

  const sendOrRest = useCallback(
    async (wsPayload: Record<string, unknown>, restPath: string, method: 'POST' | 'PATCH' = 'POST', restBody?: unknown) => {
      setActionError(null);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(wsPayload));
        return;
      }
      await restAction(restPath, method, restBody);
    },
    [restAction],
  );

  const serverNow = nowMs + clockOffsetMs;

  const calcSecondsLeft = (iso?: string | null) => {
    if (!iso) return 0;
    const deadline = new Date(iso).getTime();
    if (Number.isNaN(deadline)) return 0;
    return Math.max(0, (deadline - serverNow) / 1000);
  };

  const remainingSeconds = calcSecondsLeft(room?.lotDeadlineAt);
  const lotRemainingSeconds = calcSecondsLeft(room?.lotTargetDeadlineAt ?? room?.lotDeadlineAt);
  const stageRemainingSeconds = calcSecondsLeft(room?.stageDeadlineAt);
  const responseRemainingSeconds = calcSecondsLeft(room?.responseDeadlineAt);

  return {
    room,
    loading,
    error,
    actionError,
    clearActionError: () => setActionError(null),
    socketStatus,
    remainingSeconds,
    lotRemainingSeconds,
    stageRemainingSeconds,
    responseRemainingSeconds,
    refreshHttp,
    placeBid: (amount?: number) => sendOrRest({ type: 'place_bid', amount }, '/bid', 'POST', { amount }),
    passLot: () => sendOrRest({ type: 'pass_lot' }, '/pass', 'POST'),
    setReady: (ready: boolean) => sendOrRest({ type: 'set_ready', ready }, '/ready', 'POST', { ready }),
    selectFranchise: (franchiseId: string) =>
      sendOrRest({ type: 'select_franchise', franchiseId }, '/franchise', 'POST', { franchiseId }),
    renameFranchise: (
      franchiseId: string,
      patch: { franchiseName?: string; city?: string; accentHex?: string },
    ) =>
      sendOrRest(
        { type: 'rename_franchise', franchiseId, ...patch },
        `/franchises/${franchiseId}`,
        'PATCH',
        patch,
      ),
    addFranchise: (input: { franchiseName: string; city?: string; accentHex?: string }) =>
      sendOrRest({ type: 'add_franchise', ...input }, '/franchises', 'POST', input),
    toggleShortlist: (playerId: string) =>
      sendOrRest({ type: 'toggle_shortlist', playerId }, '/shortlist', 'POST', { playerId }),
    setAutoBid: (lotId: string, maxAmount: number | null) =>
      sendOrRest({ type: 'set_auto_bid', lotId, maxAmount }, '/auto-bid', 'POST', { lotId, maxAmount }),
    startAuction: () => sendOrRest({ type: 'start_auction' }, '/start', 'POST'),
    pauseAuction: () => sendOrRest({ type: 'pause_auction' }, '/pause', 'POST'),
    resumeAuction: () => sendOrRest({ type: 'resume_auction' }, '/resume', 'POST'),
    saveSoloState: () => restAction('/save', 'POST'),
    leaveRoom: () => apiRequest<{ ok: boolean }>(`/api/auctions/${auctionId}/leave`, { method: 'POST' }),
    updateLobbySettings: (patch: {
      leagueCode?: string;
      auctionFormat?: AuctionFormat;
      speedPreset?: AuctionSpeed;
      pacingPreset?: import('../types/domain.ts').AuctionPacingPreset;
      customPacing?: {
        targetLotSeconds?: number;
        bidResponseSeconds?: number;
        finalCallResponseSeconds?: number;
        antiSnipingSeconds?: number;
      };
      aiDifficulty?: AiDifficulty;
      allowAiBackfill?: boolean;
      maxHumanPlayers?: number;
      visibility?: RoomVisibility;
      currency?: string;
      customStartingPurse?: number;
      franchisePurseOverrides?: Record<string, number>;
    }) => sendOrRest({ type: 'update_lobby_settings', patch }, '/settings', 'PATCH', patch),
  };
}
