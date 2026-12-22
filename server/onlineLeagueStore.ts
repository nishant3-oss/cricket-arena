import { OFFICIAL_LEAGUES_CATALOG } from '../src/data/phase01Catalog.ts';
import type {
  AdminUser,
  OfficialLeagueCode,
  OfficialLeagueSeason,
  OnlineLeagueStatus,
  UserProfile,
} from '../src/types/domain.ts';
import { auctionEngine } from './auctionEngine.ts';
import { gameHubStore, registerOnlineLeaguesProvider } from './gameHubStore.ts';
import { arenaStore } from './store.ts';
import { tournamentStore } from './tournamentStore.ts';
import { normalizeAuctionCurrency } from '../src/lib/auctionRules.ts';

class OnlineLeagueStore {
  private leagues = new Map<string, OfficialLeagueSeason>();

  constructor() {
    this.seedOfficialLeagues();
    registerOnlineLeaguesProvider(() => this.listLeagues());
  }

  private seedOfficialLeagues() {
    const now = new Date();
    const plusDays = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();

    const defaultStatusByCode: Record<string, { status: OnlineLeagueStatus; reason: string | null }> = {
      IPL: { status: 'registration_open', reason: null },
      WPL: { status: 'registration_open', reason: null },
      PSL: { status: 'registration_open', reason: null },
      BBL: { status: 'registration_open', reason: null },
      SA20: { status: 'registration_open', reason: null },
      CPL: { status: 'registration_open', reason: null },
      ILT20: { status: 'active', reason: null },
      THE_HUNDRED: { status: 'registration_open', reason: null },
      BPL: { status: 'scheduled', reason: 'Season I registration opens next online competition window.' },
      LPL: { status: 'unavailable', reason: 'Off-season maintenance & rule calibration by league commissioners.' },
      MLC: { status: 'registration_open', reason: null },
    };

    for (const bp of OFFICIAL_LEAGUES_CATALOG) {
      const cfg = defaultStatusByCode[bp.code] ?? { status: 'registration_open' as const, reason: null };
      const id = `online-league-${bp.code.toLowerCase()}-s1`;
      const season: OfficialLeagueSeason = {
        id,
        code: bp.code,
        name: bp.name,
        shortName: bp.shortName,
        countryOrRegion: bp.countryOrRegion,
        cricketFormat: bp.cricketFormat,
        tierLabel: bp.tierLabel,
        accentHex: bp.accentHex,
        seasonCode: `${bp.code}-S01`,
        seasonLabel: 'Online Season 01',
        status: cfg.status,
        isRanked: true,
        requiresOnline: true,
        minHumanOwners: 2,
        maxFranchises: bp.defaultFranchises,
        registeredUserIds: [],
        registeredOwners: [],
        registrationOpensAt: cfg.status === 'scheduled' ? plusDays(3) : now.toISOString(),
        registrationClosesAt: cfg.status === 'registration_open' ? plusDays(14) : null,
        seasonStartsAt: cfg.status === 'scheduled' ? plusDays(5) : now.toISOString(),
        purseAmount: bp.purseAmount,
        currency: bp.currency,
        minSquadSize: bp.minSquadSize,
        maxSquadSize: bp.maxSquadSize,
        maxOverseas: bp.maxOverseas,
        activeAuctionRoomId: null,
        activeTournamentId: null,
        unavailableReason: cfg.reason,
        description: bp.description,
        updatedAt: now.toISOString(),
      };
      this.leagues.set(bp.code, season);
    }
  }

  listLeagues(): OfficialLeagueSeason[] {
    return Array.from(this.leagues.values()).map((l) => ({
      ...l,
      registeredUserIds: [...l.registeredUserIds],
      registeredOwners: [...l.registeredOwners],
    }));
  }

  getLeague(codeOrId: string): OfficialLeagueSeason | null {
    const upper = codeOrId.trim().toUpperCase();
    if (this.leagues.has(upper)) {
      return this.leagues.get(upper)!;
    }
    for (const lg of this.leagues.values()) {
      if (lg.id === codeOrId || lg.code.toUpperCase() === upper) {
        return lg;
      }
    }
    return null;
  }

  /**
   * Online-first registration rule:
   * - If league is 'scheduled' or 'unavailable', NEVER fall back to an offline AI tournament.
   * - Register the real owner into the online league roster and bind/create a real multiplayer auction room.
   */
  registerOwner(
    codeOrId: string,
    user: UserProfile,
  ): {
    league: OfficialLeagueSeason;
    joinedAuctionRoomId: string | null;
    joinedAuctionRoomCode: string | null;
    alreadyRegistered: boolean;
  } {
    const league = this.getLeague(codeOrId);
    if (!league) {
      throw new Error('LEAGUE_NOT_FOUND');
    }
    if (league.status === 'scheduled') {
      throw new Error('LEAGUE_SCHEDULED');
    }
    if (league.status === 'unavailable') {
      throw new Error('LEAGUE_UNAVAILABLE');
    }
    if (league.status === 'playoffs') {
      throw new Error('LEAGUE_IN_PLAYOFFS');
    }

    const alreadyRegistered = league.registeredUserIds.includes(user.id);
    if (!alreadyRegistered && league.registeredUserIds.length >= league.maxFranchises) {
      throw new Error('LEAGUE_CAPACITY_FULL');
    }

    const now = new Date().toISOString();
    if (!alreadyRegistered) {
      league.registeredUserIds.push(user.id);
      league.registeredOwners.push({
        userId: user.id,
        displayName: user.displayName,
        franchiseName: user.franchiseName || `${user.displayName} XI`,
        franchiseCity: user.franchiseCity || user.preferredRegion || 'Home Ground',
        franchiseEmblem: user.franchiseEmblem || 'CREST',
        registeredAt: now,
      });
    }

    // Bind/join real multiplayer online auction room for this league season
    let roomCode: string | null = null;
    if (!league.activeAuctionRoomId) {
      const room = auctionEngine.createMultiplayerRoom(user, {
        title: `${league.name} · ${league.seasonLabel}`,
        leagueCode: league.code,
        seasonLabel: league.seasonLabel,
        auctionFormat: 'mega',
        visibility: 'public',
        maxHumanPlayers: league.maxFranchises,
        allowAiBackfill: !league.isRanked,
        aiDifficulty: 'Hard',
        pacingPreset: 'Standard',
        playerPoolRule: 'all',
        customStartingPurse: league.purseAmount,
        customCurrency: league.currency,
        customMaxSquad: league.maxSquadSize,
        customMaxOverseas: league.maxOverseas,
        customFranchiseCount: league.maxFranchises,
        competitionMode: league.isRanked ? 'online_ranked' : 'online_casual',
        onlineLeagueSeasonId: league.id,
      });
      league.activeAuctionRoomId = room.summary.id;
      roomCode = room.summary.roomCode;
    } else {
      try {
        const room = auctionEngine.joinMultiplayerRoom(user, {
          roomId: league.activeAuctionRoomId,
        });
        roomCode = room.summary.roomCode;
      } catch {
        const existing = auctionEngine.getRoomStateForUser(league.activeAuctionRoomId, user.id);
        roomCode = existing?.summary.roomCode ?? null;
      }
    }

    league.updatedAt = now;
    if (!alreadyRegistered) {
      gameHubStore.pushNotification({
        userId: user.id,
        category: 'league_unlocked',
        title: `Entered ${league.shortName} Online Season`,
        message: `Your franchise (${user.franchiseName || user.displayName}) is registered for ${league.name}. Join the live multiplayer auction lobby once rival owners assemble.`,
        actionRoute: league.activeAuctionRoomId ? `/auctions/${league.activeAuctionRoomId}` : '/leagues',
        actionLabel: 'Open League Lobby',
      });
    }

    return {
      league: {
        ...league,
        registeredUserIds: [...league.registeredUserIds],
        registeredOwners: [...league.registeredOwners],
      },
      joinedAuctionRoomId: league.activeAuctionRoomId,
      joinedAuctionRoomCode: roomCode,
      alreadyRegistered,
    };
  }

  /**
   * Launch an online competitive tournament directly from a league's registered human owners
   * (requires at least minHumanOwners when ranked).
   */
  launchOnlineLeagueTournament(codeOrId: string, actor: AdminUser): OfficialLeagueSeason {
    const league = this.getLeague(codeOrId);
    if (!league) throw new Error('LEAGUE_NOT_FOUND');

    const registeredProfiles = league.registeredUserIds
      .map((uid) => arenaStore.getPlayerById(uid))
      .filter((u): u is UserProfile => Boolean(u));

    if (league.isRanked && registeredProfiles.length < league.minHumanOwners) {
      throw new Error('MIN_HUMAN_OWNERS_NOT_MET');
    }

    const host = registeredProfiles[0] ?? null;
    if (!host) {
      throw new Error('NO_REGISTERED_OWNERS');
    }

    const created = tournamentStore.createTournamentByUser(host, {
      name: `${league.name} · ${league.seasonLabel}`,
      leagueCode: league.code,
      cricketFormat: league.cricketFormat,
      tournamentFormat: 'league_playoffs',
      teamCount: Math.max(registeredProfiles.length, league.maxFranchises),
      qualificationSlots: registeredProfiles.length >= 4 ? 4 : 2,
      competitionMode: league.isRanked ? 'online_ranked' : 'online_casual',
      onlineLeagueSeasonId: league.id,
    });

    for (const extraOwner of registeredProfiles.slice(1)) {
      try {
        tournamentStore.enrollUserInTournament(created.id, extraOwner);
      } catch {
        // ignore if already full
      }
    }

    league.activeTournamentId = created.id;
    league.status = 'active';
    league.updatedAt = new Date().toISOString();

    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'ONLINE_LEAGUE_TOURNAMENT_LAUNCHED',
      targetType: 'online_league',
      targetId: league.id,
      severity: 'info',
      summary: `Launched ${league.name} online tournament with ${registeredProfiles.length} registered human franchise owners.`,
      metadata: { leagueCode: league.code, tournamentId: created.id },
    });

    return {
      ...league,
      registeredUserIds: [...league.registeredUserIds],
      registeredOwners: [...league.registeredOwners],
    };
  }

  adminUpdateLeague(
    codeOrId: string,
    patch: Partial<{
      name: string;
      status: OnlineLeagueStatus;
      seasonLabel: string;
      seasonCode: string;
      isRanked: boolean;
      minHumanOwners: number;
      maxFranchises: number;
      purseAmount: number;
      currency: string;
      minSquadSize: number;
      maxSquadSize: number;
      maxOverseas: number;
      registrationOpensAt: string | null;
      registrationClosesAt: string | null;
      seasonStartsAt: string | null;
      unavailableReason: string | null;
      description: string;
    }>,
    actor: AdminUser,
  ): OfficialLeagueSeason {
    const league = this.getLeague(codeOrId);
    if (!league) throw new Error('LEAGUE_NOT_FOUND');

    if (typeof patch.name === 'string' && patch.name.trim()) league.name = patch.name.trim();
    if (patch.status) league.status = patch.status;
    if (typeof patch.seasonLabel === 'string' && patch.seasonLabel.trim()) {
      league.seasonLabel = patch.seasonLabel.trim();
    }
    if (typeof patch.seasonCode === 'string' && patch.seasonCode.trim()) {
      league.seasonCode = patch.seasonCode.trim().toUpperCase();
    }
    if (typeof patch.isRanked === 'boolean') league.isRanked = patch.isRanked;
    if (typeof patch.maxFranchises === 'number' && Number.isFinite(patch.maxFranchises)) {
      const nextMax = Math.max(2, Math.min(20, Math.round(patch.maxFranchises)));
      if (nextMax < league.registeredUserIds.length) {
        throw new Error('MAX_FRANCHISES_BELOW_REGISTERED');
      }
      league.maxFranchises = nextMax;
      if (league.minHumanOwners > league.maxFranchises) {
        league.minHumanOwners = league.maxFranchises;
      }
    }
    if (typeof patch.minHumanOwners === 'number' && Number.isFinite(patch.minHumanOwners)) {
      league.minHumanOwners = Math.max(1, Math.min(league.maxFranchises, Math.round(patch.minHumanOwners)));
    }
    if (typeof patch.purseAmount === 'number' && Number.isFinite(patch.purseAmount)) {
      league.purseAmount = Math.max(500000, Math.min(50000000000, Math.round(patch.purseAmount)));
    }
    if (typeof patch.currency === 'string' && patch.currency.trim()) {
      league.currency = normalizeAuctionCurrency(patch.currency, normalizeAuctionCurrency(league.currency));
    }
    if (typeof patch.minSquadSize === 'number') {
      league.minSquadSize = Math.max(2, Math.min(20, Math.round(patch.minSquadSize)));
    }
    if (typeof patch.maxSquadSize === 'number') {
      league.maxSquadSize = Math.max(league.minSquadSize, Math.min(25, Math.round(patch.maxSquadSize)));
    }
    if (typeof patch.maxOverseas === 'number') {
      league.maxOverseas = Math.max(0, Math.min(league.maxSquadSize, Math.round(patch.maxOverseas)));
    }
    if (patch.registrationOpensAt !== undefined) league.registrationOpensAt = patch.registrationOpensAt;
    if (patch.registrationClosesAt !== undefined) league.registrationClosesAt = patch.registrationClosesAt;
    if (patch.seasonStartsAt !== undefined) league.seasonStartsAt = patch.seasonStartsAt;
    if (patch.unavailableReason !== undefined) league.unavailableReason = patch.unavailableReason;
    if (typeof patch.description === 'string') league.description = patch.description.trim();

    league.updatedAt = new Date().toISOString();

    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'ONLINE_LEAGUE_UPDATED',
      targetType: 'online_league',
      targetId: league.id,
      severity: 'info',
      summary: `Updated online league ${league.code} (${league.maxFranchises} teams, ${league.currency}, ${league.status}, ${league.isRanked ? 'Ranked' : 'Casual'}).`,
      metadata: {
        leagueCode: league.code,
        status: league.status,
        isRanked: league.isRanked,
        maxFranchises: league.maxFranchises,
        purseAmount: league.purseAmount,
        currency: league.currency,
      },
    });

    return {
      ...league,
      registeredUserIds: [...league.registeredUserIds],
      registeredOwners: [...league.registeredOwners],
    };
  }

  adminCreateCustomLeague(
    input: {
      code: OfficialLeagueCode;
      name: string;
      shortName?: string;
      countryOrRegion: string;
      cricketFormat: 'T20' | 'T10';
      seasonLabel?: string;
      isRanked?: boolean;
      purseAmount?: number;
      currency?: string;
      minSquadSize?: number;
      maxSquadSize?: number;
      maxOverseas?: number;
      maxFranchises?: number;
      minHumanOwners?: number;
      description?: string;
    },
    actor: AdminUser,
  ): OfficialLeagueSeason {
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (!code || this.leagues.has(code)) {
      throw new Error('LEAGUE_CODE_INVALID_OR_EXISTS');
    }
    const now = new Date().toISOString();
    const minSquad = Math.max(2, Math.min(20, Math.round(input.minSquadSize ?? 15)));
    const maxSquad = Math.max(minSquad, Math.min(25, Math.round(input.maxSquadSize ?? 20)));
    const created: OfficialLeagueSeason = {
      id: `online-league-${code.toLowerCase()}-${Date.now().toString().slice(-4)}`,
      code,
      name: input.name.trim(),
      shortName: input.shortName?.trim() || code.slice(0, 6),
      countryOrRegion: input.countryOrRegion.trim() || 'International',
      cricketFormat: input.cricketFormat,
      tierLabel: 'Custom Official Circuit',
      accentHex: '#1E40AF',
      seasonCode: `${code}-S01`,
      seasonLabel: input.seasonLabel?.trim() || 'Online Season 01',
      status: 'registration_open',
      isRanked: input.isRanked ?? true,
      requiresOnline: true,
      maxFranchises: Math.max(2, Math.min(20, Math.round(input.maxFranchises ?? 8))),
      minHumanOwners: Math.max(
        1,
        Math.min(
          Math.max(2, Math.min(20, Math.round(input.maxFranchises ?? 8))),
          Math.round(input.minHumanOwners ?? 2),
        ),
      ),
      registeredUserIds: [],
      registeredOwners: [],
      registrationOpensAt: now,
      registrationClosesAt: null,
      seasonStartsAt: now,
      purseAmount: Math.max(
        500000,
        Math.min(50000000000, Math.round(input.purseAmount ?? (normalizeAuctionCurrency(input.currency) === 'INR' ? 1200000000 : 5000000))),
      ),
      currency: normalizeAuctionCurrency(input.currency, 'USD'),
      minSquadSize: minSquad,
      maxSquadSize: maxSquad,
      maxOverseas: Math.max(0, Math.min(maxSquad, Math.round(input.maxOverseas ?? 5))),
      activeAuctionRoomId: null,
      activeTournamentId: null,
      unavailableReason: null,
      description: input.description?.trim() || 'Admin-configured online competitive cricket league.',
      updatedAt: now,
    };
    this.leagues.set(code, created);

    arenaStore.recordAudit({
      actorAdminId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.roleName,
      action: 'ONLINE_LEAGUE_CREATED',
      targetType: 'online_league',
      targetId: created.id,
      severity: 'info',
      summary: `Created online league ${created.code} (${created.name}).`,
      metadata: { leagueCode: created.code },
    });

    return { ...created, registeredUserIds: [], registeredOwners: [] };
  }
}

export const onlineLeagueStore = new OnlineLeagueStore();
