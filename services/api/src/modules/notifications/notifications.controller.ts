import { Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { sql } from 'kysely';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';

/** Les notifications sont créées par la base (déclencheurs de la migration 0006). */
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const visible = sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = ${user.id} AND b.blocked_user_id = notifications.actor_id) OR (b.blocker_user_id = notifications.actor_id AND b.blocked_user_id = ${user.id}))`;
    const items = await this.db.selectFrom('notifications')
      .leftJoin('user_profiles', 'user_profiles.user_id', 'notifications.actor_id').leftJoin('videos', 'videos.id', 'notifications.video_id')
      .select(['notifications.id', 'notifications.kind', 'user_profiles.username as actor', 'notifications.video_id as videoId', 'videos.title', 'notifications.created_at as createdAt', 'read_at'])
      .where('notifications.user_id', '=', user.id).where(visible).orderBy('notifications.created_at', 'desc').limit(50).execute();
    const unread = await this.db.selectFrom('notifications').select((eb) => eb.fn.countAll().as('n')).where('user_id', '=', user.id).where('read_at', 'is', null).where(visible).executeTakeFirstOrThrow();
    const messages = await this.db.selectFrom('messages').innerJoin('conversations', 'conversations.id', 'messages.conversation_id').select((eb) => eb.fn.countAll().as('n'))
      .where((eb) => eb.or([eb('user_a', '=', user.id), eb('user_b', '=', user.id)])).where('sender_id', '<>', user.id).where('read_at', 'is', null).executeTakeFirstOrThrow();
    return { items: items.map(({ read_at, ...n }) => ({ ...n, read: read_at !== null })), unread: Number(unread.n), unreadMessages: Number(messages.n) };
  }

  @Post('read') @HttpCode(204)
  async read(@CurrentUser() user: AuthUser) {
    await this.db.updateTable('notifications').set({ read_at: new Date() }).where('user_id', '=', user.id).where('read_at', 'is', null).execute();
  }
}
