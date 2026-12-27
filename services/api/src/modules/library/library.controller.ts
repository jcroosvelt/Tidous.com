import { Trim } from '../../common/input.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { flaggedWords } from '../moderation/words.js';
import { requireCreator } from '../performers/creator.js';
import { VideoQueries } from '../videos/videos.service.js';

export class PlaylistDto {
  @Trim() @IsString() @Length(1, 80) title: string;
  /** Une liste publique paraît sur la chaîne : réservée aux créateurs. */
  @IsBoolean() public: boolean;
}

export class ContainsDto {
  @IsOptional() @IsUUID() video?: string;
}

export class PresentDto {
  @IsBoolean() present: boolean;
}

const MAX_LISTS = 100;
const MAX_ITEMS = 500;
const notFound = () => new Problem(404, 'not_found', 'Introuvable.');

@Controller({ version: '1' })
export class LibraryController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries) {}

  /** Les publications que [user] peut encore voir : publiques, en ligne, hors stories et comptes bloqués. */
  private shown(user: AuthUser | undefined) {
    let query = this.videos.base().where('videos.status', '=', 'published').where('videos.visibility', '=', 'public').where('videos.is_story', '=', false);
    if (user) query = query.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = creator_accounts.user_id AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = creator_accounts.user_id))`);
    return query;
  }

  @Get('history')
  async history(@CurrentUser() user: AuthUser) {
    const rows = await this.shown(user).innerJoin('watch_history', 'watch_history.video_id', 'videos.id').where('watch_history.user_id', '=', user.id)
      .orderBy('watch_history.watched_at', 'desc').limit(100).execute();
    const open = await this.videos.unlocked(user, rows);
    return { items: rows.map((r) => this.videos.view(r, open)) };
  }

  @Delete('history') @HttpCode(204)
  async clear(@CurrentUser() user: AuthUser) {
    await this.db.deleteFrom('watch_history').where('user_id', '=', user.id).execute();
  }

  @Delete('history/:videoId') @HttpCode(204)
  async forget(@CurrentUser() user: AuthUser, @Param('videoId', ParseUUIDPipe) videoId: string) {
    await this.db.deleteFrom('watch_history').where('user_id', '=', user.id).where('video_id', '=', videoId).execute();
  }

  /** Mes listes ; [video] indique celles qui contiennent déjà cette publication. */
  @Get('playlists')
  async mine(@CurrentUser() user: AuthUser, @Query() dto: ContainsDto) {
    return { items: await this.lists(user.id, false, dto.video) };
  }

  @OptionalAuth() @Get('creators/:username/playlists')
  async ofCreator(@CurrentUser() user: AuthUser | undefined, @Param('username') username: string) {
    const owner = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id').select('users.id')
      .where(sql<string>`lower(username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!owner || (user && (await this.videos.blocked(user.id, owner.id)))) throw notFound();
    return { items: (await this.lists(owner.id, true)).filter((l) => l.count > 0) };
  }

  private async lists(userId: string, publicOnly: boolean, video?: string) {
    let query = this.db.selectFrom('playlists').select(['id', 'title', 'public'])
      .select([
        sql<string>`(SELECT count(*) FROM playlist_items i JOIN videos v ON v.id = i.video_id WHERE i.playlist_id = playlists.id AND v.status = 'published' AND v.visibility = 'public' AND v.deleted_at IS NULL)`.as('count'),
        sql<boolean>`EXISTS (SELECT 1 FROM playlist_items i WHERE i.playlist_id = playlists.id AND i.video_id = ${video ?? null}::uuid)`.as('contains'),
      ])
      .where('user_id', '=', userId).orderBy('created_at', 'desc');
    if (publicOnly) query = query.where('public', '=', true);
    return (await query.execute()).map((l) => ({ ...l, count: Number(l.count) }));
  }

  @OptionalAuth() @Get('playlists/:id')
  async show(@CurrentUser() user: AuthUser | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const list = await this.db.selectFrom('playlists').innerJoin('user_profiles', 'user_profiles.user_id', 'playlists.user_id')
      .select(['playlists.id', 'title', 'public', 'playlists.user_id as ownerId', 'username as owner']).where('playlists.id', '=', id).executeTakeFirst();
    const mine = list !== undefined && list.ownerId === user?.id;
    if (!list || (!mine && !list.public) || (user && (await this.videos.blocked(user.id, list.ownerId)))) throw notFound();
    const rows = await this.shown(user).innerJoin('playlist_items', 'playlist_items.video_id', 'videos.id').where('playlist_items.playlist_id', '=', id)
      .orderBy('playlist_items.added_at').execute();
    const open = user ? await this.videos.unlocked(user, rows) : null;
    return { id, title: list.title, public: list.public, owner: list.owner, mine, items: rows.map((r) => this.videos.view(r, open)) };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('playlists')
  async create(@CurrentUser() user: AuthUser, @Body() dto: PlaylistDto) {
    const title = await this.title(user, dto);
    const { n } = await this.db.selectFrom('playlists').select((eb) => eb.fn.countAll().as('n')).where('user_id', '=', user.id).executeTakeFirstOrThrow();
    if (Number(n) >= MAX_LISTS) throw new Problem(400, 'too_many_playlists', 'Vous avez atteint le nombre maximal de listes.');
    return this.db.insertInto('playlists').values({ user_id: user.id, title, public: dto.public }).returning('id').executeTakeFirstOrThrow();
  }

  @Put('playlists/:id') @HttpCode(204)
  async edit(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PlaylistDto) {
    const title = await this.title(user, dto);
    const result = await this.db.updateTable('playlists').set({ title, public: dto.public }).where('id', '=', id).where('user_id', '=', user.id).executeTakeFirst();
    if (!result.numUpdatedRows) throw notFound();
  }

  @Delete('playlists/:id') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const result = await this.db.deleteFrom('playlists').where('id', '=', id).where('user_id', '=', user.id).executeTakeFirst();
    if (!result.numDeletedRows) throw notFound();
  }

  @Put('playlists/:id/videos/:videoId') @HttpCode(204)
  async put(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('videoId', ParseUUIDPipe) videoId: string, @Body() dto: PresentDto) {
    const list = await this.db.selectFrom('playlists').select('id').where('id', '=', id).where('user_id', '=', user.id).executeTakeFirst();
    if (!list) throw notFound();
    if (!dto.present) {
      await this.db.deleteFrom('playlist_items').where('playlist_id', '=', id).where('video_id', '=', videoId).execute();
      return;
    }
    const video = await this.shown(user).where('videos.id', '=', videoId).executeTakeFirst();
    if (!video) throw notFound();
    const { n } = await this.db.selectFrom('playlist_items').select((eb) => eb.fn.countAll().as('n')).where('playlist_id', '=', id).executeTakeFirstOrThrow();
    if (Number(n) >= MAX_ITEMS) throw new Problem(400, 'playlist_full', 'Cette liste est pleine.');
    await this.db.insertInto('playlist_items').values({ playlist_id: id, video_id: videoId }).onConflict((c) => c.doNothing()).execute();
  }

  /** Un titre public est lu par tous : les mots surveillés y sont refusés. */
  private async title(user: AuthUser, dto: PlaylistDto) {
    const title = dto.title.trim();
    if (!title) throw new Problem(400, 'title_required', 'Donnez un nom à la liste.');
    if (dto.public) {
      await requireCreator(this.db, user.id);
      const words = (await this.db.selectFrom('moderation_words').select('word').execute()).map((w) => w.word);
      if (flaggedWords(title, words).length) throw new Problem(400, 'title_flagged', 'Ce titre contient un mot surveillé : choisissez-en un autre.');
    }
    return title;
  }
}
