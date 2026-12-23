import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateAge,
  calculatePlayerRatings,
  computeAgeCategory,
  CRICKET_COUNTRIES,
  DEFAULT_ROLE_WEIGHTS,
  normalizeAttributes,
  PLAYER_ROLES,
} from '../src/lib/ratingsEngine.ts';
import { buildCsvDocument, parseCsvText } from '../src/lib/csvUtils.ts';
import { isSupportedAuctionCurrency } from '../src/lib/auctionRules.ts';
import {
  isSupabaseConfigured,
  supabaseDeleteById,
  supabaseFetchAll,
  supabaseRest,
  supabaseUpsertBatched,
} from './supabaseClient.ts';
import type {
  AdminUser,
  BattingHand,
  BowlingArm,
  CsvImportJobRecord,
  CsvImportPreviewRow,
  DraftBatchStatus,
  OverseasClassification,
  PlayerAttributes,
  PlayerDraftBatch,
  PlayerDraftEntry,
  PlayerFormProfile,
  PlayerMarketProfile,
  PlayerPublicationStatus,
  PlayerRecord,
  PlayerRevisionEntry,
  PlayerRole,
  PlayerSeasonOverride,
  PlayerTier,
  PublicPlayerProfile,
  RatingWeightConfig,
  RoleRatingWeights,
} from '../src/types/domain.ts';

const UPLOAD_ROOT = process.env.VERCEL
  ? path.join('/tmp', 'uploads', 'player-photos')
  : path.resolve('uploads', 'player-photos');

const LOCAL_STORE_FILE = process.env.VERCEL
  ? path.join('/tmp', 'caa-player-store.json')
  : path.resolve('data', 'player-store.json');

export interface PlayerPersistenceResult {
  mode: 'supabase' | 'local-file' | 'memory';
  saved: boolean;
  count: number;
  error?: string;
}

export interface PlayerInputPayload {
  fullName: string;
  displayName: string;
  photoUrl?: string | null;
  dateOfBirth: string;
  nationality: string;
  countryOfOrigin: string;
  primaryRole: PlayerRole;
  secondaryRole?: string | null;
  battingHand: BattingHand;
  bowlingArm: BowlingArm;
  bowlingStyle: string;
  description?: string;
  biography?: string;
  isActive?: boolean;
  publicationStatus?: PlayerPublicationStatus;
  adminNotes?: string;
  attributes?: Partial<PlayerAttributes>;
  market?: Partial<PlayerMarketProfile>;
  form?: Partial<PlayerFormProfile>;
  eligibleLeagues?: string[];
  seasonOverrides?: PlayerSeasonOverride[];
}

export interface PlayerQueryFilters {
  search?: string;
  country?: string;
  role?: string;
  tier?: string;
  status?: string;
  minRating?: number;
  maxRating?: number;
  sortBy?: 'overallRating' | 'basePrice' | 'updatedAt' | 'fullName' | 'age';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

class PlayerDatabaseStore {
  private players = new Map<string, PlayerRecord>();
  private batches = new Map<string, Omit<PlayerDraftBatch, 'counts'>>();
  private draftEntries = new Map<string, PlayerDraftEntry>();
  private revisions: PlayerRevisionEntry[] = [];
  private importJobs: CsvImportJobRecord[] = [];
  private sequenceCounter = 1000;

  private ratingConfig: RatingWeightConfig = {
    versionTag: 'v1.0',
    roleWeights: JSON.parse(JSON.stringify(DEFAULT_ROLE_WEIGHTS)) as Record<
      PlayerRole,
      RoleRatingWeights
    >,
    updatedByEmail: null,
    updatedAt: new Date().toISOString(),
  };

  private lastHydratedAt = 0;
  private hydrationPromise: Promise<void> | null = null;
  private lastSupabaseError: string | null = null;
  private hasLoadedSupabaseRows = false;

  constructor() {
    if (!this.tryLoadFromLocalFile()) {
      this.seedDemoStarterRoster();
    }
  }

  getLastPersistenceError(): string | null {
    return this.lastSupabaseError;
  }

  private recalcSequenceCounter() {
    let maxSeq = 1000;
    for (const p of this.players.values()) {
      const m = /^CAA-(\d+)$/.exec(p.playerCode || '');
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    this.sequenceCounter = Math.max(this.sequenceCounter, maxSeq);
  }

  private tryLoadFromLocalFile(): boolean {
    if (isSupabaseConfigured()) return false;
    try {
      if (!fs.existsSync(LOCAL_STORE_FILE)) return false;
      const raw = fs.readFileSync(LOCAL_STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as {
        players?: PlayerRecord[];
        importJobs?: CsvImportJobRecord[];
        sequenceCounter?: number;
      };
      if (!Array.isArray(parsed.players) || parsed.players.length === 0) return false;
      this.players.clear();
      for (const p of parsed.players) {
        if (p && p.id) this.players.set(p.id, p);
      }
      if (Array.isArray(parsed.importJobs)) {
        this.importJobs = parsed.importJobs;
      }
      if (typeof parsed.sequenceCounter === 'number' && parsed.sequenceCounter > this.sequenceCounter) {
        this.sequenceCounter = parsed.sequenceCounter;
      }
      this.recalcSequenceCounter();
      return true;
    } catch {
      return false;
    }
  }

  private saveToLocalFile(): boolean {
    try {
      const dir = path.dirname(LOCAL_STORE_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${LOCAL_STORE_FILE}.tmp`;
      const payload = JSON.stringify({
        players: Array.from(this.players.values()),
        importJobs: this.importJobs.slice(0, 50),
        sequenceCounter: this.sequenceCounter,
        savedAt: new Date().toISOString(),
      });
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, LOCAL_STORE_FILE);
      return true;
    } catch {
      return false;
    }
  }

  private toSupabasePlayerRow(p: PlayerRecord): Record<string, unknown> {
    return {
      id: p.id,
      player_code: p.playerCode,
      full_name: p.fullName,
      display_name: p.displayName,
      photo_url: p.photoUrl ?? null,
      date_of_birth: p.dateOfBirth,
      nationality: p.nationality,
      country_of_origin: p.countryOfOrigin,
      primary_role: p.primaryRole,
      secondary_role: p.secondaryRole ?? null,
      batting_hand: p.battingHand,
      bowling_arm: p.bowlingArm,
      bowling_style: p.bowlingStyle || 'None',
      description: p.description ?? '',
      biography: p.biography ?? '',
      is_active: Boolean(p.isActive),
      publication_status: p.publicationStatus,
      is_demo_sample: Boolean(p.isDemoSample),
      admin_notes: p.adminNotes ?? '',
      rating_version: p.ratings.ratingVersion || 'v1.0',
      overall_rating: p.ratings.overallRating,
      batting_rating: p.ratings.battingRating,
      bowling_rating: p.ratings.bowlingRating,
      fielding_rating: p.ratings.fieldingRating,
      fitness_rating: p.ratings.fitnessRating,
      published_at: p.publishedAt ?? null,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
    };
  }

  private toSupabaseAttributesRow(p: PlayerRecord): Record<string, unknown> {
    const a = p.attributes;
    return {
      player_id: p.id,
      batting_skill: a.battingSkill,
      power_hitting: a.powerHitting,
      batting_consistency: a.battingConsistency,
      timing: a.timing,
      against_pace: a.againstPace,
      against_spin: a.againstSpin,
      finishing_ability: a.finishingAbility,
      running_between_wickets: a.runningBetweenWickets,
      bowling_skill: a.bowlingSkill,
      pace_or_spin_quality: a.paceOrSpinQuality,
      bowling_accuracy: a.bowlingAccuracy,
      swing: a.swing,
      seam: a.seam,
      variations: a.variations,
      yorker_ability: a.yorkerAbility,
      death_bowling: a.deathBowling,
      powerplay_bowling: a.powerplayBowling,
      economy_control: a.economyControl,
      wicket_taking_ability: a.wicketTakingAbility,
      fielding_skill: a.fieldingSkill,
      catching: a.catching,
      ground_fielding: a.groundFielding,
      throwing_accuracy: a.throwingAccuracy,
      wicketkeeping_skill: a.wicketkeepingSkill,
      fitness: a.fitness,
      stamina: a.stamina,
      experience: a.experience,
      pressure_handling: a.pressureHandling,
      leadership: a.leadership,
    };
  }

  private toSupabaseMarketRow(p: PlayerRecord): Record<string, unknown> {
    const m = p.market;
    return {
      player_id: p.id,
      base_price_amount: m.basePriceAmount,
      base_price_currency: (m.basePriceCurrency || 'USD').toUpperCase(),
      estimated_market_value: m.estimatedMarketValue,
      reserve_price: m.reservePrice ?? null,
      expected_auction_demand: m.expectedAuctionDemand,
      player_tier: m.playerTier,
      auction_available: Boolean(p.publicationStatus === 'published' && m.auctionAvailable),
      preferred_formats: Array.isArray(m.preferredFormats) && m.preferredFormats.length > 0 ? m.preferredFormats : ['T20'],
      overseas_classification: m.overseasClassification,
      contract_eligibility_note: m.contractEligibilityNote ?? '',
    };
  }

  private toSupabaseFormRow(p: PlayerRecord): Record<string, unknown> {
    const f = p.form;
    return {
      player_id: p.id,
      current_form: f.currentForm,
      recent_performance: f.recentPerformance,
      potential: f.potential,
      injury_risk: f.injuryRisk,
      fitness_condition: f.fitnessCondition,
      age_category: f.ageCategory,
      experience_level: f.experienceLevel,
      development_trajectory: f.developmentTrajectory,
      career_matches: f.careerMatches,
      career_runs: f.careerRuns,
      career_wickets: f.careerWickets,
      career_strike_rate: f.careerStrikeRate,
      career_economy: f.careerEconomy,
    };
  }

  async ensureHydrated(force = false): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const ttlMs = 30_000;
    if (!force && this.lastHydratedAt > 0 && Date.now() - this.lastHydratedAt < ttlMs) {
      return;
    }
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }

    this.hydrationPromise = (async () => {
      try {
        const [playerRows, attrRows, marketRows, formRows, jobRows] = await Promise.all([
          supabaseFetchAll<Record<string, unknown>>('players', '*'),
          supabaseFetchAll<Record<string, unknown>>('player_attributes', '*'),
          supabaseFetchAll<Record<string, unknown>>('player_market_profiles', '*'),
          supabaseFetchAll<Record<string, unknown>>('player_form_profiles', '*'),
          supabaseFetchAll<Record<string, unknown>>('player_import_jobs', '*').catch(() => []),
        ]);

        this.lastSupabaseError = null;
        this.lastHydratedAt = Date.now();

        if (playerRows.length > 0 || this.hasLoadedSupabaseRows) {
          this.hasLoadedSupabaseRows = playerRows.length > 0 || this.hasLoadedSupabaseRows;
          const attrsById = new Map(attrRows.map((r) => [String(r.player_id), r]));
          const marketById = new Map(marketRows.map((r) => [String(r.player_id), r]));
          const formById = new Map(formRows.map((r) => [String(r.player_id), r]));

          this.players.clear();
          for (const row of playerRows) {
            const id = String(row.id);
            const a = attrsById.get(id) ?? {};
            const m = marketById.get(id) ?? {};
            const f = formById.get(id) ?? {};
            const dob = String(row.date_of_birth ?? '1998-01-01').slice(0, 10);
            const role = (row.primary_role as PlayerRole) || 'Batter';
            const attributes = normalizeAttributes(
              {
                battingSkill: Number(a.batting_skill),
                powerHitting: Number(a.power_hitting),
                battingConsistency: Number(a.batting_consistency),
                timing: Number(a.timing),
                againstPace: Number(a.against_pace),
                againstSpin: Number(a.against_spin),
                finishingAbility: Number(a.finishing_ability),
                runningBetweenWickets: Number(a.running_between_wickets),
                bowlingSkill: Number(a.bowling_skill),
                paceOrSpinQuality: Number(a.pace_or_spin_quality),
                bowlingAccuracy: Number(a.bowling_accuracy),
                swing: Number(a.swing),
                seam: Number(a.seam),
                variations: Number(a.variations),
                yorkerAbility: Number(a.yorker_ability),
                deathBowling: Number(a.death_bowling),
                powerplayBowling: Number(a.powerplay_bowling),
                economyControl: Number(a.economy_control),
                wicketTakingAbility: Number(a.wicket_taking_ability),
                fieldingSkill: Number(a.fielding_skill),
                catching: Number(a.catching),
                groundFielding: Number(a.ground_fielding),
                throwingAccuracy: Number(a.throwing_accuracy),
                wicketkeepingSkill: Number(a.wicketkeeping_skill),
                fitness: Number(a.fitness),
                stamina: Number(a.stamina),
                experience: Number(a.experience),
                pressureHandling: Number(a.pressure_handling),
                leadership: Number(a.leadership),
              },
              role,
            );
            const age = calculateAge(dob);
            const computed = calculatePlayerRatings(role, attributes, this.ratingConfig);
            const record: PlayerRecord = {
              id,
              playerCode: String(row.player_code ?? `CAA-${id.slice(0, 4).toUpperCase()}`),
              fullName: String(row.full_name ?? ''),
              displayName: String(row.display_name ?? row.full_name ?? ''),
              photoUrl: row.photo_url ? String(row.photo_url) : null,
              dateOfBirth: dob,
              age,
              nationality: String(row.nationality ?? 'India'),
              countryOfOrigin: String(row.country_of_origin ?? row.nationality ?? 'India'),
              primaryRole: role,
              secondaryRole: row.secondary_role ? String(row.secondary_role) : null,
              battingHand: (row.batting_hand as BattingHand) || 'Right-handed',
              bowlingArm: (row.bowling_arm as BowlingArm) || 'None',
              bowlingStyle: String(row.bowling_style ?? 'None'),
              description: String(row.description ?? ''),
              biography: String(row.biography ?? ''),
              isActive: Boolean(row.is_active ?? true),
              publicationStatus: (row.publication_status as PlayerPublicationStatus) || 'draft',
              isDemoSample: Boolean(row.is_demo_sample ?? false),
              adminNotes: String(row.admin_notes ?? ''),
              ratings: {
                overallRating: Number.isFinite(Number(row.overall_rating)) && Number(row.overall_rating) > 0
                  ? Number(row.overall_rating)
                  : computed.overallRating,
                battingRating: Number.isFinite(Number(row.batting_rating)) ? Number(row.batting_rating) : computed.battingRating,
                bowlingRating: Number.isFinite(Number(row.bowling_rating)) ? Number(row.bowling_rating) : computed.bowlingRating,
                fieldingRating: Number.isFinite(Number(row.fielding_rating)) ? Number(row.fielding_rating) : computed.fieldingRating,
                fitnessRating: Number.isFinite(Number(row.fitness_rating)) ? Number(row.fitness_rating) : computed.fitnessRating,
                ratingVersion: String(row.rating_version ?? computed.ratingVersion),
                warnings: computed.warnings,
              },
              attributes,
              market: {
                basePriceAmount: Number(m.base_price_amount ?? 200000),
                basePriceCurrency: String(m.base_price_currency ?? 'USD'),
                estimatedMarketValue: Number(m.estimated_market_value ?? m.base_price_amount ?? 400000),
                reservePrice: m.reserve_price !== null && m.reserve_price !== undefined ? Number(m.reserve_price) : null,
                expectedAuctionDemand: (m.expected_auction_demand as PlayerMarketProfile['expectedAuctionDemand']) || 'Moderate',
                playerTier: (m.player_tier as PlayerTier) || 'Standard',
                auctionAvailable: Boolean(m.auction_available ?? false),
                preferredFormats: Array.isArray(m.preferred_formats) ? (m.preferred_formats as string[]) : ['T20'],
                overseasClassification: (m.overseas_classification as OverseasClassification) || 'Domestic',
                contractEligibilityNote: String(m.contract_eligibility_note ?? ''),
              },
              form: {
                currentForm: Number(f.current_form ?? 60),
                recentPerformance: Number(f.recent_performance ?? 60),
                potential: Number(f.potential ?? 70),
                injuryRisk: (f.injury_risk as PlayerFormProfile['injuryRisk']) || 'Low',
                fitnessCondition: (f.fitness_condition as PlayerFormProfile['fitnessCondition']) || 'Match Fit',
                ageCategory: String(f.age_category ?? computeAgeCategory(age)),
                experienceLevel: String(f.experience_level ?? 'Franchise Regular'),
                developmentTrajectory: String(f.development_trajectory ?? 'Steady'),
                careerMatches: Number(f.career_matches ?? 0),
                careerRuns: Number(f.career_runs ?? 0),
                careerWickets: Number(f.career_wickets ?? 0),
                careerStrikeRate: Number(f.career_strike_rate ?? 0),
                careerEconomy: Number(f.career_economy ?? 0),
              },
              eligibleLeagues: ['AUS', 'IND', 'IPL'],
              seasonOverrides: [],
              createdByEmail: null,
              updatedByEmail: null,
              publishedAt: row.published_at ? String(row.published_at) : null,
              createdAt: String(row.created_at ?? new Date().toISOString()),
              updatedAt: String(row.updated_at ?? new Date().toISOString()),
            };
            this.players.set(id, record);
          }
          this.recalcSequenceCounter();
        }

        if (jobRows.length > 0) {
          this.importJobs = jobRows
            .map((j) => ({
              id: String(j.id),
              actorEmail: String(j.actor_email ?? 'admin@local'),
              batchId: j.batch_id ? String(j.batch_id) : null,
              fileName: String(j.file_name ?? 'import.csv'),
              totalRows: Number(j.total_rows ?? 0),
              createdCount: Number(j.created_count ?? 0),
              duplicateCount: Number(j.duplicate_count ?? 0),
              errorCount: Number(j.error_count ?? 0),
              createdAt: String(j.created_at ?? new Date().toISOString()),
            }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }
      } catch (err) {
        this.lastSupabaseError = err instanceof Error ? err.message : String(err);
        console.error('[playerStore] Supabase hydration failed:', this.lastSupabaseError);
      } finally {
        this.hydrationPromise = null;
      }
    })();

    return this.hydrationPromise;
  }

  async syncPlayersToSupabase(
    players: PlayerRecord[],
    job?: CsvImportJobRecord,
  ): Promise<PlayerPersistenceResult> {
    if (!isSupabaseConfigured()) {
      const savedLocal = this.saveToLocalFile();
      return {
        mode: savedLocal ? 'local-file' : 'memory',
        saved: savedLocal,
        count: players.length,
        error: 'Supabase environment variables (NEXT_PUBLIC_OG_SUPABASE_URL / OG_SUPABASE_SERVICE_ROLE_KEY or OG_SUPABASE_SECRET_KEY) are not configured on this server.',
      };
    }

    try {
      if (players.length > 0) {
        await supabaseUpsertBatched(
          'players',
          players.map((p) => this.toSupabasePlayerRow(p)),
          'id',
          100,
        );
        await Promise.all([
          supabaseUpsertBatched(
            'player_attributes',
            players.map((p) => this.toSupabaseAttributesRow(p)),
            'player_id',
            100,
          ),
          supabaseUpsertBatched(
            'player_market_profiles',
            players.map((p) => this.toSupabaseMarketRow(p)),
            'player_id',
            100,
          ),
          supabaseUpsertBatched(
            'player_form_profiles',
            players.map((p) => this.toSupabaseFormRow(p)),
            'player_id',
            100,
          ),
        ]);
      }

      if (job) {
        await supabaseRest('player_import_jobs', {
          method: 'POST',
          prefer: 'return=minimal',
          body: {
            id: job.id,
            actor_email: job.actorEmail,
            batch_id: null,
            file_name: job.fileName,
            total_rows: job.totalRows,
            created_count: job.createdCount,
            duplicate_count: job.duplicateCount,
            error_count: job.errorCount,
            status: job.errorCount > 0 && job.createdCount === 0 ? 'failed' : 'completed',
            created_at: job.createdAt,
          },
        }).catch((err) => {
          console.warn('[playerStore] Warning saving player_import_jobs row:', err);
        });
      }

      this.hasLoadedSupabaseRows = true;
      this.lastHydratedAt = Date.now();
      this.lastSupabaseError = null;
      return {
        mode: 'supabase',
        saved: true,
        count: players.length,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastSupabaseError = message;
      console.error('[playerStore] Supabase sync failed:', message);
      return {
        mode: 'supabase',
        saved: false,
        count: 0,
        error: message,
      };
    }
  }

  async deletePlayerFromSupabase(id: string): Promise<PlayerPersistenceResult> {
    if (!isSupabaseConfigured()) {
      const savedLocal = this.saveToLocalFile();
      return {
        mode: savedLocal ? 'local-file' : 'memory',
        saved: savedLocal,
        count: 1,
      };
    }
    try {
      await supabaseDeleteById('players', 'id', id);
      this.lastHydratedAt = Date.now();
      this.lastSupabaseError = null;
      return { mode: 'supabase', saved: true, count: 1 };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastSupabaseError = message;
      console.error('[playerStore] Supabase delete failed:', message);
      return { mode: 'supabase', saved: false, count: 0, error: message };
    }
  }

  getPlayersByIds(ids: string[]): PlayerRecord[] {
    const out: PlayerRecord[] = [];
    for (const id of ids) {
      const p = this.players.get(id);
      if (p) out.push(p);
    }
    return out;
  }

  getAllPlayers(): PlayerRecord[] {
    return Array.from(this.players.values());
  }

  hasSupabaseRows(): boolean {
    return this.hasLoadedSupabaseRows;
  }

  private nextPlayerCode(): string {
    this.sequenceCounter += 1;
    return `CAA-${this.sequenceCounter}`;
  }

  private nextBatchCode(): string {
    const num = this.batches.size + 1;
    return `BATCH-${String(num).padStart(3, '0')}`;
  }

  private ensureUploadDir() {
    if (!fs.existsSync(UPLOAD_ROOT)) {
      fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    }
  }

  savePlayerPhoto(base64DataUrl: string): { photoUrl: string; byteSize: number; mimeType: string } {
    if (typeof base64DataUrl !== 'string') {
      throw new Error('INVALID_IMAGE_DATA');
    }
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      base64DataUrl.trim(),
    );
    if (!match) {
      throw new Error('UNSUPPORTED_IMAGE_FORMAT');
    }

    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      throw new Error('IMAGE_SIZE_LIMIT');
    }

    // Verify magic bytes for PNG / JPEG / WEBP
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    if ((mimeType === 'image/png' && !isPng) || (mimeType === 'image/jpeg' && !isJpeg) || (mimeType === 'image/webp' && !isWebp)) {
      throw new Error('INVALID_IMAGE_SIGNATURE');
    }

    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const filename = `player_${crypto.randomUUID()}.${ext}`;

    this.ensureUploadDir();
    const resolved = path.resolve(UPLOAD_ROOT, filename);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
      throw new Error('INVALID_UPLOAD_PATH');
    }

    fs.writeFileSync(resolved, buffer);
    return {
      photoUrl: `/api/uploads/player-photos/${filename}`,
      byteSize: buffer.length,
      mimeType,
    };
  }

  resolvePhotoFile(filename: string): string | null {
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      return null;
    }
    const resolved = path.resolve(UPLOAD_ROOT, filename);
    if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolved)) {
      return null;
    }
    return resolved;
  }

  private recordRevision(entry: Omit<PlayerRevisionEntry, 'id' | 'createdAt'>) {
    this.revisions.unshift({
      ...entry,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
    if (this.revisions.length > 800) {
      this.revisions.length = 800;
    }
  }

  private hasDuplicateIdentity(
    fullName: string,
    dateOfBirth: string,
    nationality: string,
    excludeId?: string,
  ): boolean {
    const normName = fullName.trim().toLowerCase();
    const normNat = nationality.trim().toLowerCase();
    const normDob = dateOfBirth.trim();
    for (const p of this.players.values()) {
      if (excludeId && p.id === excludeId) continue;
      if (
        p.fullName.trim().toLowerCase() === normName &&
        p.dateOfBirth === normDob &&
        p.nationality.trim().toLowerCase() === normNat
      ) {
        return true;
      }
    }
    return false;
  }

  private buildPlayerRecord(
    input: PlayerInputPayload,
    existing?: PlayerRecord,
    actorEmail?: string,
  ): PlayerRecord {
    const now = new Date().toISOString();
    const age = calculateAge(input.dateOfBirth);
    const attributes = normalizeAttributes(input.attributes, input.primaryRole);
    const ratings = calculatePlayerRatings(input.primaryRole, input.attributes ?? attributes, this.ratingConfig);

    const status: PlayerPublicationStatus = input.publicationStatus ?? existing?.publicationStatus ?? 'draft';

    const market: PlayerMarketProfile = {
      basePriceAmount: Math.max(0, Number(input.market?.basePriceAmount ?? existing?.market.basePriceAmount ?? 200000)),
      basePriceCurrency: input.market?.basePriceCurrency ?? existing?.market.basePriceCurrency ?? 'USD',
      estimatedMarketValue: Math.max(
        0,
        Number(input.market?.estimatedMarketValue ?? existing?.market.estimatedMarketValue ?? 400000),
      ),
      reservePrice:
        input.market?.reservePrice !== undefined
          ? input.market.reservePrice
          : existing?.market.reservePrice ?? null,
      expectedAuctionDemand:
        input.market?.expectedAuctionDemand ?? existing?.market.expectedAuctionDemand ?? 'Moderate',
      playerTier: input.market?.playerTier ?? existing?.market.playerTier ?? 'Standard',
      auctionAvailable:
        status === 'published'
          ? Boolean(input.market?.auctionAvailable ?? existing?.market.auctionAvailable ?? false)
          : false,
      preferredFormats:
        input.market?.preferredFormats && input.market.preferredFormats.length > 0
          ? input.market.preferredFormats
          : existing?.market.preferredFormats ?? ['T20'],
      overseasClassification:
        input.market?.overseasClassification ?? existing?.market.overseasClassification ?? 'Domestic',
      contractEligibilityNote:
        input.market?.contractEligibilityNote ?? existing?.market.contractEligibilityNote ?? '',
    };

    const form: PlayerFormProfile = {
      currentForm: Math.max(0, Math.min(100, Math.round(Number(input.form?.currentForm ?? existing?.form.currentForm ?? 65)))),
      recentPerformance: Math.max(
        0,
        Math.min(100, Math.round(Number(input.form?.recentPerformance ?? existing?.form.recentPerformance ?? 64))),
      ),
      potential: Math.max(0, Math.min(100, Math.round(Number(input.form?.potential ?? existing?.form.potential ?? 75)))),
      injuryRisk: input.form?.injuryRisk ?? existing?.form.injuryRisk ?? 'Low',
      fitnessCondition: input.form?.fitnessCondition ?? existing?.form.fitnessCondition ?? 'Match Fit',
      ageCategory: computeAgeCategory(age),
      experienceLevel:
        input.form?.experienceLevel ??
        existing?.form.experienceLevel ??
        (attributes.experience >= 80 ? 'International Veteran' : attributes.experience >= 60 ? 'Franchise Regular' : 'Emerging Prospect'),
      developmentTrajectory:
        input.form?.developmentTrajectory ??
        existing?.form.developmentTrajectory ??
        (age <= 24 ? 'Ascending' : age <= 31 ? 'Peak Window' : 'Experienced Anchor'),
      careerMatches: Math.max(0, Math.round(Number(input.form?.careerMatches ?? existing?.form.careerMatches ?? 0))),
      careerRuns: Math.max(0, Math.round(Number(input.form?.careerRuns ?? existing?.form.careerRuns ?? 0))),
      careerWickets: Math.max(0, Math.round(Number(input.form?.careerWickets ?? existing?.form.careerWickets ?? 0))),
      careerStrikeRate: Math.max(0, Number(input.form?.careerStrikeRate ?? existing?.form.careerStrikeRate ?? 0)),
      careerEconomy: Math.max(0, Number(input.form?.careerEconomy ?? existing?.form.careerEconomy ?? 0)),
    };

    const publishedAt =
      status === 'published'
        ? existing?.publishedAt ?? now
        : existing?.publishedAt ?? null;

    return {
      id: existing?.id ?? crypto.randomUUID(),
      playerCode: existing?.playerCode ?? this.nextPlayerCode(),
      fullName: input.fullName.trim(),
      displayName: input.displayName.trim(),
      photoUrl: input.photoUrl !== undefined ? input.photoUrl : existing?.photoUrl ?? null,
      dateOfBirth: input.dateOfBirth,
      age,
      nationality: input.nationality.trim(),
      countryOfOrigin: input.countryOfOrigin.trim(),
      primaryRole: input.primaryRole,
      secondaryRole: input.secondaryRole !== undefined ? input.secondaryRole : existing?.secondaryRole ?? null,
      battingHand: input.battingHand,
      bowlingArm: input.bowlingArm,
      bowlingStyle: input.bowlingStyle,
      description: (input.description ?? existing?.description ?? '').trim(),
      biography: (input.biography ?? existing?.biography ?? '').trim(),
      isActive: input.isActive !== undefined ? input.isActive : existing?.isActive ?? true,
      publicationStatus: status,
      isDemoSample: existing?.isDemoSample ?? false,
      adminNotes: (input.adminNotes ?? existing?.adminNotes ?? '').trim(),
      ratings,
      attributes,
      market,
      form,
      eligibleLeagues: input.eligibleLeagues ?? existing?.eligibleLeagues ?? ['AUS', 'IND'],
      seasonOverrides: input.seasonOverrides ?? existing?.seasonOverrides ?? [],
      createdByEmail: existing?.createdByEmail ?? actorEmail ?? null,
      updatedByEmail: actorEmail ?? existing?.updatedByEmail ?? null,
      publishedAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }

  // ---- Rating Configuration ----
  getRatingConfig(): RatingWeightConfig {
    return this.ratingConfig;
  }

  updateRatingConfig(
    roleWeights: Record<PlayerRole, RoleRatingWeights>,
    actor: AdminUser,
  ): RatingWeightConfig {
    const currentNum = Number.parseFloat(this.ratingConfig.versionTag.replace(/^v/, '')) || 1.0;
    const nextVersion = `v${(currentNum + 0.1).toFixed(1)}`;
    this.ratingConfig = {
      versionTag: nextVersion,
      roleWeights,
      updatedByEmail: actor.email,
      updatedAt: new Date().toISOString(),
    };

    // Recalculate all players immediately with the new versioned weights
    for (const [id, player] of this.players.entries()) {
      const updatedRatings = calculatePlayerRatings(
        player.primaryRole,
        player.attributes,
        this.ratingConfig,
      );
      this.players.set(id, {
        ...player,
        ratings: updatedRatings,
        updatedAt: new Date().toISOString(),
      });
    }

    return this.ratingConfig;
  }

  // ---- Admin Player Queries & Mutations ----
  getSummaryCounts() {
    let total = 0;
    let published = 0;
    let draft = 0;
    let pendingReview = 0;
    let approved = 0;
    let rejected = 0;
    let archived = 0;

    for (const p of this.players.values()) {
      total += 1;
      if (p.publicationStatus === 'published') published += 1;
      else if (p.publicationStatus === 'draft') draft += 1;
      else if (p.publicationStatus === 'pending_review') pendingReview += 1;
      else if (p.publicationStatus === 'approved') approved += 1;
      else if (p.publicationStatus === 'rejected') rejected += 1;
      else if (p.publicationStatus === 'archived') archived += 1;
    }

    return {
      total,
      published,
      draft,
      pendingReview,
      approved,
      rejected,
      archived,
      totalDraftBatches: this.batches.size,
    };
  }

  queryAdminPlayers(filters: PlayerQueryFilters) {
    const search = filters.search?.trim().toLowerCase() ?? '';
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, Math.min(50, filters.pageSize ?? 12));

    const filtered = Array.from(this.players.values()).filter((p) => {
      if (search) {
        const hay = `${p.fullName} ${p.displayName} ${p.playerCode} ${p.nationality}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (filters.country && filters.country !== 'all' && p.nationality !== filters.country) {
        return false;
      }
      if (filters.role && filters.role !== 'all' && p.primaryRole !== filters.role) {
        return false;
      }
      if (filters.tier && filters.tier !== 'all' && p.market.playerTier !== filters.tier) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && p.publicationStatus !== filters.status) {
        return false;
      }
      if (filters.minRating !== undefined && p.ratings.overallRating < filters.minRating) {
        return false;
      }
      if (filters.maxRating !== undefined && p.ratings.overallRating > filters.maxRating) {
        return false;
      }
      return true;
    });

    const sortBy = filters.sortBy ?? 'updatedAt';
    const dir = filters.sortDir === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (sortBy === 'overallRating') return (a.ratings.overallRating - b.ratings.overallRating) * dir;
      if (sortBy === 'basePrice') return (a.market.basePriceAmount - b.market.basePriceAmount) * dir;
      if (sortBy === 'age') return (a.age - b.age) * dir;
      if (sortBy === 'fullName') return a.fullName.localeCompare(b.fullName) * dir;
      return a.updatedAt.localeCompare(b.updatedAt) * dir;
    });

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;

    return {
      items: filtered.slice(offset, offset + pageSize),
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
      },
      counts: this.getSummaryCounts(),
    };
  }

  getPlayerDetail(id: string): { player: PlayerRecord; revisions: PlayerRevisionEntry[] } | null {
    const player = this.players.get(id);
    if (!player) return null;
    const revisions = this.revisions.filter((r) => r.playerId === id).slice(0, 30);
    return { player, revisions };
  }

  createPlayer(payload: PlayerInputPayload, actor: AdminUser): PlayerRecord {
    if (this.hasDuplicateIdentity(payload.fullName, payload.dateOfBirth, payload.nationality)) {
      throw new Error('DUPLICATE_PLAYER_IDENTITY');
    }
    const created = this.buildPlayerRecord(payload, undefined, actor.email);
    this.players.set(created.id, created);
    this.recordRevision({
      playerId: created.id,
      batchId: null,
      actorEmail: actor.email,
      action: 'PLAYER_CREATED',
      previousStatus: null,
      newStatus: created.publicationStatus,
      summary: `Created ${created.fullName} (${created.primaryRole}) as ${created.publicationStatus}.`,
    });
    return created;
  }

  updatePlayer(id: string, payload: Partial<PlayerInputPayload>, actor: AdminUser): PlayerRecord | null {
    const existing = this.players.get(id);
    if (!existing) return null;

    const nextFullName = payload.fullName ?? existing.fullName;
    const nextDob = payload.dateOfBirth ?? existing.dateOfBirth;
    const nextNat = payload.nationality ?? existing.nationality;

    if (this.hasDuplicateIdentity(nextFullName, nextDob, nextNat, id)) {
      throw new Error('DUPLICATE_PLAYER_IDENTITY');
    }

    const merged: PlayerInputPayload = {
      fullName: nextFullName,
      displayName: payload.displayName ?? existing.displayName,
      photoUrl: payload.photoUrl !== undefined ? payload.photoUrl : existing.photoUrl,
      dateOfBirth: nextDob,
      nationality: nextNat,
      countryOfOrigin: payload.countryOfOrigin ?? existing.countryOfOrigin,
      primaryRole: payload.primaryRole ?? existing.primaryRole,
      secondaryRole: payload.secondaryRole !== undefined ? payload.secondaryRole : existing.secondaryRole,
      battingHand: payload.battingHand ?? existing.battingHand,
      bowlingArm: payload.bowlingArm ?? existing.bowlingArm,
      bowlingStyle: payload.bowlingStyle ?? existing.bowlingStyle,
      description: payload.description ?? existing.description,
      biography: payload.biography ?? existing.biography,
      isActive: payload.isActive !== undefined ? payload.isActive : existing.isActive,
      publicationStatus: payload.publicationStatus ?? existing.publicationStatus,
      adminNotes: payload.adminNotes ?? existing.adminNotes,
      attributes: payload.attributes ? { ...existing.attributes, ...payload.attributes } : existing.attributes,
      market: payload.market ? { ...existing.market, ...payload.market } : existing.market,
      form: payload.form ? { ...existing.form, ...payload.form } : existing.form,
      eligibleLeagues: payload.eligibleLeagues ?? existing.eligibleLeagues,
      seasonOverrides: payload.seasonOverrides ?? existing.seasonOverrides,
    };

    const updated = this.buildPlayerRecord(merged, existing, actor.email);
    this.players.set(id, updated);

    // Synchronize draft entries if status transitioned
    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.playerId === id && entry.draftStatus !== updated.publicationStatus) {
        this.draftEntries.set(entryId, {
          ...entry,
          draftStatus: updated.publicationStatus,
          updatedAt: updated.updatedAt,
        });
      }
    }

    this.recordRevision({
      playerId: id,
      batchId: null,
      actorEmail: actor.email,
      action:
        existing.publicationStatus !== updated.publicationStatus
          ? 'PLAYER_STATUS_CHANGED'
          : 'PLAYER_UPDATED',
      previousStatus: existing.publicationStatus,
      newStatus: updated.publicationStatus,
      summary:
        existing.publicationStatus !== updated.publicationStatus
          ? `Updated ${updated.fullName} status from ${existing.publicationStatus} to ${updated.publicationStatus}.`
          : `Updated profile & attributes for ${updated.fullName} (OVR ${updated.ratings.overallRating}).`,
    });

    return updated;
  }

  duplicatePlayer(id: string, actor: AdminUser): PlayerRecord | null {
    const existing = this.players.get(id);
    if (!existing) return null;

    const copyName = `${existing.fullName} (Copy)`;
    const copyDisplay = `${existing.displayName} (Copy)`;
    const duplicated = this.buildPlayerRecord(
      {
        ...existing,
        fullName: copyName,
        displayName: copyDisplay,
        publicationStatus: 'draft',
        isActive: true,
        adminNotes: `Duplicated from ${existing.playerCode}. ${existing.adminNotes}`.trim(),
      },
      undefined,
      actor.email,
    );
    duplicated.isDemoSample = false;
    this.players.set(duplicated.id, duplicated);
    this.recordRevision({
      playerId: duplicated.id,
      batchId: null,
      actorEmail: actor.email,
      action: 'PLAYER_DUPLICATED',
      previousStatus: null,
      newStatus: 'draft',
      summary: `Duplicated ${existing.playerCode} into draft ${duplicated.playerCode}.`,
    });
    return duplicated;
  }

  bulkUpdateStatus(
    playerIds: string[],
    targetStatus: PlayerPublicationStatus,
    actor: AdminUser,
  ): number {
    let updatedCount = 0;
    for (const id of playerIds) {
      const existing = this.players.get(id);
      if (!existing) continue;
      if (existing.publicationStatus === targetStatus) continue;
      const updated = this.updatePlayer(
        id,
        {
          publicationStatus: targetStatus,
          isActive: targetStatus === 'archived' ? false : true,
        },
        actor,
      );
      if (updated) updatedCount += 1;
    }
    return updatedCount;
  }

  deletePlayer(id: string): PlayerRecord | null {
    const existing = this.players.get(id);
    if (!existing) return null;
    this.players.delete(id);
    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.playerId === id) {
        this.draftEntries.delete(entryId);
      }
    }
    return existing;
  }

  // ---- Draft Batch Management ----
  private buildBatchView(raw: Omit<PlayerDraftBatch, 'counts'>): PlayerDraftBatch {
    const entries = Array.from(this.draftEntries.values()).filter((e) => e.batchId === raw.id);
    const counts = {
      total: entries.length,
      draft: 0,
      pendingReview: 0,
      approved: 0,
      rejected: 0,
      published: 0,
      archived: 0,
    };
    for (const e of entries) {
      if (e.draftStatus === 'draft') counts.draft += 1;
      else if (e.draftStatus === 'pending_review') counts.pendingReview += 1;
      else if (e.draftStatus === 'approved') counts.approved += 1;
      else if (e.draftStatus === 'rejected') counts.rejected += 1;
      else if (e.draftStatus === 'published') counts.published += 1;
      else if (e.draftStatus === 'archived') counts.archived += 1;
    }
    return { ...raw, counts };
  }

  listDraftBatches(): PlayerDraftBatch[] {
    return Array.from(this.batches.values())
      .map((b) => this.buildBatchView(b))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getDraftBatchDetail(batchId: string): { batch: PlayerDraftBatch; entries: PlayerDraftEntry[] } | null {
    const raw = this.batches.get(batchId);
    if (!raw) return null;
    const entries = Array.from(this.draftEntries.values())
      .filter((e) => e.batchId === batchId)
      .map((e) => ({
        ...e,
        player: this.players.get(e.playerId),
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      batch: this.buildBatchView(raw),
      entries,
    };
  }

  createDraftBatch(
    input: {
      batchName: string;
      description?: string;
      associatedLeague?: string;
      associatedSeason?: string;
    },
    actor: AdminUser,
  ): PlayerDraftBatch {
    const now = new Date().toISOString();
    const raw: Omit<PlayerDraftBatch, 'counts'> = {
      id: crypto.randomUUID(),
      batchCode: this.nextBatchCode(),
      batchName: input.batchName.trim(),
      description: (input.description ?? '').trim(),
      associatedLeague: (input.associatedLeague ?? 'Global').trim(),
      associatedSeason: (input.associatedSeason ?? 'Season I').trim(),
      status: 'draft',
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    };
    this.batches.set(raw.id, raw);
    return this.buildBatchView(raw);
  }

  updateDraftBatch(
    batchId: string,
    patch: {
      batchName?: string;
      description?: string;
      associatedLeague?: string;
      associatedSeason?: string;
      status?: DraftBatchStatus;
    },
  ): PlayerDraftBatch | null {
    const existing = this.batches.get(batchId);
    if (!existing) return null;
    const updated: Omit<PlayerDraftBatch, 'counts'> = {
      ...existing,
      batchName: patch.batchName !== undefined ? patch.batchName.trim() : existing.batchName,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      associatedLeague:
        patch.associatedLeague !== undefined ? patch.associatedLeague.trim() : existing.associatedLeague,
      associatedSeason:
        patch.associatedSeason !== undefined ? patch.associatedSeason.trim() : existing.associatedSeason,
      status: patch.status ?? existing.status,
      updatedAt: new Date().toISOString(),
    };
    this.batches.set(batchId, updated);
    return this.buildBatchView(updated);
  }

  addPlayersToBatch(batchId: string, playerIds: string[], actor: AdminUser): number {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error('BATCH_NOT_FOUND');

    let added = 0;
    const now = new Date().toISOString();
    for (const playerId of playerIds) {
      const player = this.players.get(playerId);
      if (!player) continue;
      const alreadyInBatch = Array.from(this.draftEntries.values()).some(
        (e) => e.batchId === batchId && e.playerId === playerId,
      );
      if (alreadyInBatch) continue;

      const entry: PlayerDraftEntry = {
        id: crypto.randomUUID(),
        batchId,
        playerId,
        draftStatus: player.publicationStatus,
        rejectionReason: '',
        adminNotes: player.adminNotes,
        reviewedByEmail: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.draftEntries.set(entry.id, entry);
      this.recordRevision({
        playerId,
        batchId,
        actorEmail: actor.email,
        action: 'ADDED_TO_DRAFT_BATCH',
        previousStatus: player.publicationStatus,
        newStatus: player.publicationStatus,
        summary: `Added ${player.fullName} to draft batch "${batch.batchName}".`,
      });
      added += 1;
    }

    batch.updatedAt = now;
    return added;
  }

  reviewDraftEntry(
    batchId: string,
    entryId: string,
    decision: 'submit_review' | 'approve' | 'reject' | 'resubmit',
    options: { rejectionReason?: string; adminNotes?: string },
    actor: AdminUser,
  ): PlayerDraftEntry {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error('BATCH_NOT_FOUND');
    const entry = this.draftEntries.get(entryId);
    if (!entry || entry.batchId !== batchId) throw new Error('ENTRY_NOT_FOUND');
    const player = this.players.get(entry.playerId);
    if (!player) throw new Error('PLAYER_NOT_FOUND');

    if (decision === 'reject' && (!options.rejectionReason || options.rejectionReason.trim().length < 4)) {
      throw new Error('REJECTION_REASON_REQUIRED');
    }

    const prevStatus = entry.draftStatus;
    let nextStatus: PlayerPublicationStatus = entry.draftStatus;
    if (decision === 'submit_review' || decision === 'resubmit') nextStatus = 'pending_review';
    else if (decision === 'approve') nextStatus = 'approved'; // NEVER auto-publishes
    else if (decision === 'reject') nextStatus = 'rejected';

    const now = new Date().toISOString();
    const updatedEntry: PlayerDraftEntry = {
      ...entry,
      draftStatus: nextStatus,
      rejectionReason: decision === 'reject' ? options.rejectionReason!.trim() : decision === 'approve' ? '' : entry.rejectionReason,
      adminNotes: options.adminNotes !== undefined ? options.adminNotes.trim() : entry.adminNotes,
      reviewedByEmail: actor.email,
      reviewedAt: now,
      updatedAt: now,
    };
    this.draftEntries.set(entryId, updatedEntry);

    this.players.set(player.id, {
      ...player,
      publicationStatus: nextStatus,
      adminNotes: updatedEntry.adminNotes,
      updatedByEmail: actor.email,
      updatedAt: now,
    });

    if (nextStatus === 'pending_review' && batch.status === 'draft') {
      batch.status = 'pending_review';
    }
    batch.updatedAt = now;

    this.recordRevision({
      playerId: player.id,
      batchId,
      actorEmail: actor.email,
      action: `DRAFT_${decision.toUpperCase()}`,
      previousStatus: prevStatus,
      newStatus: nextStatus,
      summary:
        decision === 'reject'
          ? `Rejected ${player.fullName}: ${updatedEntry.rejectionReason}`
          : decision === 'approve'
            ? `Approved ${player.fullName} (awaiting explicit publication).`
            : `Submitted ${player.fullName} for review.`,
    });

    return {
      ...updatedEntry,
      player: this.players.get(player.id),
    };
  }

  publishApprovedInBatch(batchId: string, actor: AdminUser): { publishedCount: number; batch: PlayerDraftBatch } {
    const batch = this.batches.get(batchId);
    if (!batch) throw new Error('BATCH_NOT_FOUND');

    const now = new Date().toISOString();
    let publishedCount = 0;

    for (const [entryId, entry] of this.draftEntries.entries()) {
      if (entry.batchId !== batchId) continue;
      if (entry.draftStatus !== 'approved') continue;

      const player = this.players.get(entry.playerId);
      if (!player) continue;

      this.draftEntries.set(entryId, {
        ...entry,
        draftStatus: 'published',
        updatedAt: now,
      });

      this.players.set(player.id, {
        ...player,
        publicationStatus: 'published',
        isActive: true,
        publishedAt: player.publishedAt ?? now,
        updatedByEmail: actor.email,
        updatedAt: now,
      });

      this.recordRevision({
        playerId: player.id,
        batchId,
        actorEmail: actor.email,
        action: 'PLAYER_PUBLISHED',
        previousStatus: 'approved',
        newStatus: 'published',
        summary: `Explicitly published ${player.fullName} from batch "${batch.batchName}".`,
      });
      publishedCount += 1;
    }

    if (publishedCount > 0) {
      batch.status = 'published';
      batch.updatedAt = now;
    }

    return {
      publishedCount,
      batch: this.buildBatchView(batch),
    };
  }

  // ---- CSV Import & Export ----
  previewCsvImport(
    csvText: string,
    columnMapping?: Record<string, string>,
  ): { headers: string[]; rows: CsvImportPreviewRow[]; summary: { total: number; valid: number; duplicates: number; errors: number } } {
    const { headers, rows } = parseCsvText(csvText);
    const seenKeys = new Set<string>();
    const previewRows: CsvImportPreviewRow[] = [];

    const resolveCol = (row: string[], targetField: string): string => {
      const sourceHeader = columnMapping?.[targetField] || targetField;
      const idx = headers.findIndex((h) => h.toLowerCase() === sourceHeader.toLowerCase());
      return idx >= 0 ? (row[idx] ?? '').trim() : '';
    };

    const parseAttr = (raw: string, fallback: number, label: string, errs: string[]): number => {
      if (raw === '') return fallback;
      const n = Number(raw);
      if (Number.isNaN(n) || n < 0 || n > 100) {
        errs.push(`${label} must be 0–100 (got "${raw}")`);
        return fallback;
      }
      return Math.round(n);
    };

    rows.forEach((rawRow, idx) => {
      const errors: string[] = [];
      const rowNumber = idx + 2; // 1-indexed including header

      const fullName = resolveCol(rawRow, 'full_name');
      const displayName = resolveCol(rawRow, 'display_name') || fullName;
      const dateOfBirth = resolveCol(rawRow, 'date_of_birth');
      const nationality = resolveCol(rawRow, 'nationality');
      const countryOfOrigin = resolveCol(rawRow, 'country_of_origin') || nationality;
      const primaryRoleInput = resolveCol(rawRow, 'primary_role');
      const normalizedRoleAlias = primaryRoleInput
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      const matchedRole = PLAYER_ROLES.find((r) => r.toLowerCase() === normalizedRoleAlias);
      const primaryRoleRaw = (matchedRole ?? primaryRoleInput) as PlayerRole;
      const secondaryRole = resolveCol(rawRow, 'secondary_role') || null;
      const battingHandInput = resolveCol(rawRow, 'batting_hand').toLowerCase();
      const battingHandRaw = (
        battingHandInput === 'left-handed' || battingHandInput === 'left'
          ? 'Left-handed'
          : battingHandInput === '' || battingHandInput === 'right-handed' || battingHandInput === 'right'
            ? 'Right-handed'
            : resolveCol(rawRow, 'batting_hand')
      ) as BattingHand;
      const bowlingStyleRaw = resolveCol(rawRow, 'bowling_style');
      const bowlingStyle = bowlingStyleRaw || 'None';
      const bowlingArmInput = resolveCol(rawRow, 'bowling_arm');
      const bowlingArmNormalized = bowlingArmInput.toLowerCase();
      const bowlingArmRaw = (
        bowlingArmNormalized === 'left-arm'
          ? 'Left-arm'
          : bowlingArmNormalized === 'right-arm'
            ? 'Right-arm'
            : bowlingArmNormalized === 'none' || (!bowlingArmInput && (!bowlingStyleRaw || bowlingStyleRaw.toLowerCase() === 'none'))
              ? 'None'
              : 'Right-arm'
      ) as BowlingArm;
      const basePriceRaw = resolveCol(rawRow, 'base_price_amount') || '200000';
      const basePriceCurrencyRaw = (resolveCol(rawRow, 'base_price_currency') || 'USD').toUpperCase();
      const basePriceCurrency = basePriceCurrencyRaw;
      const tierInput = resolveCol(rawRow, 'player_tier').toLowerCase();
      const matchedTier = (['Standard', 'Uncommon', 'Rare', 'Elite'] as PlayerTier[]).find(
        (t) => t.toLowerCase() === tierInput,
      );
      const tierRaw = (matchedTier ?? (resolveCol(rawRow, 'player_tier') || 'Standard')) as PlayerTier;
      const overseasInput = resolveCol(rawRow, 'overseas_classification').toLowerCase();
      const overseasRaw = (overseasInput === 'overseas' ? 'Overseas' : 'Domestic') as OverseasClassification;

      if (fullName.length < 2) errors.push('Missing or invalid full_name');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || Number.isNaN(new Date(dateOfBirth).getTime())) {
        errors.push('date_of_birth must be YYYY-MM-DD');
      }
      if (!nationality) {
        errors.push('Missing nationality');
      } else if (!CRICKET_COUNTRIES.some((c) => c.toLowerCase() === nationality.toLowerCase())) {
        errors.push(`Unrecognized country "${nationality}"`);
      }
      if (!PLAYER_ROLES.includes(primaryRoleRaw)) {
        errors.push(`Invalid primary_role "${primaryRoleInput}"`);
      }
      if (battingHandRaw !== 'Right-handed' && battingHandRaw !== 'Left-handed') {
        errors.push(`Invalid batting_hand "${battingHandRaw}"`);
      }
      if (!['Standard', 'Uncommon', 'Rare', 'Elite'].includes(tierRaw)) {
        errors.push(`Invalid player_tier "${tierRaw}"`);
      }
      if (!isSupportedAuctionCurrency(basePriceCurrency)) {
        errors.push(`Unsupported base_price_currency "${basePriceCurrency}"`);
      }

      const basePriceAmount = Number(basePriceRaw);
      if (Number.isNaN(basePriceAmount) || basePriceAmount < 0 || basePriceAmount > 50000000000) {
        errors.push(`Invalid base_price_amount "${basePriceRaw}"`);
      }

      const potential = parseAttr(resolveCol(rawRow, 'potential'), 72, 'potential', errors);
      const currentForm = parseAttr(resolveCol(rawRow, 'current_form'), 65, 'current_form', errors);

      const attributes: Partial<PlayerAttributes> = {
        battingSkill: parseAttr(resolveCol(rawRow, 'batting_skill'), 60, 'batting_skill', errors),
        powerHitting: parseAttr(resolveCol(rawRow, 'power_hitting'), 58, 'power_hitting', errors),
        battingConsistency: parseAttr(resolveCol(rawRow, 'batting_consistency'), 60, 'batting_consistency', errors),
        timing: parseAttr(resolveCol(rawRow, 'timing'), 60, 'timing', errors),
        againstPace: parseAttr(resolveCol(rawRow, 'against_pace'), 58, 'against_pace', errors),
        againstSpin: parseAttr(resolveCol(rawRow, 'against_spin'), 58, 'against_spin', errors),
        finishingAbility: parseAttr(resolveCol(rawRow, 'finishing_ability'), 56, 'finishing_ability', errors),
        bowlingSkill: parseAttr(resolveCol(rawRow, 'bowling_skill'), 45, 'bowling_skill', errors),
        paceOrSpinQuality: parseAttr(resolveCol(rawRow, 'pace_or_spin_quality'), 45, 'pace_or_spin_quality', errors),
        bowlingAccuracy: parseAttr(resolveCol(rawRow, 'bowling_accuracy'), 45, 'bowling_accuracy', errors),
        variations: parseAttr(resolveCol(rawRow, 'variations'), 45, 'variations', errors),
        economyControl: parseAttr(resolveCol(rawRow, 'economy_control'), 45, 'economy_control', errors),
        wicketTakingAbility: parseAttr(resolveCol(rawRow, 'wicket_taking_ability'), 45, 'wicket_taking_ability', errors),
        fieldingSkill: parseAttr(resolveCol(rawRow, 'fielding_skill'), 64, 'fielding_skill', errors),
        catching: parseAttr(resolveCol(rawRow, 'catching'), 64, 'catching', errors),
        wicketkeepingSkill: parseAttr(resolveCol(rawRow, 'wicketkeeping_skill'), 15, 'wicketkeeping_skill', errors),
        fitness: parseAttr(resolveCol(rawRow, 'fitness'), 70, 'fitness', errors),
        stamina: parseAttr(resolveCol(rawRow, 'stamina'), 70, 'stamina', errors),
        experience: parseAttr(resolveCol(rawRow, 'experience'), 55, 'experience', errors),
        pressureHandling: parseAttr(resolveCol(rawRow, 'pressure_handling'), 60, 'pressure_handling', errors),
      };

      const identityKey = `${fullName.toLowerCase()}|${dateOfBirth}|${nationality.toLowerCase()}`;
      let isDuplicate = false;
      let duplicateReason: string | undefined;

      if (fullName && dateOfBirth && nationality) {
        if (this.hasDuplicateIdentity(fullName, dateOfBirth, nationality)) {
          isDuplicate = true;
          duplicateReason = 'Matches existing player in database';
        } else if (seenKeys.has(identityKey)) {
          isDuplicate = true;
          duplicateReason = 'Duplicate row inside CSV file';
        }
        seenKeys.add(identityKey);
      }

      const status: CsvImportPreviewRow['status'] =
        errors.length > 0 ? 'error' : isDuplicate ? 'duplicate' : 'valid';

      previewRows.push({
        rowNumber,
        status,
        errors,
        duplicateReason,
        mapped: {
          fullName,
          displayName,
          dateOfBirth,
          nationality,
          countryOfOrigin,
          primaryRole: PLAYER_ROLES.includes(primaryRoleRaw) ? primaryRoleRaw : 'Batter',
          secondaryRole,
          battingHand: battingHandRaw === 'Left-handed' ? 'Left-handed' : 'Right-handed',
          bowlingArm: bowlingArmRaw === 'Left-arm' ? 'Left-arm' : bowlingArmRaw === 'None' ? 'None' : 'Right-arm',
          bowlingStyle,
          basePriceAmount: Number.isNaN(basePriceAmount) ? 200000 : basePriceAmount,
          basePriceCurrency,
          playerTier: ['Standard', 'Uncommon', 'Rare', 'Elite'].includes(tierRaw) ? tierRaw : 'Standard',
          overseasClassification: overseasRaw === 'Overseas' ? 'Overseas' : 'Domestic',
          potential,
          currentForm,
          attributes,
        },
      });
    });

    return {
      headers,
      rows: previewRows,
      summary: {
        total: previewRows.length,
        valid: previewRows.filter((r) => r.status === 'valid').length,
        duplicates: previewRows.filter((r) => r.status === 'duplicate').length,
        errors: previewRows.filter((r) => r.status === 'error').length,
      },
    };
  }

  commitCsvImport(
    fileName: string,
    csvText: string,
    columnMapping: Record<string, string> | undefined,
    batchId: string | null,
    actor: AdminUser,
  ): { job: CsvImportJobRecord; createdIds: string[] } {
    const preview = this.previewCsvImport(csvText, columnMapping);
    const createdIds: string[] = [];

    for (const row of preview.rows) {
      if (row.status !== 'valid') continue;
      // Never auto-publish imported rows; always create as draft!
      const tierMultiplier =
        row.mapped.playerTier === 'Elite'
          ? 2.2
          : row.mapped.playerTier === 'Rare'
            ? 1.75
            : row.mapped.playerTier === 'Uncommon'
              ? 1.45
              : 1.25;
      const expectedAuctionDemand =
        row.mapped.playerTier === 'Elite'
          ? 'Marquee'
          : row.mapped.playerTier === 'Rare'
            ? 'High'
            : row.mapped.playerTier === 'Uncommon'
              ? 'Moderate'
              : 'Low';
      const player = this.createPlayer(
        {
          fullName: row.mapped.fullName,
          displayName: row.mapped.displayName,
          dateOfBirth: row.mapped.dateOfBirth,
          nationality: row.mapped.nationality,
          countryOfOrigin: row.mapped.countryOfOrigin,
          primaryRole: row.mapped.primaryRole,
          secondaryRole: row.mapped.secondaryRole,
          battingHand: row.mapped.battingHand,
          bowlingArm: row.mapped.bowlingArm,
          bowlingStyle: row.mapped.bowlingStyle,
          publicationStatus: 'draft',
          attributes: row.mapped.attributes,
          market: {
            basePriceAmount: row.mapped.basePriceAmount,
            basePriceCurrency: row.mapped.basePriceCurrency,
            estimatedMarketValue: Math.round(row.mapped.basePriceAmount * tierMultiplier),
            expectedAuctionDemand,
            playerTier: row.mapped.playerTier,
            overseasClassification: row.mapped.overseasClassification,
            auctionAvailable: false,
          },
          form: {
            potential: row.mapped.potential,
            currentForm: row.mapped.currentForm,
          },
        },
        actor,
      );
      createdIds.push(player.id);
    }

    if (batchId && createdIds.length > 0 && this.batches.has(batchId)) {
      this.addPlayersToBatch(batchId, createdIds, actor);
    }

    const job: CsvImportJobRecord = {
      id: crypto.randomUUID(),
      actorEmail: actor.email,
      batchId,
      fileName: fileName.slice(0, 120),
      totalRows: preview.summary.total,
      createdCount: createdIds.length,
      duplicateCount: preview.summary.duplicates,
      errorCount: preview.summary.errors,
      createdAt: new Date().toISOString(),
    };
    this.importJobs.unshift(job);

    return { job, createdIds };
  }

  exportFilteredCsv(filters: PlayerQueryFilters): string {
    const result = this.queryAdminPlayers({ ...filters, page: 1, pageSize: 5000 });
    const headers = [
      'player_code',
      'full_name',
      'display_name',
      'nationality',
      'primary_role',
      'secondary_role',
      'age',
      'batting_hand',
      'bowling_style',
      'overall_rating',
      'batting_rating',
      'bowling_rating',
      'fielding_rating',
      'player_tier',
      'base_price_amount',
      'base_price_currency',
      'publication_status',
    ];
    const rows = result.items.map((p) => [
      p.playerCode,
      p.fullName,
      p.displayName,
      p.nationality,
      p.primaryRole,
      p.secondaryRole ?? '',
      p.age,
      p.battingHand,
      p.bowlingStyle,
      p.ratings.overallRating,
      p.ratings.battingRating,
      p.ratings.bowlingRating,
      p.ratings.fieldingRating,
      p.market.playerTier,
      p.market.basePriceAmount,
      p.market.basePriceCurrency,
      p.publicationStatus,
    ]);
    return buildCsvDocument(headers, rows);
  }

  // ---- Main Game Public Player Discovery (STRICTLY PUBLISHED & ACTIVE ONLY) ----
  private toPublicProfile(p: PlayerRecord): PublicPlayerProfile {
    const {
      reservePrice: _r,
      contractEligibilityNote: _c,
      ...safeMarket
    } = p.market;
    return {
      id: p.id,
      playerCode: p.playerCode,
      fullName: p.fullName,
      displayName: p.displayName,
      photoUrl: p.photoUrl,
      dateOfBirth: p.dateOfBirth,
      age: p.age,
      nationality: p.nationality,
      countryOfOrigin: p.countryOfOrigin,
      primaryRole: p.primaryRole,
      secondaryRole: p.secondaryRole,
      battingHand: p.battingHand,
      bowlingArm: p.bowlingArm,
      bowlingStyle: p.bowlingStyle,
      description: p.description,
      biography: p.biography,
      isDemoSample: p.isDemoSample,
      ratings: p.ratings,
      attributes: p.attributes,
      market: safeMarket,
      form: p.form,
      eligibleLeagues: p.eligibleLeagues,
      publishedAt: p.publishedAt,
    };
  }

  queryPublicPlayers(filters: {
    search?: string;
    role?: string;
    country?: string;
    tier?: string;
    category?: 'all' | 'featured' | 'top_rated' | 'rising_prospects';
    page?: number;
    pageSize?: number;
  }) {
    const search = filters.search?.trim().toLowerCase() ?? '';
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = Math.max(1, Math.min(36, filters.pageSize ?? 12));

    const published = Array.from(this.players.values()).filter(
      (p) => p.publicationStatus === 'published' && p.isActive,
    );

    const filtered = published.filter((p) => {
      if (search) {
        const hay = `${p.fullName} ${p.displayName} ${p.nationality} ${p.primaryRole}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (filters.role && filters.role !== 'all' && p.primaryRole !== filters.role) return false;
      if (filters.country && filters.country !== 'all' && p.nationality !== filters.country) return false;
      if (filters.tier && filters.tier !== 'all' && p.market.playerTier !== filters.tier) return false;
      if (filters.category === 'featured') {
        return p.market.playerTier === 'Elite' || p.market.playerTier === 'Rare';
      }
      if (filters.category === 'top_rated') {
        return p.ratings.overallRating >= 80;
      }
      if (filters.category === 'rising_prospects') {
        return p.age <= 25 && p.form.potential >= 80;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (filters.category === 'rising_prospects') {
        return b.form.potential - a.form.potential;
      }
      return b.ratings.overallRating - a.ratings.overallRating;
    });

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;

    const countriesAvailable = Array.from(new Set(published.map((p) => p.nationality))).sort();

    return {
      items: filtered.slice(offset, offset + pageSize).map((p) => this.toPublicProfile(p)),
      pagination: { page: safePage, pageSize, totalItems, totalPages },
      countriesAvailable,
      featuredSpotlight: published
        .filter((p) => p.market.playerTier === 'Elite' || p.ratings.overallRating >= 86)
        .sort((a, b) => b.ratings.overallRating - a.ratings.overallRating)
        .slice(0, 3)
        .map((p) => this.toPublicProfile(p)),
    };
  }

  getPublicPlayerById(id: string): PublicPlayerProfile | null {
    const found = this.players.get(id);
    if (!found || found.publicationStatus !== 'published' || !found.isActive) {
      return null;
    }
    return this.toPublicProfile(found);
  }

  listPublishedForAuctionEngine(): Array<{
    publicProfile: PublicPlayerProfile;
    reservePrice: number | null;
    eligibleLeagues: string[];
  }> {
    return Array.from(this.players.values())
      .filter((p) => p.publicationStatus === 'published' && p.isActive && p.market.auctionAvailable !== false)
      .map((p) => ({
        publicProfile: this.toPublicProfile(p),
        reservePrice: p.market.reservePrice,
        eligibleLeagues: p.eligibleLeagues,
      }))
      .sort((a, b) => b.publicProfile.ratings.overallRating - a.publicProfile.ratings.overallRating);
  }

  // ---- Dashboard Integration Helpers ----
  getRecentPlayersForDashboard() {
    return Array.from(this.players.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        playerCode: p.playerCode,
        displayName: p.displayName,
        primaryRole: p.primaryRole,
        nationality: p.nationality,
        overallRating: p.ratings.overallRating,
        publicationStatus: p.publicationStatus,
        updatedAt: p.updatedAt,
        isDemoSample: p.isDemoSample,
      }));
  }

  getRecentDraftActivityForDashboard() {
    return this.revisions.slice(0, 6).map((r) => {
      const p = this.players.get(r.playerId);
      return {
        id: r.id,
        playerId: r.playerId,
        playerName: p?.displayName ?? 'Player Record',
        action: r.action,
        actorEmail: r.actorEmail,
        summary: r.summary,
        createdAt: r.createdAt,
      };
    });
  }

  // ---- Clearly Labeled Sample/Demo Starter Pool ----
  private seedDemoStarterRoster() {
    const sampleInputs: Array<PlayerInputPayload & { isDemoSample: true }> = [
      {
        fullName: 'Aarav Kulkarni',
        displayName: 'A. Kulkarni',
        dateOfBirth: '1996-03-18',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Batter',
        secondaryRole: 'Top-Order Anchor',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm off-break',
        description: 'Classical top-order stroke-maker with elite spin control.',
        biography: 'Sample starter profile. Known for anchoring chases under pressure across subcontinent decks.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 90, powerHitting: 82, battingConsistency: 91, timing: 92,
          againstPace: 87, againstSpin: 91, finishingAbility: 84, runningBetweenWickets: 88,
          bowlingSkill: 22, paceOrSpinQuality: 20, bowlingAccuracy: 24, variations: 20,
          economyControl: 22, wicketTakingAbility: 18, fieldingSkill: 83, catching: 85,
          groundFielding: 84, throwingAccuracy: 80, wicketkeepingSkill: 12,
          fitness: 88, stamina: 86, experience: 85, pressureHandling: 90, leadership: 86,
        },
        market: {
          basePriceAmount: 1500000, basePriceCurrency: 'USD', estimatedMarketValue: 2400000,
          expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Domestic',
          preferredFormats: ['T20', 'ODI'],
        },
        form: { currentForm: 88, recentPerformance: 86, potential: 89, injuryRisk: 'Low', careerMatches: 112, careerRuns: 4120, careerWickets: 4, careerStrikeRate: 138.4, careerEconomy: 7.9 },
      },
      {
        fullName: 'Mitchell Hargreaves',
        displayName: 'M. Hargreaves',
        dateOfBirth: '1997-08-09',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'Death-Over Specialist',
        battingHand: 'Left-handed',
        bowlingArm: 'Left-arm',
        bowlingStyle: 'Left-arm fast',
        description: 'High-pace left-arm strike bowler armed with late yorkers.',
        biography: 'Sample starter profile. Leads new-ball bursts and death-over containment with sharp swing.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 32, powerHitting: 40, battingConsistency: 28, timing: 34,
          againstPace: 35, againstSpin: 26, finishingAbility: 36, runningBetweenWickets: 58,
          bowlingSkill: 91, paceOrSpinQuality: 93, bowlingAccuracy: 87, swing: 88, seam: 86,
          variations: 82, yorkerAbility: 90, deathBowling: 91, powerplayBowling: 89,
          economyControl: 85, wicketTakingAbility: 92, fieldingSkill: 76, catching: 74,
          groundFielding: 75, throwingAccuracy: 82, wicketkeepingSkill: 10,
          fitness: 86, stamina: 84, experience: 80, pressureHandling: 86, leadership: 68,
        },
        market: {
          basePriceAmount: 1400000, basePriceCurrency: 'USD', estimatedMarketValue: 2200000,
          expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Overseas',
          preferredFormats: ['T20', 'ODI'],
        },
        form: { currentForm: 85, recentPerformance: 87, potential: 88, injuryRisk: 'Moderate', careerMatches: 94, careerRuns: 310, careerWickets: 132, careerStrikeRate: 118.2, careerEconomy: 7.42 },
      },
      {
        fullName: 'Devon Hendricks',
        displayName: 'D. Hendricks',
        dateOfBirth: '1995-12-04',
        nationality: 'South Africa',
        countryOfOrigin: 'South Africa',
        primaryRole: 'Wicketkeeper Batter',
        secondaryRole: 'Explosive Opener',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Agile glove-man and fearless powerplay opener.',
        biography: 'Sample starter profile. Combines clean standing-up keeping with boundary-heavy powerplay starts.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 85, powerHitting: 88, battingConsistency: 80, timing: 86,
          againstPace: 87, againstSpin: 79, finishingAbility: 80, runningBetweenWickets: 85,
          bowlingSkill: 10, paceOrSpinQuality: 10, bowlingAccuracy: 10, variations: 10,
          economyControl: 10, wicketTakingAbility: 10, fieldingSkill: 84, catching: 88,
          groundFielding: 80, throwingAccuracy: 84, wicketkeepingSkill: 89,
          fitness: 87, stamina: 85, experience: 82, pressureHandling: 83, leadership: 75,
        },
        market: {
          basePriceAmount: 1000000, basePriceCurrency: 'USD', estimatedMarketValue: 1650000,
          expectedAuctionDemand: 'High', playerTier: 'Rare', overseasClassification: 'Overseas',
          preferredFormats: ['T20', '100-Ball'],
        },
        form: { currentForm: 82, recentPerformance: 80, potential: 85, injuryRisk: 'Low', careerMatches: 108, careerRuns: 3390, careerWickets: 0, careerStrikeRate: 147.6, careerEconomy: 0 },
      },
      {
        fullName: 'Liam Gallagher-Shaw',
        displayName: 'L. Shaw',
        dateOfBirth: '1998-05-22',
        nationality: 'England',
        countryOfOrigin: 'England',
        primaryRole: 'Batting All-rounder',
        secondaryRole: 'Middle-Order Enforcer',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm medium',
        description: 'Clean middle-order striker offering reliable seam overs.',
        biography: 'Sample starter profile. Balances high-tempo death batting with disciplined middle-over bowling.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 83, powerHitting: 86, battingConsistency: 79, timing: 82,
          againstPace: 84, againstSpin: 78, finishingAbility: 85, runningBetweenWickets: 81,
          bowlingSkill: 72, paceOrSpinQuality: 70, bowlingAccuracy: 74, swing: 66, seam: 70,
          variations: 73, yorkerAbility: 68, deathBowling: 71, powerplayBowling: 68,
          economyControl: 74, wicketTakingAbility: 70, fieldingSkill: 82, catching: 81,
          groundFielding: 83, throwingAccuracy: 80, wicketkeepingSkill: 14,
          fitness: 85, stamina: 84, experience: 74, pressureHandling: 80, leadership: 70,
        },
        market: {
          basePriceAmount: 900000, basePriceCurrency: 'USD', estimatedMarketValue: 1450000,
          expectedAuctionDemand: 'High', playerTier: 'Rare', overseasClassification: 'Overseas',
          preferredFormats: ['T20', 'ODI', '100-Ball'],
        },
        form: { currentForm: 80, recentPerformance: 79, potential: 86, injuryRisk: 'Low', careerMatches: 78, careerRuns: 2040, careerWickets: 46, careerStrikeRate: 145.1, careerEconomy: 8.1 },
      },
      {
        fullName: 'Rashidullah Zadran',
        displayName: 'R. Zadran',
        dateOfBirth: '1999-09-12',
        nationality: 'Afghanistan',
        countryOfOrigin: 'Afghanistan',
        primaryRole: 'Spin Bowler',
        secondaryRole: 'Wrist-Spin Attacker',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm leg-break',
        description: 'Deceptive wrist-spinner with rapid wrong-uns and lower-order punch.',
        biography: 'Sample starter profile. Breaks middle-over partnerships with skiddy pace through the air.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 54, powerHitting: 68, battingConsistency: 48, timing: 55,
          againstPace: 52, againstSpin: 56, finishingAbility: 66, runningBetweenWickets: 74,
          bowlingSkill: 90, paceOrSpinQuality: 91, bowlingAccuracy: 88, variations: 93,
          economyControl: 89, wicketTakingAbility: 91, deathBowling: 84, powerplayBowling: 78,
          fieldingSkill: 81, catching: 82, groundFielding: 83, throwingAccuracy: 79, wicketkeepingSkill: 10,
          fitness: 89, stamina: 88, experience: 79, pressureHandling: 87, leadership: 78,
        },
        market: {
          basePriceAmount: 1300000, basePriceCurrency: 'USD', estimatedMarketValue: 2100000,
          expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Overseas',
          preferredFormats: ['T20', 'ODI'],
        },
        form: { currentForm: 89, recentPerformance: 88, potential: 92, injuryRisk: 'Low', careerMatches: 98, careerRuns: 690, careerWickets: 148, careerStrikeRate: 141.0, careerEconomy: 6.45 },
      },
      {
        fullName: 'Shaheen Tariq',
        displayName: 'S. Tariq',
        dateOfBirth: '1999-02-15',
        nationality: 'Pakistan',
        countryOfOrigin: 'Pakistan',
        primaryRole: 'Bowling All-rounder',
        secondaryRole: 'Powerplay Enforcer',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast-medium',
        description: 'Skiddy seam all-rounder capable of brisk lower-order cameos.',
        biography: 'Sample starter profile. Attacks the stumps in the powerplay and clears boundaries late.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 67, powerHitting: 76, battingConsistency: 62, timing: 68,
          againstPace: 69, againstSpin: 63, finishingAbility: 75, runningBetweenWickets: 74,
          bowlingSkill: 82, paceOrSpinQuality: 81, bowlingAccuracy: 80, swing: 78, seam: 80,
          variations: 76, yorkerAbility: 77, deathBowling: 78, powerplayBowling: 82,
          economyControl: 79, wicketTakingAbility: 83, fieldingSkill: 77, catching: 78,
          groundFielding: 76, throwingAccuracy: 78, wicketkeepingSkill: 10,
          fitness: 83, stamina: 82, experience: 71, pressureHandling: 79, leadership: 65,
        },
        market: {
          basePriceAmount: 700000, basePriceCurrency: 'USD', estimatedMarketValue: 1150000,
          expectedAuctionDemand: 'High', playerTier: 'Uncommon', overseasClassification: 'Overseas',
          preferredFormats: ['T20', 'ODI'],
        },
        form: { currentForm: 78, recentPerformance: 77, potential: 84, injuryRisk: 'Low', careerMatches: 64, careerRuns: 840, careerWickets: 79, careerStrikeRate: 136.2, careerEconomy: 7.7 },
      },
      {
        fullName: 'Rohan Deshpande',
        displayName: 'R. Deshpande',
        dateOfBirth: '2003-07-28',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Batter',
        secondaryRole: 'Finisher',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'High-ceiling 23-year-old domestic finisher with fearless sweep range.',
        biography: 'Sample starter profile. Emerging domestic talent earmarked as a long-term middle-order prospect.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 77, powerHitting: 82, battingConsistency: 73, timing: 79,
          againstPace: 74, againstSpin: 81, finishingAbility: 83, runningBetweenWickets: 82,
          bowlingSkill: 18, paceOrSpinQuality: 16, bowlingAccuracy: 20, variations: 18,
          economyControl: 18, wicketTakingAbility: 15, fieldingSkill: 80, catching: 79,
          groundFielding: 82, throwingAccuracy: 81, wicketkeepingSkill: 14,
          fitness: 86, stamina: 85, experience: 48, pressureHandling: 74, leadership: 54,
        },
        market: {
          basePriceAmount: 250000, basePriceCurrency: 'USD', estimatedMarketValue: 620000,
          expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic',
          preferredFormats: ['T20'],
        },
        form: { currentForm: 81, recentPerformance: 83, potential: 90, injuryRisk: 'Low', careerMatches: 29, careerRuns: 780, careerWickets: 0, careerStrikeRate: 151.4, careerEconomy: 0 },
      },
      {
        fullName: 'Kieran McAllister',
        displayName: 'K. McAllister',
        dateOfBirth: '2002-01-19',
        nationality: 'New Zealand',
        countryOfOrigin: 'New Zealand',
        primaryRole: 'Spin Bowler',
        secondaryRole: 'Finger-Spin Controller',
        battingHand: 'Left-handed',
        bowlingArm: 'Left-arm',
        bowlingStyle: 'Left-arm orthodox',
        description: 'Economical left-arm finger spinner with sharp arm-ball drift.',
        biography: 'Sample starter profile. Controls run rates across sticky middle overs.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: {
          battingSkill: 52, powerHitting: 49, battingConsistency: 54, timing: 53,
          againstPace: 51, againstSpin: 55, finishingAbility: 50, runningBetweenWickets: 72,
          bowlingSkill: 81, paceOrSpinQuality: 78, bowlingAccuracy: 86, variations: 79,
          economyControl: 87, wicketTakingAbility: 78, deathBowling: 72, powerplayBowling: 80,
          fieldingSkill: 82, catching: 84, groundFielding: 81, throwingAccuracy: 80, wicketkeepingSkill: 12,
          fitness: 84, stamina: 85, experience: 58, pressureHandling: 77, leadership: 62,
        },
        market: {
          basePriceAmount: 350000, basePriceCurrency: 'USD', estimatedMarketValue: 680000,
          expectedAuctionDemand: 'Moderate', playerTier: 'Uncommon', overseasClassification: 'Overseas',
          preferredFormats: ['T20', 'ODI'],
        },
        form: { currentForm: 76, recentPerformance: 75, potential: 84, injuryRisk: 'Low', careerMatches: 41, careerRuns: 312, careerWickets: 49, careerStrikeRate: 119.5, careerEconomy: 6.75 },
      },
      // Extended Published Auction Pool (16 additional realistic sample players for full Solo/Mega/Challenge auctions)
      {
        fullName: 'Vikramaditya Sen',
        displayName: 'V. Sen',
        dateOfBirth: '1997-04-14',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Batter',
        secondaryRole: 'Classical Opener',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Fluent left-handed powerplay opener with clean cover drives.',
        biography: 'Sample starter profile. Anchors high-scoring chases across major T20 circuits.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 84, powerHitting: 80, battingConsistency: 83, timing: 86, againstPace: 85, againstSpin: 81, finishingAbility: 74, fieldingSkill: 80, fitness: 85, experience: 76, pressureHandling: 81 },
        market: { basePriceAmount: 850000, basePriceCurrency: 'USD', estimatedMarketValue: 1350000, expectedAuctionDemand: 'High', playerTier: 'Rare', overseasClassification: 'Domestic', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 82, recentPerformance: 81, potential: 85, injuryRisk: 'Low', careerMatches: 84, careerRuns: 2680, careerWickets: 0, careerStrikeRate: 136.8, careerEconomy: 0 },
      },
      {
        fullName: 'Lachlan Beaumont',
        displayName: 'L. Beaumont',
        dateOfBirth: '1995-11-20',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Wicketkeeper Batter',
        secondaryRole: 'Middle-Order Finisher',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Safe domestic gloveman with sharp pace-hitting range.',
        biography: 'Sample starter profile. Veteran white-ball finisher and tactical captaincy option.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 79, powerHitting: 81, battingConsistency: 77, timing: 78, againstPace: 83, againstSpin: 72, finishingAbility: 82, wicketkeepingSkill: 87, fieldingSkill: 83, fitness: 84, experience: 84, pressureHandling: 82, leadership: 82 },
        market: { basePriceAmount: 650000, basePriceCurrency: 'USD', estimatedMarketValue: 1050000, expectedAuctionDemand: 'High', playerTier: 'Uncommon', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 79, recentPerformance: 78, potential: 80, injuryRisk: 'Low', careerMatches: 96, careerRuns: 2410, careerWickets: 0, careerStrikeRate: 139.2, careerEconomy: 0 },
      },
      {
        fullName: 'Jaspreet Singh Gill',
        displayName: 'J. Gill',
        dateOfBirth: '1996-06-08',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'Strike Seam Bowler',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast',
        description: 'Skiddy right-arm quick with pinpoint death-over yorkers.',
        biography: 'Sample starter profile. Premier Indian pace spearhead capable of breaking partnerships in any phase.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 28, bowlingSkill: 92, paceOrSpinQuality: 92, bowlingAccuracy: 90, swing: 84, seam: 88, variations: 89, yorkerAbility: 94, deathBowling: 95, powerplayBowling: 88, economyControl: 90, wicketTakingAbility: 91, fieldingSkill: 78, fitness: 87, experience: 83, pressureHandling: 91 },
        market: { basePriceAmount: 1500000, basePriceCurrency: 'USD', estimatedMarketValue: 2550000, expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Domestic', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 91, recentPerformance: 90, potential: 92, injuryRisk: 'Low', careerMatches: 118, careerRuns: 190, careerWickets: 159, careerStrikeRate: 104.2, careerEconomy: 6.72 },
      },
      {
        fullName: 'Andre Cornwallis',
        displayName: 'A. Cornwallis',
        dateOfBirth: '1994-09-29',
        nationality: 'West Indies',
        countryOfOrigin: 'West Indies',
        primaryRole: 'Batting All-rounder',
        secondaryRole: 'Power Hitter',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast-medium',
        description: 'Ferocious death-overs hitter offering crucial heavy-ball seam overs.',
        biography: 'Sample starter profile. Changes games in twelve deliveries with raw clearing power.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 82, powerHitting: 95, battingConsistency: 72, timing: 83, againstPace: 88, againstSpin: 77, finishingAbility: 94, bowlingSkill: 77, paceOrSpinQuality: 78, bowlingAccuracy: 73, variations: 80, deathBowling: 79, economyControl: 73, wicketTakingAbility: 78, fieldingSkill: 84, fitness: 82, experience: 89, pressureHandling: 86 },
        market: { basePriceAmount: 1150000, basePriceCurrency: 'USD', estimatedMarketValue: 1850000, expectedAuctionDemand: 'Marquee', playerTier: 'Rare', overseasClassification: 'Overseas', preferredFormats: ['T20'] },
        form: { currentForm: 84, recentPerformance: 82, potential: 84, injuryRisk: 'Moderate', careerMatches: 142, careerRuns: 3420, careerWickets: 118, careerStrikeRate: 168.4, careerEconomy: 8.6 },
      },
      {
        fullName: 'Hasnain Qureshi',
        displayName: 'H. Qureshi',
        dateOfBirth: '2001-03-14',
        nationality: 'Pakistan',
        countryOfOrigin: 'Pakistan',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'Express Pace',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast',
        description: 'High-velocity 148 kph pacer with steep bounce.',
        biography: 'Sample starter profile. Targets batters on the back foot across hard bouncy pitches.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 25, bowlingSkill: 83, paceOrSpinQuality: 89, bowlingAccuracy: 78, swing: 76, seam: 83, variations: 75, yorkerAbility: 81, deathBowling: 79, powerplayBowling: 84, economyControl: 76, wicketTakingAbility: 85, fieldingSkill: 74, fitness: 86, experience: 62, pressureHandling: 78 },
        market: { basePriceAmount: 600000, basePriceCurrency: 'USD', estimatedMarketValue: 980000, expectedAuctionDemand: 'High', playerTier: 'Uncommon', overseasClassification: 'Overseas', preferredFormats: ['T20'] },
        form: { currentForm: 80, recentPerformance: 79, potential: 88, injuryRisk: 'Low', careerMatches: 49, careerRuns: 105, careerWickets: 67, careerStrikeRate: 112.0, careerEconomy: 7.8 },
      },
      {
        fullName: 'Kagiso Mokoena',
        displayName: 'K. Mokoena',
        dateOfBirth: '1997-01-27',
        nationality: 'South Africa',
        countryOfOrigin: 'South Africa',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'All-Phase Enforcer',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast',
        description: 'World-class pace attacker striking in powerplay and middle overs.',
        biography: 'Sample starter profile. Consistent wicket-taker against top-six batting orders.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 36, bowlingSkill: 89, paceOrSpinQuality: 90, bowlingAccuracy: 87, swing: 82, seam: 89, variations: 83, yorkerAbility: 86, deathBowling: 87, powerplayBowling: 90, economyControl: 84, wicketTakingAbility: 90, fieldingSkill: 80, fitness: 88, experience: 82, pressureHandling: 87 },
        market: { basePriceAmount: 1200000, basePriceCurrency: 'USD', estimatedMarketValue: 1950000, expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Overseas', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 86, recentPerformance: 85, potential: 89, injuryRisk: 'Low', careerMatches: 103, careerRuns: 390, careerWickets: 138, careerStrikeRate: 120.5, careerEconomy: 7.65 },
      },
      {
        fullName: 'Rishabh Deshmukh',
        displayName: 'R. Deshmukh',
        dateOfBirth: '2000-10-05',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Wicketkeeper Batter',
        secondaryRole: 'Middle-Order Counter',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Audacious left-handed keeper-batter tearing into spin in middle overs.',
        biography: 'Sample starter profile. High-impact domestic and international match-winner.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 87, powerHitting: 89, battingConsistency: 81, timing: 85, againstPace: 84, againstSpin: 90, finishingAbility: 87, wicketkeepingSkill: 84, fieldingSkill: 82, fitness: 84, experience: 78, pressureHandling: 86, leadership: 80 },
        market: { basePriceAmount: 1250000, basePriceCurrency: 'USD', estimatedMarketValue: 2050000, expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Domestic', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 87, recentPerformance: 86, potential: 91, injuryRisk: 'Low', careerMatches: 88, careerRuns: 2840, careerWickets: 0, careerStrikeRate: 149.3, careerEconomy: 0 },
      },
      {
        fullName: 'Callum MacGregor',
        displayName: 'C. MacGregor',
        dateOfBirth: '2001-07-17',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Batter',
        secondaryRole: 'Top-Order Aggressor',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Compact domestic top-order batter scoring fast square of the wicket.',
        biography: 'Sample starter profile. Reliable value domestic opener for starter budgets.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 74, powerHitting: 73, battingConsistency: 75, timing: 76, againstPace: 77, againstSpin: 70, finishingAbility: 68, fieldingSkill: 79, fitness: 85, experience: 54, pressureHandling: 73 },
        market: { basePriceAmount: 220000, basePriceCurrency: 'USD', estimatedMarketValue: 520000, expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 76, recentPerformance: 77, potential: 84, injuryRisk: 'Low', careerMatches: 37, careerRuns: 980, careerWickets: 0, careerStrikeRate: 134.8, careerEconomy: 0 },
      },
      {
        fullName: 'Yashvardhan Jadeja',
        displayName: 'Y. Jadeja',
        dateOfBirth: '1995-02-23',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Bowling All-rounder',
        secondaryRole: 'Electric Fielder',
        battingHand: 'Left-handed',
        bowlingArm: 'Left-arm',
        bowlingStyle: 'Left-arm orthodox',
        description: 'Three-dimensional spin all-rounder and premier boundary-rider.',
        biography: 'Sample starter profile. Saves 15 runs in the field while rushing through tight overs.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 76, powerHitting: 79, battingConsistency: 75, timing: 76, againstPace: 74, againstSpin: 80, finishingAbility: 82, bowlingSkill: 83, paceOrSpinQuality: 81, bowlingAccuracy: 88, variations: 78, economyControl: 87, wicketTakingAbility: 80, fieldingSkill: 94, catching: 92, groundFielding: 95, throwingAccuracy: 94, fitness: 91, experience: 86, pressureHandling: 85 },
        market: { basePriceAmount: 1050000, basePriceCurrency: 'USD', estimatedMarketValue: 1700000, expectedAuctionDemand: 'High', playerTier: 'Rare', overseasClassification: 'Domestic', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 83, recentPerformance: 82, potential: 84, injuryRisk: 'Low', careerMatches: 124, careerRuns: 1960, careerWickets: 112, careerStrikeRate: 137.4, careerEconomy: 6.95 },
      },
      {
        fullName: 'Adam Fairweather',
        displayName: 'A. Fairweather',
        dateOfBirth: '1999-06-11',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Spin Bowler',
        secondaryRole: 'Leg-Spin Specialist',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm leg-break',
        description: 'Attacking domestic leg-spinner tossing high-spin googly variations.',
        biography: 'Sample starter profile. Strikes consistently between overs 7 and 15.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 34, bowlingSkill: 80, paceOrSpinQuality: 82, bowlingAccuracy: 77, variations: 85, economyControl: 78, wicketTakingAbility: 84, fieldingSkill: 76, fitness: 83, experience: 63, pressureHandling: 77 },
        market: { basePriceAmount: 350000, basePriceCurrency: 'USD', estimatedMarketValue: 740000, expectedAuctionDemand: 'Moderate', playerTier: 'Uncommon', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 78, recentPerformance: 80, potential: 85, injuryRisk: 'Low', careerMatches: 52, careerRuns: 165, careerWickets: 68, careerStrikeRate: 108.4, careerEconomy: 7.45 },
      },
      {
        fullName: 'Benjamyn Stokeson',
        displayName: 'B. Stokeson',
        dateOfBirth: '1996-12-01',
        nationality: 'England',
        countryOfOrigin: 'England',
        primaryRole: 'Batting All-rounder',
        secondaryRole: 'Clutch Captain',
        battingHand: 'Left-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast-medium',
        description: 'Big-match left-handed all-rounder thriving under final-over heat.',
        biography: 'Sample starter profile. Combines championship leadership with seam-bowling impact.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 86, powerHitting: 88, battingConsistency: 82, timing: 85, againstPace: 87, againstSpin: 82, finishingAbility: 89, bowlingSkill: 78, paceOrSpinQuality: 79, bowlingAccuracy: 77, variations: 78, deathBowling: 79, economyControl: 76, wicketTakingAbility: 79, fieldingSkill: 86, fitness: 85, experience: 88, pressureHandling: 94, leadership: 92 },
        market: { basePriceAmount: 1350000, basePriceCurrency: 'USD', estimatedMarketValue: 2250000, expectedAuctionDemand: 'Marquee', playerTier: 'Elite', overseasClassification: 'Overseas', preferredFormats: ['T20', '100-Ball'] },
        form: { currentForm: 86, recentPerformance: 85, potential: 87, injuryRisk: 'Moderate', careerMatches: 109, careerRuns: 2890, careerWickets: 84, careerStrikeRate: 143.6, careerEconomy: 8.15 },
      },
      {
        fullName: 'Devendra Chahar',
        displayName: 'D. Chahar',
        dateOfBirth: '2002-09-19',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'Powerplay Swing',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm medium-fast',
        description: 'New-ball swing specialist moving the seam both ways early.',
        biography: 'Sample starter profile. Cost-effective domestic powerplay wicket-taker.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 45, powerHitting: 52, bowlingSkill: 76, paceOrSpinQuality: 75, bowlingAccuracy: 80, swing: 86, seam: 78, powerplayBowling: 84, economyControl: 78, wicketTakingAbility: 77, fieldingSkill: 74, fitness: 82, experience: 52, pressureHandling: 74 },
        market: { basePriceAmount: 240000, basePriceCurrency: 'USD', estimatedMarketValue: 580000, expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 77, recentPerformance: 76, potential: 86, injuryRisk: 'Low', careerMatches: 34, careerRuns: 240, careerWickets: 43, careerStrikeRate: 126.0, careerEconomy: 7.62 },
      },
      {
        fullName: 'Wanindu Perera',
        displayName: 'W. Perera',
        dateOfBirth: '1998-07-29',
        nationality: 'Sri Lanka',
        countryOfOrigin: 'Sri Lanka',
        primaryRole: 'Bowling All-rounder',
        secondaryRole: 'Mystery Spin Attack',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm leg-break',
        description: 'Dynamic wrist-spinner who strikes at a rapid clip down the order.',
        biography: 'Sample starter profile. Dual threat on turning surfaces and compact grounds.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 66, powerHitting: 75, battingConsistency: 63, timing: 68, bowlingSkill: 87, paceOrSpinQuality: 88, bowlingAccuracy: 84, variations: 91, economyControl: 84, wicketTakingAbility: 90, fieldingSkill: 83, fitness: 86, experience: 76, pressureHandling: 83 },
        market: { basePriceAmount: 950000, basePriceCurrency: 'USD', estimatedMarketValue: 1550000, expectedAuctionDemand: 'High', playerTier: 'Rare', overseasClassification: 'Overseas', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 84, recentPerformance: 85, potential: 88, injuryRisk: 'Low', careerMatches: 92, careerRuns: 1120, careerWickets: 124, careerStrikeRate: 141.5, careerEconomy: 7.05 },
      },
      {
        fullName: 'Samir Bhosale',
        displayName: 'S. Bhosale',
        dateOfBirth: '2003-01-11',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Wicketkeeper Batter',
        secondaryRole: 'Reserve Keeper',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Athletic young domestic keeper with crisp sweep and reverse-sweep timing.',
        biography: 'Sample starter profile. High-upside budget keeper option for squad balance.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 72, powerHitting: 74, battingConsistency: 70, timing: 74, againstSpin: 77, wicketkeepingSkill: 81, fieldingSkill: 79, fitness: 86, experience: 45, pressureHandling: 72 },
        market: { basePriceAmount: 200000, basePriceCurrency: 'USD', estimatedMarketValue: 460000, expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 75, recentPerformance: 76, potential: 87, injuryRisk: 'Low', careerMatches: 22, careerRuns: 540, careerWickets: 0, careerStrikeRate: 136.4, careerEconomy: 0 },
      },
      {
        fullName: 'Nathaniel Greenaway',
        displayName: 'N. Greenaway',
        dateOfBirth: '1999-05-03',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Batting All-rounder',
        secondaryRole: 'Seam-Up All-Rounder',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast-medium',
        description: 'Tall domestic all-rounder hitting straight sixes and bowling heavy lengths.',
        biography: 'Sample starter profile. Offers genuine domestic pace-bowling cover in the top five.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 80, powerHitting: 84, battingConsistency: 77, timing: 80, againstPace: 82, bowlingSkill: 74, paceOrSpinQuality: 76, bowlingAccuracy: 74, economyControl: 73, wicketTakingAbility: 75, fieldingSkill: 82, fitness: 88, experience: 68, pressureHandling: 79 },
        market: { basePriceAmount: 750000, basePriceCurrency: 'USD', estimatedMarketValue: 1220000, expectedAuctionDemand: 'High', playerTier: 'Uncommon', overseasClassification: 'Domestic', preferredFormats: ['T20', 'ODI'] },
        form: { currentForm: 81, recentPerformance: 80, potential: 88, injuryRisk: 'Low', careerMatches: 58, careerRuns: 1410, careerWickets: 44, careerStrikeRate: 144.2, careerEconomy: 8.2 },
      },
      {
        fullName: 'Harpreet Brar-Gill',
        displayName: 'H. Brar-Gill',
        dateOfBirth: '1998-08-16',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Spin Bowler',
        secondaryRole: 'Powerplay Finger Spinner',
        battingHand: 'Left-handed',
        bowlingArm: 'Left-arm',
        bowlingStyle: 'Left-arm orthodox',
        description: 'Disciplined left-arm spinner who dries up scoring against right-handers.',
        biography: 'Sample starter profile. Economical domestic spin anchor.',
        publicationStatus: 'published',
        isDemoSample: true,
        attributes: { battingSkill: 48, powerHitting: 56, bowlingSkill: 77, paceOrSpinQuality: 76, bowlingAccuracy: 83, variations: 75, economyControl: 84, wicketTakingAbility: 75, fieldingSkill: 78, fitness: 84, experience: 60, pressureHandling: 76 },
        market: { basePriceAmount: 250000, basePriceCurrency: 'USD', estimatedMarketValue: 590000, expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic', preferredFormats: ['T20'] },
        form: { currentForm: 77, recentPerformance: 75, potential: 82, injuryRisk: 'Low', careerMatches: 47, careerRuns: 330, careerWickets: 51, careerStrikeRate: 122.0, careerEconomy: 6.88 },
      },
      // Unpublished Draft / Pending Review / Rejected starter batch samples (hidden from /players!)
      {
        fullName: 'Shamarie Josephson',
        displayName: 'S. Josephson',
        dateOfBirth: '2000-08-31',
        nationality: 'West Indies',
        countryOfOrigin: 'West Indies',
        primaryRole: 'Fast Bowler',
        secondaryRole: 'Powerplay Enforcer',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm fast',
        description: 'Express pace prospect currently undergoing scouting review.',
        biography: 'Draft sample player awaiting approval in the Season I Inaugural Prospect Intake.',
        publicationStatus: 'pending_review',
        isDemoSample: true,
        adminNotes: 'Verify recent workload metrics before final approval.',
        attributes: {
          battingSkill: 34, powerHitting: 44, battingConsistency: 30, timing: 35,
          againstPace: 36, againstSpin: 28, finishingAbility: 38, runningBetweenWickets: 65,
          bowlingSkill: 83, paceOrSpinQuality: 88, bowlingAccuracy: 77, swing: 75, seam: 82,
          variations: 72, yorkerAbility: 79, deathBowling: 78, powerplayBowling: 84,
          economyControl: 74, wicketTakingAbility: 85, fieldingSkill: 74, catching: 72,
          groundFielding: 75, throwingAccuracy: 78, wicketkeepingSkill: 10,
          fitness: 84, stamina: 81, experience: 52, pressureHandling: 76, leadership: 50,
        },
        market: {
          basePriceAmount: 500000, basePriceCurrency: 'USD', estimatedMarketValue: 900000,
          expectedAuctionDemand: 'High', playerTier: 'Uncommon', overseasClassification: 'Overseas',
        },
        form: { currentForm: 81, recentPerformance: 82, potential: 89, injuryRisk: 'Moderate', careerMatches: 26, careerRuns: 140, careerWickets: 39, careerStrikeRate: 121.0, careerEconomy: 7.95 },
      },
      {
        fullName: 'Tariq Mahmood',
        displayName: 'T. Mahmood',
        dateOfBirth: '2001-04-03',
        nationality: 'Bangladesh',
        countryOfOrigin: 'Bangladesh',
        primaryRole: 'Batting All-rounder',
        secondaryRole: 'Part-Time Spin',
        battingHand: 'Left-handed',
        bowlingArm: 'Left-arm',
        bowlingStyle: 'Left-arm orthodox',
        description: 'Top-order left-hander with handy spin overs.',
        biography: 'Draft sample player currently staged in draft status.',
        publicationStatus: 'draft',
        isDemoSample: true,
        attributes: {
          battingSkill: 74, powerHitting: 72, battingConsistency: 71, timing: 75,
          againstPace: 70, againstSpin: 78, finishingAbility: 70, runningBetweenWickets: 76,
          bowlingSkill: 65, paceOrSpinQuality: 64, bowlingAccuracy: 68, variations: 66,
          economyControl: 69, wicketTakingAbility: 64, fieldingSkill: 75, catching: 74,
          groundFielding: 76, throwingAccuracy: 74, wicketkeepingSkill: 12,
          fitness: 78, stamina: 79, experience: 55, pressureHandling: 71, leadership: 58,
        },
        market: {
          basePriceAmount: 250000, basePriceCurrency: 'USD', estimatedMarketValue: 450000,
          expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Overseas',
        },
        form: { currentForm: 73, recentPerformance: 72, potential: 82, injuryRisk: 'Low', careerMatches: 33, careerRuns: 810, careerWickets: 24, careerStrikeRate: 132.4, careerEconomy: 7.3 },
      },
      {
        fullName: 'Caleb Thornton',
        displayName: 'C. Thornton',
        dateOfBirth: '1997-10-11',
        nationality: 'Australia',
        countryOfOrigin: 'Australia',
        primaryRole: 'Wicketkeeper Batter',
        secondaryRole: 'Backup Wicketkeeper',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'None',
        description: 'Domestic wicketkeeper requiring attribute calibration.',
        biography: 'Sample rejected draft entry demonstrating rejection & resubmission workflow.',
        publicationStatus: 'rejected',
        isDemoSample: true,
        adminNotes: 'Wicketkeeping rating needs verification against last domestic season.',
        attributes: {
          battingSkill: 70, powerHitting: 73, battingConsistency: 68, timing: 71,
          againstPace: 72, againstSpin: 65, finishingAbility: 70, runningBetweenWickets: 75,
          bowlingSkill: 10, paceOrSpinQuality: 10, bowlingAccuracy: 10, variations: 10,
          economyControl: 10, wicketTakingAbility: 10, fieldingSkill: 74, catching: 76,
          groundFielding: 72, throwingAccuracy: 74, wicketkeepingSkill: 71,
          fitness: 80, stamina: 78, experience: 64, pressureHandling: 70, leadership: 60,
        },
        market: {
          basePriceAmount: 200000, basePriceCurrency: 'USD', estimatedMarketValue: 350000,
          expectedAuctionDemand: 'Low', playerTier: 'Standard', overseasClassification: 'Domestic',
        },
        form: { currentForm: 66, recentPerformance: 65, potential: 75, injuryRisk: 'Low', careerMatches: 44, careerRuns: 990, careerWickets: 0, careerStrikeRate: 130.8, careerEconomy: 0 },
      },
      {
        fullName: 'Nikhil Varma',
        displayName: 'N. Varma',
        dateOfBirth: '2002-05-07',
        nationality: 'India',
        countryOfOrigin: 'India',
        primaryRole: 'Bowling All-rounder',
        secondaryRole: 'Middle-Order Enforcer',
        battingHand: 'Right-handed',
        bowlingArm: 'Right-arm',
        bowlingStyle: 'Right-arm off-break',
        description: 'Versatile domestic utility player ready for batch review.',
        biography: 'Draft sample player awaiting submission to review.',
        publicationStatus: 'draft',
        isDemoSample: true,
        attributes: {
          battingSkill: 68, powerHitting: 72, battingConsistency: 66, timing: 69,
          againstPace: 66, againstSpin: 71, finishingAbility: 72, runningBetweenWickets: 78,
          bowlingSkill: 75, paceOrSpinQuality: 74, bowlingAccuracy: 77, variations: 76,
          economyControl: 76, wicketTakingAbility: 74, fieldingSkill: 80, catching: 80,
          groundFielding: 81, throwingAccuracy: 79, wicketkeepingSkill: 12,
          fitness: 84, stamina: 83, experience: 49, pressureHandling: 73, leadership: 58,
        },
        market: {
          basePriceAmount: 220000, basePriceCurrency: 'USD', estimatedMarketValue: 480000,
          expectedAuctionDemand: 'Moderate', playerTier: 'Standard', overseasClassification: 'Domestic',
        },
        form: { currentForm: 77, recentPerformance: 76, potential: 85, injuryRisk: 'Low', careerMatches: 31, careerRuns: 520, careerWickets: 34, careerStrikeRate: 134.5, careerEconomy: 7.2 },
      },
    ];

    const createdPlayers: PlayerRecord[] = [];
    for (const s of sampleInputs) {
      const rec = this.buildPlayerRecord(s, undefined, 'system@cricketauctionarena.internal');
      rec.isDemoSample = true;
      this.players.set(rec.id, rec);
      createdPlayers.push(rec);
    }

    // Create an initial Draft Batch containing the non-published starter players
    const now = new Date().toISOString();
    const batchId = crypto.randomUUID();
    this.batches.set(batchId, {
      id: batchId,
      batchCode: 'BATCH-001',
      batchName: 'Season I — Inaugural Prospect Intake',
      description: 'Sample draft batch demonstrating pending review, draft, and rejection workflows.',
      associatedLeague: 'Southern Bash Championship',
      associatedSeason: 'Season I',
      status: 'pending_review',
      createdByEmail: 'system@cricketauctionarena.internal',
      createdAt: now,
      updatedAt: now,
    });

    for (const p of createdPlayers) {
      if (p.publicationStatus === 'published') continue;
      const entryId = crypto.randomUUID();
      this.draftEntries.set(entryId, {
        id: entryId,
        batchId,
        playerId: p.id,
        draftStatus: p.publicationStatus,
        rejectionReason:
          p.publicationStatus === 'rejected'
            ? 'Wicketkeeping skill and recent domestic stats require recalibration before approval.'
            : '',
        adminNotes: p.adminNotes,
        reviewedByEmail: p.publicationStatus === 'rejected' ? 'system@cricketauctionarena.internal' : null,
        reviewedAt: p.publicationStatus === 'rejected' ? now : null,
        createdAt: now,
        updatedAt: now,
      });
    }

    const firstPending = createdPlayers.find((p) => p.publicationStatus === 'pending_review') ?? createdPlayers[0];
    this.revisions.push({
      id: crypto.randomUUID(),
      playerId: firstPending.id,
      batchId,
      actorEmail: 'system@cricketauctionarena.internal',
      action: 'DRAFT_SUBMIT_REVIEW',
      previousStatus: 'draft',
      newStatus: 'pending_review',
      summary: `Sample starter batch initialized with 24 published and 4 staged draft prospects.`,
      createdAt: now,
    });
  }
}

export const playerStore = new PlayerDatabaseStore();
