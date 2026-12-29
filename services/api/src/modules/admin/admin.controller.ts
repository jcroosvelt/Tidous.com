import { Trim } from '../../common/input.js';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { sql } from 'kysely';
import { suspend } from './suspension.js';
import type { FastifyRequest } from 'fastify';
import { CurrentUser, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { hashIp } from '../../common/crypto.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db, type Role } from '../../database/db.js';

export class GrantRoleDto {
  @IsIn(['creator', 'moderator', 'admin']) role: Role;
}
export class SuspendDto {
  @Trim() @IsString() @Length(3, 300) reason: string;
}
export class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 50;
  @IsOptional() @IsDateString() before?: string;
}

@Roles('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  @Sensitive() @Post('users/:id/roles') @HttpCode(204)
  async grant(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GrantRoleDto, @Req() req: FastifyRequest) {
    await this.db.transaction().execute(async (trx) => {
      const user = await trx.selectFrom('users').select('id').where('id', '=', id).executeTakeFirst();
      if (!user) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
      await trx.insertInto('user_roles').values({ user_id: id, role_key: dto.role, granted_by: admin.id }).onConflict((c) => c.doNothing()).execute();
      await trx.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'role.grant', target_type: 'user', target_id: id, metadata_json: JSON.stringify({ role: dto.role }), ip_hash: hashIp(req.ip, this.config.jwtSecret) }).execute();
    });
  }

  @Get('suspended')
  async suspended() {
    return { items: await this.db.selectFrom('users').innerJoin('user_profiles', 'user_profiles.user_id', 'users.id').select('username').where('status', '=', 'suspended').orderBy('username').limit(200).execute() };
  }

  @Post('accounts/:username/suspend') @HttpCode(204)
  async suspendAccount(@CurrentUser() admin: AuthUser, @Param('username') username: string, @Body() dto: SuspendDto) {
    const id = await this.account(username);
    await this.db.transaction().execute((trx) => suspend(trx, admin, id, dto.reason));
  }

  @Post('accounts/:username/restore') @HttpCode(204)
  async restore(@CurrentUser() admin: AuthUser, @Param('username') username: string) {
    const id = await this.account(username);
    await this.db.updateTable('users').set({ status: 'active' }).where('id', '=', id).where('status', '=', 'suspended').execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'account.restore', target_type: 'user', target_id: id }).execute();
  }

  private async account(username: string) {
    const row = await this.db.selectFrom('user_profiles').select('user_id').where(sql<string>`lower(username)`, '=', username.toLowerCase()).executeTakeFirst();
    if (!row) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    return row.user_id;
  }

  @Get('audit-logs')
  async logs(@Query() page: PageDto) {
    // Les noms évitent à l'écran d'afficher des identifiants.
    let query = this.db
      .selectFrom('audit_logs as log')
      .leftJoin('user_profiles as actor', 'actor.user_id', 'log.actor_user_id')
      .leftJoin('user_profiles as person', 'person.user_id', 'log.target_id')
      .leftJoin('videos as video', 'video.id', 'log.target_id')
      .select(['log.id', 'log.actor_user_id', 'log.action', 'log.target_type', 'log.target_id', 'log.metadata_json', 'log.created_at', 'actor.username as actor', 'person.username as person', 'video.title as video'])
      .orderBy('log.created_at', 'desc')
      .limit(page.limit);
    if (page.before) query = query.where('log.created_at', '<', new Date(page.before));
    const items = await query.execute();
    return { items, nextBefore: items.length === page.limit ? items.at(-1)!.created_at : null };
  }
}
