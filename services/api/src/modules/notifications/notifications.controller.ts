import { Body, Controller, Get, HttpCode, Inject, Post, Put, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';

/** Ce qu'on peut couper. Les avis sur ses publications, ses paiements et ses commandes arrivent toujours. */
export const MUTABLE = { publications: ['new_publication', 'new_story', 'live'], comments: ['comment', 'reply'], likes: ['like'], follows: ['follow'] };

export class PreferencesDto {
  @IsArray() @ArrayUnique() @IsIn(Object.keys(MUTABLE), { each: true }) muted: (keyof typeof MUTABLE)[];
}

export class InboxDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit: number = 50;
}

/** Les notifications sont créées par la base (déclencheurs de la migration 0006). */
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() { limit }: InboxDto) {
    const hidden = (await this.muted(user.id)).flatMap((category) => MUTABLE[category as keyof typeof MUTABLE] ?? []);
    const visible = sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = ${user.id} AND b.blocked_user_id = notifications.actor_id) OR (b.blocker_user_id = notifications.actor_id AND b.blocked_user_id = ${user.id}))
      AND NOT (notifications.kind = ANY(${sql.val(hidden)}::text[]))`;
    const items = await this.db.selectFrom('notifications')
      .leftJoin('user_profiles', 'user_profiles.user_id', 'notifications.actor_id').leftJoin('videos', 'videos.id', 'notifications.video_id')
      .select(['notifications.id', 'notifications.kind', 'user_profiles.username as actor', 'notifications.video_id as videoId', 'videos.title', 'notifications.created_at as createdAt', 'read_at'])
      .where('notifications.user_id', '=', user.id).where(visible).orderBy('notifications.created_at', 'desc').limit(limit + 1).execute();
    const more = items.length > limit;
    if (more) items.pop();
    const unread = await this.db.selectFrom('notifications').select((eb) => eb.fn.countAll().as('n')).where('user_id', '=', user.id).where('read_at', 'is', null).where(visible).executeTakeFirstOrThrow();
    const messages = await this.db.selectFrom('messages').innerJoin('conversations', 'conversations.id', 'messages.conversation_id').select((eb) => eb.fn.countAll().as('n'))
      .where((eb) => eb.or([eb('user_a', '=', user.id), eb('user_b', '=', user.id)])).where('sender_id', '<>', user.id).where('read_at', 'is', null).executeTakeFirstOrThrow();
    return { more, items: items.map(({ read_at, ...n }) => ({ ...n, read: read_at !== null })), unread: Number(unread.n), unreadMessages: Number(messages.n) };
  }

  private async muted(userId: string) {
    return (await this.db.selectFrom('user_profiles').select('muted_notifications').where('user_id', '=', userId).executeTakeFirstOrThrow()).muted_notifications;
  }

  @Get('preferences')
  async preferences(@CurrentUser() user: AuthUser) {
    return { muted: await this.muted(user.id) };
  }

  @Put('preferences') @HttpCode(204)
  async choose(@CurrentUser() user: AuthUser, @Body() dto: PreferencesDto) {
    await this.db.updateTable('user_profiles').set({ muted_notifications: dto.muted }).where('user_id', '=', user.id).execute();
  }

  @Post('read') @HttpCode(204)
  async read(@CurrentUser() user: AuthUser) {
    await this.db.updateTable('notifications').set({ read_at: new Date() }).where('user_id', '=', user.id).where('read_at', 'is', null).execute();
  }
}
