import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { OnlinePresenceState } from '../src/types/domain.ts';
import { socialOnlineStore } from './socialOnlineStore.ts';
import { arenaStore } from './store.ts';

interface LobbySocketMeta {
  ws: WebSocket;
  userId: string;
  isAlive: boolean;
}

type IncomingLobbyMessage =
  | { type: 'ping' }
  | { type: 'presence:set'; status: OnlinePresenceState; activityLabel?: string; roomId?: string | null };

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLobbyWebSocketServer(_httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const clientsByUser = new Map<string, Set<LobbySocketMeta>>();

  const unsubscribeSocial = socialOnlineStore.onSocialEvent((ev) => {
    if (ev.targetUserIds === 'all') {
      for (const subs of clientsByUser.values()) {
        for (const c of subs) {
          sendJson(c.ws, { type: ev.type, payload: ev.payload });
        }
      }
      return;
    }
    for (const uid of ev.targetUserIds) {
      const subs = clientsByUser.get(uid);
      if (!subs) continue;
      for (const c of subs) {
        sendJson(c.ws, { type: ev.type, payload: ev.payload });
      }
    }
  });

  const heartbeatInterval = setInterval(() => {
    for (const subs of clientsByUser.values()) {
      for (const client of subs) {
        if (!client.isAlive) {
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, 25000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    unsubscribeSocial();
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const playerId = arenaStore.resolveSession(cookies['caa_player_session'], 'player');
    if (!playerId) {
      sendJson(ws, { type: 'lobby:error', message: 'Authentication required for online lobby.' });
      ws.close(4001, 'Unauthorized');
      return;
    }
    const user = arenaStore.getPlayerById(playerId);
    if (!user) {
      ws.close(4001, 'Session expired');
      return;
    }

    const meta: LobbySocketMeta = {
      ws,
      userId: user.id,
      isAlive: true,
    };

    let subs = clientsByUser.get(user.id);
    if (!subs) {
      subs = new Set();
      clientsByUser.set(user.id, subs);
    }
    subs.add(meta);

    socialOnlineStore.setUserPresence(user.id, 'in_lobby', 'Online · Lobby', null);

    sendJson(ws, {
      type: 'lobby:ready',
      payload: {
        userId: user.id,
        summary: socialOnlineStore.getPresenceSummaryForUser(user.id),
      },
    });

    ws.on('pong', () => {
      meta.isAlive = true;
      socialOnlineStore.heartbeatUser(user.id);
    });

    ws.on('message', (raw) => {
      meta.isAlive = true;
      let msg: IncomingLobbyMessage;
      try {
        msg = JSON.parse(raw.toString()) as IncomingLobbyMessage;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        socialOnlineStore.heartbeatUser(user.id);
        sendJson(ws, { type: 'pong', serverTimeAt: new Date().toISOString() });
        return;
      }

      if (msg.type === 'presence:set') {
        const allowed: OnlinePresenceState[] = ['online', 'in_lobby', 'in_auction', 'in_match', 'in_career'];
        if (allowed.includes(msg.status)) {
          socialOnlineStore.setUserPresence(user.id, msg.status, msg.activityLabel, msg.roomId);
        }
      }
    });

    ws.on('close', () => {
      const set = clientsByUser.get(user.id);
      if (set) {
        set.delete(meta);
        if (set.size === 0) {
          clientsByUser.delete(user.id);
          socialOnlineStore.markUserOffline(user.id);
        }
      }
    });
  });

  return wss;
}
