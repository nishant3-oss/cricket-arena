import crypto from 'node:crypto';
import { GLOBAL_LEAGUES_PREVIEW } from '../src/data/phase01Catalog.ts';
import { LEAGUE_AUCTION_PRESETS } from '../src/lib/auctionRules.ts';
import type {
  AdminFranchiseSummaryRecord,
  AuctionRoomState,
  BattingApproach,
  BowlingApproach,
  FranchiseChemistryFactor,
  FranchiseChemistryReport,
  FranchiseFinancialTransaction,
  FranchiseHqOverviewData,
  FranchisePlayerAssignment,
  FranchisePlayerReleaseRecord,
  FranchisePlayingXI,
  FranchisePlayingXISlot,
  FranchiseStrategyConfig,
  LeagueSquadRuleConfig,
  PlayerRole,
  SquadBalanceAlert,
  SquadBalanceReport,
  TeamPhilosophy,
  UserProfile,
} from '../src/types/domain.ts';
import { auctionEngine } from './auctionEngine.ts';
import { registerFranchiseOverviewSummaryProvider } from './gameHubStore.ts';
import { arenaStore } from './store.ts';
import { calculatePlayerRatings, normalizeAttributes } from '../src/lib/ratingsEngine.ts';
import type { PlayerAttributes } from '../src/types/domain.ts';

let xiPlayerEligibilityProvider:
  | ((userId: string, playerId: string) => { eligible: boolean; reason?: string } | null)
  | null = null;
export function registerXiPlayerEligibilityProvider(
  fn: (userId: string, playerId: string) => { eligible: boolean; reason?: string } | null,
) {
  xiPlayerEligibilityProvider = fn;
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

interface PurseLedgerState {
  leagueCode: string;
  startingPurse: number;
  remainingPurse: number;
  spentAmount: number;
  refundedAmount: number;
  currency: string;
  updatedAt: string;
}

class FranchiseHqStore {
  private squadRules = new Map<string, LeagueSquadRuleConfig>();
  private assignmentsByUser = new Map<string, FranchisePlayerAssignment[]>();
  private transactionsByUser = new Map<string, FranchiseFinancialTransaction[]>();
  private releasesByUser = new Map<string, FranchisePlayerReleaseRecord[]>();
  private lineupsByUser = new Map<string, FranchisePlayingXI[]>();
  private strategiesByUser = new Map<string, FranchiseStrategyConfig>();
  private pursesByUser = new Map<string, PurseLedgerState>();
  private syncedAuctionKeys = new Set<string>();

  constructor() {
    this.seedLeagueRules();
    auctionEngine.onAuctionCompleted((room) => {
      this.ingestCompletedAuction(room);
    });
  }

  private seedLeagueRules() {
    const now = new Date().toISOString();
    for (const league of GLOBAL_LEAGUES_PREVIEW) {
      const preset = LEAGUE_AUCTION_PRESETS[league.code] ?? LEAGUE_AUCTION_PRESETS.AUS;
      this.squadRules.set(league.code, {
        leagueCode: league.code,
        leagueName: league.name,
        seasonLabel: 'Season I',
        currency: preset.currency,
        startingPurse: preset.defaultPurse,
        minReservePerSlot: preset.minReservePerSlot,
        minSquadSize: 11,
        maxSquadSize: 22,
        maxOverseas: league.code === 'IPL' || league.code === 'IND' ? 8 : Math.max(3, preset.defaultOverseasCap),
        playingXISize: 11,
        minWicketkeepers: 1,
        minBowlers: 3,
        maxSubstitutes: 4,
        allowImpactPlayer: true,
        allowPlayerRelease: true,
        releaseRefundPct: 80,
        updatedByEmail: null,
        updatedAt: now,
      });
    }
  }

  private resolveLeagueCode(leagueCode?: string): string {
    const legacyAliases: Record<string, string> = {
      AUS: 'BBL',
      IND: 'IPL',
      ENG: 'THE_HUNDRED',
      PAK: 'PSL',
      RSA: 'SA20',
      WI: 'CPL',
      SL: 'LPL',
      BAN: 'BPL',
      UAE: 'ILT20',
      USA: 'MLC',
    };
    const raw = (leagueCode ?? '').trim().toUpperCase();
    if (!raw) return 'BBL';
    if (this.squadRules.has(raw)) return raw;
    return legacyAliases[raw] ?? raw;
  }

  // ---- League Rules Admin ----
  listLeagueSquadRules(): LeagueSquadRuleConfig[] {
    return Array.from(this.squadRules.values());
  }

  getLeagueSquadRule(leagueCode?: string): LeagueSquadRuleConfig {
    const resolved = this.resolveLeagueCode(leagueCode);
    const rule =
      this.squadRules.get(resolved) ??
      this.squadRules.get('BBL') ??
      this.squadRules.get('IPL') ??
      this.squadRules.values().next().value;
    if (!rule) {
      throw new Error('No league squad rules initialized');
    }
    return rule;
  }

  updateLeagueSquadRule(
    leagueCode: string,
    patch: Partial<LeagueSquadRuleConfig>,
    actorEmail: string,
  ): LeagueSquadRuleConfig | null {
    const existing = this.squadRules.get(this.resolveLeagueCode(leagueCode));
    if (!existing) return null;

    const minSquadSize = Math.max(5, Math.min(20, Math.round(patch.minSquadSize ?? existing.minSquadSize)));
    const maxSquadSize = Math.max(minSquadSize, Math.min(30, Math.round(patch.maxSquadSize ?? existing.maxSquadSize)));
    const playingXISize = Math.max(6, Math.min(11, Math.round(patch.playingXISize ?? existing.playingXISize)));

    const updated: LeagueSquadRuleConfig = {
      ...existing,
      ...patch,
      leagueCode: existing.leagueCode,
      startingPurse: Math.max(500000, Math.round(patch.startingPurse ?? existing.startingPurse)),
      minReservePerSlot: Math.max(25000, Math.round(patch.minReservePerSlot ?? existing.minReservePerSlot)),
      minSquadSize,
      maxSquadSize,
      maxOverseas: Math.max(1, Math.min(maxSquadSize, Math.round(patch.maxOverseas ?? existing.maxOverseas))),
      playingXISize,
      minWicketkeepers: Math.max(1, Math.min(3, Math.round(patch.minWicketkeepers ?? existing.minWicketkeepers))),
      minBowlers: Math.max(2, Math.min(6, Math.round(patch.minBowlers ?? existing.minBowlers))),
      maxSubstitutes: Math.max(0, Math.min(7, Math.round(patch.maxSubstitutes ?? existing.maxSubstitutes))),
      releaseRefundPct: Math.max(0, Math.min(100, Math.round(patch.releaseRefundPct ?? existing.releaseRefundPct))),
      updatedByEmail: actorEmail,
      updatedAt: new Date().toISOString(),
    };
    this.squadRules.set(leagueCode, updated);
    return updated;
  }

  // ---- Auction -> Franchise HQ Ingestion ----
  ingestCompletedAuction(room: AuctionRoomState) {
    const rules = this.getLeagueSquadRule(room.summary.leagueCode);
    for (const franchise of room.franchises) {
      if (!franchise.ownerUserId) continue;
      const userId = franchise.ownerUserId;

      const purse = this.getOrCreatePurse(userId, room.summary.leagueCode);
      if (room.rules.startingPurse > purse.startingPurse) {
        const diff = room.rules.startingPurse - purse.startingPurse;
        purse.startingPurse = room.rules.startingPurse;
        purse.remainingPurse += diff;
        purse.currency = room.rules.currency;
      }

      const wonLots = room.lots.filter(
        (l) => l.status === 'sold' && l.soldToFranchiseId === franchise.id && l.soldPrice !== null,
      );

      for (const lot of wonLots) {
        const syncKey = `${userId}:${room.summary.id}:${lot.playerId}`;
        if (this.syncedAuctionKeys.has(syncKey)) continue;
        this.syncedAuctionKeys.add(syncKey);

        const price = Math.max(0, lot.soldPrice ?? lot.basePrice);
        const list = this.assignmentsByUser.get(userId) ?? [];
        const assignment: FranchisePlayerAssignment = {
          id: crypto.randomUUID(),
          userId,
          franchiseId: franchise.id,
          player: lot.player,
          leagueCode: room.summary.leagueCode || rules.leagueCode,
          seasonLabel: room.summary.seasonLabel || 'Season I',
          auctionId: room.summary.id,
          auctionTitle: room.summary.title,
          purchasePrice: price,
          currency: room.rules.currency,
          status: 'active',
          acquiredAt: room.summary.completedAt || new Date().toISOString(),
          releasedAt: null,
          releaseReason: null,
          refundAmount: 0,
        };
        list.unshift(assignment);
        this.assignmentsByUser.set(userId, list);

        // Atomic purse update (never negative)
        if (purse.remainingPurse < price) {
          // Align baseline reference purse with auction purse so multi-auction signings remain solvent
          purse.startingPurse += price - purse.remainingPurse;
          purse.remainingPurse = price;
        }
        purse.remainingPurse = Math.max(0, purse.remainingPurse - price);
        purse.spentAmount += price;
        purse.updatedAt = new Date().toISOString();

        this.pushTransaction(userId, {
          type: 'acquisition',
          direction: 'debit',
          amount: price,
          balanceAfter: purse.remainingPurse,
          currency: room.rules.currency,
          playerId: lot.playerId,
          playerName: lot.player.fullName,
          role: lot.player.primaryRole,
          auctionId: room.summary.id,
          auctionTitle: room.summary.title,
          notes: `Signed in ${room.summary.title} (${room.summary.roomCode}).`,
        });
      }
    }
  }

  private syncCompletedRoomsForUser(userId: string) {
    const detailed = auctionEngine.getDetailedUserAuctionRooms(userId);
    for (const room of detailed) {
      if (room.summary.status === 'completed') {
        this.ingestCompletedAuction(room);
      }
    }
  }

  private getOrCreatePurse(userId: string, preferredLeagueCode = 'BBL'): PurseLedgerState {
    let purse = this.pursesByUser.get(userId);
    if (!purse) {
      const rules = this.getLeagueSquadRule(preferredLeagueCode);
      purse = {
        leagueCode: rules.leagueCode,
        startingPurse: rules.startingPurse,
        remainingPurse: rules.startingPurse,
        spentAmount: 0,
        refundedAmount: 0,
        currency: rules.currency,
        updatedAt: new Date().toISOString(),
      };
      this.pursesByUser.set(userId, purse);
    }
    return purse;
  }

  private pushTransaction(
    userId: string,
    tx: Omit<FranchiseFinancialTransaction, 'id' | 'userId' | 'createdAt'>,
  ): FranchiseFinancialTransaction {
    const entry: FranchiseFinancialTransaction = {
      ...tx,
      id: crypto.randomUUID(),
      userId,
      createdAt: new Date().toISOString(),
    };
    const list = this.transactionsByUser.get(userId) ?? [];
    list.unshift(entry);
    if (list.length > 300) list.length = 300;
    this.transactionsByUser.set(userId, list);
    return entry;
  }

  // ---- Assignments & Queries ----
  listActiveAssignments(userId: string): FranchisePlayerAssignment[] {
    this.syncCompletedRoomsForUser(userId);
    return (this.assignmentsByUser.get(userId) ?? []).filter((a) => a.status === 'active');
  }

  listAllAssignments(userId: string): FranchisePlayerAssignment[] {
    this.syncCompletedRoomsForUser(userId);
    return this.assignmentsByUser.get(userId) ?? [];
  }

  getAssignmentByPlayerOrId(userId: string, idOrPlayerId: string): FranchisePlayerAssignment | null {
    this.syncCompletedRoomsForUser(userId);
    const list = this.assignmentsByUser.get(userId) ?? [];
    return list.find((a) => a.id === idOrPlayerId || a.player.id === idOrPlayerId) ?? null;
  }

  // Admin inspection helper for adding or releasing an assignment safely
  adminAdjustFranchisePurse(
    userId: string,
    deltaAmount: number,
    notes: string,
  ): PurseLedgerState {
    const purse = this.getOrCreatePurse(userId);
    const nextBalance = purse.remainingPurse + Math.round(deltaAmount);
    if (nextBalance < 0) {
      throw new Error('NEGATIVE_PURSE_REJECTED');
    }
    if (deltaAmount >= 0) {
      purse.startingPurse += Math.round(deltaAmount);
    }
    purse.remainingPurse = nextBalance;
    purse.updatedAt = new Date().toISOString();

    this.pushTransaction(userId, {
      type: 'retention_adjustment',
      direction: deltaAmount >= 0 ? 'credit' : 'debit',
      amount: Math.abs(Math.round(deltaAmount)),
      balanceAfter: purse.remainingPurse,
      currency: purse.currency,
      playerId: null,
      playerName: null,
      role: null,
      auctionId: null,
      auctionTitle: 'Admin Governance',
      notes: notes || 'Administrator purse adjustment',
    });
    return purse;
  }

  debitPurseForOperation(
    userId: string,
    amount: number,
    notes: string,
    playerMeta?: { playerId: string; playerName: string; role: PlayerRole } | null,
  ): { remainingPurse: number; currency: string } {
    const cleanAmount = Math.max(0, Math.round(amount));
    const purse = this.getOrCreatePurse(userId);
    if (cleanAmount > purse.remainingPurse) {
      throw new Error('INSUFFICIENT_PURSE');
    }
    if (cleanAmount === 0) {
      return { remainingPurse: purse.remainingPurse, currency: purse.currency };
    }
    purse.remainingPurse = Math.max(0, purse.remainingPurse - cleanAmount);
    purse.spentAmount += cleanAmount;
    purse.updatedAt = new Date().toISOString();

    this.pushTransaction(userId, {
      type: 'retention_adjustment',
      direction: 'debit',
      amount: cleanAmount,
      balanceAfter: purse.remainingPurse,
      currency: purse.currency,
      playerId: playerMeta?.playerId ?? null,
      playerName: playerMeta?.playerName ?? null,
      role: playerMeta?.role ?? null,
      auctionId: null,
      auctionTitle: 'Franchise Operations',
      notes,
    });
    return { remainingPurse: purse.remainingPurse, currency: purse.currency };
  }

  applyTrainingAttributeUpdates(
    userId: string,
    playerId: string,
    attributeDeltas: Partial<Record<keyof PlayerAttributes, number>>,
    fitnessCondition?: 'Match Fit' | 'Managed Workload' | 'Recovering',
  ): boolean {
    const list = this.assignmentsByUser.get(userId) ?? [];
    let updated = false;
    for (const a of list) {
      if (a.player.id !== playerId || a.status !== 'active') continue;
      const mergedAttrs = normalizeAttributes(
        {
          ...a.player.attributes,
          ...Object.fromEntries(
            Object.entries(attributeDeltas).map(([k, delta]) => [
              k,
              Math.max(20, Math.min(99, (a.player.attributes[k as keyof PlayerAttributes] ?? 50) + (delta ?? 0))),
            ]),
          ),
        },
        a.player.primaryRole,
      );
      a.player = {
        ...a.player,
        attributes: mergedAttrs,
        ratings: calculatePlayerRatings(a.player.primaryRole, mergedAttrs),
        form: fitnessCondition ? { ...a.player.form, fitnessCondition } : a.player.form,
      };
      updated = true;
    }
    return updated;
  }

  getPurseSnapshot(userId: string): PurseLedgerState {
    return this.getOrCreatePurse(userId);
  }

  // ---- Squad Balance Analysis ----
  computeSquadBalance(
    assignments: FranchisePlayerAssignment[],
    rules: LeagueSquadRuleConfig,
  ): SquadBalanceReport {
    const roleCounts = emptyRoleCounts();
    let overseasCount = 0;
    let domesticCount = 0;
    let ovrSum = 0;
    let batSum = 0;
    let bowlSum = 0;
    let fieldSum = 0;

    let topOrder = 0;
    let middleOrder = 0;
    let finishers = 0;
    let wicketkeepers = 0;
    let allRounders = 0;
    let paceBowlers = 0;
    let spinBowlers = 0;
    let powerplayBowlers = 0;
    let deathBowlers = 0;

    for (const a of assignments) {
      const p = a.player;
      roleCounts[p.primaryRole] = (roleCounts[p.primaryRole] ?? 0) + 1;
      if (p.market.overseasClassification === 'Overseas') overseasCount += 1;
      else domesticCount += 1;

      ovrSum += p.ratings.overallRating;
      batSum += p.ratings.battingRating;
      bowlSum += p.ratings.bowlingRating;
      fieldSum += p.ratings.fieldingRating;

      if (p.primaryRole === 'Wicketkeeper Batter' || p.secondaryRole === 'Wicketkeeper Batter') {
        wicketkeepers += 1;
      }
      if (p.primaryRole === 'Batting All-rounder' || p.primaryRole === 'Bowling All-rounder') {
        allRounders += 1;
      }
      if (p.primaryRole === 'Fast Bowler') {
        paceBowlers += 1;
        if (p.attributes.powerplayBowling >= 72 || p.attributes.bowlingAccuracy >= 74) powerplayBowlers += 1;
        if (p.attributes.deathBowling >= 72 || p.attributes.yorkerAbility >= 72) deathBowlers += 1;
      } else if (p.primaryRole === 'Spin Bowler') {
        spinBowlers += 1;
        if (p.attributes.economyControl >= 74 || p.attributes.powerplayBowling >= 70) powerplayBowlers += 1;
        if (p.attributes.deathBowling >= 70) deathBowlers += 1;
      } else if (p.primaryRole === 'Bowling All-rounder') {
        if (p.bowlingStyle.toLowerCase().includes('spin') || p.bowlingStyle.toLowerCase().includes('orthodox') || p.bowlingStyle.toLowerCase().includes('leg')) {
          spinBowlers += 1;
        } else {
          paceBowlers += 1;
        }
      }

      if (p.primaryRole === 'Batter' || p.primaryRole === 'Wicketkeeper Batter') {
        if (p.attributes.timing >= 74 && p.attributes.battingConsistency >= 70) topOrder += 1;
        else middleOrder += 1;
        if (p.attributes.finishingAbility >= 72 || p.attributes.powerHitting >= 76) finishers += 1;
      } else if (p.primaryRole === 'Batting All-rounder') {
        middleOrder += 1;
        if (p.attributes.finishingAbility >= 72 || p.attributes.powerHitting >= 74) finishers += 1;
      }
    }

    const n = assignments.length;
    const overallStrength = n > 0 ? Math.round(ovrSum / n) : 0;
    const battingStrength = n > 0 ? Math.round(batSum / n) : 0;
    const bowlingStrength = n > 0 ? Math.round(bowlSum / n) : 0;
    const fieldingStrength = n > 0 ? Math.round(fieldSum / n) : 0;
    const completionPct = Math.min(100, Math.round((n / Math.max(1, rules.minSquadSize)) * 100));

    const alerts: SquadBalanceAlert[] = [];
    const missingRoles: PlayerRole[] = [];

    if (n === 0) {
      alerts.push({
        severity: 'warning',
        code: 'EMPTY_SQUAD',
        message: 'No players currently assigned. Enter Solo, Multiplayer, or Challenge Auctions to build your squad.',
      });
    } else {
      if (n < rules.minSquadSize) {
        alerts.push({
          severity: 'warning',
          code: 'BELOW_MIN_SQUAD',
          message: `Squad currently holds ${n}/${rules.minSquadSize} minimum players required for ${rules.leagueName}.`,
        });
      }
      if (wicketkeepers < rules.minWicketkeepers) {
        missingRoles.push('Wicketkeeper Batter');
        alerts.push({
          severity: 'critical',
          code: 'NO_WICKETKEEPER',
          message: `Your franchise needs at least ${rules.minWicketkeepers} specialist wicketkeeper (${wicketkeepers} active).`,
        });
      }
      if (paceBowlers < 2) {
        missingRoles.push('Fast Bowler');
        alerts.push({
          severity: 'warning',
          code: 'LOW_PACE_DEPTH',
          message: `Your franchise needs another quality fast bowler (${paceBowlers}/2 recommended pace options).`,
        });
      }
      if (spinBowlers < 1) {
        missingRoles.push('Spin Bowler');
        alerts.push({
          severity: 'warning',
          code: 'NO_SPIN_OPTION',
          message: 'No dedicated spin bowler in the active squad.',
        });
      }
      if (finishers < 1 && n >= 4) {
        alerts.push({
          severity: 'info',
          code: 'THIN_FINISHERS',
          message: 'Lower-middle order finishing power is thin; scout high-finishing batters or all-rounders.',
        });
      }
      if (overseasCount > rules.maxOverseas) {
        alerts.push({
          severity: 'critical',
          code: 'OVERSEAS_OVER_LIMIT',
          message: `Overseas limit exceeded (${overseasCount}/${rules.maxOverseas}). Release an overseas player or adjust lineup selection.`,
        });
      } else if (overseasCount === rules.maxOverseas) {
        alerts.push({
          severity: 'info',
          code: 'OVERSEAS_FULL',
          message: `Overseas cap reached (${overseasCount}/${rules.maxOverseas}). Prioritize domestic signings next.`,
        });
      }
    }

    if (alerts.length === 0) {
      alerts.push({
        severity: 'good',
        code: 'BALANCED_SQUAD',
        message: `Squad meets all positional balance and overseas rules for ${rules.leagueName}.`,
      });
    }

    return {
      leagueCode: rules.leagueCode,
      squadCount: n,
      minSquadSize: rules.minSquadSize,
      maxSquadSize: rules.maxSquadSize,
      overseasCount,
      maxOverseas: rules.maxOverseas,
      domesticCount,
      completionPct,
      overallStrength,
      battingStrength,
      bowlingStrength,
      fieldingStrength,
      roleCounts,
      depthCounts: {
        topOrder,
        middleOrder,
        finishers,
        wicketkeepers,
        allRounders,
        paceBowlers,
        spinBowlers,
        powerplayBowlers,
        deathBowlers,
      },
      alerts,
      missingRoles,
    };
  }

  // ---- Playing XI Validation & Persistence ----
  listPlayingXIs(userId: string): FranchisePlayingXI[] {
    const activeAssignments = this.listActiveAssignments(userId);
    const activeSet = new Set(activeAssignments.map((a) => a.id));
    const list = this.lineupsByUser.get(userId) ?? [];
    // Re-validate against latest rules & active assignments
    return list.map((lineup) => {
      const rules = this.getLeagueSquadRule(lineup.leagueCode);
      const validSlots = lineup.slots.filter((s) => activeSet.has(s.assignmentId));
      const errors = this.validatePlayingXIInput(
        activeAssignments,
        {
          slots: validSlots,
          substituteAssignmentIds: lineup.substituteAssignmentIds.filter((id) => activeSet.has(id)),
          impactAssignmentId:
            lineup.impactAssignmentId && activeSet.has(lineup.impactAssignmentId)
              ? lineup.impactAssignmentId
              : null,
        },
        rules,
      );
      return {
        ...lineup,
        slots: validSlots,
        validationErrors: errors,
      };
    });
  }

  validatePlayingXIInput(
    activeAssignments: FranchisePlayerAssignment[],
    input: {
      slots: FranchisePlayingXISlot[];
      substituteAssignmentIds: string[];
      impactAssignmentId: string | null;
    },
    rules: LeagueSquadRuleConfig,
  ): string[] {
    const errors: string[] = [];
    const byId = new Map(activeAssignments.map((a) => [a.id, a]));

    if (input.slots.length !== rules.playingXISize) {
      errors.push(
        `Playing XI must contain exactly ${rules.playingXISize} active players (currently ${input.slots.length}).`,
      );
    }

    const seenIds = new Set<string>();
    const seenOrders = new Set<number>();
    let captains = 0;
    let viceCaptains = 0;
    let keepers = 0;
    let bowlers = 0;
    let overseas = 0;

    for (const slot of input.slots) {
      const assignment = byId.get(slot.assignmentId);
      if (!assignment) {
        errors.push(`Slot #${slot.order} references a player who is not active in your squad.`);
        continue;
      }
      if (seenIds.has(slot.assignmentId)) {
        errors.push(`Duplicate player ${assignment.player.displayName} selected in Playing XI.`);
      }
      seenIds.add(slot.assignmentId);

      if (slot.order < 1 || slot.order > rules.playingXISize || seenOrders.has(slot.order)) {
        errors.push(`Invalid or duplicate batting order position #${slot.order}.`);
      }
      seenOrders.add(slot.order);

      if (slot.isCaptain) captains += 1;
      if (slot.isViceCaptain) viceCaptains += 1;
      if (slot.isCaptain && slot.isViceCaptain) {
        errors.push(`${assignment.player.displayName} cannot be both Captain and Vice-Captain.`);
      }

      if (xiPlayerEligibilityProvider) {
        const medCheck = xiPlayerEligibilityProvider(assignment.userId, assignment.player.id);
        if (medCheck && !medCheck.eligible) {
          errors.push(
            `${assignment.player.displayName} is medically unavailable (${medCheck.reason || 'Injured / Rehab'}).`,
          );
        }
      }

      const p = assignment.player;
      if (p.market.overseasClassification === 'Overseas') {
        overseas += 1;
      }
      if (
        slot.isWicketkeeper ||
        p.primaryRole === 'Wicketkeeper Batter' ||
        p.secondaryRole === 'Wicketkeeper Batter'
      ) {
        if (slot.isWicketkeeper) keepers += 1;
      }
      if (
        slot.isBowlingOption ||
        ['Fast Bowler', 'Spin Bowler', 'Bowling All-rounder', 'Batting All-rounder'].includes(p.primaryRole)
      ) {
        if (slot.isBowlingOption) bowlers += 1;
      }
    }

    if (captains !== 1) {
      errors.push(`Exactly 1 Captain must be designated (currently ${captains}).`);
    }
    if (viceCaptains !== 1) {
      errors.push(`Exactly 1 Vice-Captain must be designated (currently ${viceCaptains}).`);
    }
    if (keepers < rules.minWicketkeepers) {
      errors.push(`At least ${rules.minWicketkeepers} Wicketkeeper must be marked in the XI (currently ${keepers}).`);
    }
    if (bowlers < rules.minBowlers) {
      errors.push(`At least ${rules.minBowlers} Bowling options must be designated (currently ${bowlers}).`);
    }
    if (overseas > rules.maxOverseas) {
      errors.push(
        `Playing XI exceeds league overseas limit (${overseas}/${rules.maxOverseas} allowed in ${rules.leagueName}).`,
      );
    }

    if (input.substituteAssignmentIds.length > rules.maxSubstitutes) {
      errors.push(`Maximum ${rules.maxSubstitutes} substitutes allowed.`);
    }
    for (const subId of input.substituteAssignmentIds) {
      if (!byId.has(subId)) {
        errors.push('A selected substitute is not an active squad member.');
      } else if (seenIds.has(subId)) {
        errors.push('A player cannot appear in both the Playing XI and Substitutes.');
      }
    }

    if (input.impactAssignmentId) {
      if (!rules.allowImpactPlayer) {
        errors.push(`${rules.leagueName} rules do not permit an Impact Player slot.`);
      } else if (!byId.has(input.impactAssignmentId)) {
        errors.push('Selected Impact Player is not active in your squad.');
      } else if (seenIds.has(input.impactAssignmentId)) {
        errors.push('Impact Player must come from outside the starting XI.');
      }
    }

    return errors;
  }

  savePlayingXI(
    userId: string,
    payload: {
      id?: string;
      name: string;
      leagueCode: string;
      isDefault?: boolean;
      slots: FranchisePlayingXISlot[];
      substituteAssignmentIds?: string[];
      impactAssignmentId?: string | null;
    },
  ): FranchisePlayingXI {
    const activeAssignments = this.listActiveAssignments(userId);
    const rules = this.getLeagueSquadRule(payload.leagueCode);
    const cleanSlots = [...payload.slots]
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    const subs = Array.from(new Set(payload.substituteAssignmentIds ?? []));
    const impactId = payload.impactAssignmentId ?? null;

    const errors = this.validatePlayingXIInput(
      activeAssignments,
      { slots: cleanSlots, substituteAssignmentIds: subs, impactAssignmentId: impactId },
      rules,
    );
    if (errors.length > 0) {
      const err = new Error(errors[0]) as Error & { validationErrors?: string[] };
      err.validationErrors = errors;
      throw err;
    }

    const list = this.lineupsByUser.get(userId) ?? [];
    const now = new Date().toISOString();
    const makeDefault = payload.isDefault ?? list.length === 0;
    if (makeDefault) {
      for (const l of list) l.isDefault = false;
    }

    const existingIdx = payload.id ? list.findIndex((l) => l.id === payload.id) : -1;
    const saved: FranchisePlayingXI = {
      id: existingIdx >= 0 ? list[existingIdx].id : crypto.randomUUID(),
      userId,
      name: payload.name.trim() || 'Matchday XI',
      leagueCode: rules.leagueCode,
      isDefault: makeDefault,
      slots: cleanSlots,
      substituteAssignmentIds: subs,
      impactAssignmentId: impactId,
      validationErrors: [],
      updatedAt: now,
    };

    if (existingIdx >= 0) list[existingIdx] = saved;
    else list.unshift(saved);

    this.lineupsByUser.set(userId, list);
    return saved;
  }

  // ---- Team Strategy & Explainable Chemistry ----
  getStrategy(userId: string, leagueCode = 'AUS'): FranchiseStrategyConfig {
    const existing = this.strategiesByUser.get(userId);
    if (existing) return existing;
    const created: FranchiseStrategyConfig = {
      userId,
      leagueCode,
      battingApproach: 'Balanced',
      bowlingApproach: 'Balanced',
      teamPhilosophy: 'Balanced',
      powerplayNote: 'Target wicket-taking new-ball discipline while preserving wickets in hand.',
      deathOversNote: 'Keep two specialist death options available for overs 17–20.',
      updatedAt: new Date().toISOString(),
    };
    this.strategiesByUser.set(userId, created);
    return created;
  }

  updateStrategy(
    userId: string,
    patch: {
      leagueCode?: string;
      battingApproach?: BattingApproach;
      bowlingApproach?: BowlingApproach;
      teamPhilosophy?: TeamPhilosophy;
      powerplayNote?: string;
      deathOversNote?: string;
    },
  ): FranchiseStrategyConfig {
    const existing = this.getStrategy(userId, patch.leagueCode);
    const updated: FranchiseStrategyConfig = {
      ...existing,
      leagueCode: patch.leagueCode ?? existing.leagueCode,
      battingApproach: patch.battingApproach ?? existing.battingApproach,
      bowlingApproach: patch.bowlingApproach ?? existing.bowlingApproach,
      teamPhilosophy: patch.teamPhilosophy ?? existing.teamPhilosophy,
      powerplayNote:
        typeof patch.powerplayNote === 'string' ? patch.powerplayNote.slice(0, 240) : existing.powerplayNote,
      deathOversNote:
        typeof patch.deathOversNote === 'string' ? patch.deathOversNote.slice(0, 240) : existing.deathOversNote,
      updatedAt: new Date().toISOString(),
    };
    this.strategiesByUser.set(userId, updated);
    return updated;
  }

  computeChemistry(
    assignments: FranchisePlayerAssignment[],
    strategy: FranchiseStrategyConfig,
    balance: SquadBalanceReport,
    lineups: FranchisePlayingXI[],
  ): FranchiseChemistryReport {
    const factors: FranchiseChemistryFactor[] = [];

    if (assignments.length === 0) {
      return {
        overallScore: 40,
        ratingModifier: 0,
        label: 'Unassembled Roster',
        factors: [
          {
            key: 'role_balance',
            label: 'Positional Balance',
            score: 0,
            maxScore: 30,
            explanation: 'Sign players across batting, bowling, all-rounder, and keeper roles to establish cohesion.',
          },
          {
            key: 'strategy_alignment',
            label: 'Strategy Alignment',
            score: 15,
            maxScore: 25,
            explanation: `Strategy (${strategy.battingApproach} / ${strategy.bowlingApproach}) saved and ready for squad onboarding.`,
          },
          {
            key: 'experience_blend',
            label: 'Experience Mix',
            score: 10,
            maxScore: 20,
            explanation: 'Waiting on active signings to evaluate youth-veteran spread.',
          },
          {
            key: 'leadership',
            label: 'Leadership & XI Clarity',
            score: 15,
            maxScore: 25,
            explanation: 'Designate a validated Playing XI, Captain, and Vice-Captain once roster reaches 11 players.',
          },
        ],
        simulationNotice:
          'Strategy and chemistry settings are stored permanently and will feed into the Match Simulation Engine when enabled in Phases 07–08.',
      };
    }

    // 1. Positional Balance (0..30)
    let rolePts = 12;
    if (balance.depthCounts.wicketkeepers >= 1) rolePts += 5;
    if (balance.depthCounts.paceBowlers >= 2) rolePts += 5;
    if (balance.depthCounts.spinBowlers >= 1) rolePts += 4;
    if (balance.depthCounts.allRounders >= 1) rolePts += 4;
    factors.push({
      key: 'role_balance',
      label: 'Positional Balance',
      score: Math.min(30, rolePts),
      maxScore: 30,
      explanation: `Active squad provides ${balance.depthCounts.wicketkeepers} keeper(s), ${balance.depthCounts.paceBowlers} pace, ${balance.depthCounts.spinBowlers} spin, and ${balance.depthCounts.allRounders} all-rounder option(s).`,
    });

    // 2. Strategy Alignment (0..25)
    let alignPts = 16;
    if (strategy.bowlingApproach === 'Pace-focused') {
      alignPts += balance.depthCounts.paceBowlers >= balance.depthCounts.spinBowlers ? 7 : -3;
    } else if (strategy.bowlingApproach === 'Spin-focused') {
      alignPts += balance.depthCounts.spinBowlers >= 2 ? 7 : -2;
    } else {
      alignPts += balance.depthCounts.paceBowlers >= 1 && balance.depthCounts.spinBowlers >= 1 ? 7 : 2;
    }
    if (strategy.battingApproach === 'Aggressive' && balance.depthCounts.finishers >= 1) {
      alignPts += 2;
    } else if (strategy.battingApproach === 'Balanced') {
      alignPts += 2;
    }
    factors.push({
      key: 'strategy_alignment',
      label: 'Strategy Alignment',
      score: Math.max(8, Math.min(25, alignPts)),
      maxScore: 25,
      explanation: `${strategy.battingApproach} batting & ${strategy.bowlingApproach} bowling plans checked against current squad strengths.`,
    });

    // 3. Experience & Philosophy Mix (0..20)
    const youthCount = assignments.filter((a) => a.player.age <= 24).length;
    const expCount = assignments.filter((a) => a.player.age >= 29).length;
    const starCount = assignments.filter((a) => a.player.market.playerTier === 'Elite').length;
    let expPts = 13;
    if (strategy.teamPhilosophy === 'Youth development' && youthCount >= 2) expPts += 7;
    else if (strategy.teamPhilosophy === 'Experienced' && expCount >= 2) expPts += 7;
    else if (strategy.teamPhilosophy === 'Star-driven' && starCount >= 1) expPts += 7;
    else if (youthCount >= 1 && expCount >= 1) expPts += 6;
    factors.push({
      key: 'experience_blend',
      label: 'Experience & Philosophy Fit',
      score: Math.min(20, expPts),
      maxScore: 20,
      explanation: `${youthCount} emerging talent(s) (<=24y) paired with ${expCount} senior campaigner(s) (>=29y) under ${strategy.teamPhilosophy} philosophy.`,
    });

    // 4. Leadership & Lineup Cohesion (0..25)
    const validLineup = lineups.find((l) => l.validationErrors.length === 0);
    const leaderPts = validLineup ? 24 : assignments.length >= 11 ? 15 : 10;
    factors.push({
      key: 'leadership',
      label: 'Leadership & XI Clarity',
      score: leaderPts,
      maxScore: 25,
      explanation: validLineup
        ? `Validated lineup "${validLineup.name}" designates clear Captain, Vice-Captain, and batting order.`
        : 'Save a validated Playing XI with designated Captain & Vice-Captain to maximize matchday cohesion.',
    });

    const overallScore = factors.reduce((acc, f) => acc + f.score, 0);
    const ratingModifier = Math.round(((overallScore - 65) / 10) * 10) / 10;
    const label =
      overallScore >= 85
        ? 'Cohesive Contender'
        : overallScore >= 70
          ? 'Aligned Unit'
          : overallScore >= 55
            ? 'Developing Chemistry'
            : 'Rebuilding';

    return {
      overallScore,
      ratingModifier: Math.max(-2.5, Math.min(4.0, ratingModifier)),
      label,
      factors,
      simulationNotice:
        'Strategy and chemistry modifiers are modest explainable cohesion factors that take effect once the Match Simulation Engine is enabled.',
    };
  }

  // ---- Player Release (Rule-Validated) ----
  releasePlayer(
    userId: string,
    assignmentId: string,
    reason: string,
  ): {
    release: FranchisePlayerReleaseRecord;
    purse: PurseLedgerState;
  } {
    const assignments = this.assignmentsByUser.get(userId) ?? [];
    const target = assignments.find((a) => a.id === assignmentId && a.status === 'active');
    if (!target) {
      throw new Error('ASSIGNMENT_NOT_FOUND');
    }

    const rules = this.getLeagueSquadRule(target.leagueCode);
    if (!rules.allowPlayerRelease) {
      throw new Error('PLAYER_RELEASE_DISABLED');
    }

    const activeCount = assignments.filter((a) => a.status === 'active').length;
    const purse = this.getOrCreatePurse(userId, target.leagueCode);
    const refundAmount = Math.max(0, Math.round(target.purchasePrice * (rules.releaseRefundPct / 100)));

    target.status = 'released';
    target.releasedAt = new Date().toISOString();
    target.releaseReason = reason.trim() || 'Squad optimization release';
    target.refundAmount = refundAmount;

    // Update purse safely (never negative)
    purse.remainingPurse = Math.max(0, purse.remainingPurse + refundAmount);
    purse.refundedAmount += refundAmount;
    purse.updatedAt = target.releasedAt;

    const releaseRecord: FranchisePlayerReleaseRecord = {
      id: crypto.randomUUID(),
      assignmentId: target.id,
      userId,
      playerId: target.player.id,
      playerName: target.player.fullName,
      role: target.player.primaryRole,
      leagueCode: target.leagueCode,
      purchasePrice: target.purchasePrice,
      refundAmount,
      currency: target.currency,
      reason: target.releaseReason,
      releasedAt: target.releasedAt,
    };

    const releases = this.releasesByUser.get(userId) ?? [];
    releases.unshift(releaseRecord);
    this.releasesByUser.set(userId, releases);

    this.pushTransaction(userId, {
      type: 'release_refund',
      direction: 'credit',
      amount: refundAmount,
      balanceAfter: purse.remainingPurse,
      currency: target.currency,
      playerId: target.player.id,
      playerName: target.player.fullName,
      role: target.player.primaryRole,
      auctionId: target.auctionId,
      auctionTitle: target.auctionTitle,
      notes: `Released from active squad (${rules.releaseRefundPct}% purse refund). Reason: ${target.releaseReason}. Remaining active squad: ${activeCount - 1}.`,
    });

    return { release: releaseRecord, purse };
  }

  // ---- Complete HQ Overview Projection ----
  getOverviewData(user: UserProfile): FranchiseHqOverviewData {
    this.syncCompletedRoomsForUser(user.id);
    const activeAssignments = this.listActiveAssignments(user.id);
    const releasedHistory = this.releasesByUser.get(user.id) ?? [];

    const primaryLeagueCode =
      activeAssignments[0]?.leagueCode ??
      this.strategiesByUser.get(user.id)?.leagueCode ??
      'BBL';
    const leagueRules = this.getLeagueSquadRule(primaryLeagueCode);
    const purse = this.getOrCreatePurse(user.id, primaryLeagueCode);
    const balanceReport = this.computeSquadBalance(activeAssignments, leagueRules);
    const strategy = this.getStrategy(user.id, leagueRules.leagueCode);
    const lineups = this.listPlayingXIs(user.id);
    const activeLineup = lineups.find((l) => l.isDefault) ?? lineups[0] ?? null;
    const chemistryReport = this.computeChemistry(activeAssignments, strategy, balanceReport, lineups);
    const transactions = this.transactionsByUser.get(user.id) ?? [];

    let highestSigningName: string | null = null;
    let highestSigningPrice = 0;
    let activeSpendSum = 0;
    for (const a of activeAssignments) {
      activeSpendSum += a.purchasePrice;
      if (a.purchasePrice > highestSigningPrice) {
        highestSigningPrice = a.purchasePrice;
        highestSigningName = a.player.fullName;
      }
    }

    const avgSigningCost =
      activeAssignments.length > 0 ? Math.round(activeSpendSum / activeAssignments.length) : 0;
    const purseUtilizationPct = Math.min(
      100,
      Math.round((purse.spentAmount / Math.max(1, purse.startingPurse)) * 100),
    );

    const recentAuctions = auctionEngine.listUserAuctions(user.id).slice(0, 8);

    const seasonObjectives = [
      {
        id: 'obj-min-squad',
        label: `Assemble minimum ${leagueRules.minSquadSize}-player squad`,
        completed: activeAssignments.length >= leagueRules.minSquadSize,
        progressLabel: `${activeAssignments.length}/${leagueRules.minSquadSize} signed`,
      },
      {
        id: 'obj-keeper',
        label: 'Secure specialist Wicketkeeper coverage',
        completed: balanceReport.depthCounts.wicketkeepers >= leagueRules.minWicketkeepers,
        progressLabel: `${balanceReport.depthCounts.wicketkeepers}/${leagueRules.minWicketkeepers}`,
      },
      {
        id: 'obj-playing-xi',
        label: 'Submit a valid Playing XI with Captain & Vice-Captain',
        completed: Boolean(activeLineup && activeLineup.validationErrors.length === 0),
        progressLabel: activeLineup && activeLineup.validationErrors.length === 0 ? 'Ready' : 'Pending',
      },
      {
        id: 'obj-overseas',
        label: `Comply with overseas cap (${leagueRules.maxOverseas} max)`,
        completed: balanceReport.overseasCount <= leagueRules.maxOverseas,
        progressLabel: `${balanceReport.overseasCount}/${leagueRules.maxOverseas} overseas`,
      },
    ];

    return {
      profile: user,
      leagueRules,
      activeAssignments,
      releasedHistory,
      balanceReport,
      chemistryReport,
      strategy,
      lineups,
      activeLineup,
      financialSummary: {
        startingPurse: purse.startingPurse,
        spentAmount: purse.spentAmount,
        refundedAmount: purse.refundedAmount,
        remainingPurse: purse.remainingPurse,
        currency: purse.currency,
        avgSigningCost,
        highestSigningName,
        highestSigningPrice,
        purseUtilizationPct,
      },
      transactions,
      seasonObjectives,
      recentAuctions,
    };
  }

  // ---- Admin Franchise Oversight ----
  listAdminFranchises(): AdminFranchiseSummaryRecord[] {
    const users = arenaStore.listPlayers();
    return users.map((u) => {
      const hq = this.getOverviewData(u);
      return {
        userId: u.id,
        ownerDisplayName: u.displayName,
        ownerEmail: u.email,
        franchiseName: u.franchiseName || `${u.displayName} XI`,
        franchiseCity: u.franchiseCity || 'Unassigned',
        franchiseEmblem: u.franchiseEmblem || 'crown',
        leagueCode: hq.leagueRules.leagueCode,
        squadCount: hq.activeAssignments.length,
        overseasCount: hq.balanceReport.overseasCount,
        startingPurse: hq.financialSummary.startingPurse,
        remainingPurse: hq.financialSummary.remainingPurse,
        totalSpent: hq.financialSummary.spentAmount,
        currency: hq.financialSummary.currency,
        overallStrength: hq.balanceReport.overallStrength,
        chemistryScore: hq.chemistryReport.overallScore,
        lineupReady: Boolean(hq.activeLineup && hq.activeLineup.validationErrors.length === 0),
        alertsCount: hq.balanceReport.alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length,
        updatedAt: u.updatedAt,
      };
    });
  }

  getAdminFranchiseDetail(userId: string): FranchiseHqOverviewData | null {
    const user = arenaStore.getPlayerById(userId);
    if (!user) return null;
    return this.getOverviewData(user);
  }

  getOverviewSummaryForHub(user: UserProfile) {
    const hq = this.getOverviewData(user);
    return {
      squadCount: hq.activeAssignments.length,
      maxSquadSize: hq.leagueRules.maxSquadSize,
      overallStrength: hq.balanceReport.overallStrength,
      chemistryScore: hq.chemistryReport.overallScore,
      remainingPurse: hq.financialSummary.remainingPurse,
      currency: hq.financialSummary.currency,
      hasPlayingXI: Boolean(hq.activeLineup && hq.activeLineup.validationErrors.length === 0),
    };
  }
}

export const franchiseHqStore = new FranchiseHqStore();

registerFranchiseOverviewSummaryProvider((user) => franchiseHqStore.getOverviewSummaryForHub(user));
