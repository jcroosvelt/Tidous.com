import { Body, Controller, Delete, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';
import { Problem } from '../../common/problem.js';
import { Fcm } from '../../integrations/push/fcm.js';
import { pushService, WebPush } from '../../integrations/push/web-push.js';
import { LANGUAGES, type Language } from './push.texts.js';

export class PushTokenDto {
  @Matches(/^[A-Za-z0-9_:.-]{20,512}$/) token: string;
}

export class RegisterPushDto extends PushTokenDto {
  @IsIn(LANGUAGES) language: Language;
  @IsOptional() @IsBoolean() discreet?: boolean;
}

export class BrowserDto {
  @IsString() @MaxLength(1000) endpoint: string;
}

export class RegisterBrowserDto extends BrowserDto {
  /** Clés du navigateur, qui seul pourra lire le texte envoyé. */
  @Matches(/^[A-Za-z0-9_-]{87}=?$/) p256dh: string;
  @Matches(/^[A-Za-z0-9_-]{22}(==)?$/) auth: string;
  @IsIn(LANGUAGES) language: Language;
}

/** Au plus ce nombre de téléphones, ou de navigateurs, par compte ; les plus anciens sont oubliés. */
const DEVICES = 10;

@Controller({ path: 'push', version: '1' })
export class PushController {
  constructor(@Inject(DB) private readonly db: Db, private readonly fcm: Fcm, private readonly web: WebPush) {}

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
    const kept = this.db.selectFrom('push_tokens').select('token').where('user_id', '=', user.id).orderBy('updated_at', 'desc').limit(DEVICES);
    await this.db.deleteFrom('push_tokens').where('user_id', '=', user.id).where('token', 'not in', kept).execute();
  }

  /** La clé publique que le navigateur retient pour accepter nos envois. */
  @Public() @Get('web')
  webKey() {
    return { key: this.web.publicKey };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('web') @HttpCode(204)
  async registerBrowser(@CurrentUser() user: AuthUser, @Body() dto: RegisterBrowserDto) {
    if (!pushService(dto.endpoint)) throw new Problem(400, 'unknown_push_service', 'Ce navigateur ne permet pas les notifications.');
    const values = { user_id: user.id, session_id: user.sessionId, p256dh: dto.p256dh, auth: dto.auth, language: dto.language, updated_at: new Date() };
    // Un navigateur n'appartient qu'au dernier compte qui l'a enregistré.
    await this.db.insertInto('web_push_subscriptions').values({ endpoint: dto.endpoint, ...values }).onConflict((c) => c.column('endpoint').doUpdateSet(values)).execute();
    const kept = this.db.selectFrom('web_push_subscriptions').select('endpoint').where('user_id', '=', user.id).orderBy('updated_at', 'desc').limit(DEVICES);
    await this.db.deleteFrom('web_push_subscriptions').where('user_id', '=', user.id).where('endpoint', 'not in', kept).execute();
  }

  @Delete('web') @HttpCode(204)
  async removeBrowser(@CurrentUser() user: AuthUser, @Body() dto: BrowserDto) {
    await this.db.deleteFrom('web_push_subscriptions').where('endpoint', '=', dto.endpoint).where('user_id', '=', user.id).execute();
  }

  @Delete() @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    await this.db.deleteFrom('push_tokens').where('token', '=', dto.token).where('user_id', '=', user.id).execute();
  }
}
