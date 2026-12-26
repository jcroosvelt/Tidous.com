import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { MAX_PRICE } from '../billing/billing.controller.js';
import { like } from '../social/social.controller.js';
import { claimUpload } from '../performers/performers.controller.js';
import { Processor } from './processor.service.js';
import { VideoQueries } from './videos.service.js';

export class CreateVideoDto {
  @IsUUID() uploadId: string;
  @IsString() @Length(3, 120) title: string;
  @IsString() @MaxLength(2000) description: string = '';
  @IsUUID() categoryId: string;
  @IsIn(['public', 'private']) visibility: 'public' | 'private';
  @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID(undefined, { each: true }) performerIds: string[];
  /** Aucune personne n'apparaît dans la vidéo. */
  @IsBoolean() noPeople: boolean;
  @IsOptional() @IsIn(['video', 'photo']) kind: 'video' | 'photo' = 'video';
  @IsOptional() @IsIn(['free', 'subscribers', 'paid']) access: 'free' | 'subscribers' | 'paid' = 'free';
  @ValidateIf((o) => o.access === 'paid') @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg?: number;
  @ValidateIf((o) => o.access === 'paid') @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd?: number;
  /** L'auteur certifie détenir les droits et le consentement de toute personne visible. */
  @Equals(true) attestRights: boolean;
}

export class ReportDto {
  @IsIn(['minor', 'no_consent', 'violence', 'spam', 'copyright', 'other']) reason: string;
  @IsString() @MaxLength(1000) details: string = '';
}

export class FeedDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 20;
  @IsOptional() @IsDateString() before?: string;
  @IsOptional() @IsString() @MaxLength(60) q?: string;
  @IsOptional() @IsString() @MaxLength(30) author?: string;
  @IsOptional() @IsIn(['true']) shorts?: string;
}

const notFound = () => new Problem(404, 'video_not_found', 'Vidéo introuvable.');

@Controller({ version: '1' })
export class VideosController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries, private readonly processor: Processor) {}

  @Get('categories')
  async categories() {
    return { items: await this.db.selectFrom('video_categories').select(['id', 'name']).where('active', '=', true).orderBy('position').execute() };
  }

  @Post('videos')
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateVideoDto) {
    if (dto.noPeople === dto.performerIds.length > 0) throw new Problem(400, 'performers_required', 'Indiquez les personnes filmées, ou cochez « Aucune personne ».');
    const id = await this.db.transaction().execute(async (trx) => {
      if (dto.performerIds.length) {
        const owned = await trx.selectFrom('performers').select('id').where('id', 'in', dto.performerIds).where('declared_by', '=', user.id).where('status', '<>', 'rejected').execute();
        if (owned.length !== dto.performerIds.length) throw new Problem(400, 'unknown_performer', 'Personne filmée inconnue ou refusée.');
      }
      const category = await trx.selectFrom('video_categories').select('id').where('id', '=', dto.categoryId).where('active', '=', true).executeTakeFirst();
      if (!category) throw new Problem(400, 'unknown_category', 'Catégorie inconnue.');
      const identity = await trx.selectFrom('performers').select('id').where('declared_by', '=', user.id).where('is_self', '=', true).where('status', '<>', 'rejected').executeTakeFirst();
      if (!identity) throw new Problem(400, 'identity_required', "Envoyez d'abord votre pièce d'identité (une seule fois).");
      await claimUpload(trx, user.id, dto.uploadId, dto.kind);
      await trx.insertInto('creator_accounts').values({ user_id: user.id }).onConflict((c) => c.doNothing()).execute();
      await trx.insertInto('user_roles').values({ user_id: user.id, role_key: 'creator' }).onConflict((c) => c.doNothing()).execute();
      const creator = await trx.selectFrom('creator_accounts').select(['id', 'status', 'sub_price_htg']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
      if (creator.status !== 'active') throw new Problem(403, 'creator_suspended', 'Votre chaîne est suspendue.');
      if (dto.access === 'subscribers' && creator.sub_price_htg === null) throw new Problem(400, 'subscription_price_required', "Fixez d'abord le prix de votre abonnement.");
      const asset = await trx.insertInto('media_assets').values({ owner_user_id: user.id, upload_id: dto.uploadId }).returning('id').executeTakeFirstOrThrow();
      const video = await trx.insertInto('videos').values({ creator_id: creator.id, media_asset_id: asset.id, title: dto.title.trim(), description: dto.description.trim(), category_id: dto.categoryId, visibility: dto.visibility, no_people: dto.noPeople, kind: dto.kind, access: dto.access, price_htg: dto.access === 'paid' ? dto.priceHtg : null, price_usd: dto.access === 'paid' ? dto.priceUsd : null }).returning('id').executeTakeFirstOrThrow();
      if (dto.performerIds.length) await trx.insertInto('video_performers').values(dto.performerIds.map((performer_id) => ({ video_id: video.id, performer_id }))).execute();
      return video.id;
    });
    this.processor.enqueue(id);
    return { id, status: 'processing' };
  }

  /** Visible sans compte (titres, vignettes, aperçus) ; la vidéo entière demande une connexion. */
  @OptionalAuth() @Get('videos')
  async feed(@CurrentUser() user: AuthUser | undefined, @Query() page: FeedDto) {
    let query = this.videos.base().where('videos.status', '=', 'published').where('videos.visibility', '=', 'public')
      .orderBy('videos.published_at', 'desc').limit(page.limit);
    if (user) query = query.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = creator_accounts.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = creator_accounts.user_id))`);
    // Sans compte, l'âge n'est pas connu : la catégorie adulte n'est pas montrée.
    else query = query.where('video_categories.slug', '<>', 'adulte');
    if (page.q?.trim()) query = query.where((eb) => eb.or([eb('videos.title', 'ilike', like(page.q!.trim())), eb('user_profiles.username', 'ilike', like(page.q!.trim()))]));
    if (page.author) query = query.where(sql<string>`lower(user_profiles.username)`, '=', page.author.toLowerCase());
    // Short : vidéo verticale de 90 secondes au plus.
    if (page.shorts === 'true') query = query.where('videos.kind', '=', 'video').where('media_assets.duration_ms', '<=', '90000').where(sql<boolean>`media_assets.height > media_assets.width`);
    if (page.before) query = query.where('videos.published_at', '<', new Date(page.before));
    const rows = await query.execute();
    const open = user ? await this.videos.unlocked(user, rows) : null;
    return { items: rows.map((r) => this.videos.view(r, open)), nextBefore: rows.length === page.limit ? rows.at(-1)!.published_at : null };
  }

  @Get('videos/mine')
  async mine(@CurrentUser() user: AuthUser) {
    const rows = await this.videos.base().where('creator_accounts.user_id', '=', user.id).orderBy('videos.created_at', 'desc').limit(100).execute();
    const open = await this.videos.unlocked(user, rows);
    return { items: rows.map((r) => this.videos.view(r, open)) };
  }

  @OptionalAuth() @Get('videos/:id')
  async show(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.videos.visible(user, id);
    if (!user) return { ...this.videos.view(row, null, true), myReaction: 0 };
    const open = await this.videos.unlocked(user, [row]);
    // Une vue par compte, hors auteur, sur un contenu publié réellement ouvert.
    if (row.status === 'published' && row.ownerId !== user.id && open.has(id)) row.views = String(Number(row.views) + (await this.videos.addView(user.id, id)));
    return { ...this.videos.view(row, open, true), myReaction: await this.videos.myReaction(user.id, id) };
  }

  /** Téléchargement : réservé aux abonnés Tidous, sur un contenu qu'ils peuvent déjà ouvrir. */
  @Get('videos/:id/download')
  async download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.videos.base().where('videos.id', '=', id).where('videos.status', '=', 'published').executeTakeFirst();
    if (!row || (row.visibility !== 'public' && row.ownerId !== user.id)) throw notFound();
    const open = await this.videos.unlocked(user, [row]);
    const url = this.videos.view(row, open, true).playbackUrl;
    if (!url) throw new Problem(403, 'locked', "Ce contenu n'est pas débloqué.");
    const plan = await this.db.selectFrom('entitlements').select('id').where('user_id', '=', user.id).where('kind', '=', 'platform').where('ends_at', '>', new Date()).executeTakeFirst();
    if (!plan) throw new Problem(403, 'subscription_required', 'Le téléchargement est réservé aux abonnés Tidous.');
    return { url: `${url}&download=1` };
  }

  /** Signalement, possible même sans compte (une personne filmée n'en a pas forcément). */
  @OptionalAuth() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('videos/:id/reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportDto) {
    const video = await this.db.selectFrom('videos').select('id').where('id', '=', id).where('status', '=', 'published').where('visibility', '=', 'public').executeTakeFirst();
    if (!video) throw notFound();
    await this.db.insertInto('video_reports').values({ video_id: id, reporter_user_id: user?.id ?? null, reason: dto.reason, details: dto.details.trim() }).onConflict((c) => c.doNothing()).execute();
  }

  @Delete('videos/:id') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const result = await this.db.updateTable('videos').set({ deleted_at: new Date(), status: 'removed' }).where('id', '=', id).where('deleted_at', 'is', null)
      .where('creator_id', 'in', (eb) => eb.selectFrom('creator_accounts').select('id').where('user_id', '=', user.id)).executeTakeFirst();
    if (!result.numUpdatedRows) throw notFound();
  }
}
