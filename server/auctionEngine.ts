import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { playerStore } from './playerStore.ts';
import { isSupabaseConfigured, supabaseFetchAll, supabaseUpsertBatched } from './supabaseClient.ts';
import {
  buildAuctionRules,
  computeMaxAllowedBid,
  evaluateBidValidation,
  evaluateChallengeObjectives,
  formatAuctionMoney,
  getDefaultBidIncrementTiers,
  getNextValidBidAmount,
  NEUTRAL_FRANCHISE_POOL,
  normalizeAuctionCurrency,
  pacingPresetToLegacySpeed,
  scaleBasePriceForCurrency,
  speedToPacingPreset,
} from '../src/lib/auctionRules.ts';
import type {
  AiDifficulty,
  AiFranchiseProfile,
  AuctionBidRecord,
  AuctionEventRecord,
  AuctionFormat,
  AuctionFranchiseState,
  AuctionLotState,
  AuctionLotTimelineStage,
  AuctionMode,
  AuctionPacingPreset,
  AuctionPacingStageAllocations,
  AuctionParticipant,
  AuctionRoomState,
  AuctionRoomSummary,
  AuctionRulesConfig,
  AuctionSpeed,
  AutoBidConfig,
  ChallengeAttemptRecord,
  ChallengeDefinition,
  CompetitionMode,
  ParticipantControllerType,
  PlayerRole,
  PublicPlayerProfile,
  RoomVisibility,
  SavedSoloDraftConfig,
  UserProfile,
} from '../src/types/domain.ts';
import { aiPersonalityService } from './ai/aiPersonalityService.ts';
import { aiBiddingDecisionService } from './ai/aiBiddingDecisionService.ts';
import { aiPerformanceService } from './ai/aiPerformanceService.ts';
import { competitiveRankStore } from './competitiveRankStore.ts';
import { pacingStore } from './pacingStore.ts';

interface InternalAuctionRoom {
  id: string;
  roomCode: string;
  title: string;
  mode: AuctionMode;
  competitionMode: CompetitionMode;
  onlineLeagueSeasonId: string | null;
  visibility: RoomVisibility;
  status: AuctionRoomSummary['status'];
  phase: AuctionRoomSummary['phase'];
  rules: AuctionRulesConfig;
  playerPoolMode: string;
  aiDifficulty: AiDifficulty;
  speedPreset: AuctionSpeed;
  pacingPreset: AuctionPacingPreset;
  hostUserId: string | null;
  hostDisplayName: string;
  challengeId: string | null;
  maxHumanPlayers: number;
  allowAiBackfill: boolean;
  franchises: AuctionFranchiseState[];
  participants: AuctionParticipant[];
  lots: AuctionLotState[];
  currentLotIndex: number;
  currentRound: number;
  lotDeadlineAt: number | null;
  lotStartedAt: number | null;
  lotTargetDeadlineAt: number | null;
  stageDeadlineAt: number | null;
  responseDeadlineAt: number | null;
  timelineStage: AuctionLotTimelineStage | null;
  auctioneerCall: string | null;
  finalCallStrike: number;
  aiNextThinkAtByFranchise: Map<string, { at: number; delayMs: number }>;
  aiWaitedLots: Set<string>;
  lotBidCount: number;
  lotAiWithdrawals: number;
  lastBidAtMs: number | null;
  pausedRemaining: {
    lotTargetMs: number | null;
    stageMs: number | null;
    responseMs: number | null;
  } | null;
  phaseIntroduceUntil: number | null;
  lastAiActionAt: number;
  bids: AuctionBidRecord[];
  events: AuctionEventRecord[];
  shortlistsByUser: Map<string, Set<string>>;
  autoBidsByFranchise: Map<string, AutoBidConfig>;
  aiProfilesByFranchise: Map<string, AiFranchiseProfile>;
  emittedAiWithdrawLots: Set<string>;
  savedAt: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  challengeAttemptId: string | null;
  careerId?: string | null;
  careerSeasonNumber?: number | null;
}

function emptyRoleCounts(): Record<PlayerRole, number> {
  return {
    Batter: 0,
    'Wicketkeeper Batter': 0,
    'Batting All-rounder': 0,
    'Bowling All-rounder': 0,
    'Fast Bowler': 0,
    'Spin Bowler': 0,
  };
}

function createRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'CAA-';
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export class AuctionEngineManager {
  private rooms = new Map<string, InternalAuctionRoom>();
  private challenges = new Map<string, ChallengeDefinition>();
  private challengeAttempts = new Map<string, ChallengeAttemptRecord>();
  private savedSoloConfigs = new Map<string, SavedSoloDraftConfig>();
  private userBidRateLimit = new Map<string, number>();
  private roomListeners = new Set<(roomId: string) => void>();
  private completionListeners = new Set<(room: AuctionRoomState) => void>();
  private tickHandle: NodeJS.Timeout | null = null;
  private isTicking = false;
  private persistTimers = new Map<string, NodeJS.Timeout>();
  private lastHydratedAt = 0;
  private hydrationPromise: Promise<void> | null = null;
  private readonly roomsFilePath = process.env.VERCEL
    ? path.join('/tmp', 'caa-auction-rooms.json')
    : path.join(process.cwd(), 'data', 'auction-rooms.json');

  constructor() {
    this.seedInitialChallenges();
    this.loadRoomsFromLocalFile();
    this.startEngineLoop();
  }

  private serializeRoom(room: InternalAuctionRoom): Record<string, unknown> {
    return {
      ...room,
      aiNextThinkAtByFranchise: Array.from(room.aiNextThinkAtByFranchise.entries()),
      aiWaitedLots: Array.from(room.aiWaitedLots.values()),
      shortlistsByUser: Array.from(room.shortlistsByUser.entries()).map(([k, v]) => [k, Array.from(v.values())]),
      autoBidsByFranchise: Array.from(room.autoBidsByFranchise.entries()),
      aiProfilesByFranchise: Array.from(room.aiProfilesByFranchise.entries()),
      emittedAiWithdrawLots: Array.from(room.emittedAiWithdrawLots.values()),
    };
  }

  private deserializeRoom(raw: Record<string, unknown>): InternalAuctionRoom | null {
    if (!raw || typeof raw.id !== 'string' || typeof raw.roomCode !== 'string') return null;
    try {
      const thinkEntries = Array.isArray(raw.aiNextThinkAtByFranchise)
        ? (raw.aiNextThinkAtByFranchise as Array<[string, { at: number; delayMs: number }]>)
        : [];
      const waitedArr = Array.isArray(raw.aiWaitedLots) ? (raw.aiWaitedLots as string[]) : [];
      const shortlistEntries = Array.isArray(raw.shortlistsByUser)
        ? (raw.shortlistsByUser as Array<[string, string[]]>).map(
            ([k, v]) => [k, new Set(Array.isArray(v) ? v : [])] as [string, Set<string>],
          )
        : [];
      const autoBidEntries = Array.isArray(raw.autoBidsByFranchise)
        ? (raw.autoBidsByFranchise as Array<[string, AutoBidConfig]>)
        : [];
      const aiProfileEntries = Array.isArray(raw.aiProfilesByFranchise)
        ? (raw.aiProfilesByFranchise as Array<[string, AiFranchiseProfile]>)
        : [];
      const emittedArr = Array.isArray(raw.emittedAiWithdrawLots)
        ? (raw.emittedAiWithdrawLots as string[])
        : [];

      return {
        ...(raw as unknown as InternalAuctionRoom),
        aiNextThinkAtByFranchise: new Map(thinkEntries),
        aiWaitedLots: new Set(waitedArr),
        shortlistsByUser: new Map(shortlistEntries),
        autoBidsByFranchise: new Map(autoBidEntries),
        aiProfilesByFranchise: new Map(aiProfileEntries),
        emittedAiWithdrawLots: new Set(emittedArr),
      };
    } catch {
      return null;
    }
  }

  private loadRoomsFromLocalFile() {
    try {
      if (!fs.existsSync(this.roomsFilePath)) return;
      const text = fs.readFileSync(this.roomsFilePath, 'utf8');
      const parsed = JSON.parse(text) as { rooms?: Record<string, unknown>[] };
      if (!Array.isArray(parsed.rooms)) return;
      for (const raw of parsed.rooms) {
        const room = this.deserializeRoom(raw);
        if (room) this.rooms.set(room.id, room);
      }
    } catch {
      // ignore corrupted local snapshot
    }
  }

  private saveRoomsToLocalFile() {
    try {
      const dir = path.dirname(this.roomsFilePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.roomsFilePath}.tmp`;
      const payload = JSON.stringify({
        rooms: Array.from(this.rooms.values()).map((r) => this.serializeRoom(r)),
        savedAt: new Date().toISOString(),
      });
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, this.roomsFilePath);
    } catch {
      // best-effort local snapshot
    }
  }

  private toSupabaseAuctionRoomRow(room: InternalAuctionRoom): Record<string, unknown> {
    const validCurrency = ['INR', 'USD', 'AUD', 'GBP', 'EUR', 'AED', 'ZAR', 'PKR'].includes(
      (room.rules.currency || '').toUpperCase(),
    )
      ? room.rules.currency.toUpperCase()
      : 'USD';
    const clampedPurse =
      typeof room.rules.startingPurse === 'number' && Number.isFinite(room.rules.startingPurse)
        ? Math.max(500000, Math.min(50000000000, Math.round(room.rules.startingPurse)))
        : null;
    return {
      id: room.id,
      room_code: room.roomCode,
      title: room.title || 'Auction Room',
      mode: room.mode,
      competition_mode: room.competitionMode,
      online_league_season_id: null,
      visibility: room.visibility,
      status: room.status,
      host_user_id: null,
      challenge_id: null,
      config_snapshot: this.serializeRoom(room),
      ai_difficulty: room.aiDifficulty,
      speed_preset: room.speedPreset,
      pacing_preset: room.pacingPreset,
      current_lot_index: room.currentLotIndex,
      current_round: room.currentRound,
      phase: room.phase,
      timeline_stage: room.timelineStage,
      auctioneer_call: room.auctioneerCall,
      lot_deadline_at: room.lotDeadlineAt ? new Date(room.lotDeadlineAt).toISOString() : null,
      lot_target_deadline_at: room.lotTargetDeadlineAt ? new Date(room.lotTargetDeadlineAt).toISOString() : null,
      stage_deadline_at: room.stageDeadlineAt ? new Date(room.stageDeadlineAt).toISOString() : null,
      response_deadline_at: room.responseDeadlineAt ? new Date(room.responseDeadlineAt).toISOString() : null,
      max_human_players: Math.max(1, Math.min(20, room.maxHumanPlayers || 1)),
      franchise_count: Math.max(2, Math.min(20, room.franchises.length || 6)),
      currency: validCurrency,
      starting_purse: clampedPurse,
      allow_ai_backfill: Boolean(room.allowAiBackfill),
      created_at: room.createdAt,
      started_at: room.startedAt,
      completed_at: room.completedAt,
      updated_at: new Date().toISOString(),
    };
  }

  async ensureHydrated(force = false): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const ttlMs = 15_000;
    if (!force && this.lastHydratedAt > 0 && Date.now() - this.lastHydratedAt < ttlMs) {
      return;
    }
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }
    this.hydrationPromise = (async () => {
      try {
        const rows = await supabaseFetchAll<Record<string, unknown>>('auction_rooms', '*');
        for (const row of rows) {
          const snap = row.config_snapshot;
          if (!snap || typeof snap !== 'object') continue;
          const hydrated = this.deserializeRoom(snap as Record<string, unknown>);
          if (!hydrated) continue;
          const existing = this.rooms.get(hydrated.id);
          if (!existing) {
            this.rooms.set(hydrated.id, hydrated);
          } else {
            const existingEvents = existing.events.length;
            const hydratedEvents = hydrated.events.length;
            const existingUpdated = existing.events[0]?.createdAt ?? existing.createdAt;
            const hydratedUpdated = hydrated.events[0]?.createdAt ?? hydrated.createdAt;
            if (hydratedUpdated > existingUpdated || (hydratedUpdated === existingUpdated && hydratedEvents > existingEvents)) {
              this.rooms.set(hydrated.id, hydrated);
            }
          }
        }
        this.lastHydratedAt = Date.now();
      } catch (err) {
        console.warn('[auctionEngine] Supabase hydration warning:', err instanceof Error ? err.message : err);
      } finally {
        this.hydrationPromise = null;
      }
    })();
    return this.hydrationPromise;
  }

  async flushRoomToSupabase(roomId: string): Promise<void> {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const pending = this.persistTimers.get(roomId);
    if (pending) {
      clearTimeout(pending);
      this.persistTimers.delete(roomId);
    }
    this.saveRoomsToLocalFile();
    if (!isSupabaseConfigured()) return;
    try {
      await supabaseUpsertBatched('auction_rooms', [this.toSupabaseAuctionRoomRow(room)], 'id', 10);
      this.lastHydratedAt = Date.now();
    } catch (err) {
      console.warn('[auctionEngine] Supabase room persist warning:', err instanceof Error ? err.message : err);
    }
  }

  private schedulePersistRoom(roomId: string) {
    if (this.persistTimers.has(roomId)) return;
    const handle = setTimeout(() => {
      this.persistTimers.delete(roomId);
      void this.flushRoomToSupabase(roomId);
    }, 250);
    handle.unref?.();
    this.persistTimers.set(roomId, handle);
  }

  onRoomUpdated(listener: (roomId: string) => void): () => void {
    this.roomListeners.add(listener);
    return () => this.roomListeners.delete(listener);
  }

  onAuctionCompleted(listener: (room: AuctionRoomState) => void): () => void {
    this.completionListeners.add(listener);
    return () => this.completionListeners.delete(listener);
  }

  private notifyRoomUpdated(roomId: string) {
    this.schedulePersistRoom(roomId);
    for (const listener of this.roomListeners) {
      try {
        listener(roomId);
      } catch {
        // ignore broken listener
      }
    }
  }

  private startEngineLoop() {
    if (this.tickHandle) return;
    this.tickHandle = setInterval(() => {
      if (this.isTicking) return;
      this.isTicking = true;
      try {
        this.tickActiveRooms();
      } finally {
        this.isTicking = false;
      }
    }, 500);
    this.tickHandle.unref?.();
  }

  private addEvent(room: InternalAuctionRoom, type: AuctionEventRecord['type'], message: string) {
    room.events.unshift({
      id: crypto.randomUUID(),
      type,
      message,
      createdAt: new Date().toISOString(),
    });
    if (room.events.length > 120) room.events.length = 120;
  }

  private loadPublishedPlayerPool(
    poolRule: string,
    tierRestrictions?: string[],
    customPlayerIds?: string[],
    excludedPlayerIds?: string[],
    overrideProfiles?: PublicPlayerProfile[],
  ): PublicPlayerProfile[] {
    const res = playerStore.queryPublicPlayers({ page: 1, pageSize: 500 });
    const overrideMap = new Map((overrideProfiles ?? []).map((p) => [p.id, p]));
    let pool = res.items.map((p) => overrideMap.get(p.id) ?? p);

    if (excludedPlayerIds && excludedPlayerIds.length > 0) {
      const excl = new Set(excludedPlayerIds);
      pool = pool.filter((p) => !excl.has(p.id));
    }

    if (customPlayerIds && customPlayerIds.length > 0) {
      const set = new Set(customPlayerIds);
      const subset = pool.filter((p) => set.has(p.id));
      if (subset.length > 0) pool = subset;
    } else if (tierRestrictions && tierRestrictions.length > 0) {
      const allowed = new Set(tierRestrictions);
      const filtered = pool.filter((p) => allowed.has(p.market.playerTier));
      if (filtered.length >= 2) pool = filtered;
    } else if (poolRule === 'elite_rare' || poolRule === 'marquee_only') {
      const top = pool.filter((p) => p.market.playerTier === 'Elite' || p.market.playerTier === 'Rare');
      if (top.length >= 2) pool = top;
    } else if (poolRule === 'bowling_heavy') {
      const bowlers = pool.filter((p) =>
        ['Fast Bowler', 'Spin Bowler', 'Bowling All-rounder'].includes(p.primaryRole),
      );
      const others = pool.filter(
        (p) => !['Fast Bowler', 'Spin Bowler', 'Bowling All-rounder'].includes(p.primaryRole),
      );
      pool = [...bowlers, ...others];
    }

    // Seed with slight tier ordering: Elite/Rare first, then mixed
    const sorted = [...pool].sort((a, b) => b.ratings.overallRating - a.ratings.overallRating);
    return sorted;
  }

  private buildFranchises(params: {
    franchiseCount: number;
    rules: AuctionRulesConfig;
    aiDifficulty: AiDifficulty;
    humanFranchiseName?: string;
    humanFranchiseCity?: string;
    humanAccentHex?: string;
    humanUser?: UserProfile;
    mode: AuctionMode;
  }): { franchises: AuctionFranchiseState[]; aiProfiles: Map<string, AiFranchiseProfile> } {
    const count = Math.max(2, Math.min(20, params.franchiseCount));
    const list: AuctionFranchiseState[] = [];
    const aiProfiles = new Map<string, AiFranchiseProfile>();
    let aiSeatCounter = 0;

    for (let i = 0; i < count; i++) {
      const tpl = NEUTRAL_FRANCHISE_POOL[i % NEUTRAL_FRANCHISE_POOL.length];
      const isHumanSeatZero = i === 0 && (params.mode === 'solo' || params.mode === 'challenge') && params.humanUser;
      const franchiseId = crypto.randomUUID();
      const franchiseName = isHumanSeatZero
        ? params.humanFranchiseName?.trim() || params.humanUser!.franchiseName || `${params.humanUser!.displayName} XI`
        : tpl.name;

      let aiPersonaId: string | null = null;
      let aiPersonaName: string | null = null;
      let aiArchetypeLabel: string | null = null;

      if (!isHumanSeatZero) {
        const profile = aiPersonalityService.createFranchiseProfile({
          franchiseId,
          franchiseName,
          seatIndex: aiSeatCounter++,
          difficulty: params.aiDifficulty,
        });
        aiProfiles.set(franchiseId, profile);
        aiPersonaId = profile.personaId;
        aiPersonaName = profile.personaName;
        aiArchetypeLabel = profile.archetype;
      }

      list.push({
        id: franchiseId,
        franchiseCode: isHumanSeatZero ? 'OWN' : tpl.code,
        franchiseName,
        city: isHumanSeatZero ? params.humanFranchiseCity?.trim() || params.humanUser!.franchiseCity || 'Home City' : tpl.city,
        accentHex: isHumanSeatZero ? params.humanAccentHex || '#1E40AF' : tpl.accentHex,
        controllerType: isHumanSeatZero ? 'human_solo' : 'ai',
        ownerUserId: isHumanSeatZero ? params.humanUser!.id : null,
        ownerDisplayName: isHumanSeatZero ? params.humanUser!.displayName : `AI · ${aiPersonaName}`,
        aiPersonaId,
        aiPersonaName,
        aiArchetypeLabel,
        initialPurse: params.rules.startingPurse,
        remainingPurse: params.rules.startingPurse,
        totalSpent: 0,
        squadCount: 0,
        overseasCount: 0,
        roleCounts: emptyRoleCounts(),
        acquiredPlayerIds: [],
        recentPurchases: [],
      });
    }

    return { franchises: list, aiProfiles };
  }

  private buildLots(players: PublicPlayerProfile[], currency: string): AuctionLotState[] {
    const resolvedCurrency = normalizeAuctionCurrency(currency);
    return players.map((player, index) => {
      const scaledBase = scaleBasePriceForCurrency(
        player.market.basePriceAmount,
        player.market.basePriceCurrency,
        resolvedCurrency,
      );
      return {
        id: crypto.randomUUID(),
        playerId: player.id,
        lotOrder: index + 1,
        roundNumber: 1,
        isAccelerated: false,
        basePrice: scaledBase,
        currentBid: 0,
        highestFranchiseId: null,
        highestBidderName: null,
        status: 'queued',
        soldPrice: null,
        soldToFranchiseId: null,
        passedFranchiseIds: [],
        player: {
          ...player,
          market: {
            ...player.market,
            basePriceCurrency: resolvedCurrency,
          },
        },
      };
    });
  }

  // ---- Saved Solo Configs ----
  getSavedSoloConfig(userId: string): SavedSoloDraftConfig | null {
    return this.savedSoloConfigs.get(userId) ?? null;
  }

  saveSoloConfig(userId: string, cfg: Omit<SavedSoloDraftConfig, 'savedAt'>): SavedSoloDraftConfig {
    const saved: SavedSoloDraftConfig = {
      ...cfg,
      savedAt: new Date().toISOString(),
    };
    this.savedSoloConfigs.set(userId, saved);
    return saved;
  }

  // ---- Create Solo Auction ----
  createSoloAuction(
    user: UserProfile,
    input: {
      leagueCode: string;
      seasonLabel?: string;
      franchiseName?: string;
      franchiseCity?: string;
      franchiseAccentHex?: string;
      auctionFormat: AuctionFormat;
      playerPoolRule: 'all' | 'elite_rare' | 'balanced';
      aiDifficulty: AiDifficulty;
      speedPreset?: AuctionSpeed;
      pacingPreset?: AuctionPacingPreset;
      customPacing?: {
        targetLotSeconds?: number;
        bidResponseSeconds?: number;
        finalCallResponseSeconds?: number;
        antiSnipingSeconds?: number;
        allowEarlyConclusion?: boolean;
        stageDurations?: Partial<AuctionPacingStageAllocations>;
      };
      customStartingPurse?: number;
      customCurrency?: string;
      customMaxSquad?: number;
      customMaxOverseas?: number;
      customMinSquad?: number;
      customFranchiseCount?: number;
      customPlayerIds?: string[];
      autoStart?: boolean;
      careerContext?: {
        careerId: string;
        seasonNumber: number;
        excludedPlayerIds?: string[];
        customPlayerProfiles?: PublicPlayerProfile[];
        humanRemainingPurse?: number;
        humanPreAcquiredIds?: string[];
        humanPreOverseasCount?: number;
        humanPreRoleCounts?: Partial<Record<PlayerRole, number>>;
        aiSeats?: Array<{
          franchiseName: string;
          city: string;
          accentHex: string;
          aiPersonaId: string;
          remainingPurse: number;
          preAcquiredIds: string[];
          preOverseasCount: number;
          preRoleCounts: Partial<Record<PlayerRole, number>>;
        }>;
      };
    },
  ): AuctionRoomState {
    const pacingPreset: AuctionPacingPreset =
      input.pacingPreset ?? (input.speedPreset ? speedToPacingPreset(input.speedPreset) : 'Extended');
    const resolvedSpeed: AuctionSpeed = input.speedPreset ?? pacingPresetToLegacySpeed(pacingPreset);
    const adminPacingCfg = pacingStore.getConfig(pacingPreset);

    const rules = buildAuctionRules({
      name: `${input.leagueCode} ${input.auctionFormat.toUpperCase()} Solo Auction`,
      leagueCode: input.leagueCode,
      seasonLabel: input.seasonLabel || 'Season I',
      auctionFormat: input.auctionFormat,
      speedPreset: resolvedSpeed,
      pacingPreset,
      customPacing: {
        targetLotSeconds: input.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: input.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds:
          input.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: input.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion:
          input.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: input.customPacing?.stageDurations ?? adminPacingCfg.stageDurations,
      },
      customPurse: input.customStartingPurse,
      customCurrency: input.customCurrency,
      customMinSquad: input.customMinSquad,
      customMaxSquad: input.customMaxSquad,
      customMaxOverseas: input.customMaxOverseas,
      customFranchiseCount: input.customFranchiseCount,
    });

    const players = this.loadPublishedPlayerPool(
      input.playerPoolRule,
      undefined,
      input.customPlayerIds,
      input.careerContext?.excludedPlayerIds,
      input.careerContext?.customPlayerProfiles,
    );
    if (players.length === 0) {
      throw new Error('NO_PUBLISHED_PLAYERS');
    }

    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: rules.franchiseCount,
      rules,
      aiDifficulty: input.aiDifficulty,
      humanFranchiseName: input.franchiseName,
      humanFranchiseCity: input.franchiseCity,
      humanAccentHex: input.franchiseAccentHex,
      humanUser: user,
      mode: 'solo',
    });

    if (input.careerContext) {
      const cc = input.careerContext;
      const humanSeat = franchises[0];
      if (humanSeat) {
        if (typeof cc.humanRemainingPurse === 'number') {
          humanSeat.initialPurse = Math.max(cc.humanRemainingPurse, humanSeat.initialPurse);
          humanSeat.remainingPurse = Math.max(0, cc.humanRemainingPurse);
        }
        if (Array.isArray(cc.humanPreAcquiredIds) && cc.humanPreAcquiredIds.length > 0) {
          humanSeat.acquiredPlayerIds = [...cc.humanPreAcquiredIds];
          humanSeat.squadCount = cc.humanPreAcquiredIds.length;
        }
        if (typeof cc.humanPreOverseasCount === 'number') {
          humanSeat.overseasCount = cc.humanPreOverseasCount;
        }
        if (cc.humanPreRoleCounts) {
          for (const [r, cnt] of Object.entries(cc.humanPreRoleCounts)) {
            humanSeat.roleCounts[r as PlayerRole] = Number(cnt ?? 0);
          }
        }
      }

      if (Array.isArray(cc.aiSeats)) {
        for (let i = 0; i < cc.aiSeats.length && i + 1 < franchises.length; i += 1) {
          const seatCfg = cc.aiSeats[i];
          const seat = franchises[i + 1];
          seat.franchiseName = seatCfg.franchiseName;
          seat.city = seatCfg.city;
          seat.accentHex = seatCfg.accentHex;
          seat.initialPurse = Math.max(seatCfg.remainingPurse, seat.initialPurse);
          seat.remainingPurse = Math.max(0, seatCfg.remainingPurse);
          seat.acquiredPlayerIds = [...seatCfg.preAcquiredIds];
          seat.squadCount = seatCfg.preAcquiredIds.length;
          seat.overseasCount = seatCfg.preOverseasCount;
          for (const [r, cnt] of Object.entries(seatCfg.preRoleCounts)) {
            seat.roleCounts[r as PlayerRole] = Number(cnt ?? 0);
          }
          const profile = aiPersonalityService.createFranchiseProfile({
            franchiseId: seat.id,
            franchiseName: seat.franchiseName,
            seatIndex: i,
            difficulty: input.aiDifficulty,
            explicitPersonaId: seatCfg.aiPersonaId,
          });
          aiProfiles.set(seat.id, profile);
          seat.aiPersonaId = profile.personaId;
          seat.aiPersonaName = profile.personaName;
          seat.aiArchetypeLabel = profile.archetype;
          seat.ownerDisplayName = `AI · ${profile.personaName}`;
        }
      }
    }

    const room: InternalAuctionRoom = {
      id: crypto.randomUUID(),
      roomCode: createRoomCode(),
      title: input.careerContext
        ? `${rules.leagueName} · Season ${input.careerContext.seasonNumber} Auction`
        : `${rules.leagueName} · Solo Auction`,
      mode: 'solo',
      competitionMode: 'online_casual',
      onlineLeagueSeasonId: null,
      visibility: 'private',
      status: 'lobby',
      phase: 'lobby',
      rules,
      playerPoolMode: input.playerPoolRule,
      aiDifficulty: input.aiDifficulty,
      speedPreset: resolvedSpeed,
      pacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: null,
      maxHumanPlayers: 1,
      allowAiBackfill: true,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: 'ready',
          isReady: true,
          isHost: true,
          lastSeenAt: new Date().toISOString(),
        },
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: new Map(),
      aiWaitedLots: new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: new Map(),
      autoBidsByFranchise: new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: new Set(),
      savedAt: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: null,
      careerId: input.careerContext?.careerId ?? null,
      careerSeasonNumber: input.careerContext?.seasonNumber ?? null,
    };

    this.addEvent(room, 'ROOM_CREATED', `Solo auction room ${room.roomCode} initialized (${pacingPreset} pacing) for ${franchises[0].franchiseName}.`);
    this.rooms.set(room.id, room);
    this.saveRoomsToLocalFile();
    this.schedulePersistRoom(room.id);

    if (!input.careerContext) {
      this.saveSoloConfig(user.id, {
        leagueCode: rules.leagueCode,
        seasonLabel: rules.seasonLabel,
        franchiseName: franchises[0].franchiseName,
        franchiseCity: franchises[0].city,
        franchiseAccentHex: franchises[0].accentHex,
        auctionFormat: rules.auctionFormat,
        playerPoolRule: input.playerPoolRule,
        aiDifficulty: input.aiDifficulty,
        speedPreset: resolvedSpeed,
        customStartingPurse: input.customStartingPurse,
        customMaxSquad: input.customMaxSquad,
        customMaxOverseas: input.customMaxOverseas,
      });
    }

    if (input.autoStart !== false) {
      this.startAuction(room.id, user.id, true);
    }

    return this.toRoomState(room, user.id);
  }

  getRoomCareerLink(roomId: string): { careerId: string; seasonNumber: number } | null {
    const room = this.rooms.get(roomId);
    if (!room || !room.careerId) return null;
    return { careerId: room.careerId, seasonNumber: room.careerSeasonNumber ?? 1 };
  }

  fastResolveAuctionRoom(roomId: string, userId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.hostUserId !== userId) throw new Error('HOST_ONLY');
    if (room.status === 'completed') {
      return this.toRoomState(room, userId);
    }

    if (room.status === 'lobby' || room.status === 'paused') {
      this.startAuction(roomId, userId, true);
    }

    const human = room.franchises.find((f) => f.ownerUserId === userId) ?? room.franchises[0];

    let guard = 0;
    while (String(room.status) !== 'completed' && guard < 400) {
      guard += 1;
      const lot = room.lots[room.currentLotIndex];
      if (!lot) {
        this.completeAuction(room);
        break;
      }

      if (lot.status === 'queued') {
        lot.status = 'active';
      }

      const now = Date.now();
      room.timelineStage = 'competitive_bidding';
      room.lotDeadlineAt = now + 15000;

      // Simulate competitive bidding up to fair valuation across franchises
      let lotBidGuard = 0;
      while (lotBidGuard < 22) {
        lotBidGuard += 1;
        let placedThisRound = false;

        // Evaluate human proxy bid if human still needs players toward target squad size
        if (human && lot.highestFranchiseId !== human.id) {
          const eligibility = computeMaxAllowedBid(human, lot.player, room.rules);
          const nextAmt = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
          const humanTarget = Math.min(room.rules.maxSquadSize, Math.max(room.rules.minSquadSize + 3, 6));
          const humanNeedsMore = human.squadCount < humanTarget;
          const remainingSlotsNeeded = Math.max(1, humanTarget - human.squadCount);
          const perSlotBudgetCap = Math.max(
            lot.basePrice,
            Math.round((human.remainingPurse * 0.92) / Math.max(2, remainingSlotsNeeded * 0.7)),
          );
          const marketMultiplier = human.squadCount < room.rules.minSquadSize ? 1.2 : 0.95;
          const baseValuation = Math.max(
            lot.basePrice,
            Math.min(
              eligibility.maxBid,
              perSlotBudgetCap,
              Math.round(lot.player.market.estimatedMarketValue * marketMultiplier),
            ),
          );
          if (!eligibility.blockedReason && humanNeedsMore && nextAmt <= eligibility.maxBid && nextAmt <= baseValuation) {
            const bidCheck = evaluateBidValidation({
              franchise: human,
              lot,
              bidAmount: nextAmt,
              rules: room.rules,
              nowMs: now,
              deadlineMs: room.lotDeadlineAt,
            });
            if (bidCheck.ok) {
              lot.currentBid = nextAmt;
              lot.highestFranchiseId = human.id;
              lot.highestBidderName = human.franchiseName;
              room.bids.unshift({
                id: crypto.randomUUID(),
                lotId: lot.id,
                playerId: lot.playerId,
                playerName: lot.player.displayName,
                franchiseId: human.id,
                franchiseName: human.franchiseName,
                controllerType: human.controllerType,
                amount: nextAmt,
                isAutoBid: true,
                createdAt: new Date().toISOString(),
              });
              placedThisRound = true;
            }
          }
        }

        // Evaluate AI franchises in deterministic order
        for (let idx = 0; idx < room.franchises.length; idx += 1) {
          const f = room.franchises[idx];
          if (f.controllerType !== 'ai') continue;
          if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) continue;
          const profile = this.getOrCreateAiProfile(room, f, idx);
          const decision = aiBiddingDecisionService.evaluateLotForFranchise({
            franchise: f,
            profile,
            lot,
            lots: room.lots,
            currentLotIndex: room.currentLotIndex,
            currentRound: room.currentRound,
            rules: room.rules,
            allFranchises: room.franchises,
            remainingMs: 12000,
            timelineStage: 'competitive_bidding',
            observeWaitChance: 0,
            hasWaitedOnce: true,
          });
          if (decision.shouldBid && decision.bidAmount !== null) {
            const bidCheck = evaluateBidValidation({
              franchise: f,
              lot,
              bidAmount: decision.bidAmount,
              rules: room.rules,
              nowMs: now,
              deadlineMs: room.lotDeadlineAt,
            });
            if (bidCheck.ok) {
              lot.currentBid = decision.bidAmount;
              lot.highestFranchiseId = f.id;
              lot.highestBidderName = f.franchiseName;
              room.bids.unshift({
                id: crypto.randomUUID(),
                lotId: lot.id,
                playerId: lot.playerId,
                playerName: lot.player.displayName,
                franchiseId: f.id,
                franchiseName: f.franchiseName,
                controllerType: 'ai',
                amount: decision.bidAmount,
                isAutoBid: false,
                createdAt: new Date().toISOString(),
              });
              placedThisRound = true;
              break;
            }
          }
        }

        if (!placedThisRound) break;
      }

      this.settleCurrentLot(room);
      // Stop once every franchise meets max squad or all lots complete
      const anyoneOpen = room.franchises.some((f) => f.squadCount < room.rules.maxSquadSize);
      if (!anyoneOpen && String(room.status) !== 'completed') {
        this.completeAuction(room);
        break;
      }
    }

    if (String(room.status) !== 'completed') {
      this.completeAuction(room);
    }

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  // ---- Multiplayer Room Management ----
  createMultiplayerRoom(
    user: UserProfile,
    input: {
      title?: string;
      leagueCode: string;
      seasonLabel?: string;
      auctionFormat: AuctionFormat;
      visibility: RoomVisibility;
      maxHumanPlayers: number;
      allowAiBackfill: boolean;
      aiDifficulty: AiDifficulty;
      speedPreset?: AuctionSpeed;
      pacingPreset?: AuctionPacingPreset;
      customPacing?: {
        targetLotSeconds?: number;
        bidResponseSeconds?: number;
        finalCallResponseSeconds?: number;
        antiSnipingSeconds?: number;
        allowEarlyConclusion?: boolean;
        stageDurations?: Partial<AuctionPacingStageAllocations>;
      };
      playerPoolRule?: string;
      customStartingPurse?: number;
      customCurrency?: string;
      customMaxSquad?: number;
      customMaxOverseas?: number;
      customFranchiseCount?: number;
      competitionMode?: CompetitionMode;
      onlineLeagueSeasonId?: string | null;
    },
  ): AuctionRoomState {
    const pacingPreset: AuctionPacingPreset =
      input.pacingPreset ?? (input.speedPreset ? speedToPacingPreset(input.speedPreset) : 'Extended');
    const resolvedSpeed: AuctionSpeed = input.speedPreset ?? pacingPresetToLegacySpeed(pacingPreset);
    const adminPacingCfg = pacingStore.getConfig(pacingPreset);

    const rules = buildAuctionRules({
      name: input.title?.trim() || `${input.leagueCode} Multiplayer Room`,
      leagueCode: input.leagueCode,
      seasonLabel: input.seasonLabel || 'Season I',
      auctionFormat: input.auctionFormat,
      speedPreset: resolvedSpeed,
      pacingPreset,
      customPacing: {
        targetLotSeconds: input.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: input.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds:
          input.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: input.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion:
          input.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: input.customPacing?.stageDurations ?? adminPacingCfg.stageDurations,
      },
      customPurse: input.customStartingPurse,
      customCurrency: input.customCurrency,
      customMaxSquad: input.customMaxSquad,
      customMaxOverseas: input.customMaxOverseas,
      customFranchiseCount: input.customFranchiseCount,
    });

    const players = this.loadPublishedPlayerPool(input.playerPoolRule ?? 'all');
    if (players.length === 0) {
      throw new Error('NO_PUBLISHED_PLAYERS');
    }

    const maxHumans = Math.max(2, Math.min(rules.franchiseCount, input.maxHumanPlayers || rules.franchiseCount));
    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: Math.max(rules.franchiseCount, maxHumans),
      rules,
      aiDifficulty: input.aiDifficulty,
      mode: 'multiplayer',
    });

    // Claim seat 0 for host initially
    franchises[0].controllerType = 'human_multiplayer';
    franchises[0].ownerUserId = user.id;
    franchises[0].ownerDisplayName = user.displayName;
    franchises[0].aiPersonaId = null;
    franchises[0].aiPersonaName = null;
    franchises[0].aiArchetypeLabel = null;
    aiProfiles.delete(franchises[0].id);

    const resolvedCompetitionMode: CompetitionMode =
      input.competitionMode ?? (input.allowAiBackfill ? 'online_casual' : 'online_ranked');
    const allowBackfill =
      resolvedCompetitionMode === 'online_ranked' ? false : Boolean(input.allowAiBackfill);

    const room: InternalAuctionRoom = {
      id: crypto.randomUUID(),
      roomCode: createRoomCode(),
      title: input.title?.trim() || `${rules.leagueName} Room`,
      mode: 'multiplayer',
      competitionMode: resolvedCompetitionMode,
      onlineLeagueSeasonId: input.onlineLeagueSeasonId ?? null,
      visibility: input.visibility,
      status: 'lobby',
      phase: 'lobby',
      rules: { ...rules, franchiseCount: franchises.length },
      playerPoolMode: input.playerPoolRule ?? 'all',
      aiDifficulty: input.aiDifficulty,
      speedPreset: resolvedSpeed,
      pacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: null,
      maxHumanPlayers: maxHumans,
      allowAiBackfill: allowBackfill,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: 'not_ready',
          isReady: false,
          isHost: true,
          lastSeenAt: new Date().toISOString(),
        },
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: new Map(),
      aiWaitedLots: new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: new Map(),
      autoBidsByFranchise: new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: new Set(),
      savedAt: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: null,
    };

    this.addEvent(room, 'ROOM_CREATED', `${user.displayName} created ${room.visibility} multiplayer room ${room.roomCode} (${pacingPreset} pacing).`);
    this.rooms.set(room.id, room);
    this.saveRoomsToLocalFile();
    this.schedulePersistRoom(room.id);
    return this.toRoomState(room, user.id);
  }

  listPublicMultiplayerRooms(): AuctionRoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => r.mode === 'multiplayer' && r.visibility === 'public' && r.status !== 'cancelled')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.toRoomSummary(r));
  }

  listUserAuctions(userId: string): AuctionRoomSummary[] {
    return Array.from(this.rooms.values())
      .filter((r) => r.participants.some((p) => p.userId === userId && p.state !== 'left') || r.hostUserId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.toRoomSummary(r));
  }

  joinMultiplayerRoom(
    user: UserProfile,
    params: { roomId?: string; roomCode?: string; bypassVisibilityCheck?: boolean },
  ): AuctionRoomState {
    let target: InternalAuctionRoom | undefined;
    if (params.roomId) {
      target = this.rooms.get(params.roomId);
    } else if (params.roomCode) {
      const normalized = params.roomCode.trim().toUpperCase();
      for (const r of this.rooms.values()) {
        if (r.roomCode === normalized) {
          target = r;
          break;
        }
      }
    }

    if (!target || target.mode !== 'multiplayer') {
      throw new Error('ROOM_NOT_FOUND');
    }
    if (target.status === 'cancelled') {
      throw new Error('ROOM_CANCELLED');
    }

    // If joining via roomId without code, block private/friends rooms unless invited or already a member
    const existing = target.participants.find((p) => p.userId === user.id);
    if (
      !existing &&
      !params.bypassVisibilityCheck &&
      (target.visibility === 'private' || target.visibility === 'friends') &&
      !params.roomCode
    ) {
      throw new Error('PRIVATE_ROOM_CODE_REQUIRED');
    }

    if (existing) {
      existing.state = existing.isReady ? 'ready' : 'reconnected';
      existing.lastSeenAt = new Date().toISOString();
      this.addEvent(target, 'PARTICIPANT_RECONNECTED', `${user.displayName} reconnected to room ${target.roomCode}.`);
      this.notifyRoomUpdated(target.id);
      return this.toRoomState(target, user.id);
    }

    if (target.status !== 'lobby') {
      throw new Error('AUCTION_ALREADY_STARTED');
    }

    const activeHumans = target.participants.filter((p) => p.state !== 'left').length;
    if (activeHumans >= target.maxHumanPlayers) {
      throw new Error('ROOM_FULL');
    }

    // Assign first open franchise seat if available
    const openSeat = target.franchises.find((f) => !f.ownerUserId);
    if (openSeat) {
      openSeat.controllerType = 'human_multiplayer';
      openSeat.ownerUserId = user.id;
      openSeat.ownerDisplayName = user.displayName;
      openSeat.aiPersonaId = null;
      openSeat.aiPersonaName = null;
      openSeat.aiArchetypeLabel = null;
      target.aiProfilesByFranchise.delete(openSeat.id);
    }

    target.participants.push({
      userId: user.id,
      displayName: user.displayName,
      franchiseId: openSeat?.id ?? null,
      state: openSeat ? 'not_ready' : 'selecting_franchise',
      isReady: false,
      isHost: false,
      lastSeenAt: new Date().toISOString(),
    });

    this.addEvent(target, 'PARTICIPANT_JOINED', `${user.displayName} joined multiplayer room ${target.roomCode}.`);
    this.notifyRoomUpdated(target.id);
    return this.toRoomState(target, user.id);
  }

  selectFranchiseSeat(roomId: string, userId: string, franchiseId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw new Error('RULES_LOCKED_AFTER_START');

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) throw new Error('NOT_A_PARTICIPANT');

    const targetSeat = room.franchises.find((f) => f.id === franchiseId);
    if (!targetSeat) throw new Error('FRANCHISE_NOT_FOUND');

    if (targetSeat.ownerUserId && targetSeat.ownerUserId !== userId) {
      throw new Error('FRANCHISE_ALREADY_CLAIMED');
    }

    // Release previous seat if held by this user
    for (let idx = 0; idx < room.franchises.length; idx++) {
      const f = room.franchises[idx];
      if (f.ownerUserId === userId) {
        f.ownerUserId = null;
        f.controllerType = 'ai';
        let profile = room.aiProfilesByFranchise.get(f.id);
        if (!profile) {
          profile = aiPersonalityService.createFranchiseProfile({
            franchiseId: f.id,
            franchiseName: f.franchiseName,
            seatIndex: idx,
            difficulty: room.aiDifficulty,
          });
          room.aiProfilesByFranchise.set(f.id, profile);
        }
        f.aiPersonaId = profile.personaId;
        f.aiPersonaName = profile.personaName;
        f.aiArchetypeLabel = profile.archetype;
        f.ownerDisplayName = `AI · ${profile.personaName}`;
      }
    }

    targetSeat.controllerType = room.mode === 'multiplayer' ? 'human_multiplayer' : 'human_solo';
    targetSeat.ownerUserId = userId;
    targetSeat.ownerDisplayName = participant.displayName;
    targetSeat.aiPersonaId = null;
    targetSeat.aiPersonaName = null;
    targetSeat.aiArchetypeLabel = null;
    participant.franchiseId = targetSeat.id;
    participant.lastSeenAt = new Date().toISOString();

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  private normalizeFranchiseName(raw: unknown): string {
    if (typeof raw !== 'string') throw new Error('INVALID_FRANCHISE_NAME');
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2 || cleaned.length > 40) {
      throw new Error('INVALID_FRANCHISE_NAME');
    }
    return cleaned;
  }

  private normalizeFranchiseCity(raw: unknown, fallback = 'Home City'): string {
    if (typeof raw !== 'string') return fallback;
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) return fallback;
    return cleaned.slice(0, 28);
  }

  private normalizeAccentHex(raw: unknown, fallback: string): string {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.trim();
    return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
  }

  private deriveFranchiseCode(name: string, index: number): string {
    const words = name.toUpperCase().replace(/[^A-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return (words.slice(0, 3).map((w) => w[0]).join('') || `T${index + 1}`).slice(0, 4);
    }
    if (words.length === 1 && words[0].length >= 2) {
      return words[0].slice(0, 3);
    }
    return `T${index + 1}`;
  }

  private applyFranchiseRename(
    room: InternalAuctionRoom,
    franchise: AuctionFranchiseState,
    patch: { franchiseName?: string; city?: string; accentHex?: string },
  ): void {
    if (patch.franchiseName !== undefined) {
      const nextName = this.normalizeFranchiseName(patch.franchiseName);
      const duplicate = room.franchises.some(
        (f) => f.id !== franchise.id && f.franchiseName.toLowerCase() === nextName.toLowerCase(),
      );
      if (duplicate) throw new Error('FRANCHISE_NAME_TAKEN');
      const idx = room.franchises.indexOf(franchise);
      franchise.franchiseName = nextName;
      franchise.franchiseCode = this.deriveFranchiseCode(nextName, idx >= 0 ? idx : 0);

      const aiProfile = room.aiProfilesByFranchise.get(franchise.id);
      if (aiProfile) {
        aiProfile.franchiseName = nextName;
      }

      // Keep active/past lot & bid references synchronized on rename
      for (const bid of room.bids) {
        if (bid.franchiseId === franchise.id) {
          bid.franchiseName = nextName;
        }
      }
      for (const lot of room.lots) {
        if (lot.highestFranchiseId === franchise.id) {
          lot.highestBidderName = nextName;
        }
      }
    }

    if (patch.city !== undefined) {
      franchise.city = this.normalizeFranchiseCity(patch.city, franchise.city);
    }

    if (patch.accentHex !== undefined) {
      franchise.accentHex = this.normalizeAccentHex(patch.accentHex, franchise.accentHex);
    }
  }

  private appendFranchiseToRoom(
    room: InternalAuctionRoom,
    input: {
      franchiseName: string;
      city?: string;
      accentHex?: string;
      startingPurse?: number;
    },
  ): AuctionFranchiseState {
    if (room.franchises.length >= 20) {
      throw new Error('MAX_FRANCHISES_REACHED');
    }
    const nextName = this.normalizeFranchiseName(input.franchiseName);
    const duplicate = room.franchises.some(
      (f) => f.franchiseName.toLowerCase() === nextName.toLowerCase(),
    );
    if (duplicate) throw new Error('FRANCHISE_NAME_TAKEN');

    const seatIndex = room.franchises.length;
    const tpl = NEUTRAL_FRANCHISE_POOL[seatIndex % NEUTRAL_FRANCHISE_POOL.length];
    const franchiseId = crypto.randomUUID();
    const profile = aiPersonalityService.createFranchiseProfile({
      franchiseId,
      franchiseName: nextName,
      seatIndex,
      difficulty: room.aiDifficulty,
    });
    room.aiProfilesByFranchise.set(franchiseId, profile);

    const purse =
      typeof input.startingPurse === 'number' && Number.isFinite(input.startingPurse)
        ? Math.max(500000, Math.min(50000000000, Math.round(input.startingPurse)))
        : room.rules.startingPurse;

    const newFranchise: AuctionFranchiseState = {
      id: franchiseId,
      franchiseCode: this.deriveFranchiseCode(nextName, seatIndex),
      franchiseName: nextName,
      city: this.normalizeFranchiseCity(input.city, tpl.city),
      accentHex: this.normalizeAccentHex(input.accentHex, tpl.accentHex),
      controllerType: 'ai',
      ownerUserId: null,
      ownerDisplayName: `AI · ${profile.personaName}`,
      aiPersonaId: profile.personaId,
      aiPersonaName: profile.personaName,
      aiArchetypeLabel: profile.archetype,
      initialPurse: purse,
      remainingPurse: purse,
      totalSpent: 0,
      squadCount: 0,
      overseasCount: 0,
      roleCounts: emptyRoleCounts(),
      acquiredPlayerIds: [],
      recentPurchases: [],
    };

    const prevCount = room.franchises.length;
    room.franchises.push(newFranchise);
    room.rules = { ...room.rules, franchiseCount: room.franchises.length };
    if (room.mode === 'multiplayer' && room.maxHumanPlayers === prevCount) {
      room.maxHumanPlayers = Math.min(20, room.franchises.length);
    }
    return newFranchise;
  }

  renameLobbyFranchise(
    roomId: string,
    userId: string,
    franchiseId: string,
    patch: { franchiseName?: string; city?: string; accentHex?: string },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw new Error('RULES_LOCKED_AFTER_START');

    const participant = room.participants.find((p) => p.userId === userId && p.state !== 'left');
    if (!participant) throw new Error('NOT_A_PARTICIPANT');

    const franchise = room.franchises.find((f) => f.id === franchiseId);
    if (!franchise) throw new Error('FRANCHISE_NOT_FOUND');

    const isHost = room.hostUserId === userId;
    const isSeatOwner = franchise.ownerUserId === userId;
    if (!isHost && !isSeatOwner) {
      throw new Error('FRANCHISE_RENAME_FORBIDDEN');
    }

    const prevName = franchise.franchiseName;
    this.applyFranchiseRename(room, franchise, patch);
    if (prevName !== franchise.franchiseName) {
      this.addEvent(
        room,
        'FRANCHISE_UPDATED',
        `${participant.displayName} renamed ${prevName} to ${franchise.franchiseName}.`,
      );
    }
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  addLobbyFranchise(
    roomId: string,
    userId: string,
    input: { franchiseName: string; city?: string; accentHex?: string },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw new Error('RULES_LOCKED_AFTER_START');

    const participant = room.participants.find((p) => p.userId === userId && p.state !== 'left');
    if (!participant) throw new Error('NOT_A_PARTICIPANT');

    const created = this.appendFranchiseToRoom(room, input);
    this.addEvent(
      room,
      'FRANCHISE_UPDATED',
      `${participant.displayName} added team ${created.franchiseName} (${created.city}).`,
    );
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  adminRenameFranchise(
    roomId: string,
    franchiseId: string,
    patch: { franchiseName?: string; city?: string; accentHex?: string },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status === 'completed' || room.status === 'cancelled') {
      throw new Error('ROOM_ALREADY_FINISHED');
    }

    const franchise = room.franchises.find((f) => f.id === franchiseId);
    if (!franchise) throw new Error('FRANCHISE_NOT_FOUND');

    const prevName = franchise.franchiseName;
    this.applyFranchiseRename(room, franchise, patch);
    this.addEvent(
      room,
      'FRANCHISE_UPDATED',
      prevName !== franchise.franchiseName
        ? `Administrator renamed ${prevName} to ${franchise.franchiseName}.`
        : `Administrator updated team details for ${franchise.franchiseName}.`,
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id)!;
  }

  adminAddFranchise(
    roomId: string,
    input: { franchiseName: string; city?: string; accentHex?: string; startingPurse?: number },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status === 'completed' || room.status === 'cancelled') {
      throw new Error('ROOM_ALREADY_FINISHED');
    }

    const created = this.appendFranchiseToRoom(room, input);
    this.addEvent(
      room,
      'FRANCHISE_UPDATED',
      `Administrator added team ${created.franchiseName} (${created.city}).`,
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id)!;
  }

  setParticipantReady(roomId: string, userId: string, ready: boolean): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'lobby') throw new Error('RULES_LOCKED_AFTER_START');

    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) throw new Error('NOT_A_PARTICIPANT');
    if (ready && !participant.franchiseId) {
      throw new Error('SELECT_FRANCHISE_FIRST');
    }

    participant.isReady = ready;
    participant.state = ready ? 'ready' : 'not_ready';
    participant.lastSeenAt = new Date().toISOString();

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  updateLobbySettings(
    roomId: string,
    userId: string,
    patch: {
      leagueCode?: string;
      auctionFormat?: AuctionFormat;
      speedPreset?: AuctionSpeed;
      pacingPreset?: AuctionPacingPreset;
      customPacing?: {
        targetLotSeconds?: number;
        bidResponseSeconds?: number;
        finalCallResponseSeconds?: number;
        antiSnipingSeconds?: number;
        allowEarlyConclusion?: boolean;
      };
      aiDifficulty?: AiDifficulty;
      allowAiBackfill?: boolean;
      maxHumanPlayers?: number;
      visibility?: RoomVisibility;
      currency?: string;
      customStartingPurse?: number;
      franchisePurseOverrides?: Record<string, number>;
    },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.hostUserId !== userId) throw new Error('HOST_ONLY');
    if (room.status !== 'lobby') throw new Error('RULES_LOCKED_AFTER_START');

    const prevCurrency = room.rules.currency;
    const nextLeague = patch.leagueCode ?? room.rules.leagueCode;
    const nextFormat = patch.auctionFormat ?? room.rules.auctionFormat;
    const nextPacing = patch.pacingPreset ?? (patch.speedPreset ? speedToPacingPreset(patch.speedPreset) : room.pacingPreset);
    const nextSpeed = patch.speedPreset ?? pacingPresetToLegacySpeed(nextPacing);
    const adminPacingCfg = pacingStore.getConfig(nextPacing);
    const leagueChanged = Boolean(patch.leagueCode && patch.leagueCode !== room.rules.leagueCode);
    const requestedCurrency =
      typeof patch.currency === 'string' && patch.currency.trim()
        ? patch.currency.trim().toUpperCase()
        : leagueChanged
          ? undefined
          : room.rules.currency;
    const requestedPurse =
      typeof patch.customStartingPurse === 'number' && Number.isFinite(patch.customStartingPurse)
        ? patch.customStartingPurse
        : leagueChanged || (requestedCurrency && requestedCurrency !== prevCurrency)
          ? undefined
          : room.rules.startingPurse;

    const nextRules = buildAuctionRules({
      id: room.rules.id,
      name: room.title,
      leagueCode: nextLeague,
      seasonLabel: room.rules.seasonLabel,
      auctionFormat: nextFormat,
      speedPreset: nextSpeed,
      pacingPreset: nextPacing,
      customCurrency: requestedCurrency,
      customPurse: requestedPurse,
      customMaxSquad: room.rules.maxSquadSize,
      customMaxOverseas: room.rules.maxOverseas,
      customPacing: {
        targetLotSeconds: patch.customPacing?.targetLotSeconds ?? adminPacingCfg.targetLotSeconds,
        bidResponseSeconds: patch.customPacing?.bidResponseSeconds ?? adminPacingCfg.bidResponseSeconds,
        finalCallResponseSeconds:
          patch.customPacing?.finalCallResponseSeconds ?? adminPacingCfg.finalCallResponseSeconds,
        antiSnipingSeconds: patch.customPacing?.antiSnipingSeconds ?? adminPacingCfg.antiSnipingSeconds,
        allowEarlyConclusion:
          patch.customPacing?.allowEarlyConclusion ?? adminPacingCfg.allowEarlyConclusion,
        stageDurations: adminPacingCfg.stageDurations,
      },
    });

    room.rules = { ...nextRules, franchiseCount: room.franchises.length };
    room.speedPreset = nextSpeed;
    room.pacingPreset = nextPacing;
    if (patch.aiDifficulty) {
      room.aiDifficulty = patch.aiDifficulty;
      for (const profile of room.aiProfilesByFranchise.values()) {
        profile.difficulty = patch.aiDifficulty;
      }
    }
    if (patch.allowAiBackfill !== undefined) room.allowAiBackfill = patch.allowAiBackfill;
    if (patch.visibility) room.visibility = patch.visibility;
    if (patch.maxHumanPlayers !== undefined) {
      room.maxHumanPlayers = Math.max(
        Math.max(2, room.participants.filter((p) => p.state !== 'left').length),
        Math.min(room.franchises.length, patch.maxHumanPlayers),
      );
    }

    // Re-scale queued lot base prices if currency changed before start
    if (room.rules.currency !== prevCurrency) {
      for (const lot of room.lots) {
        if (lot.status === 'queued' || lot.status === 'active') {
          lot.basePrice = scaleBasePriceForCurrency(
            lot.basePrice,
            prevCurrency,
            room.rules.currency,
          );
          lot.player = {
            ...lot.player,
            market: {
              ...lot.player.market,
              basePriceCurrency: room.rules.currency,
            },
          };
        }
      }
    }

    // Update franchise starting purses before auction locks (supports per-franchise overrides)
    const purseChanged =
      patch.customStartingPurse !== undefined ||
      leagueChanged ||
      room.rules.currency !== prevCurrency;
    if (purseChanged) {
      for (const f of room.franchises) {
        f.initialPurse = room.rules.startingPurse;
        f.remainingPurse = room.rules.startingPurse;
      }
    }
    if (patch.franchisePurseOverrides && typeof patch.franchisePurseOverrides === 'object') {
      for (const f of room.franchises) {
        const overrideVal = patch.franchisePurseOverrides[f.id];
        if (typeof overrideVal === 'number' && Number.isFinite(overrideVal)) {
          const clamped = Math.max(500000, Math.min(50000000000, Math.round(overrideVal)));
          f.initialPurse = clamped;
          f.remainingPurse = clamped;
        }
      }
    }

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  adminUpdateRoomEconomy(
    roomId: string,
    patch: {
      currency?: string;
      startingPurse?: number;
      franchisePurseOverrides?: Record<string, number>;
    },
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status === 'completed' || room.status === 'cancelled') {
      throw new Error('ROOM_ALREADY_FINISHED');
    }

    const prevCurrency = room.rules.currency;
    if (typeof patch.currency === 'string' && patch.currency.trim()) {
      if (room.status !== 'lobby') {
        throw new Error('CURRENCY_LOCKED_AFTER_START');
      }
      const nextCurrency = normalizeAuctionCurrency(patch.currency, normalizeAuctionCurrency(prevCurrency));
      if (nextCurrency !== prevCurrency) {
        room.rules = {
          ...room.rules,
          currency: nextCurrency,
          bidIncrementTiers: getDefaultBidIncrementTiers(nextCurrency),
          minReservePerEmptySlot:
            nextCurrency === 'INR' ? 3000000 : room.rules.minReservePerEmptySlot,
        };
        for (const lot of room.lots) {
          if (lot.status === 'queued' || lot.status === 'active') {
            lot.basePrice = scaleBasePriceForCurrency(lot.basePrice, prevCurrency, nextCurrency);
            lot.player = {
              ...lot.player,
              market: { ...lot.player.market, basePriceCurrency: nextCurrency },
            };
          }
        }
      }
    }

    if (typeof patch.startingPurse === 'number' && Number.isFinite(patch.startingPurse)) {
      const clamped = Math.max(500000, Math.min(50000000000, Math.round(patch.startingPurse)));
      room.rules = { ...room.rules, startingPurse: clamped };
      for (const f of room.franchises) {
        f.initialPurse = clamped;
        f.remainingPurse = Math.max(0, clamped - f.totalSpent);
      }
    }

    if (patch.franchisePurseOverrides && typeof patch.franchisePurseOverrides === 'object') {
      for (const f of room.franchises) {
        const overrideVal = patch.franchisePurseOverrides[f.id];
        if (typeof overrideVal === 'number' && Number.isFinite(overrideVal)) {
          const clamped = Math.max(0, Math.min(50000000000, Math.round(overrideVal)));
          f.remainingPurse = clamped;
          f.initialPurse = Math.max(clamped + f.totalSpent, f.totalSpent);
        }
      }
    }

    this.addEvent(
      room,
      'ADMIN_ECONOMY_UPDATED',
      `Administrator updated room economy (${room.rules.currency}).`,
    );
    this.notifyRoomUpdated(room.id);
    return this.getRoomStateForAdmin(room.id)!;
  }

  leaveMultiplayerRoom(roomId: string, userId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant) return;

    participant.state = 'left';
    participant.isReady = false;

    // Release seat to AI if in lobby or allow AI takeover if in progress
    for (const f of room.franchises) {
      if (f.ownerUserId === userId) {
        f.ownerUserId = null;
        f.controllerType = 'ai';
        f.ownerDisplayName = `AI · ${f.franchiseName}`;
      }
    }

    this.addEvent(room, 'PARTICIPANT_LEFT', `${participant.displayName} left the room.`);

    // Reassign host if host left
    if (room.hostUserId === userId) {
      const nextHost = room.participants.find((p) => p.state !== 'left' && p.userId !== userId);
      if (nextHost) {
        nextHost.isHost = true;
        room.hostUserId = nextHost.userId;
        room.hostDisplayName = nextHost.displayName;
      } else if (room.status === 'lobby') {
        room.status = 'cancelled';
      }
    }

    this.notifyRoomUpdated(room.id);
  }

  markParticipantPresence(roomId: string, userId: string, connected: boolean) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const participant = room.participants.find((p) => p.userId === userId);
    if (!participant || participant.state === 'left') return;
    participant.lastSeenAt = new Date().toISOString();
    if (!connected) {
      participant.state = 'disconnected';
    } else if (participant.state === 'disconnected') {
      participant.state = room.status === 'lobby' ? (participant.isReady ? 'ready' : 'not_ready') : 'reconnected';
      this.addEvent(room, 'PARTICIPANT_RECONNECTED', `${participant.displayName} connection restored.`);
    }
    this.notifyRoomUpdated(room.id);
  }

  // ---- Start, Pause, Resume, Save Auction ----
  startAuction(roomId: string, actorUserId: string, bypassHostCheck = false): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (!bypassHostCheck && room.hostUserId !== actorUserId) {
      throw new Error('HOST_ONLY');
    }
    if (room.status !== 'lobby') {
      throw new Error('ALREADY_STARTED');
    }

    if (room.mode === 'multiplayer') {
      const activeHumans = room.participants.filter((p) => p.state !== 'left');
      if (activeHumans.length === 0) throw new Error('NO_PARTICIPANTS');
      const unready = activeHumans.filter((p) => !p.isReady && !p.isHost);
      if (unready.length > 0) throw new Error('PARTICIPANTS_NOT_READY');
      if ((room.competitionMode === 'online_ranked' || !room.allowAiBackfill) && activeHumans.length < 2) {
        throw new Error('MIN_TWO_HUMANS_REQUIRED');
      }

      // Trim unclaimed AI franchises if ranked or backfill disabled
      if (room.competitionMode === 'online_ranked' || !room.allowAiBackfill) {
        room.franchises = room.franchises.filter((f) => f.ownerUserId !== null);
      }
    }

    room.status = 'in_progress';
    room.startedAt = new Date().toISOString();
    room.currentLotIndex = 0;
    room.currentRound = 1;
    this.activateCurrentLot(room);
    this.addEvent(room, 'AUCTION_STARTED', `Auction room ${room.roomCode} is now live.`);
    this.notifyRoomUpdated(room.id);

    return this.toRoomState(room, actorUserId);
  }

  private getEffectivePacing(room: InternalAuctionRoom) {
    const fallback = pacingStore.getConfig(room.pacingPreset);
    const cfg = room.rules.pacingConfig;
    return {
      targetLotSeconds: cfg?.targetLotSeconds ?? fallback.targetLotSeconds,
      stageDurations: cfg?.stageDurations ?? fallback.stageDurations,
      bidResponseSeconds: cfg?.bidResponseSeconds ?? fallback.bidResponseSeconds,
      finalCallResponseSeconds: cfg?.finalCallResponseSeconds ?? fallback.finalCallResponseSeconds,
      antiSnipingSeconds: cfg?.antiSnipingSeconds ?? fallback.antiSnipingSeconds,
      allowEarlyConclusion: cfg?.allowEarlyConclusion ?? fallback.allowEarlyConclusion,
      acceleratedFactor: cfg?.acceleratedFactor ?? fallback.acceleratedFactor,
      aiDelayScale: cfg?.aiDelayScale ?? fallback.aiDelayScale,
    };
  }

  private scheduleAiTimersForLot(room: InternalAuctionRoom, lot: AuctionLotState, baseTimeMs: number) {
    // Stagger AI deliberation independently per franchise so they never fire synchronously in a herd
    let offsetIdx = 0;
    for (const f of room.franchises) {
      if (f.controllerType !== 'ai') continue;
      if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) {
        room.aiNextThinkAtByFranchise.delete(f.id);
        continue;
      }
      const existing = room.aiNextThinkAtByFranchise.get(f.id);
      if (existing && existing.at > baseTimeMs) continue;

      const delayMs = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
      const staggerMs = offsetIdx * 900;
      room.aiNextThinkAtByFranchise.set(f.id, {
        at: baseTimeMs + delayMs + staggerMs,
        delayMs: delayMs + staggerMs,
      });
      offsetIdx += 1;
    }
  }

  private syncActiveDeadline(room: InternalAuctionRoom) {
    const candidates: number[] = [];
    if (room.lotTargetDeadlineAt !== null) candidates.push(room.lotTargetDeadlineAt);
    if (room.responseDeadlineAt !== null) candidates.push(room.responseDeadlineAt);
    room.lotDeadlineAt = candidates.length > 0 ? Math.min(...candidates) : null;
  }

  private activateCurrentLot(room: InternalAuctionRoom) {
    const lot = room.lots[room.currentLotIndex];
    if (!lot) {
      this.completeAuction(room);
      return;
    }

    const now = Date.now();
    const pacing = this.getEffectivePacing(room);
    const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;
    const targetLotMs = Math.max(25000, Math.round(pacing.targetLotSeconds * scale * 1000));
    const introMs = Math.max(2000, Math.round(pacing.stageDurations.introductionSeconds * scale * 1000));

    lot.status = 'active';
    room.phase = 'introducing';
    room.timelineStage = 'introduction';
    room.lotStartedAt = now;
    room.lotTargetDeadlineAt = now + targetLotMs;
    room.stageDeadlineAt = now + introMs;
    room.responseDeadlineAt = null;
    room.phaseIntroduceUntil = now + introMs;
    room.auctioneerCall = 'The player is now available for bidding.';
    room.finalCallStrike = 0;
    room.lotBidCount = 0;
    room.lotAiWithdrawals = 0;
    room.lastBidAtMs = null;
    room.pausedRemaining = null;
    room.aiNextThinkAtByFranchise.clear();
    room.lastAiActionAt = now;
    this.syncActiveDeadline(room);

    pacingStore.recordStageEvent({
      auctionId: room.id,
      lotId: lot.id,
      stage: 'introduction',
      auctioneerCall: room.auctioneerCall,
    });

    this.addEvent(
      room,
      'LOT_INTRODUCED',
      `Lot #${lot.lotOrder}: ${lot.player.fullName} (${lot.player.primaryRole} · OVR ${lot.player.ratings.overallRating}) — ${room.auctioneerCall} Base ${formatAuctionMoney(lot.basePrice, room.rules.currency)}.`,
    );
  }

  pauseAuction(roomId: string, actorUserId?: string, isAdmin = false): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (!isAdmin && room.hostUserId !== actorUserId && room.mode === 'multiplayer') {
      throw new Error('HOST_ONLY');
    }
    if (room.status !== 'in_progress') throw new Error('NOT_ACTIVE');

    const now = Date.now();
    room.pausedRemaining = {
      lotTargetMs: room.lotTargetDeadlineAt !== null ? Math.max(1000, room.lotTargetDeadlineAt - now) : null,
      stageMs: room.stageDeadlineAt !== null ? Math.max(500, room.stageDeadlineAt - now) : null,
      responseMs: room.responseDeadlineAt !== null ? Math.max(1000, room.responseDeadlineAt - now) : null,
    };
    room.status = 'paused';
    room.savedAt = new Date().toISOString();
    this.addEvent(room, 'AUCTION_PAUSED', 'Auction paused and state saved.');
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, actorUserId ?? null);
  }

  resumeAuction(roomId: string, actorUserId?: string, isAdmin = false): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (!isAdmin && room.hostUserId !== actorUserId && room.mode === 'multiplayer') {
      throw new Error('HOST_ONLY');
    }
    if (room.status !== 'paused') throw new Error('NOT_PAUSED');

    room.status = 'in_progress';
    const now = Date.now();
    if (room.pausedRemaining) {
      room.lotTargetDeadlineAt =
        room.pausedRemaining.lotTargetMs !== null ? now + room.pausedRemaining.lotTargetMs : room.lotTargetDeadlineAt;
      room.stageDeadlineAt =
        room.pausedRemaining.stageMs !== null ? now + room.pausedRemaining.stageMs : room.stageDeadlineAt;
      room.responseDeadlineAt =
        room.pausedRemaining.responseMs !== null ? now + room.pausedRemaining.responseMs : null;
      room.pausedRemaining = null;
    } else {
      const pacing = this.getEffectivePacing(room);
      room.responseDeadlineAt = now + pacing.bidResponseSeconds * 1000;
    }
    this.syncActiveDeadline(room);

    const lot = room.lots[room.currentLotIndex];
    if (lot && (room.timelineStage === 'opening_bidding' || room.timelineStage === 'competitive_bidding' || room.timelineStage === 'final_call')) {
      this.scheduleAiTimersForLot(room, lot, now);
    }

    this.addEvent(room, 'AUCTION_RESUMED', 'Auction resumed.');
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, actorUserId ?? null);
  }

  forceCompleteAuctionByAdmin(roomId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    this.completeAuction(room);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, null);
  }

  saveSoloState(roomId: string, userId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    room.savedAt = new Date().toISOString();
    return this.toRoomState(room, userId);
  }

  // ---- Core Reusable Bid / Pass / Auto-Bid / Shortlist Actions ----
  placeHumanBid(roomId: string, userId: string, requestedAmount?: number): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'in_progress') throw new Error('AUCTION_NOT_ACTIVE');

    // Rate limiting per user (250ms minimum gap)
    const now = Date.now();
    const lastBidAt = this.userBidRateLimit.get(userId) ?? 0;
    if (now - lastBidAt < 250) {
      throw new Error('BID_RATE_LIMITED');
    }
    this.userBidRateLimit.set(userId, now);

    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error('UNAUTHORIZED_BIDDER');

    const lot = room.lots[room.currentLotIndex];
    if (!lot) throw new Error('NO_ACTIVE_LOT');

    const nextMin = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
    const amount = requestedAmount !== undefined ? Math.round(requestedAmount) : nextMin;

    const result = this.executeValidatedBid(
      room,
      franchise,
      lot,
      amount,
      franchise.controllerType,
      userId,
      false,
    );
    if (!result.ok) {
      throw new Error(result.reason);
    }

    this.processAutoBidsAfterBid(room, lot);
    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  private checkEarlyConclusion(room: InternalAuctionRoom, lot: AuctionLotState): boolean {
    const pacing = this.getEffectivePacing(room);
    if (!pacing.allowEarlyConclusion) return false;

    const nextBid = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
    const anyOtherEligibleBidder = room.franchises.some((f) => {
      if (f.id === lot.highestFranchiseId) return false;
      if (lot.passedFranchiseIds.includes(f.id)) return false;
      const elig = computeMaxAllowedBid(f, lot.player, room.rules);
      return !elig.blockedReason && elig.maxBid >= nextBid;
    });

    if (!anyOtherEligibleBidder) {
      this.settleCurrentLot(room);
      return true;
    }
    return false;
  }

  passCurrentLot(roomId: string, userId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    if (room.status !== 'in_progress') throw new Error('AUCTION_NOT_ACTIVE');

    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error('UNAUTHORIZED_BIDDER');
    const lot = room.lots[room.currentLotIndex];
    if (!lot) throw new Error('NO_ACTIVE_LOT');

    if (lot.highestFranchiseId === franchise.id) {
      throw new Error('CANNOT_PASS_WHILE_HIGHEST');
    }
    if (!lot.passedFranchiseIds.includes(franchise.id)) {
      lot.passedFranchiseIds.push(franchise.id);
    }

    // Cancel any active auto-bid for this lot
    room.autoBidsByFranchise.delete(`${lot.id}:${franchise.id}`);

    // If all remaining eligible franchises have passed/withdrawn, conclude immediately without stalling
    this.checkEarlyConclusion(room, lot);

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  configureAutoBid(
    roomId: string,
    userId: string,
    lotId: string,
    maxAmount: number | null,
  ): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    const franchise = room.franchises.find((f) => f.ownerUserId === userId);
    if (!franchise) throw new Error('UNAUTHORIZED_BIDDER');

    const key = `${lotId}:${franchise.id}`;
    if (maxAmount === null || maxAmount <= 0) {
      room.autoBidsByFranchise.delete(key);
    } else {
      room.autoBidsByFranchise.set(key, {
        lotId,
        franchiseId: franchise.id,
        userId,
        maxAmount: Math.round(maxAmount),
        isActive: true,
      });

      const lot = room.lots[room.currentLotIndex];
      if (room.status === 'in_progress' && lot && lot.id === lotId) {
        this.processAutoBidsAfterBid(room, lot);
      }
    }

    this.notifyRoomUpdated(room.id);
    return this.toRoomState(room, userId);
  }

  toggleShortlist(roomId: string, userId: string, playerId: string): AuctionRoomState {
    const room = this.rooms.get(roomId);
    if (!room) throw new Error('ROOM_NOT_FOUND');
    let set = room.shortlistsByUser.get(userId);
    if (!set) {
      set = new Set();
      room.shortlistsByUser.set(userId, set);
    }
    if (set.has(playerId)) set.delete(playerId);
    else set.add(playerId);

    return this.toRoomState(room, userId);
  }

  private executeValidatedBid(
    room: InternalAuctionRoom,
    franchise: AuctionFranchiseState,
    lot: AuctionLotState,
    amount: number,
    controllerType: ParticipantControllerType,
    userId: string | null,
    isAutoBid: boolean,
  ): { ok: true } | { ok: false; reason: string } {
    const now = Date.now();
    const check = evaluateBidValidation({
      franchise,
      lot,
      bidAmount: amount,
      rules: room.rules,
      nowMs: now,
      deadlineMs: room.lotDeadlineAt,
    });
    if (!check.ok) return check;

    const pacing = this.getEffectivePacing(room);
    const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;

    lot.currentBid = amount;
    lot.highestFranchiseId = franchise.id;
    lot.highestBidderName = franchise.franchiseName;
    lot.status = 'active';
    room.phase = 'bidding';
    room.phaseIntroduceUntil = null;
    room.finalCallStrike = 0;
    room.lotBidCount += 1;
    room.lastBidAtMs = now;

    if (room.lotBidCount === 1) {
      room.timelineStage = 'opening_bidding';
      room.auctioneerCall = 'Opening bid received.';
      const openingMs = Math.max(4000, Math.round(pacing.stageDurations.openingBiddingSeconds * scale * 1000));
      room.stageDeadlineAt = now + openingMs;
    } else {
      room.timelineStage = 'competitive_bidding';
      room.auctioneerCall = 'We have a new highest bidder.';
      const compMs = Math.max(8000, Math.round(pacing.stageDurations.competitiveBiddingSeconds * scale * 1000));
      if (!room.stageDeadlineAt || room.stageDeadlineAt - now < 15000) {
        room.stageDeadlineAt = now + compMs;
      }
    }

    // Reset independent Bid Response Countdown and enforce anti-sniping floor on lotTargetDeadlineAt
    const responseMs = Math.max(
      6000,
      Math.round(pacing.bidResponseSeconds * (lot.isAccelerated ? Math.max(0.65, scale) : 1) * 1000),
    );
    room.responseDeadlineAt = now + responseMs;

    const antiSnipeMs = Math.max(3000, pacing.antiSnipingSeconds * 1000);
    if (room.lotTargetDeadlineAt !== null && room.lotTargetDeadlineAt - now < antiSnipeMs) {
      room.lotTargetDeadlineAt = now + antiSnipeMs;
    }
    this.syncActiveDeadline(room);

    // Clear bidder's schedule and re-schedule other eligible AI clubs with realistic thinking delays
    room.aiNextThinkAtByFranchise.delete(franchise.id);
    for (const f of room.franchises) {
      if (f.controllerType === 'ai' && f.id !== franchise.id && !lot.passedFranchiseIds.includes(f.id)) {
        const delayMs = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
        room.aiNextThinkAtByFranchise.set(f.id, { at: now + delayMs, delayMs });
      }
    }

    room.bids.unshift({
      id: crypto.randomUUID(),
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      franchiseId: franchise.id,
      franchiseName: franchise.franchiseName,
      controllerType,
      amount,
      isAutoBid,
      createdAt: new Date(now).toISOString(),
    });
    if (room.bids.length > 200) room.bids.length = 200;

    this.addEvent(
      room,
      'BID_PLACED',
      `${franchise.franchiseName} bid ${formatAuctionMoney(amount, room.rules.currency)} for ${lot.player.displayName}${isAutoBid ? ' (Auto-Bid)' : ''}.`,
    );

    return { ok: true };
  }

  private processAutoBidsAfterBid(room: InternalAuctionRoom, lot: AuctionLotState) {
    // Guard bounded iterations to prevent infinite loop
    for (let step = 0; step < 12; step++) {
      let placed = false;
      for (const cfg of room.autoBidsByFranchise.values()) {
        if (!cfg.isActive || cfg.lotId !== lot.id) continue;
        if (lot.highestFranchiseId === cfg.franchiseId) continue;
        const franchise = room.franchises.find((f) => f.id === cfg.franchiseId);
        if (!franchise) continue;

        const nextBid = getNextValidBidAmount(lot, room.rules.bidIncrementTiers);
        if (nextBid > cfg.maxAmount) {
          cfg.isActive = false;
          continue;
        }
        const res = this.executeValidatedBid(
          room,
          franchise,
          lot,
          nextBid,
          franchise.controllerType,
          cfg.userId,
          true,
        );
        if (res.ok) {
          placed = true;
          break;
        } else {
          cfg.isActive = false;
        }
      }
      if (!placed) break;
    }
  }

  // ---- Authoritative Server Tick Loop & Realistic 5-Stage Pacing + AI Timing ----
  private tickActiveRooms() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      if (room.status !== 'in_progress') continue;
      const lot = room.lots[room.currentLotIndex];
      if (!lot) {
        this.completeAuction(room);
        this.notifyRoomUpdated(room.id);
        continue;
      }

      let changed = false;
      const pacing = this.getEffectivePacing(room);
      const scale = lot.isAccelerated ? pacing.acceleratedFactor : 1;

      // 1. Advance 5-Stage Lot Timeline transitions cleanly
      if (room.stageDeadlineAt && now >= room.stageDeadlineAt) {
        if (room.timelineStage === 'introduction') {
          room.timelineStage = 'owner_evaluation';
          room.phase = 'bidding';
          room.phaseIntroduceUntil = null;
          const evalMs = Math.max(3000, Math.round(pacing.stageDurations.ownerEvaluationSeconds * scale * 1000));
          room.stageDeadlineAt = now + evalMs;
          room.auctioneerCall = 'Owners are evaluating player value and squad balance.';
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: 'owner_evaluation',
            auctioneerCall: room.auctioneerCall,
          });
          changed = true;
        } else if (room.timelineStage === 'owner_evaluation') {
          room.timelineStage = 'opening_bidding';
          const openMs = Math.max(4000, Math.round(pacing.stageDurations.openingBiddingSeconds * scale * 1000));
          const respMs = Math.max(6000, Math.round(pacing.bidResponseSeconds * (lot.isAccelerated ? Math.max(0.65, scale) : 1) * 1000));
          room.stageDeadlineAt = now + openMs;
          if (!room.responseDeadlineAt) {
            room.responseDeadlineAt = now + respMs;
          }
          room.auctioneerCall = 'Opening bidding is open. Any opening offers?';
          this.scheduleAiTimersForLot(room, lot, now);
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: 'opening_bidding',
            auctioneerCall: room.auctioneerCall,
          });
          changed = true;
        } else if (room.timelineStage === 'opening_bidding') {
          room.timelineStage = 'competitive_bidding';
          const compMs = Math.max(8000, Math.round(pacing.stageDurations.competitiveBiddingSeconds * scale * 1000));
          room.stageDeadlineAt = now + compMs;
          room.auctioneerCall = lot.highestBidderName
            ? 'Any further offers?'
            : 'Opening valuation open — any franchise ready to start the bidding?';
          this.scheduleAiTimersForLot(room, lot, now);
          pacingStore.recordStageEvent({
            auctionId: room.id,
            lotId: lot.id,
            stage: 'competitive_bidding',
            auctioneerCall: room.auctioneerCall,
          });
          changed = true;
        } else if (room.timelineStage === 'competitive_bidding') {
          const finalStageMs = Math.max(4000, Math.round(pacing.finalCallResponseSeconds * 1000));
          if (!room.responseDeadlineAt || room.responseDeadlineAt - now > finalStageMs) {
            room.responseDeadlineAt = now + finalStageMs;
          }
        }
      }

      this.syncActiveDeadline(room);

      // 2. Check Bid Response / Lot Deadline expiration & Final Call progression
      if (room.lotDeadlineAt !== null) {
        const remainingMs = room.lotDeadlineAt - now;
        const finalCallWindowMs = Math.max(3000, Math.round(pacing.finalCallResponseSeconds * (lot.isAccelerated ? 0.75 : 1) * 1000));

        if (remainingMs <= 0) {
          this.settleCurrentLot(room);
          this.notifyRoomUpdated(room.id);
          continue;
        }

        if (remainingMs <= finalCallWindowMs) {
          if (lot.status !== 'final_call') {
            lot.status = 'final_call';
            room.phase = 'final_call';
            room.timelineStage = 'final_call';
            room.finalCallStrike = 1;
            room.auctioneerCall = 'Going once.';
            this.addEvent(
              room,
              'FINAL_CALL',
              lot.highestBidderName
                ? `Going once: ${lot.player.displayName} at ${formatAuctionMoney(lot.currentBid, room.rules.currency)} (${lot.highestBidderName}).`
                : `Going once: ${lot.player.displayName} — awaiting opening offer.`,
            );
            pacingStore.recordStageEvent({
              auctionId: room.id,
              lotId: lot.id,
              stage: 'final_call',
              auctioneerCall: room.auctioneerCall,
            });
            changed = true;
          } else if (room.finalCallStrike === 1 && remainingMs <= finalCallWindowMs * 0.66) {
            room.finalCallStrike = 2;
            room.auctioneerCall = 'Going twice.';
            this.addEvent(
              room,
              'FINAL_CALL',
              lot.highestBidderName
                ? `Going twice: ${lot.player.displayName} to ${lot.highestBidderName}.`
                : `Going twice: ${lot.player.displayName}.`,
            );
            changed = true;
          } else if (room.finalCallStrike === 2 && remainingMs <= finalCallWindowMs * 0.3) {
            room.finalCallStrike = 3;
            room.auctioneerCall = 'Final call.';
            this.addEvent(
              room,
              'FINAL_CALL',
              lot.highestBidderName
                ? `Final call for ${lot.player.displayName} at ${formatAuctionMoney(lot.currentBid, room.rules.currency)}.`
                : `Final call for ${lot.player.displayName} — last chance to open bidding.`,
            );
            changed = true;
          }
        }
      }

      // 3. Staggered AI Deliberation (only when due in opening/competitive/final_call stages)
      if (
        room.timelineStage === 'opening_bidding' ||
        room.timelineStage === 'competitive_bidding' ||
        room.timelineStage === 'final_call'
      ) {
        if (this.runAiTurnForLot(room, lot, now)) {
          this.processAutoBidsAfterBid(room, lot);
          this.checkEarlyConclusion(room, lot);
          changed = true;
        }
      }

      if (changed) {
        this.notifyRoomUpdated(room.id);
      }
    }
  }

  private getOrCreateAiProfile(
    room: InternalAuctionRoom,
    franchise: AuctionFranchiseState,
    seatIndex: number,
  ): AiFranchiseProfile {
    let profile = room.aiProfilesByFranchise.get(franchise.id);
    if (!profile) {
      profile = aiPersonalityService.createFranchiseProfile({
        franchiseId: franchise.id,
        franchiseName: franchise.franchiseName,
        seatIndex,
        difficulty: room.aiDifficulty,
        explicitPersonaId: franchise.aiPersonaId ?? undefined,
      });
      room.aiProfilesByFranchise.set(franchise.id, profile);
      franchise.aiPersonaId = profile.personaId;
      franchise.aiPersonaName = profile.personaName;
      franchise.aiArchetypeLabel = profile.archetype;
    }
    return profile;
  }

  private runAiTurnForLot(room: InternalAuctionRoom, lot: AuctionLotState, now = Date.now()): boolean {
    if (lot.status === 'sold' || lot.status === 'unsold') return false;
    const remainingMs = room.lotDeadlineAt !== null ? room.lotDeadlineAt - now : null;
    const observeWaitChance = pacingStore.getObserveWaitChance(room.pacingPreset, room.aiDifficulty);

    // Ensure every active eligible AI has a scheduled decision timestamp
    this.scheduleAiTimersForLot(room, lot, now);

    const dueBidders: Array<{
      franchise: AuctionFranchiseState;
      profile: AiFranchiseProfile;
      decision: ReturnType<typeof aiBiddingDecisionService.evaluateLotForFranchise>;
      delayMs: number;
    }> = [];

    let changedByWithdraw = false;

    for (let idx = 0; idx < room.franchises.length; idx++) {
      const f = room.franchises[idx];
      if (f.controllerType !== 'ai') continue;
      if (lot.highestFranchiseId === f.id || lot.passedFranchiseIds.includes(f.id)) {
        room.aiNextThinkAtByFranchise.delete(f.id);
        continue;
      }

      const scheduled = room.aiNextThinkAtByFranchise.get(f.id);
      if (!scheduled || now < scheduled.at) {
        continue; // Still deliberating! Do NOT jump the gun
      }

      const waitKey = `${lot.id}:${f.id}`;
      const hasWaitedOnce = room.aiWaitedLots.has(waitKey);
      const profile = this.getOrCreateAiProfile(room, f, idx);
      const decision = aiBiddingDecisionService.evaluateLotForFranchise({
        franchise: f,
        profile,
        lot,
        lots: room.lots,
        currentLotIndex: room.currentLotIndex,
        currentRound: room.currentRound,
        rules: room.rules,
        allFranchises: room.franchises,
        remainingMs,
        timelineStage: room.timelineStage,
        observeWaitChance,
        hasWaitedOnce,
      });

      const responseElapsedMs = room.lastBidAtMs ? now - room.lastBidAtMs : null;
      pacingStore.recordDecisionTiming({
        auctionId: room.id,
        lotId: lot.id,
        franchiseId: f.id,
        difficulty: profile.difficulty,
        pacingPreset: room.pacingPreset,
        timelineStage: room.timelineStage ?? 'competitive_bidding',
        decisionAction: decision.action,
        thinkingDelayMs: scheduled.delayMs,
        responseElapsedMs,
      });

      if (decision.action === 'WAIT') {
        room.aiWaitedLots.add(waitKey);
        const nextDelay = pacingStore.sampleAiThinkingDelayMs(room.pacingPreset, room.aiDifficulty);
        room.aiNextThinkAtByFranchise.set(f.id, { at: now + nextDelay, delayMs: nextDelay });
        continue;
      }

      if (decision.shouldBid && decision.bidAmount !== null) {
        dueBidders.push({ franchise: f, profile, decision, delayMs: scheduled.delayMs });
      } else {
        // PASS or WITHDRAW
        room.aiNextThinkAtByFranchise.delete(f.id);
        if (!lot.passedFranchiseIds.includes(f.id)) {
          lot.passedFranchiseIds.push(f.id);
        }
        if (decision.action === 'WITHDRAW') {
          room.lotAiWithdrawals += 1;
          const withdrawKey = `${lot.id}:${f.id}`;
          if (!room.emittedAiWithdrawLots.has(withdrawKey)) {
            room.emittedAiWithdrawLots.add(withdrawKey);
            if (decision.publicExplanation) {
              this.addEvent(room, 'BID_PLACED', decision.publicExplanation);
            }
            aiPerformanceService.recordDecision({
              auctionId: room.id,
              roomCode: room.roomCode,
              lotId: lot.id,
              playerId: lot.playerId,
              playerName: lot.player.displayName,
              playerRole: lot.player.primaryRole,
              franchiseId: f.id,
              franchiseName: f.franchiseName,
              personaId: profile.personaId,
              personaName: profile.personaName,
              difficulty: profile.difficulty,
              auctionPhase: decision.auctionPhase,
              action: decision.action,
              bidAmount: null,
              estimatedValuation: decision.valuation.finalMaxValuation,
              maxAllowedBid: decision.valuation.maxAllowedBid,
              needScore: decision.squadAnalysis.roleNeedScore,
              reasonCode: decision.reasonCode,
              explanation: decision.adminExplanation,
            });
            changedByWithdraw = true;
          }
        }
      }
    }

    if (dueBidders.length === 0) {
      if (changedByWithdraw) {
        this.checkEarlyConclusion(room, lot);
      }
      return changedByWithdraw;
    }

    // Pick ONE due bidder with highest urgency + valuation so bids unfold realistically one at a time
    dueBidders.sort((a, b) => {
      const scoreA = a.decision.urgencyScore * 100000 + a.decision.valuation.finalMaxValuation;
      const scoreB = b.decision.urgencyScore * 100000 + b.decision.valuation.finalMaxValuation;
      return scoreB - scoreA;
    });

    const chosen = dueBidders[0];
    const bidAmount = chosen.decision.bidAmount!;
    const firstTimePursuing = !chosen.profile.pursuedPlayerIds.includes(lot.playerId);

    const res = this.executeValidatedBid(
      room,
      chosen.franchise,
      lot,
      bidAmount,
      'ai',
      null,
      false,
    );

    if (!res.ok) return changedByWithdraw;

    if (firstTimePursuing) {
      chosen.profile.pursuedPlayerIds.push(lot.playerId);
      if (chosen.decision.publicExplanation) {
        this.addEvent(room, 'LOT_INTRODUCED', chosen.decision.publicExplanation);
      }
    }
    chosen.profile.bidsPlacedCount += 1;

    aiPerformanceService.recordDecision({
      auctionId: room.id,
      roomCode: room.roomCode,
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      playerRole: lot.player.primaryRole,
      franchiseId: chosen.franchise.id,
      franchiseName: chosen.franchise.franchiseName,
      personaId: chosen.profile.personaId,
      personaName: chosen.profile.personaName,
      difficulty: chosen.profile.difficulty,
      auctionPhase: chosen.decision.auctionPhase,
      action: chosen.decision.action,
      bidAmount,
      estimatedValuation: chosen.decision.valuation.finalMaxValuation,
      maxAllowedBid: chosen.decision.valuation.maxAllowedBid,
      needScore: chosen.decision.squadAnalysis.roleNeedScore,
      reasonCode: chosen.decision.reasonCode,
      explanation: chosen.decision.adminExplanation,
    });

    return true;
  }

  private settleCurrentLot(room: InternalAuctionRoom) {
    const lot = room.lots[room.currentLotIndex];
    if (!lot) return;

    if (lot.highestFranchiseId && lot.currentBid > 0) {
      const winner = room.franchises.find((f) => f.id === lot.highestFranchiseId);
      if (winner) {
        // Atomic server-side deduction & assignment
        if (winner.remainingPurse < lot.currentBid || winner.acquiredPlayerIds.includes(lot.playerId)) {
          lot.status = 'unsold';
          room.auctioneerCall = 'The player remains unsold.';
        } else {
          winner.remainingPurse -= lot.currentBid;
          winner.totalSpent += lot.currentBid;
          winner.squadCount += 1;
          if (lot.player.market.overseasClassification === 'Overseas') {
            winner.overseasCount += 1;
          }
          winner.roleCounts[lot.player.primaryRole] =
            (winner.roleCounts[lot.player.primaryRole] ?? 0) + 1;
          winner.acquiredPlayerIds.push(lot.playerId);
          winner.recentPurchases.unshift({
            playerId: lot.playerId,
            playerName: lot.player.displayName,
            role: lot.player.primaryRole,
            price: lot.currentBid,
          });

          lot.status = 'sold';
          lot.soldPrice = lot.currentBid;
          lot.soldToFranchiseId = winner.id;
          room.auctioneerCall = 'SOLD!';
          this.addEvent(
            room,
            'PLAYER_SOLD',
            `SOLD! ${lot.player.fullName} joins ${winner.franchiseName} for ${formatAuctionMoney(lot.currentBid, room.rules.currency)}.`,
          );

          // Update AI pursuit memory
          for (const profile of room.aiProfilesByFranchise.values()) {
            if (profile.franchiseId === winner.id) {
              profile.lotsWonCount += 1;
            } else if (profile.pursuedPlayerIds.includes(lot.playerId)) {
              profile.failedPursuitCount += 1;
              if (!profile.outbidPlayerIds.includes(lot.playerId)) {
                profile.outbidPlayerIds.push(lot.playerId);
              }
            }
          }
        }
      }
    } else {
      lot.status = 'unsold';
      room.auctioneerCall = 'The player remains unsold.';
      this.addEvent(room, 'PLAYER_UNSOLD', `UNSOLD: The player remains unsold (${lot.player.fullName}).`);
    }

    // Record lot pacing telemetry for Admin Auction Pacing Analytics
    const pacing = this.getEffectivePacing(room);
    pacingStore.recordLotTiming({
      auctionId: room.id,
      roomCode: room.roomCode,
      lotId: lot.id,
      playerId: lot.playerId,
      playerName: lot.player.displayName,
      pacingPreset: room.pacingPreset,
      targetLotSeconds: pacing.targetLotSeconds,
      actualDurationMs: room.lotStartedAt ? Math.max(500, Date.now() - room.lotStartedAt) : 1000,
      bidCount: room.lotBidCount,
      aiWithdrawalsCount: room.lotAiWithdrawals,
      outcome: lot.status === 'sold' ? 'sold' : 'unsold',
      basePrice: lot.basePrice,
      finalPrice: lot.soldPrice ?? 0,
    });

    // Clear auto-bids for settled lot
    for (const key of Array.from(room.autoBidsByFranchise.keys())) {
      if (key.startsWith(`${lot.id}:`)) {
        room.autoBidsByFranchise.delete(key);
      }
    }

    // Advance to next queued lot or check unsold re-entry accelerated round
    const nextIdx = room.currentLotIndex + 1;
    if (nextIdx < room.lots.length) {
      room.currentLotIndex = nextIdx;
      this.activateCurrentLot(room);
      return;
    }

    if (room.rules.allowUnsoldReentry && room.currentRound === 1) {
      const unsoldLots = room.lots.filter((l) => l.status === 'unsold');
      const someoneNeedsPlayers = room.franchises.some((f) => f.squadCount < room.rules.maxSquadSize);
      if (unsoldLots.length > 0 && someoneNeedsPlayers) {
        room.currentRound = 2;
        this.addEvent(
          room,
          'ACCELERATED_ROUND',
          `Accelerated Round begins for ${unsoldLots.length} unsold player(s).`,
        );
        const startOfAccel = room.lots.length;
        for (const u of unsoldLots) {
          room.lots.push({
            id: crypto.randomUUID(),
            playerId: u.playerId,
            lotOrder: room.lots.length + 1,
            roundNumber: 2,
            isAccelerated: true,
            basePrice: Math.max(100000, Math.round(u.basePrice * 0.8)),
            currentBid: 0,
            highestFranchiseId: null,
            highestBidderName: null,
            status: 'queued',
            soldPrice: null,
            soldToFranchiseId: null,
            passedFranchiseIds: [],
            player: u.player,
          });
        }
        room.currentLotIndex = startOfAccel;
        this.activateCurrentLot(room);
        return;
      }
    }

    this.completeAuction(room);
  }

  private completeAuction(room: InternalAuctionRoom) {
    room.status = 'completed';
    room.phase = 'completed';
    room.lotDeadlineAt = null;
    room.lotTargetDeadlineAt = null;
    room.stageDeadlineAt = null;
    room.responseDeadlineAt = null;
    room.timelineStage = null;
    room.auctioneerCall = 'Auction concluded.';
    room.phaseIntroduceUntil = null;
    room.completedAt = new Date().toISOString();
    this.addEvent(room, 'AUCTION_COMPLETED', `Auction ${room.roomCode} concluded.`);

    if (room.startedAt) {
      const dur = Math.max(1000, Date.now() - new Date(room.startedAt).getTime());
      pacingStore.recordCompletedAuctionDuration(room.id, dur);
    }

    // Record AI performance telemetry
    aiPerformanceService.recordCompletedAuction({
      auctionId: room.id,
      roomCode: room.roomCode,
      franchises: room.franchises,
      profilesByFranchise: room.aiProfilesByFranchise,
      rules: room.rules,
    });

    // If this is a Challenge auction, evaluate objectives strictly server-side
    if (room.challengeId && room.challengeAttemptId) {
      this.evaluateChallengeAttempt(room);
    }

    // Ranked Multiplayer Competitive ELO update (strictly blocked for solo/AI/casual rooms)
    if (room.mode === 'multiplayer' && room.competitionMode === 'online_ranked') {
      const humanFranchises = room.franchises.filter(
        (f) => f.controllerType === 'human_multiplayer' && Boolean(f.ownerUserId),
      );
      if (humanFranchises.length >= 2) {
        const sorted = [...humanFranchises].sort(
          (a, b) => b.squadCount - a.squadCount || b.remainingPurse - a.remainingPurse,
        );
        competitiveRankStore.recordCompetitiveAuctionResult({
          outcomeId: room.id,
          competitionMode: room.competitionMode,
          placements: sorted.map((f, idx) => ({
            userId: f.ownerUserId!,
            rankPosition: idx + 1,
            totalHumans: sorted.length,
          })),
        });
      }
    }

    const finalState = this.toRoomState(room, null);
    for (const listener of this.completionListeners) {
      try {
        listener(finalState);
      } catch {
        // ignore listener error
      }
    }
  }

  // ---- Challenges ----
  private seedInitialChallenges() {
    const presets: ChallengeDefinition[] = [
      {
        id: 'chal-01',
        code: 'CHAL-01',
        name: 'Challenge 01 — Classic Auction',
        description: 'A standard franchise auction with balanced purse rules and all-round squad building.',
        coverTheme: 'navy-gold',
        difficulty: 'Normal',
        auctionFormat: 'custom',
        leagueCode: 'AUS',
        leagueName: 'Southern Bash Championship',
        startingPurse: 4500000,
        currency: 'AUD',
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: 'Normal',
        playerPoolRule: 'all',
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c1-1', label: 'Sign at least 2 players to complete your core roster', type: 'min_squad_size', targetValue: 2 },
          { id: 'obj-c1-2', label: 'Achieve an average squad OVR of 78 or higher', type: 'min_avg_ovr', targetValue: 78 },
        ],
        rewardXp: 300,
        rewardReputation: 120,
        rewardTitle: 'Classic Tactician',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-02',
        code: 'CHAL-02',
        name: 'Challenge 02 — Quick Auction',
        description: 'Rapid-fire 8-second bidding rounds with a streamlined star-heavy pool.',
        coverTheme: 'royal-blue',
        difficulty: 'Normal',
        auctionFormat: 'mini',
        leagueCode: 'ENG',
        leagueName: 'Albion 100-Ball Series',
        startingPurse: 3600000,
        currency: 'GBP',
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 8,
        aiDifficulty: 'Normal',
        playerPoolRule: 'marquee_only',
        tierRestrictions: ['Elite', 'Rare', 'Uncommon'],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c2-1', label: 'Sign at least 2 players under rapid timer pressure', type: 'min_squad_size', targetValue: 2 },
          { id: 'obj-c2-2', label: 'Retain at least 400K remaining purse', type: 'min_remaining_purse', targetValue: 400000 },
        ],
        rewardXp: 350,
        rewardReputation: 140,
        rewardTitle: 'Rapid Hammer Winner',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-03',
        code: 'CHAL-03',
        name: 'Challenge 03 — Mega Auction',
        description: 'Full-scale squad reconstruction across 6 rival franchises with deep strategic budgets.',
        coverTheme: 'navy-gold',
        difficulty: 'Hard',
        auctionFormat: 'mega',
        leagueCode: 'IND',
        leagueName: 'Premier Heritage League',
        startingPurse: 6500000,
        currency: 'USD',
        minSquadSize: 3,
        maxSquadSize: 6,
        maxOverseas: 4,
        franchiseCount: 6,
        bidTimerSeconds: 14,
        aiDifficulty: 'Hard',
        playerPoolRule: 'all',
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c3-1', label: 'Build a squad of at least 3 signed players', type: 'min_squad_size', targetValue: 3 },
          { id: 'obj-c3-2', label: 'Include at least 1 Domestic player in your signings', type: 'min_domestic_players', targetValue: 1 },
        ],
        rewardXp: 500,
        rewardReputation: 200,
        rewardTitle: 'Mega Architect',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-04',
        code: 'CHAL-04',
        name: 'Challenge 04 — Budget Master',
        description: 'Assemble a competitive unit on a tight purse while finishing with strict cash reserves.',
        coverTheme: 'emerald',
        difficulty: 'Hard',
        auctionFormat: 'mini',
        leagueCode: 'WI',
        leagueName: 'Caribbean Isles Trophy',
        startingPurse: 2400000,
        currency: 'USD',
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 2,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: 'Hard',
        playerPoolRule: 'all',
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c4-1', label: 'Complete minimum 2 signings without overspending', type: 'min_squad_size', targetValue: 2 },
          { id: 'obj-c4-2', label: 'Spend at most 85% of your total purse', type: 'max_spend_pct', targetValue: 85 },
        ],
        rewardXp: 450,
        rewardReputation: 180,
        rewardTitle: 'Purse Disciplinarian',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-05',
        code: 'CHAL-05',
        name: 'Challenge 05 — Role Specialist',
        description: 'Prioritize match-winning bowlers by securing at least one Fast Bowler and one Spin Bowler.',
        coverTheme: 'royal-blue',
        difficulty: 'Hard',
        auctionFormat: 'custom',
        leagueCode: 'PAK',
        leagueName: 'Crescent Super League',
        startingPurse: 4500000,
        currency: 'USD',
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 14,
        aiDifficulty: 'Hard',
        playerPoolRule: 'bowling_heavy',
        tierRestrictions: [],
        minRoleRequirements: { 'Fast Bowler': 1, 'Spin Bowler': 1 },
        objectives: [
          { id: 'obj-c5-1', label: 'Sign at least 1 Fast Bowler', type: 'min_role_count', roleFilter: 'Fast Bowler', targetValue: 1 },
          { id: 'obj-c5-2', label: 'Sign at least 1 Spin Bowler', type: 'min_role_count', roleFilter: 'Spin Bowler', targetValue: 1 },
        ],
        rewardXp: 480,
        rewardReputation: 190,
        rewardTitle: 'Bowling Cartographer',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-06',
        code: 'CHAL-06',
        name: 'Challenge 06 — Marquee Battle',
        description: 'Go toe-to-toe with Expert AI rivals for Elite and Rare marquee icons without breaking the bank.',
        coverTheme: 'crimson',
        difficulty: 'Expert',
        auctionFormat: 'mini',
        leagueCode: 'ZAF',
        leagueName: 'Cape Diamond Twenty',
        startingPurse: 5200000,
        currency: 'USD',
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 12,
        aiDifficulty: 'Expert',
        playerPoolRule: 'marquee_only',
        tierRestrictions: ['Elite', 'Rare'],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c6-1', label: 'Sign at least 1 Elite-tier player', type: 'min_tier_count', tierFilter: 'Elite', targetValue: 1 },
          { id: 'obj-c6-2', label: 'Secure an Elite or Rare star for <= 45% of starting purse', type: 'elite_under_budget_pct', targetValue: 45 },
        ],
        rewardXp: 650,
        rewardReputation: 260,
        rewardTitle: 'Marquee Conqueror',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-07',
        code: 'CHAL-07',
        name: 'Challenge 07 — Underdog Rebuild',
        description: 'Enter with a constrained underdog budget against aggressive rivals and build a high-OVR core.',
        coverTheme: 'slate',
        difficulty: 'Expert',
        auctionFormat: 'custom',
        leagueCode: 'AUS',
        leagueName: 'Southern Bash Championship',
        startingPurse: 2200000,
        currency: 'AUD',
        minSquadSize: 2,
        maxSquadSize: 4,
        maxOverseas: 2,
        franchiseCount: 5,
        bidTimerSeconds: 12,
        aiDifficulty: 'Expert',
        playerPoolRule: 'all',
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c7-1', label: 'Sign at least 2 players despite underdog purse', type: 'min_squad_size', targetValue: 2 },
          { id: 'obj-c7-2', label: 'Maintain average squad OVR >= 76', type: 'min_avg_ovr', targetValue: 76 },
        ],
        rewardXp: 700,
        rewardReputation: 300,
        rewardTitle: 'Moneyball Pioneer',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
      {
        id: 'chal-08',
        code: 'CHAL-08',
        name: 'Challenge 08 — Custom Challenge',
        description: 'Configurable showcase challenge preset managed by Arena Administrators.',
        coverTheme: 'navy-gold',
        difficulty: 'Normal',
        auctionFormat: 'custom',
        leagueCode: 'IND',
        leagueName: 'Premier Heritage League',
        startingPurse: 4000000,
        currency: 'USD',
        minSquadSize: 2,
        maxSquadSize: 5,
        maxOverseas: 3,
        franchiseCount: 4,
        bidTimerSeconds: 15,
        aiDifficulty: 'Normal',
        playerPoolRule: 'balanced',
        tierRestrictions: [],
        minRoleRequirements: {},
        objectives: [
          { id: 'obj-c8-1', label: 'Sign at least 2 players to your franchise', type: 'min_squad_size', targetValue: 2 },
          { id: 'obj-c8-2', label: 'Retain at least 500K remaining purse', type: 'min_remaining_purse', targetValue: 500000 },
        ],
        rewardXp: 400,
        rewardReputation: 150,
        rewardTitle: 'Showcase Strategist',
        isActive: true,
        isReplayable: true,
        availableFrom: null,
        availableUntil: null,
      },
    ];

    for (const c of presets) {
      this.challenges.set(c.id, c);
    }
  }

  listChallenges(includeInactive = false): ChallengeDefinition[] {
    return Array.from(this.challenges.values()).filter((c) => includeInactive || c.isActive);
  }

  listChallengeAttemptsForUser(userId: string): ChallengeAttemptRecord[] {
    return Array.from(this.challengeAttempts.values())
      .filter((a) => a.userId === userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  startChallengeAuction(challengeId: string, user: UserProfile): {
    room: AuctionRoomState;
    attempt: ChallengeAttemptRecord;
  } {
    const challenge = this.challenges.get(challengeId);
    if (!challenge || !challenge.isActive) {
      throw new Error('CHALLENGE_NOT_FOUND');
    }

    const now = Date.now();
    if (challenge.availableFrom && now < new Date(challenge.availableFrom).getTime()) {
      throw new Error('CHALLENGE_NOT_OPEN');
    }
    if (challenge.availableUntil && now > new Date(challenge.availableUntil).getTime()) {
      throw new Error('CHALLENGE_EXPIRED');
    }

    const existingCompleted = Array.from(this.challengeAttempts.values()).find(
      (a) =>
        a.challengeId === challengeId &&
        a.userId === user.id &&
        (a.status === 'completed' || a.status === 'reward_claimed'),
    );
    if (existingCompleted && !challenge.isReplayable) {
      throw new Error('CHALLENGE_NOT_REPLAYABLE');
    }

    const challengePacingPreset: AuctionPacingPreset =
      challenge.bidTimerSeconds <= 10 ? 'Quick' : challenge.bidTimerSeconds >= 20 ? 'Standard' : 'Quick';
    const challengeSpeed: AuctionSpeed = pacingPresetToLegacySpeed(challengePacingPreset);

    const rules = buildAuctionRules({
      id: `rules-${challenge.id}`,
      name: challenge.name,
      leagueCode: challenge.leagueCode,
      seasonLabel: 'Challenge Arena',
      auctionFormat: challenge.auctionFormat,
      speedPreset: challengeSpeed,
      pacingPreset: challengePacingPreset,
      customPurse: challenge.startingPurse,
      customMinSquad: challenge.minSquadSize,
      customMaxSquad: challenge.maxSquadSize,
      customMaxOverseas: challenge.maxOverseas,
      customFranchiseCount: challenge.franchiseCount,
      customBidTimerSeconds: Math.max(12, challenge.bidTimerSeconds),
      minRoleRequirements: challenge.minRoleRequirements,
    });

    const players = this.loadPublishedPlayerPool(
      challenge.playerPoolRule,
      challenge.tierRestrictions,
    );
    if (players.length === 0) throw new Error('NO_PUBLISHED_PLAYERS');

    const { franchises, aiProfiles } = this.buildFranchises({
      franchiseCount: rules.franchiseCount,
      rules,
      aiDifficulty: challenge.aiDifficulty,
      humanUser: user,
      mode: 'challenge',
    });

    const attemptId = crypto.randomUUID();
    const roomId = crypto.randomUUID();

    const room: InternalAuctionRoom = {
      id: roomId,
      roomCode: createRoomCode(),
      title: challenge.name,
      mode: 'challenge',
      competitionMode: 'online_casual',
      onlineLeagueSeasonId: null,
      visibility: 'private',
      status: 'lobby',
      phase: 'lobby',
      rules,
      playerPoolMode: challenge.playerPoolRule,
      aiDifficulty: challenge.aiDifficulty,
      speedPreset: challengeSpeed,
      pacingPreset: challengePacingPreset,
      hostUserId: user.id,
      hostDisplayName: user.displayName,
      challengeId: challenge.id,
      maxHumanPlayers: 1,
      allowAiBackfill: true,
      franchises,
      participants: [
        {
          userId: user.id,
          displayName: user.displayName,
          franchiseId: franchises[0].id,
          state: 'ready',
          isReady: true,
          isHost: true,
          lastSeenAt: new Date().toISOString(),
        },
      ],
      lots: this.buildLots(players, rules.currency),
      currentLotIndex: 0,
      currentRound: 1,
      lotDeadlineAt: null,
      lotStartedAt: null,
      lotTargetDeadlineAt: null,
      stageDeadlineAt: null,
      responseDeadlineAt: null,
      timelineStage: null,
      auctioneerCall: null,
      finalCallStrike: 0,
      aiNextThinkAtByFranchise: new Map(),
      aiWaitedLots: new Set(),
      lotBidCount: 0,
      lotAiWithdrawals: 0,
      lastBidAtMs: null,
      pausedRemaining: null,
      phaseIntroduceUntil: null,
      lastAiActionAt: 0,
      bids: [],
      events: [],
      shortlistsByUser: new Map(),
      autoBidsByFranchise: new Map(),
      aiProfilesByFranchise: aiProfiles,
      emittedAiWithdrawLots: new Set(),
      savedAt: null,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      challengeAttemptId: attemptId,
    };

    const attempt: ChallengeAttemptRecord = {
      id: attemptId,
      challengeId: challenge.id,
      userId: user.id,
      auctionId: room.id,
      status: 'in_progress',
      objectiveResults: challenge.objectives.map((o) => ({
        objectiveId: o.id,
        label: o.label,
        passed: false,
        actualValue: 0,
        targetValue: o.targetValue,
      })),
      rewardXpGranted: 0,
      rewardReputationGranted: 0,
      rewardClaimedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.rooms.set(room.id, room);
    this.saveRoomsToLocalFile();
    this.challengeAttempts.set(attempt.id, attempt);
    this.addEvent(room, 'ROOM_CREATED', `Challenge attempt started: ${challenge.name}.`);
    this.startAuction(room.id, user.id, true);

    return {
      room: this.toRoomState(room, user.id),
      attempt,
    };
  }

  private evaluateChallengeAttempt(room: InternalAuctionRoom): ChallengeAttemptRecord | null {
    if (!room.challengeId || !room.challengeAttemptId) return null;
    const challenge = this.challenges.get(room.challengeId);
    const attempt = this.challengeAttempts.get(room.challengeAttemptId);
    if (!challenge || !attempt) return null;

    const humanFranchise = room.franchises.find((f) => f.ownerUserId === attempt.userId);
    if (!humanFranchise) return attempt;

    const purchasedPlayers = room.lots
      .filter((l) => l.status === 'sold' && l.soldToFranchiseId === humanFranchise.id)
      .map((l) => l.player);

    const evalRes = evaluateChallengeObjectives(challenge, humanFranchise, purchasedPlayers);
    attempt.objectiveResults = evalRes.results;
    if (attempt.status !== 'reward_claimed') {
      attempt.status = evalRes.passedAll ? 'completed' : 'failed';
    }
    attempt.updatedAt = new Date().toISOString();
    this.challengeAttempts.set(attempt.id, attempt);
    return attempt;
  }

  claimChallengeReward(
    attemptId: string,
    userId: string,
  ): { attempt: ChallengeAttemptRecord; xp: number; reputation: number } {
    const attempt = this.challengeAttempts.get(attemptId);
    if (!attempt || attempt.userId !== userId) throw new Error('ATTEMPT_NOT_FOUND');

    const room = this.rooms.get(attempt.auctionId);
    if (!room || room.status !== 'completed') {
      throw new Error('AUCTION_NOT_COMPLETED');
    }

    // Re-verify server-side before granting reward
    const verified = this.evaluateChallengeAttempt(room);
    if (!verified || verified.status === 'failed') {
      throw new Error('OBJECTIVES_NOT_MET');
    }
    if (verified.status === 'reward_claimed') {
      throw new Error('REWARD_ALREADY_CLAIMED');
    }

    const challenge = this.challenges.get(attempt.challengeId)!;
    verified.status = 'reward_claimed';
    verified.rewardXpGranted = challenge.rewardXp;
    verified.rewardReputationGranted = challenge.rewardReputation;
    verified.rewardClaimedAt = new Date().toISOString();
    verified.updatedAt = verified.rewardClaimedAt;

    return {
      attempt: verified,
      xp: challenge.rewardXp,
      reputation: challenge.rewardReputation,
    };
  }

  // ---- Admin Controls ----
  listAllAuctionsForAdmin(): AuctionRoomSummary[] {
    return Array.from(this.rooms.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.toRoomSummary(r));
  }

  getAuctionMetricsForAdmin() {
    let active = 0;
    let lobby = 0;
    let completed = 0;
    for (const r of this.rooms.values()) {
      if (r.status === 'in_progress' || r.status === 'paused') active += 1;
      else if (r.status === 'lobby') lobby += 1;
      else if (r.status === 'completed') completed += 1;
    }
    return {
      activeAuctions: active,
      upcomingAuctions: lobby,
      completedAuctions: completed,
      totalChallenges: this.challenges.size,
    };
  }

  getDetailedUserAuctionRooms(userId: string): AuctionRoomState[] {
    return Array.from(this.rooms.values())
      .filter((r) => r.participants.some((p) => p.userId === userId && p.state !== 'left') || r.hostUserId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => this.toRoomState(r, userId));
  }

  getGlobalAnalyticsData() {
    const rooms = Array.from(this.rooms.values());
    const completedRooms = rooms.filter((r) => r.status === 'completed').length;
    const activeRooms = rooms.filter((r) => r.status === 'in_progress' || r.status === 'paused').length;

    let totalBidsPlaced = 0;
    let aiBidsPlaced = 0;
    let humanBidsPlaced = 0;
    let totalLotsSold = 0;
    let totalLotsUnsold = 0;
    let soldPriceSum = 0;

    const contestedMap = new Map<
      string,
      { playerId: string; playerName: string; role: PlayerRole; bidCount: number; highestPrice: number }
    >();

    for (const room of rooms) {
      for (const bid of room.bids) {
        totalBidsPlaced += 1;
        if (bid.controllerType === 'ai') aiBidsPlaced += 1;
        else humanBidsPlaced += 1;

        const lot = room.lots.find((l) => l.playerId === bid.playerId);
        const existing = contestedMap.get(bid.playerId) ?? {
          playerId: bid.playerId,
          playerName: bid.playerName,
          role: lot?.player.primaryRole ?? 'Batter',
          bidCount: 0,
          highestPrice: 0,
        };
        existing.bidCount += 1;
        if (bid.amount > existing.highestPrice) existing.highestPrice = bid.amount;
        contestedMap.set(bid.playerId, existing);
      }

      for (const lot of room.lots) {
        if (lot.status === 'sold') {
          totalLotsSold += 1;
          soldPriceSum += lot.soldPrice ?? 0;
        } else if (lot.status === 'unsold') {
          totalLotsUnsold += 1;
        }
      }
    }

    const modes: AuctionMode[] = ['solo', 'multiplayer', 'challenge'];
    const modeBreakdown = modes.map((mode) => ({
      mode,
      roomsCount: rooms.filter((r) => r.mode === mode).length,
      completedCount: rooms.filter((r) => r.mode === mode && r.status === 'completed').length,
    }));

    const attempts = Array.from(this.challengeAttempts.values());
    const completedAttempts = attempts.filter(
      (a) => a.status === 'completed' || a.status === 'reward_claimed',
    ).length;
    const rewardsClaimed = attempts.filter((a) => a.status === 'reward_claimed').length;

    const mostContestedPlayers = Array.from(contestedMap.values())
      .sort((a, b) => b.bidCount - a.bidCount || b.highestPrice - a.highestPrice)
      .slice(0, 8);

    return {
      auctionStats: {
        totalRooms: rooms.length,
        activeRooms,
        completedRooms,
        completionRatePct:
          rooms.length > 0 ? Math.round((completedRooms / rooms.length) * 1000) / 10 : 0,
        totalBidsPlaced,
        aiBidsPlaced,
        humanBidsPlaced,
        totalLotsSold,
        totalLotsUnsold,
        averageWinningBid: totalLotsSold > 0 ? Math.round(soldPriceSum / totalLotsSold) : 0,
      },
      modeBreakdown,
      challengeMetrics: {
        totalChallenges: this.challenges.size,
        activeChallenges: Array.from(this.challenges.values()).filter((c) => c.isActive).length,
        totalAttempts: attempts.length,
        completedAttempts,
        rewardsClaimed,
      },
      mostContestedPlayers,
    };
  }

  createChallengeByAdmin(input: Omit<ChallengeDefinition, 'id' | 'code'>): ChallengeDefinition {
    const nextNum = this.challenges.size + 1;
    const created: ChallengeDefinition = {
      ...input,
      id: crypto.randomUUID(),
      code: `CHAL-${String(nextNum).padStart(2, '0')}`,
    };
    this.challenges.set(created.id, created);
    return created;
  }

  updateChallengeByAdmin(
    challengeId: string,
    patch: Partial<ChallengeDefinition>,
  ): ChallengeDefinition | null {
    const existing = this.challenges.get(challengeId);
    if (!existing) return null;
    const updated: ChallengeDefinition = {
      ...existing,
      ...patch,
      id: existing.id,
      code: existing.code,
    };
    this.challenges.set(challengeId, updated);
    return updated;
  }

  // ---- Projection & Access Checks ----
  getRoomStateForUser(roomId: string, userId: string): AuctionRoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (room.status === 'in_progress') {
      try {
        this.tickActiveRooms();
      } catch {
        // non-fatal
      }
    }
    const isMember =
      room.hostUserId === userId ||
      room.participants.some((p) => p.userId === userId && p.state !== 'left') ||
      (room.mode === 'multiplayer' && room.visibility === 'public');
    if (!isMember) return null;
    return this.toRoomState(room, userId);
  }

  getRoomStateForAdmin(roomId: string): AuctionRoomState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    return this.toRoomState(room, null);
  }

  private toRoomSummary(room: InternalAuctionRoom): AuctionRoomSummary {
    return {
      id: room.id,
      roomCode: room.roomCode,
      title: room.title,
      mode: room.mode,
      competitionMode: room.competitionMode,
      onlineLeagueSeasonId: room.onlineLeagueSeasonId,
      visibility: room.visibility,
      status: room.status,
      phase: room.phase,
      leagueCode: room.rules.leagueCode,
      leagueName: room.rules.leagueName,
      seasonLabel: room.rules.seasonLabel,
      auctionFormat: room.rules.auctionFormat,
      aiDifficulty: room.aiDifficulty,
      speedPreset: room.speedPreset,
      pacingPreset: room.pacingPreset,
      hostUserId: room.hostUserId,
      hostDisplayName: room.hostDisplayName,
      challengeId: room.challengeId,
      maxHumanPlayers: room.maxHumanPlayers,
      humanCount: room.participants.filter((p) => p.state !== 'left').length,
      franchiseCount: room.franchises.length,
      totalLots: room.lots.length,
      completedLots: room.lots.filter((l) => l.status === 'sold' || l.status === 'unsold').length,
      allowAiBackfill: room.allowAiBackfill,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      completedAt: room.completedAt,
    };
  }

  private toRoomState(room: InternalAuctionRoom, viewerUserId: string | null): AuctionRoomState {
    const currentLot = room.lots[room.currentLotIndex];
    const viewerFranchise = viewerUserId
      ? room.franchises.find((f) => f.ownerUserId === viewerUserId)
      : undefined;
    const myAutoBid =
      viewerFranchise && currentLot
        ? room.autoBidsByFranchise.get(`${currentLot.id}:${viewerFranchise.id}`) ?? null
        : null;

    const shortlistSet = viewerUserId ? room.shortlistsByUser.get(viewerUserId) : undefined;
    const challengeAttempt = room.challengeAttemptId
      ? this.challengeAttempts.get(room.challengeAttemptId) ?? null
      : null;

    const now = Date.now();
    const aiThinkingCount = Array.from(room.aiNextThinkAtByFranchise.values()).filter((t) => t.at > now).length;

    return {
      summary: this.toRoomSummary(room),
      rules: room.rules,
      playerPoolMode: room.playerPoolMode,
      franchises: room.franchises,
      participants: room.participants.filter((p) => p.state !== 'left'),
      lots: room.lots,
      currentLotIndex: room.currentLotIndex,
      currentRound: room.currentRound,
      lotDeadlineAt: room.lotDeadlineAt ? new Date(room.lotDeadlineAt).toISOString() : null,
      lotTargetDeadlineAt: room.lotTargetDeadlineAt ? new Date(room.lotTargetDeadlineAt).toISOString() : null,
      stageDeadlineAt: room.stageDeadlineAt ? new Date(room.stageDeadlineAt).toISOString() : null,
      responseDeadlineAt: room.responseDeadlineAt ? new Date(room.responseDeadlineAt).toISOString() : null,
      timelineStage: room.timelineStage,
      auctioneerCall: room.auctioneerCall,
      aiThinkingCount,
      pacingPreset: room.pacingPreset,
      serverTimeAt: new Date(now).toISOString(),
      bids: room.bids.slice(0, 60),
      events: room.events.slice(0, 60),
      shortlistedPlayerIds: shortlistSet ? Array.from(shortlistSet) : [],
      myAutoBid,
      savedAt: room.savedAt,
      challengeEvaluation: challengeAttempt,
    };
  }
}

export const auctionEngine = new AuctionEngineManager();
