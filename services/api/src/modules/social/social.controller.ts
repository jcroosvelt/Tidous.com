import { Trim } from '../../common/input.js';
import { gourdes } from '../../database/money.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { VideoQueries } from '../videos/videos.service.js';
import { subscribedForLife } from '../billing/lifetime.js';

export class ReactionDto {
  @IsIn([-1, 0, 1]) value: -1 | 0 | 1;
}

export class CommentDto {
  @Trim() @IsString() @Length(1, 1000) body: string;
  @IsOptional() @IsUUID() parentId?: string;
}

export class SortDto {
  @IsOptional() @IsIn(['recent', 'top']) sort: 'recent' | 'top' = 'recent';
  /** Commentaires principaux demandés ; leurs réponses viennent avec eux. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) limit: number = 50;
}

export class LikeDto {
  @IsBoolean() liked: boolean;
}

export class EnabledDto {
  @IsBoolean() enabled: boolean;
}

export class CommentReportDto {
  @IsIn(['minor', 'harassment', 'violence', 'spam', 'other']) reason: string;
}

export class SearchDto {
  @IsOptional() @IsString() @MaxLength(60) q: string = '';
}

/** Échappe les jokers de LIKE : la saisie est cherchée telle quelle. */
export const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

const notFound = () => new Problem(404, 'not_found', 'Introuvable.');

@Controller({ version: '1' })
export class SocialController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries) {}

  @Put('videos/:id/reaction') @HttpCode(204)
  async react(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReactionDto) {
    await this.videos.visible(user, id);
    if (dto.value === 0) {
      await this.db.deleteFrom('video_reactions').where('video_id', '=', id).where('user_id', '=', user.id).execute();
      return;
    }
    await this.db.insertInto('video_reactions').values({ video_id: id, user_id: user.id, value: dto.value })
      .onConflict((c) => c.columns(['video_id', 'user_id']).doUpdateSet({ value: dto.value })).execute();
  }

  @OptionalAuth() @Get('videos/:id/comments')
  async comments(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string, @Query() dto: SortDto) {
    const video = await this.videos.visible(user, id);
    const me = user?.id ?? '00000000-0000-0000-0000-000000000000';
    const visible = () => {
      let base = this.db.selectFrom('video_comments').where('video_id', '=', id).where('deleted_at', 'is', null);
      if (user) base = base.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = video_comments.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = video_comments.user_id))`);
      return base;
    };
    const full = () => visible().innerJoin('user_profiles', 'user_profiles.user_id', 'video_comments.user_id')
      .select(['video_comments.id', 'parent_id as parentId', 'body', 'edited_at', 'video_comments.created_at as createdAt', 'username as author', 'video_comments.user_id as authorId'])
      .select([
        sql<string>`(SELECT count(*) FROM comment_likes l WHERE l.comment_id = video_comments.id)`.as('likes'),
        sql<boolean>`EXISTS (SELECT 1 FROM comment_likes l WHERE l.comment_id = video_comments.id AND l.user_id = ${me})`.as('liked'),
      ]);
    let roots = full().where('parent_id', 'is', null).limit(dto.limit + 1);
    if (dto.sort === 'top') roots = roots.orderBy(sql`likes`, 'desc');
    const first = await roots.orderBy('video_comments.created_at', 'desc').execute();
    const more = first.length > dto.limit;
    const shown = first.slice(0, dto.limit);
    const replies = shown.length ? await full().where('parent_id', 'in', shown.map((c) => c.id)).orderBy('video_comments.created_at', 'desc').limit(2000).execute() : [];
    const { total } = await visible().select((eb) => eb.fn.countAll().as('total')).executeTakeFirstOrThrow();
    const staff = user?.roles.some((r) => r === 'admin' || r === 'moderator') ?? false;
    const rows = [...shown, ...replies];
    return {
      enabled: video.comments_enabled,
      total: Number(total),
      more,
      items: rows.map(({ authorId, edited_at, likes, ...c }) => ({ ...c, authorId, likes: Number(likes), edited: edited_at !== null, mine: authorId === user?.id, canDelete: staff || authorId === user?.id || video.ownerId === user?.id })),
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('videos/:id/comments') @HttpCode(204)
  async comment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentDto) {
    const video = await this.videos.visible(user, id);
    if (!(await this.videos.unlocked(user, [video])).has(id)) throw new Problem(403, 'locked', "Ce contenu n'est pas débloqué.");
    if (!video.comments_enabled) throw new Problem(403, 'comments_disabled', 'Les commentaires sont fermés.');
    const body = dto.body.trim();
    if (!body) throw new Problem(400, 'empty_comment', 'Écrivez un commentaire.');
    let parent_id: string | null = null;
    if (dto.parentId) {
      const parent = await this.db.selectFrom('video_comments').select(['id', 'parent_id', 'user_id']).where('id', '=', dto.parentId).where('video_id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
      if (!parent || (await this.videos.blocked(user.id, parent.user_id))) throw notFound();
      // Un seul niveau : répondre à une réponse rejoint le même fil.
      parent_id = parent.parent_id ?? parent.id;
    }
    await this.db.insertInto('video_comments').values({ video_id: id, user_id: user.id, body, parent_id }).execute();
  }

  @Put('comments/:id') @HttpCode(204)
  async edit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentDto) {
    const body = dto.body.trim();
    if (!body) throw new Problem(400, 'empty_comment', 'Écrivez un commentaire.');
    const result = await this.db.updateTable('video_comments').set({ body, edited_at: new Date() }).where('id', '=', id).where('user_id', '=', user.id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!result.numUpdatedRows) throw notFound();
  }

  @Put('comments/:id/like') @HttpCode(204)
  async like(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LikeDto) {
    await this.readable(user, id);
    if (dto.liked) await this.db.insertInto('comment_likes').values({ comment_id: id, user_id: user.id }).onConflict((c) => c.doNothing()).execute();
    else await this.db.deleteFrom('comment_likes').where('comment_id', '=', id).where('user_id', '=', user.id).execute();
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('comments/:id/reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentReportDto) {
    await this.readable(user, id);
    await this.db.insertInto('comment_reports').values({ comment_id: id, reporter_user_id: user.id, reason: dto.reason }).onConflict((c) => c.doNothing()).execute();
  }

  /** L'auteur de la publication ouvre ou ferme les commentaires. */
  @Put('videos/:id/comments-enabled') @HttpCode(204)
  async enable(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EnabledDto) {
    const video = await this.videos.visible(user, id);
    if (video.ownerId !== user.id) throw notFound();
    await this.db.updateTable('videos').set({ comments_enabled: dto.enabled }).where('id', '=', id).execute();
  }

  /** L'auteur du commentaire, l'auteur de la publication ou l'équipe peuvent le retirer, réponses comprises. */
  @Delete('comments/:id') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.db.selectFrom('video_comments').innerJoin('videos', 'videos.id', 'video_comments.video_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .select(['video_comments.user_id as author', 'creator_accounts.user_id as owner']).where('video_comments.id', '=', id).where('video_comments.deleted_at', 'is', null).executeTakeFirst();
    const staff = user.roles.some((r) => r === 'admin' || r === 'moderator');
    if (!row || (!staff && row.author !== user.id && row.owner !== user.id)) throw notFound();
    await this.db.updateTable('video_comments').set({ deleted_at: new Date() }).where((eb) => eb.or([eb('id', '=', id), eb('parent_id', '=', id)])).where('deleted_at', 'is', null).execute();
  }

  /** Le commentaire, seulement si [user] peut voir la publication et n'est pas bloqué. */
  private async readable(user: AuthUser, id: string) {
    const row = await this.db.selectFrom('video_comments').select(['video_id', 'user_id']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row || (await this.videos.blocked(user.id, row.user_id))) throw notFound();
    await this.videos.visible(user, row.video_id);
  }

  /** Chaînes dont le profil est public. */
  @OptionalAuth() @Get('creators')
  async search(@Query() dto: SearchDto) {
    const items = await this.db.selectFrom('creator_accounts').innerJoin('user_profiles', 'user_profiles.user_id', 'creator_accounts.user_id').innerJoin('users', 'users.id', 'creator_accounts.user_id')
      .select(['username', 'display_name as displayName']).where('visibility', '=', 'public').where('users.status', '=', 'active')
      .where((eb) => eb.or([eb('username', 'ilike', like(dto.q.trim())), eb('display_name', 'ilike', like(dto.q.trim()))])).orderBy('username').limit(20).execute();
    return { items };
  }

  @OptionalAuth() @Get('creators/:username')
  async channel(@CurrentUser() user: AuthUser | undefined, @Param('username') username: string) {
    const row = await this.creator(user, username);
    const followers = await this.db.selectFrom('follows').select((eb) => eb.fn.countAll().as('n')).where('creator_user_id', '=', row.userId).executeTakeFirstOrThrow();
    const views = await this.db.selectFrom('video_views').innerJoin('videos', 'videos.id', 'video_views.video_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .select((eb) => eb.fn.countAll().as('n')).where('creator_accounts.user_id', '=', row.userId).executeTakeFirstOrThrow();
    const followed = user && await this.db.selectFrom('follows').select('creator_user_id').where('follower_user_id', '=', user.id).where('creator_user_id', '=', row.userId).executeTakeFirst();
    const pictures = await this.db.selectFrom('user_profiles').select(['avatar_key', 'banner_key']).where('user_id', '=', row.userId).executeTakeFirstOrThrow();
    // Les compteurs du profil ne portent que sur ce que tout le monde peut voir. Une publication à plusieurs médias compte pour une.
    const totals = await sql<{ publications: string; likes: string; following: string; joined: Date; verified: boolean }>`
      WITH shown AS (SELECT v.id, v.group_id, v.is_story FROM videos v JOIN creator_accounts c ON c.id = v.creator_id
        WHERE c.user_id = ${row.userId} AND v.status = 'published' AND v.visibility = 'public' AND v.deleted_at IS NULL)
      SELECT (SELECT count(DISTINCT coalesce(group_id, id)) FROM shown WHERE NOT is_story) AS publications,
        (SELECT count(*) FROM video_reactions r JOIN shown ON shown.id = r.video_id WHERE r.value = 1) AS likes,
        (SELECT count(*) FROM follows WHERE follower_user_id = ${row.userId}) AS following,
        (SELECT created_at FROM users WHERE id = ${row.userId}) AS joined,
        EXISTS (SELECT 1 FROM performers p WHERE p.declared_by = ${row.userId} AND p.is_self AND p.status = 'verified') AS verified`.execute(this.db);
    const { publications, likes, following, joined, verified } = totals.rows[0]!;
    return {
      username: row.username, displayName: row.displayName, bio: row.bio, self: user?.id === row.userId,
      pictures: { avatar: pictures.avatar_key !== null, banner: pictures.banner_key !== null },
      publications: Number(publications), likes: Number(likes), following: Number(following), joinedAt: joined, verified,
      followers: Number(followers.n), views: Number(views.n), followed: Boolean(followed), subscribed: user ? await this.subscribed(user.id, row.userId) : false,
      subscriptionHtg: row.htg === null ? null : Number(row.htg), subscriptionUsd: row.usd === null ? null : Number(row.usd),
    };
  }

  @Put('creators/:username/follow') @HttpCode(204)
  async follow(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const row = await this.creator(user, username);
    if (row.userId === user.id) throw new Problem(400, 'cannot_follow_self', 'Vous ne pouvez pas vous suivre.');
    // Gratuit si le créateur n'a pas fixé d'abonnement ; sinon il faut être abonné.
    if (row.usd !== null && !(await this.subscribed(user.id, row.userId))) throw new Problem(403, 'subscription_required', 'Pour suivre ce créateur, il faut vous abonner.');
    await this.db.insertInto('follows').values({ follower_user_id: user.id, creator_user_id: row.userId }).onConflict((c) => c.doNothing()).execute();
  }

  @Delete('creators/:username/follow') @HttpCode(204)
  async unfollow(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const row = await this.creator(user, username);
    await this.db.deleteFrom('follows').where('follower_user_id', '=', user.id).where('creator_user_id', '=', row.userId).execute();
  }

  private async subscribed(userId: string, creatorUserId: string) {
    if (await subscribedForLife(this.db, userId)) return true;
    const right = await this.db.selectFrom('entitlements').innerJoin('creator_accounts', 'creator_accounts.id', 'entitlements.creator_id').select('entitlements.id')
      .where('entitlements.user_id', '=', userId).where('entitlements.kind', '=', 'creator').where('creator_accounts.user_id', '=', creatorUserId)
      .where('entitlements.ends_at', '>', new Date()).executeTakeFirst();
    return Boolean(right);
  }

  private async creator(viewer: AuthUser | undefined, username: string) {
    const row = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id').leftJoin('creator_accounts', 'creator_accounts.user_id', 'users.id')
      .select(['users.id as userId', 'username', 'display_name as displayName', 'bio', 'visibility', 'sub_price_usd as usd'])
      .select(gourdes('sub_price_htg', 'sub_price_usd').as('htg'))
      .where(sql<string>`lower(username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!row || (row.visibility === 'private' && viewer?.id !== row.userId)) throw notFound();
    if (viewer && (await this.videos.blocked(viewer.id, row.userId))) throw notFound();
    return row;
  }
}
