import { Omittable, Trim } from '../../common/input.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Put } from '@nestjs/common';
import { IsIn, IsString, Length, MaxLength } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, OptionalAuth, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';

export class UpdateProfileDto {
  @Omittable() @Trim() @IsString() @Length(1, 60) displayName?: string;
  @Omittable() @Trim() @IsString() @MaxLength(500) bio?: string;
  @Omittable() @IsIn(['public', 'private']) visibility?: 'public' | 'private';
}

const notFound = () => new Problem(404, 'profile_not_found', 'Profil introuvable.');

@Controller({ version: '1' })
export class ProfilesController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('profiles/me')
  async me(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id')
      .select(['users.id', 'email', 'email_verified_at', 'password_set', 'username', 'display_name', 'bio', 'visibility'])
      .where('users.id', '=', user.id).executeTakeFirstOrThrow();
    return { id: row.id, email: row.email, emailVerified: row.email_verified_at !== null, username: row.username, displayName: row.display_name, bio: row.bio, visibility: row.visibility, roles: user.roles, hasPassword: row.password_set };
  }

  @Patch('profiles/me')
  async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    await this.db.updateTable('user_profiles').set({ display_name: dto.displayName, bio: dto.bio, visibility: dto.visibility, updated_at: new Date() }).where('user_id', '=', user.id).execute();
    return this.me(user);
  }

  @OptionalAuth() @Get('profiles/:username')
  async show(@Param('username') username: string, @CurrentUser() viewer?: AuthUser) {
    const row = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id')
      .select(['users.id', 'username', 'display_name', 'bio', 'visibility'])
      .where(sql<string>`lower(username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!row || (row.visibility === 'private' && viewer?.id !== row.id)) throw notFound();
    if (viewer) {
      const block = await this.db.selectFrom('user_blocks').select('blocker_user_id')
        .where((eb) => eb.or([
          eb.and([eb('blocker_user_id', '=', row.id), eb('blocked_user_id', '=', viewer.id)]),
          eb.and([eb('blocker_user_id', '=', viewer.id), eb('blocked_user_id', '=', row.id)]),
        ])).executeTakeFirst();
      if (block) throw notFound();
    }
    return { id: row.id, username: row.username, displayName: row.display_name, bio: row.bio };
  }

  /** Les comptes que l'on a bloqués : le seul endroit d'où les débloquer à coup sûr, leur chaîne étant cachée. */
  @Get('users/blocked')
  async blocked(@CurrentUser() user: AuthUser) {
    const items = await this.db.selectFrom('user_blocks').innerJoin('user_profiles', 'user_profiles.user_id', 'user_blocks.blocked_user_id')
      .select(['user_blocks.blocked_user_id as id', 'username', 'display_name as displayName'])
      .where('blocker_user_id', '=', user.id).orderBy('username').limit(500).execute();
    return { items };
  }

  @Put('users/:id/block') @HttpCode(204)
  async block(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    if (id === user.id) throw new Problem(400, 'cannot_block_self', 'Vous ne pouvez pas vous bloquer.');
    const target = await this.db.selectFrom('users').select('id').where('id', '=', id).executeTakeFirst();
    if (!target) throw notFound();
    await this.db.insertInto('user_blocks').values({ blocker_user_id: user.id, blocked_user_id: id }).onConflict((c) => c.doNothing()).execute();
  }

  @Delete('users/:id/block') @HttpCode(204)
  async unblock(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.db.deleteFrom('user_blocks').where('blocker_user_id', '=', user.id).where('blocked_user_id', '=', id).execute();
  }
}
