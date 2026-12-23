import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { arenaStore } from './store.ts';
import { auctionEngine } from './auctionEngine.ts';
import type {
  AiDifficulty,
  AuctionFormat,
  AuctionSpeed,
  RoomVisibility,
} from '../src/types/domain.ts';

interface SocketClientMeta {
  ws: WebSocket;
  userId: string;
  auctionId: string;
  isAlive: boolean;
}

type IncomingClientMessage =
  | { type: 'ping' }
  | { type: 'place_bid'; amount?: number }
  | { type: 'pass_lot' }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'select_franchise'; franchiseId: string }
  | {
      type: 'rename_franchise';
      franchiseId: string;
      franchiseName?: string;
      city?: string;
      accentHex?: string;
    }
  | {
      type: 'add_franchise';
      franchiseName: string;
      city?: string;
      accentHex?: string;
    }
  | { type: 'toggle_shortlist'; playerId: string }
  | { type: 'set_auto_bid'; lotId: string; maxAmount: number | null }
  | { type: 'start_auction' }
  | { type: 'pause_auction' }
  | { type: 'resume_auction' }
  | {
      type: 'update_lobby_settings';
      patch: {
        leagueCode?: string;
        auctionFormat?: AuctionFormat;
        speedPreset?: AuctionSpeed;
        pacingPreset?: import('../src/types/domain.ts').AuctionPacingPreset;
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
      };
    };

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

export function translateAuctionError(err: unknown): string {
  const code = err instanceof Error ? err.message : String(err);
  const map: Record<string, string> = {
    ROOM_NOT_FOUND: 'Auction room not found.',
    AUCTION_NOT_ACTIVE: 'Auction is not currently active.',
    BID_RATE_LIMITED: 'Slow down slightly — wait a brief moment between bids.',
    UNAUTHORIZED_BIDDER: 'Your account does not own a franchise seat in this room.',
    NO_ACTIVE_LOT: 'No player lot is currently open for bidding.',
    CANNOT_PASS_WHILE_HIGHEST: 'You cannot pass while holding the highest bid.',
    HOST_ONLY: 'Only the room host can perform this action.',
    ALREADY_STARTED: 'This auction has already started.',
    PARTICIPANTS_NOT_READY: 'All seated players must mark Ready before starting.',
    MIN_TWO_HUMANS_REQUIRED: 'At least two human players are required when AI backfill is off.',
    NOT_ACTIVE: 'Only an active auction can be paused.',
    NOT_PAUSED: 'Only a paused auction can be resumed.',
    RULES_LOCKED_AFTER_START: 'Room rules and franchise seats are locked once the auction starts.',
    FRANCHISE_ALREADY_CLAIMED: 'That franchise seat has already been claimed by another owner.',
    SELECT_FRANCHISE_FIRST: 'Select an available franchise before marking Ready.',
    ROOM_FULL: 'This multiplayer room has reached its player capacity.',
    AUCTION_ALREADY_STARTED: 'This room has already started and is closed to new joins.',
    PRIVATE_ROOM_CODE_REQUIRED: 'A valid room invite code is required for private rooms.',
    NO_PARTICIPANTS: 'At least one participant is required.',
    NOT_A_PARTICIPANT: 'Join this room first before selecting a franchise.',
    FRANCHISE_NOT_FOUND: 'Team not found in this auction room.',
    INVALID_FRANCHISE_NAME: 'Team name must be between 2 and 40 characters.',
    FRANCHISE_NAME_TAKEN: 'Another team in this room already uses that name.',
    MAX_FRANCHISES_REACHED: 'Maximum limit of 20 teams reached for this room.',
    FRANCHISE_RENAME_FORBIDDEN: 'You can only rename your own team unless you are the room host.',
    ROOM_ALREADY_FINISHED: 'Cannot modify teams after an auction has completed or been cancelled.',
  };
  return map[code] ?? code;
}

export function attachAuctionWebSocketServer(_httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const clientsByRoom = new Map<string, Set<SocketClientMeta>>();

  function broadcastRoomSnapshot(roomId: string) {
    const subs = clientsByRoom.get(roomId);
    if (!subs || subs.size === 0) return;

    for (const client of subs) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const state = auctionEngine.getRoomStateForUser(roomId, client.userId);
      if (state) {
        sendJson(client.ws, { type: 'auction:state', state });
      }
    }
  }

  const unsubscribeEngine = auctionEngine.onRoomUpdated((roomId) => {
    broadcastRoomSnapshot(roomId);
  });

  // Heartbeat keepalive to clear stale connections cleanly
  const heartbeatInterval = setInterval(() => {
    for (const subs of clientsByRoom.values()) {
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
    unsubscribeEngine();
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const userId = arenaStore.resolveSession(cookies['caa_player_session'], 'player');
    if (!userId) {
      sendJson(ws, { type: 'auction:error', message: 'Authentication required for live auction socket.' });
      ws.close(4001, 'Unauthorized');
      return;
    }

    const user = arenaStore.getPlayerById(userId);
    if (!user || user.accountStatus === 'suspended') {
      sendJson(ws, { type: 'auction:error', message: 'Player account unavailable.' });
      ws.close(4003, 'Forbidden');
      return;
    }

    const reqUrl = new URL(req.url || '/ws/auction', 'http://localhost');
    const auctionId = reqUrl.searchParams.get('auctionId') || '';
    if (!auctionId) {
      sendJson(ws, { type: 'auction:error', message: 'Missing auctionId query parameter.' });
      ws.close(4000, 'Missing auctionId');
      return;
    }

    let initialState = auctionEngine.getRoomStateForUser(auctionId, user.id);
    if (!initialState) {
      await auctionEngine.ensureHydrated(true);
      initialState = auctionEngine.getRoomStateForUser(auctionId, user.id);
    }
    if (!initialState) {
      sendJson(ws, { type: 'auction:error', message: 'Auction room not found or access denied.' });
      ws.close(4004, 'Not found');
      return;
    }

    const meta: SocketClientMeta = {
      ws,
      userId: user.id,
      auctionId,
      isAlive: true,
    };

    let roomSubs = clientsByRoom.get(auctionId);
    if (!roomSubs) {
      roomSubs = new Set();
      clientsByRoom.set(auctionId, roomSubs);
    }
    roomSubs.add(meta);

    auctionEngine.markParticipantPresence(auctionId, user.id, true);
    sendJson(ws, {
      type: 'auction:state',
      state: auctionEngine.getRoomStateForUser(auctionId, user.id) ?? initialState,
    });

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: IncomingClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as IncomingClientMessage;
      } catch {
        sendJson(ws, { type: 'auction:error', message: 'Malformed WebSocket payload.' });
        return;
      }

      try {
        switch (msg.type) {
          case 'ping':
            sendJson(ws, { type: 'pong', serverTimeAt: new Date().toISOString() });
            break;
          case 'place_bid': {
            const state = auctionEngine.placeHumanBid(auctionId, user.id, msg.amount);
            sendJson(ws, { type: 'auction:ack', action: 'place_bid', state });
            break;
          }
          case 'pass_lot': {
            const state = auctionEngine.passCurrentLot(auctionId, user.id);
            sendJson(ws, { type: 'auction:ack', action: 'pass_lot', state });
            break;
          }
          case 'set_ready': {
            const state = auctionEngine.setParticipantReady(auctionId, user.id, Boolean(msg.ready));
            sendJson(ws, { type: 'auction:ack', action: 'set_ready', state });
            break;
          }
          case 'select_franchise': {
            const state = auctionEngine.selectFranchiseSeat(auctionId, user.id, msg.franchiseId);
            sendJson(ws, { type: 'auction:ack', action: 'select_franchise', state });
            break;
          }
          case 'rename_franchise': {
            const state = auctionEngine.renameLobbyFranchise(auctionId, user.id, msg.franchiseId, {
              franchiseName: msg.franchiseName,
              city: msg.city,
              accentHex: msg.accentHex,
            });
            sendJson(ws, { type: 'auction:ack', action: 'rename_franchise', state });
            break;
          }
          case 'add_franchise': {
            const state = auctionEngine.addLobbyFranchise(auctionId, user.id, {
              franchiseName: msg.franchiseName,
              city: msg.city,
              accentHex: msg.accentHex,
            });
            sendJson(ws, { type: 'auction:ack', action: 'add_franchise', state });
            break;
          }
          case 'toggle_shortlist': {
            const state = auctionEngine.toggleShortlist(auctionId, user.id, msg.playerId);
            sendJson(ws, { type: 'auction:state', state });
            break;
          }
          case 'set_auto_bid': {
            const state = auctionEngine.configureAutoBid(
              auctionId,
              user.id,
              msg.lotId,
              msg.maxAmount === null ? null : Number(msg.maxAmount),
            );
            sendJson(ws, { type: 'auction:ack', action: 'set_auto_bid', state });
            break;
          }
          case 'start_auction': {
            const state = auctionEngine.startAuction(auctionId, user.id);
            sendJson(ws, { type: 'auction:ack', action: 'start_auction', state });
            break;
          }
          case 'pause_auction': {
            const state = auctionEngine.pauseAuction(auctionId, user.id);
            sendJson(ws, { type: 'auction:ack', action: 'pause_auction', state });
            break;
          }
          case 'resume_auction': {
            const state = auctionEngine.resumeAuction(auctionId, user.id);
            sendJson(ws, { type: 'auction:ack', action: 'resume_auction', state });
            break;
          }
          case 'update_lobby_settings': {
            const state = auctionEngine.updateLobbySettings(auctionId, user.id, msg.patch ?? {});
            sendJson(ws, { type: 'auction:ack', action: 'update_lobby_settings', state });
            break;
          }
          default:
            sendJson(ws, { type: 'auction:error', message: 'Unsupported auction socket command.' });
        }
      } catch (err) {
        sendJson(ws, {
          type: 'auction:error',
          message: translateAuctionError(err),
        });
      }
    });

    ws.on('close', () => {
      const set = clientsByRoom.get(auctionId);
      if (set) {
        set.delete(meta);
        const userStillConnected = Array.from(set).some((c) => c.userId === user.id);
        if (!userStillConnected) {
          auctionEngine.markParticipantPresence(auctionId, user.id, false);
        }
        if (set.size === 0) {
          clientsByRoom.delete(auctionId);
        }
      }
    });
  });

  return wss;
}
