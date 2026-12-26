import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { FastifyRequest } from 'fastify';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.guard.js';
import { hashIp } from '../../common/crypto.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db, type Role } from '../../database/db.js';

export class GrantRoleDto {
  @IsIn(['creator', 'moderator', 'admin']) role: Role;
}
export class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 50;
  @IsOptional() @IsDateString() before?: string;
}

@Roles('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  @Post('users/:id/roles') @HttpCode(204)
  async grant(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GrantRoleDto, @Req() req: FastifyRequest) {
    await this.db.transaction().execute(async (trx) => {
      const user = await trx.selectFrom('users').select('id').where('id', '=', id).executeTakeFirst();
      if (!user) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
      await trx.insertInto('user_roles').values({ user_id: id, role_key: dto.role, granted_by: admin.id }).onConflict((c) => c.doNothing()).execute();
      await trx.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'role.grant', target_type: 'user', target_id: id, metadata_json: JSON.stringify({ role: dto.role }), ip_hash: hashIp(req.ip, this.config.jwtSecret) }).execute();
    });
  }

  @Get('audit-logs')
  async logs(@Query() page: PageDto) {
    let query = this.db.selectFrom('audit_logs').select(['id', 'actor_user_id', 'action', 'target_type', 'target_id', 'metadata_json', 'created_at']).orderBy('created_at', 'desc').limit(page.limit);
    if (page.before) query = query.where('created_at', '<', new Date(page.before));
    const items = await query.execute();
    return { items, nextBefore: items.length === page.limit ? items.at(-1)!.created_at : null };
  }
}
