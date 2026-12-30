import { Omittable, Trim } from '../../common/input.js';
import { requireCreator } from '../performers/creator.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, Public, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { MAX_PRICE } from '../billing/billing.controller.js';
import { like } from '../social/social.controller.js';
import { claimUpload } from '../performers/performers.controller.js';
import { Processor } from './processor.service.js';
import { purgeDate } from './purge.js';
import { publishDue, publishReady, STORY_MS, VideoQueries, type VideoRow } from './videos.service.js';
import { flaggedWords } from '../moderation/words.js';

export class CreateVideoDto {
  @IsUUID() uploadId: string;
  @Trim() @IsString() @Length(3, 120) title: string;
  @Trim() @IsString() @MaxLength(2000) description: string = '';
  @IsIn(['public', 'private']) visibility: 'public' | 'private';
  @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID(undefined, { each: true }) performerIds: string[];
  /** Aucune personne n'apparaît dans la vidéo. */
  @IsBoolean() noPeople: boolean;
  @Omittable() @IsIn(['video', 'photo']) kind: 'video' | 'photo' = 'video';
  @Omittable() @IsIn(['free', 'subscribers', 'paid']) access: 'free' | 'subscribers' | 'paid' = 'free';
  /** Vide : suit le taux de change. */
  @IsOptional() @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg?: number;
  @ValidateIf((o) => o.access === 'paid') @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd?: number;
  /** Relie les médias d'une même publication. */
  @IsOptional() @IsUUID() groupId?: string;
  /** Story : visible 24 h après sa validation. */
  @Omittable() @IsBoolean() story: boolean = false;
  /** Ancien choix « Vidéo ou Reels » : accepté des applications pas encore à jour, sans effet. */
  @Omittable() @IsBoolean() reel?: boolean;
  /** Livraison d'une commande privée. */
  @IsOptional() @IsUUID() requestId?: string;
  /** Mise en ligne programmée ; absente : dès que la publication est prête. */
  @IsOptional() @IsDateString() publishAt?: string;
  /** L'auteur certifie détenir les droits et le consentement de toute personne visible. */
  @Equals(true) attestRights: boolean;
}

export class EditVideoDto {
  @Trim() @IsString() @Length(3, 120) title: string;
  @Trim() @IsString() @MaxLength(2000) description: string;
  @IsIn(['public', 'private']) visibility: 'public' | 'private';
  @IsIn(['free', 'subscribers', 'paid']) access: 'free' | 'subscribers' | 'paid';
  @IsOptional() @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg?: number;
  @ValidateIf((o) => o.access === 'paid') @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd?: number;
  /** Absent : inchangé. Null : publier sans attendre. */
  @IsOptional() @IsDateString() publishAt?: string | null;
}

export class PositionDto {
  @IsInt() @Min(0) @Max(86_400) seconds: number;
}

/** Une mise en ligne se programme à l'avance, 90 jours au plus. */
function scheduled(value: string) {
  const at = new Date(value);
  const delay = at.getTime() - Date.now();
  if (!(delay > 0 && delay <= 90 * 86_400_000)) throw new Problem(400, 'invalid_schedule', 'Choisissez une date à venir, dans les 90 jours.');
  return at;
}

export class SavedDto {
  @IsBoolean() saved: boolean;
}

export class ReportDto {
  @IsIn(['minor', 'no_consent', 'violence', 'spam', 'copyright', 'other']) reason: string;
  @Trim() @IsString() @MaxLength(1000) details: string = '';
}

export class FeedDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 20;
  @IsOptional() @IsDateString() before?: string;
  @IsOptional() @IsString() @MaxLength(60) q?: string;
  @IsOptional() @IsString() @MaxLength(30) author?: string;
  /** Ancien filtre des reels : accepté des applications pas encore à jour, sans effet. */
  @IsOptional() @IsIn(['true']) shorts?: string;
  /** Onglet « Abonnements » : les créateurs suivis ou auxquels on est abonné. */
  @IsOptional() @IsIn(['true']) following?: string;
  /** Les plus regardées des 7 derniers jours. */
  @IsOptional() @IsIn(['true']) trending?: string;
}

export class AnalyticsDto {
  @IsOptional() @Type(() => Number) @IsIn([7, 28, 90]) days: number = 28;
  /** Décalage de l'heure locale sur UTC, en minutes : les jours sont ceux du créateur. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(-840) @Max(840) offset: number = 0;
}

const DAY_MS = 86_400_000;

const notFound = () => new Problem(404, 'video_not_found', 'Vidéo introuvable.');

@Controller({ version: '1' })
export class VideosController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries, private readonly processor: Processor) {}

  @Post('videos')
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateVideoDto) {
    if (dto.noPeople === dto.performerIds.length > 0) throw new Problem(400, 'performers_required', 'Indiquez les personnes filmées, ou cochez « Aucune personne ».');
    const publishAt = dto.publishAt ? scheduled(dto.publishAt) : null;
    // Une commande privée se livre tout de suite.
    if (publishAt && dto.requestId) throw new Problem(400, 'invalid_schedule', 'Choisissez une date à venir, dans les 90 jours.');
    const id = await this.db.transaction().execute(async (trx) => {
      if (dto.performerIds.length) {
        const owned = await trx.selectFrom('performers').select('id').where('id', 'in', dto.performerIds).where('declared_by', '=', user.id).where('status', '<>', 'rejected').execute();
        if (owned.length !== dto.performerIds.length) throw new Problem(400, 'unknown_performer', 'Personne filmée inconnue ou refusée.');
      }
      await requireCreator(trx, user.id);
      await claimUpload(trx, user.id, dto.uploadId, dto.kind);
      await trx.insertInto('creator_accounts').values({ user_id: user.id }).onConflict((c) => c.doNothing()).execute();
      await trx.insertInto('user_roles').values({ user_id: user.id, role_key: 'creator' }).onConflict((c) => c.doNothing()).execute();
      const creator = await trx.selectFrom('creator_accounts').select(['id', 'status', 'sub_price_usd']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
      if (creator.status !== 'active') throw new Problem(403, 'creator_suspended', 'Votre chaîne est suspendue.');
      if (dto.access === 'subscribers' && creator.sub_price_usd === null) throw new Problem(400, 'subscription_price_required', "Fixez d'abord le prix de votre abonnement.");
      if (dto.groupId) {
        const members = await trx.selectFrom('videos').select('creator_id').where('group_id', '=', dto.groupId).execute();
        if (dto.story || members.length >= 10 || members.some((m) => m.creator_id !== creator.id)) throw new Problem(400, 'invalid_group', 'Publication groupée impossible (10 éléments au maximum).');
      }
      if (dto.requestId) {
        const request = await trx.selectFrom('custom_requests').select('id').where('id', '=', dto.requestId).where('creator_id', '=', creator.id).where('status', '=', 'paid').executeTakeFirst();
        if (!request) throw new Problem(404, 'request_not_found', 'Commande introuvable.');
        if (dto.visibility !== 'private' || dto.access !== 'free' || dto.story) throw new Problem(400, 'request_private', 'Une commande privée se livre en privé.');
      }
      const asset = await trx.insertInto('media_assets').values({ owner_user_id: user.id, upload_id: dto.uploadId }).returning('id').executeTakeFirstOrThrow();
      if (dto.access === 'paid' && dto.priceHtg == null) {
        const { htg_per_usd } = await trx.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow();
        if (htg_per_usd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
      }
      const video = await trx.insertInto('videos').values({ creator_id: creator.id, media_asset_id: asset.id, title: dto.title.trim(), description: dto.description.trim(), visibility: dto.visibility, no_people: dto.noPeople, is_story: dto.story, group_id: dto.groupId ?? null, request_id: dto.requestId ?? null, publish_at: publishAt, kind: dto.kind, access: dto.access, price_htg: dto.access === 'paid' ? dto.priceHtg : null, price_usd: dto.access === 'paid' ? dto.priceUsd : null }).returning('id').executeTakeFirstOrThrow();
      if (dto.performerIds.length) await trx.insertInto('video_performers').values(dto.performerIds.map((performer_id) => ({ video_id: video.id, performer_id }))).execute();
      // Mot surveillé dans le titre ou la légende : la publication attend la décision de l'administration.
      const words = (await trx.selectFrom('moderation_words').select('word').execute()).map((w) => w.word);
      const found = flaggedWords(`${dto.title} ${dto.description}`, words);
      if (found.length) await trx.insertInto('video_reports').values({ video_id: video.id, reason: 'keyword', details: `Mots détectés : ${found.join(', ')}` }).execute();
      return video.id;
    });
    await this.processor.submit(id);
    return { id, status: 'processing' };
  }

  /** Visible sans compte (titres, vignettes, aperçus) ; la vidéo entière demande une connexion. */
  @OptionalAuth() @Get('videos')
  async feed(@CurrentUser() user: AuthUser | undefined, @Query() page: FeedDto) {
    await publishDue(this.db);
    let query = this.videos.base().where('videos.status', '=', 'published').where('videos.visibility', '=', 'public').where('videos.is_story', '=', false)
      .limit(page.limit);
    if (user) query = query.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = creator_accounts.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = creator_accounts.user_id))`);
    if (page.q?.trim()) query = query.where((eb) => eb.or([eb('videos.title', 'ilike', like(page.q!.trim())), eb('user_profiles.username', 'ilike', like(page.q!.trim()))]));
    if (page.author) query = query.where(sql<string>`lower(user_profiles.username)`, '=', page.author.toLowerCase());
    if (page.following === 'true') {
      if (!user) return { items: [], nextBefore: null };
      // Les parenthèses comptent : sans elles, le « OR » échapperait aux filtres de publication.
      query = query.where(sql<boolean>`(EXISTS (SELECT 1 FROM follows f WHERE f.follower_user_id = ${user.id} AND f.creator_user_id = creator_accounts.user_id)
        OR EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = ${user.id} AND e.kind = 'creator' AND e.creator_id = videos.creator_id AND e.ends_at > now()))`);
    }
    // Une publication à plusieurs médias n'apparaît qu'une fois, par son premier élément validé.
    query = query.where(sql<boolean>`(videos.group_id IS NULL OR videos.id = (SELECT g.id FROM videos g WHERE g.group_id = videos.group_id AND g.status = 'published' AND g.visibility = 'public' AND g.deleted_at IS NULL ORDER BY g.created_at, g.id LIMIT 1))`);
    // Tendances : un classement, sans page suivante.
    const trending = page.trending === 'true';
    if (trending) {
      const recent = sql<string>`(SELECT count(*) FROM video_views w WHERE w.video_id = videos.id AND w.created_at > now() - interval '7 days')`;
      query = query.where(sql<boolean>`${recent} > 0`).orderBy(recent, 'desc');
    } else if (page.before) query = query.where('videos.published_at', '<', new Date(page.before));
    const rows = await query.orderBy('videos.published_at', 'desc').execute();
    const open = user ? await this.videos.unlocked(user, rows) : null;
    return { items: rows.map((r) => this.videos.view(r, open)), nextBefore: !trending && rows.length === page.limit ? rows.at(-1)!.published_at : null };
  }

  /** Stories de moins de 24 h : d'abord les chaînes suivies et la sienne. */
  @Get('stories')
  async stories(@CurrentUser() user: AuthUser) {
    await publishDue(this.db);
    const rows = await this.videos.base()
      .select([
        sql<boolean>`EXISTS (SELECT 1 FROM video_views w WHERE w.video_id = videos.id AND w.user_id = ${user.id})`.as('seen'),
        sql<boolean>`creator_accounts.user_id = ${user.id} OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_user_id = ${user.id} AND f.creator_user_id = creator_accounts.user_id)`.as('near'),
      ])
      .where('videos.is_story', '=', true).where('videos.status', '=', 'published').where('videos.visibility', '=', 'public')
      .where('videos.published_at', '>', new Date(Date.now() - STORY_MS))
      .where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = creator_accounts.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = creator_accounts.user_id))`)
      .orderBy(sql`near`, 'desc').orderBy('videos.published_at', 'desc').limit(100).execute();
    const open = await this.videos.unlocked(user, rows);
    return { items: rows.map((r) => ({ ...this.videos.view(r, open), seen: r.seen || r.ownerId === user.id })) };
  }

  /** Publications enregistrées, tant qu'elles restent visibles. */
  @Get('videos/saved')
  async saved(@CurrentUser() user: AuthUser) {
    const rows = await this.videos.base().innerJoin('saved_videos', 'saved_videos.video_id', 'videos.id').where('saved_videos.user_id', '=', user.id)
      .where('videos.status', '=', 'published').where('videos.visibility', '=', 'public')
      .where((eb) => eb.or([eb('videos.is_story', '=', false), eb('videos.published_at', '>', new Date(Date.now() - STORY_MS))]))
      .where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = creator_accounts.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = creator_accounts.user_id))`)
      .orderBy('saved_videos.created_at', 'desc').limit(100).execute();
    const open = await this.videos.unlocked(user, rows);
    return { items: rows.map((r) => this.videos.view(r, open)) };
  }

  @Put('videos/:id/saved') @HttpCode(204)
  async save(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SavedDto) {
    await this.videos.visible(user, id);
    if (dto.saved) await this.db.insertInto('saved_videos').values({ user_id: user.id, video_id: id }).onConflict((c) => c.doNothing()).execute();
    else await this.db.deleteFrom('saved_videos').where('user_id', '=', user.id).where('video_id', '=', id).execute();
  }

  /** Lien de partage d'une publication visible de tous les comptes. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('videos/:id/share')
  async share(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.videos.visible(user, id);
    if (row.status !== 'published' || row.visibility !== 'public') throw new Problem(400, 'not_shareable', 'Seule une publication publique peut être partagée.');
    return this.videos.share(id);
  }

  @OptionalAuth() @Get('share/:token')
  async shared(@CurrentUser() user: AuthUser | undefined, @Param('token') token: string) {
    const id = this.videos.readShare(token);
    if (!id) throw new Problem(410, 'link_expired', 'Ce lien a expiré. Demandez-en un nouveau.');
    await this.videos.visible(user, id);
    return { id };
  }

  @Get('videos/mine')
  async mine(@CurrentUser() user: AuthUser) {
    await publishDue(this.db);
    const list = () => this.videos.base().where('creator_accounts.user_id', '=', user.id).orderBy('videos.created_at', 'desc').limit(100).execute();
    let rows = await list();
    // Au cas où Bunny n'aurait pas prévenu : on relève l'état des vidéos encore en traitement.
    const pending = rows.filter((r) => r.status === 'processing').map((r) => r.id);
    if (pending.length) {
      await this.processor.refresh(pending);
      rows = await list();
    }
    const open = await this.videos.unlocked(user, rows);
    return { items: rows.map((r) => this.videos.view(r, open)) };
  }

  /** « peek » : préparer le reel suivant sans compter une vue que personne n'a encore faite. */
  @OptionalAuth() @Get('videos/:id')
  async show(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string, @Query('peek') peek?: string) {
    await publishDue(this.db);
    let row = await this.videos.visible(user, id);
    if (row.status === 'processing') {
      await this.processor.refresh([id]);
      row = await this.videos.visible(user, id);
    }
    const group = await this.group(user, row);
    if (!user) return { ...this.videos.view(row, null), group, myReaction: 0, saved: false, mine: false };
    const open = await this.videos.unlocked(user, [row]);
    if (peek !== 'true') row.views = String(Number(row.views) + (await this.watched(user, row, open)));
    // Reprise : ni au tout début, ni quand il ne reste presque rien à voir.
    const at = (await this.db.selectFrom('watch_history').select('position_s').where('user_id', '=', user.id).where('video_id', '=', id).executeTakeFirst())?.position_s ?? 0;
    const resumeAt = at >= 5 && at < Number(row.duration_ms ?? 0) / 1000 - 5 ? at : 0;
    return { ...this.videos.view(row, open, user.id), group, resumeAt, myReaction: await this.videos.myReaction(user.id, id), mine: row.ownerId === user.id,
      saved: Boolean(await this.db.selectFrom('saved_videos').select('video_id').where('user_id', '=', user.id).where('video_id', '=', id).executeTakeFirst()) };
  }

  /** Le reel préchargé arrive à l'écran : la vue et l'historique comptent à ce moment. */
  @Post('videos/:id/view') @HttpCode(204)
  async view(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.videos.visible(user, id);
    await this.watched(user, row, await this.videos.unlocked(user, [row]));
  }

  /** Une vue par compte, hors auteur, sur un contenu publié réellement ouvert. */
  private async watched(user: AuthUser, row: { id: string; status: string; ownerId: string }, open: Set<string>) {
    if (row.status !== 'published' || row.ownerId === user.id || !open.has(row.id)) return 0;
    const added = await this.videos.addView(user.id, row.id);
    await this.db.insertInto('watch_history').values({ user_id: user.id, video_id: row.id })
      .onConflict((c) => c.columns(['user_id', 'video_id']).doUpdateSet({ watched_at: new Date() })).execute();
    return added;
  }

  /** Où le lecteur en est, pour reprendre plus tard. Sans effet hors de l'historique. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Put('videos/:id/position') @HttpCode(204)
  async position(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PositionDto) {
    await this.db.updateTable('watch_history').set({ position_s: dto.seconds }).where('user_id', '=', user.id).where('video_id', '=', id).execute();
  }

  /** Les autres médias de la même publication ; l'auteur voit aussi ceux qui attendent la validation. */
  private async group(user: AuthUser | undefined, row: VideoRow) {
    if (!row.group_id) return [];
    let query = this.videos.base().where('videos.group_id', '=', row.group_id).orderBy('videos.created_at').orderBy('videos.id');
    if (row.ownerId !== user?.id) query = query.where('videos.status', '=', 'published').where('videos.visibility', '=', 'public');
    const rows = await query.execute();
    const open = user ? await this.videos.unlocked(user, rows) : null;
    return rows.map((r) => this.videos.view(r, open)).map(({ id, kind, thumbnailUrl }) => ({ id, kind, thumbnailUrl }));
  }

  /** Téléchargement : réservé aux abonnés Tidous, sur un contenu qu'ils peuvent déjà ouvrir. */
  @Get('videos/:id/download')
  async download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.videos.visible(user, id);
    if (row.status !== 'published') throw notFound();
    const open = await this.videos.unlocked(user, [row]);
    if (!open.has(id) || !row.playback_key) throw new Problem(403, 'locked', "Ce contenu n'est pas débloqué.");
    const plan = await this.db.selectFrom('entitlements').select('id').where('user_id', '=', user.id).where('kind', '=', 'platform').where('ends_at', '>', new Date()).executeTakeFirst();
    if (!plan) throw new Problem(403, 'subscription_required', 'Le téléchargement est réservé aux abonnés Tidous.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'video.download', target_type: 'video', target_id: id }).execute();
    return { url: await this.videos.downloadUrl(row, user.id) };
  }

  /** Bunny prévient quand un encodage avance. Route publique : elle ne fait que redemander l'état à Bunny. */
  @Public() @Throttle({ default: { limit: 120, ttl: 60_000 } }) @Post('webhooks/bunny') @HttpCode(204)
  async bunny(@Req() request: FastifyRequest) {
    const guid = (request.body as { VideoGuid?: unknown } | undefined)?.VideoGuid;
    if (typeof guid === 'string' && /^[0-9a-f-]{36}$/i.test(guid)) await this.processor.notified(guid);
  }

  /** Signalement, possible même sans compte (une personne filmée n'en a pas forcément). */
  @OptionalAuth() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('videos/:id/reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportDto) {
    // Une publication publique, ou un média privé par la personne qui l'a commandé.
    const video = await this.db.selectFrom('videos').select(['id', 'visibility']).where('id', '=', id).where('status', '=', 'published').executeTakeFirst();
    if (!video) throw notFound();
    if (video.visibility !== 'public') await this.videos.visible(user, id);
    // Sans compte, rien n'identifie la personne : le même motif déjà en attente n'est pas empilé par un robot.
    if (!user && (await this.db.selectFrom('video_reports').select('id').where('video_id', '=', id).where('reporter_user_id', 'is', null).where('reason', '=', dto.reason).where('status', '=', 'open').executeTakeFirst())) return;
    await this.db.insertInto('video_reports').values({ video_id: id, reporter_user_id: user?.id ?? null, reason: dto.reason, details: dto.details.trim() }).onConflict((c) => c.doNothing()).execute();
  }

  /** Les chiffres du créateur, pour son Studio. */
  @Get('creator/studio')
  async studio(@CurrentUser() user: AuthUser) {
    await requireCreator(this.db, user.id);
    const mine = sql`SELECT v.id FROM videos v JOIN creator_accounts c ON c.id = v.creator_id WHERE c.user_id = ${user.id} AND v.deleted_at IS NULL`;
    const { rows: [n] } = await sql<Record<string, string>>`SELECT
      (SELECT count(*) FROM videos WHERE id IN (${mine})) AS publications,
      (SELECT count(*) FROM video_views WHERE video_id IN (${mine})) AS views,
      (SELECT count(*) FROM video_views WHERE video_id IN (${mine}) AND created_at > now() - interval '28 days') AS views28,
      (SELECT count(*) FROM video_reactions WHERE value = 1 AND video_id IN (${mine})) AS likes,
      (SELECT count(*) FROM video_comments WHERE deleted_at IS NULL AND video_id IN (${mine})) AS comments,
      (SELECT count(*) FROM follows WHERE creator_user_id = ${user.id}) AS followers,
      (SELECT count(DISTINCT e.user_id) FROM entitlements e JOIN creator_accounts c ON c.id = e.creator_id WHERE c.user_id = ${user.id} AND e.kind = 'creator' AND e.ends_at > now()) AS subscribers
    `.execute(this.db);
    return Object.fromEntries(Object.entries(n!).map(([key, value]) => [key, Number(value)]));
  }

  /** L'évolution sur une période, comparée à la période d'avant de même durée. */
  @Get('creator/analytics')
  async analytics(@CurrentUser() user: AuthUser, @Query() { days, offset }: AnalyticsDto) {
    await requireCreator(this.db, user.id);
    const now = Date.now();
    const shift = offset * 60_000;
    // Minuit, heure du créateur, du premier jour de la période.
    const from = new Date(Math.floor((now + shift) / DAY_MS) * DAY_MS - (days - 1) * DAY_MS - shift);
    const before = { from: new Date(from.getTime() - days * DAY_MS), to: new Date(now - days * DAY_MS) };
    const mine = sql`SELECT v.id FROM videos v JOIN creator_accounts c ON c.id = v.creator_id WHERE c.user_id = ${user.id} AND v.deleted_at IS NULL`;
    const count = async (start: Date, end: Date) => {
      const between = sql`created_at >= ${start} AND created_at <= ${end}`;
      const { rows: [n] } = await sql<Record<string, string>>`SELECT
        (SELECT count(*) FROM video_views WHERE video_id IN (${mine}) AND ${between}) AS views,
        (SELECT count(*) FROM video_comments WHERE deleted_at IS NULL AND video_id IN (${mine}) AND ${between}) AS comments,
        (SELECT count(*) FROM follows WHERE creator_user_id = ${user.id} AND ${between}) AS followers
      `.execute(this.db);
      return { views: Number(n!.views), comments: Number(n!.comments), followers: Number(n!.followers) };
    };
    const { rows: perDay } = await sql<{ day: string; views: string }>`
      SELECT to_char((created_at AT TIME ZONE 'UTC') + make_interval(mins => ${offset}::int), 'YYYY-MM-DD') AS day, count(*) AS views
      FROM video_views WHERE video_id IN (${mine}) AND created_at >= ${from} GROUP BY 1`.execute(this.db);
    const byDay = new Map(perDay.map((r) => [r.day, Number(r.views)]));
    const series = Array.from({ length: days }, (_, i) => {
      const date = new Date(from.getTime() + shift + i * DAY_MS).toISOString().slice(0, 10);
      return { date, views: byDay.get(date) ?? 0 };
    });
    const recent = sql<string>`(SELECT count(*) FROM video_views w WHERE w.video_id = videos.id AND w.created_at >= ${from})`;
    const top = await this.videos.base().select(recent.as('period_views')).where('creator_accounts.user_id', '=', user.id)
      .where(sql<boolean>`${recent} > 0`).orderBy(recent, 'desc').orderBy('videos.created_at', 'desc').limit(5).execute();
    const open = await this.videos.unlocked(user, top);
    return {
      days, series, ...(await count(from, new Date(now))), previous: await count(before.from, before.to),
      top: top.map((r) => ({ ...this.videos.view(r, open), periodViews: Number(r.period_views) })),
    };
  }

  /** Le créateur modifie une publication ; les médias publiés ensemble changent ensemble. */
  @Put('videos/:id') @HttpCode(204)
  async edit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditVideoDto) {
    await requireCreator(this.db, user.id);
    const title = dto.title.trim();
    const description = dto.description.trim();
    const publishAt = dto.publishAt ? scheduled(dto.publishAt) : dto.publishAt === null ? null : undefined;
    await this.db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('videos').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
        .select(['videos.title', 'videos.description', 'videos.group_id', 'videos.status', 'videos.request_id', 'creator_accounts.sub_price_usd', 'creator_accounts.status as account'])
        .where('videos.id', '=', id).where('videos.deleted_at', 'is', null).where('creator_accounts.user_id', '=', user.id).forUpdate().executeTakeFirst();
      // Une publication retirée par l'administration ne se modifie plus.
      if (!row || row.status === 'removed') throw notFound();
      if (row.request_id && (dto.visibility !== 'private' || dto.access !== 'free')) throw new Problem(400, 'request_private', 'Une commande privée se livre en privé.');
      if (row.account !== 'active') throw new Problem(403, 'creator_suspended', 'Votre chaîne est suspendue.');
      if (dto.access === 'subscribers' && row.sub_price_usd === null) throw new Problem(400, 'subscription_price_required', "Fixez d'abord le prix de votre abonnement.");
      if (dto.access === 'paid' && dto.priceHtg == null) {
        const { htg_per_usd } = await trx.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow();
        if (htg_per_usd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
      }
      const ids = row.group_id ? (await trx.selectFrom('videos').select('id').where('group_id', '=', row.group_id).where('deleted_at', 'is', null).where('status', '<>', 'removed').execute()).map((v) => v.id) : [id];
      await trx.updateTable('videos').set({ title, description, visibility: dto.visibility, access: dto.access, price_htg: dto.access === 'paid' ? (dto.priceHtg ?? null) : null, price_usd: dto.access === 'paid' ? dto.priceUsd! : null }).where('id', 'in', ids).execute();
      if (publishAt !== undefined) {
        // Une publication déjà en ligne ne se reprogramme pas.
        const changed = await trx.updateTable('videos').set({ publish_at: publishAt }).where('id', 'in', ids).where('published_at', 'is', null).executeTakeFirst();
        if (publishAt && !changed.numUpdatedRows) throw new Problem(409, 'already_published', 'Cette publication est déjà en ligne.');
      }
      // Un texte changé repasse par les mots surveillés : la publication est retirée du fil jusqu'à la décision.
      if (title === row.title && description === row.description) return;
      const words = (await trx.selectFrom('moderation_words').select('word').execute()).map((w) => w.word);
      const found = flaggedWords(`${title} ${description}`, words);
      if (!found.length) return;
      await trx.updateTable('videos').set({ status: 'in_review' }).where('id', 'in', ids).where('status', '=', 'published').execute();
      for (const video_id of ids) {
        const open = await trx.selectFrom('video_reports').select('id').where('video_id', '=', video_id).where('reason', '=', 'keyword').where('status', '=', 'open').executeTakeFirst();
        if (!open) await trx.insertInto('video_reports').values({ video_id, reason: 'keyword', details: `Mots détectés : ${found.join(', ')}` }).execute();
      }
    });
    if (publishAt === null) await publishReady(this.db);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('videos/:id/retry') @HttpCode(204)
  async retry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const mine = await this.db.selectFrom('videos').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .select('videos.id').where('videos.id', '=', id).where('videos.deleted_at', 'is', null).where('creator_accounts.user_id', '=', user.id).executeTakeFirst();
    if (!mine) throw notFound();
    await this.processor.retry(id);
  }

  @Delete('videos/:id') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const sold = await this.db.selectFrom('videos').innerJoin('custom_requests as r', 'r.id', 'videos.request_id').select('r.id').where('videos.id', '=', id).where('r.status', '=', 'delivered').executeTakeFirst();
    if (sold) throw new Problem(409, 'request_delivered', 'Ce média a été livré à un client : il ne se supprime plus.');
    // Les fichiers seront effacés plus tard ; pas ceux d'une publication que l'administration avait retirée.
    const result = await this.db.updateTable('videos').set({ deleted_at: new Date(), status: 'removed', purge_at: sql<Date | null>`CASE WHEN status = 'removed' THEN NULL ELSE ${purgeDate()}::timestamptz END` }).where('id', '=', id).where('deleted_at', 'is', null)
      .where('creator_id', 'in', (eb) => eb.selectFrom('creator_accounts').select('id').where('user_id', '=', user.id)).executeTakeFirst();
    if (!result.numUpdatedRows) throw notFound();
  }
}
