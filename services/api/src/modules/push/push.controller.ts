import { Body, Controller, Delete, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, Matches } from 'class-validator';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';
import { Fcm } from '../../integrations/push/fcm.js';
import { LANGUAGES, type Language } from './push.texts.js';

export class PushTokenDto {
  @Matches(/^[A-Za-z0-9_:.-]{20,512}$/) token: string;
}

export class RegisterPushDto extends PushTokenDto {
  @IsIn(LANGUAGES) language: Language;
  @IsOptional() @IsBoolean() discreet?: boolean;
}

/** Au plus ce nombre de téléphones par compte ; les plus anciens sont oubliés. */
const PHONES = 10;

@Controller({ path: 'push', version: '1' })
export class PushController {
  constructor(@Inject(DB) private readonly db: Db, private readonly fcm: Fcm) {}

  /** Dit si l'envoi est réglé et si Google accepte la clé. L'identifiant du projet est public : il est dans l'application. */
  @Public() @Get('config')
  async config() {
    const available = (await this.fcm.accessToken()) !== null;
    return { available, projectId: this.fcm.projectId ?? null };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post() @HttpCode(204)
  async register(@CurrentUser() user: AuthUser, @Body() dto: RegisterPushDto) {
    const values = { user_id: user.id, session_id: user.sessionId, language: dto.language, discreet: dto.discreet ?? false, updated_at: new Date() };
    // Un téléphone n'appartient qu'au dernier compte qui s'y est connecté.
    await this.db.insertInto('push_tokens').values({ token: dto.token, ...values }).onConflict((c) => c.column('token').doUpdateSet(values)).execute();
    const kept = this.db.selectFrom('push_tokens').select('token').where('user_id', '=', user.id).orderBy('updated_at', 'desc').limit(PHONES);
    await this.db.deleteFrom('push_tokens').where('user_id', '=', user.id).where('token', 'not in', kept).execute();
  }

  @Delete() @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    await this.db.deleteFrom('push_tokens').where('token', '=', dto.token).where('user_id', '=', user.id).execute();
  }
}
