import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { VideoQueries } from '../videos/videos.service.js';

export class ReactionDto {
  @IsIn([-1, 0, 1]) value: -1 | 0 | 1;
}

export class CommentDto {
  @IsString() @Length(1, 1000) body: string;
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
  async comments(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const video = await this.videos.visible(user, id);
    let query = this.db.selectFrom('video_comments').innerJoin('user_profiles', 'user_profiles.user_id', 'video_comments.user_id')
      .select(['video_comments.id', 'body', 'video_comments.created_at as createdAt', 'username as author', 'video_comments.user_id as authorId'])
      .where('video_id', '=', id).where('deleted_at', 'is', null).orderBy('video_comments.created_at', 'desc').limit(100);
    if (user) query = query.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = video_comments.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = video_comments.user_id))`);
    const staff = user?.roles.some((r) => r === 'admin' || r === 'moderator') ?? false;
    const rows = await query.execute();
    return { items: rows.map(({ authorId, ...c }) => ({ ...c, canDelete: staff || authorId === user?.id || video.ownerId === user?.id })) };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('videos/:id/comments') @HttpCode(204)
  async comment(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentDto) {
    const video = await this.videos.visible(user, id);
    if (!(await this.videos.unlocked(user, [video])).has(id)) throw new Problem(403, 'locked', "Ce contenu n'est pas débloqué.");
    const body = dto.body.trim();
    if (!body) throw new Problem(400, 'empty_comment', 'Écrivez un commentaire.');
    await this.db.insertInto('video_comments').values({ video_id: id, user_id: user.id, body }).execute();
  }

  /** L'auteur du commentaire, l'auteur de la publication ou l'équipe peuvent le retirer. */
  @Delete('comments/:id') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.db.selectFrom('video_comments').innerJoin('videos', 'videos.id', 'video_comments.video_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .select(['video_comments.user_id as author', 'creator_accounts.user_id as owner']).where('video_comments.id', '=', id).where('video_comments.deleted_at', 'is', null).executeTakeFirst();
    const staff = user.roles.some((r) => r === 'admin' || r === 'moderator');
    if (!row || (!staff && row.author !== user.id && row.owner !== user.id)) throw notFound();
    await this.db.updateTable('video_comments').set({ deleted_at: new Date() }).where('id', '=', id).execute();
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
    return {
      username: row.username, displayName: row.displayName, bio: row.bio, self: user?.id === row.userId,
      followers: Number(followers.n), views: Number(views.n), followed: Boolean(followed),
      subscriptionHtg: row.htg === null ? null : Number(row.htg), subscriptionUsd: row.usd === null ? null : Number(row.usd),
    };
  }

  @Put('creators/:username/follow') @HttpCode(204)
  async follow(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const row = await this.creator(user, username);
    if (row.userId === user.id) throw new Problem(400, 'cannot_follow_self', 'Vous ne pouvez pas vous suivre.');
    await this.db.insertInto('follows').values({ follower_user_id: user.id, creator_user_id: row.userId }).onConflict((c) => c.doNothing()).execute();
  }

  @Delete('creators/:username/follow') @HttpCode(204)
  async unfollow(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const row = await this.creator(user, username);
    await this.db.deleteFrom('follows').where('follower_user_id', '=', user.id).where('creator_user_id', '=', row.userId).execute();
  }

  private async creator(viewer: AuthUser | undefined, username: string) {
    const row = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id').leftJoin('creator_accounts', 'creator_accounts.user_id', 'users.id')
      .select(['users.id as userId', 'username', 'display_name as displayName', 'bio', 'visibility', 'sub_price_htg as htg', 'sub_price_usd as usd'])
      .where(sql<string>`lower(username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!row || (row.visibility === 'private' && viewer?.id !== row.userId)) throw notFound();
    if (viewer && (await this.videos.blocked(viewer.id, row.userId))) throw notFound();
    return row;
  }
}
