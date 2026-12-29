import { Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import { sql } from 'kysely';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';
import { VideoQueries } from '../videos/videos.service.js';

/** Historique de visionnage. */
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
}
