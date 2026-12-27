import { Body, Controller, Get, Inject, Put, Req, Res } from '@nestjs/common';
import { IsBoolean } from 'class-validator';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CurrentUser, OptionalAuth, Public, type AuthUser } from '../../common/auth.guard.js';
import { hashIp } from '../../common/crypto.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { sharedCookieDomain } from '../addresses/hosts.js';

const COOKIE = 'tidous_consent';
export const COOKIE_POLICY_VERSION = '2026-12-draft';

export class CookieConsentDto {
  @IsBoolean() preferences: boolean;
  @IsBoolean() analytics: boolean;
}

@Controller({ path: 'consents/cookies', version: '1' })
export class ConsentsController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  /** `choice` vaut null tant que le visiteur n'a pas choisi (ou si la politique a changé). */
  @Public() @Get()
  read(@Req() req: FastifyRequest) {
    const [version, p, a] = (req.cookies[COOKIE] ?? '').split('.');
    return { version: COOKIE_POLICY_VERSION, choice: version === COOKIE_POLICY_VERSION ? { essential: true, preferences: p === '1', analytics: a === '1' } : null };
  }

  @OptionalAuth() @Put()
  async save(@Body() dto: CookieConsentDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply, @CurrentUser() user?: AuthUser) {
    res.setCookie(COOKIE, `${COOKIE_POLICY_VERSION}.${+dto.preferences}.${+dto.analytics}`, {
      path: '/', maxAge: 180 * 86_400, sameSite: 'lax', httpOnly: true, domain: sharedCookieDomain(this.config, req.headers.origin),
      secure: this.config.env === 'staging' || this.config.env === 'production',
    });
    if (user) {
      const ip_hash = hashIp(req.ip, this.config.jwtSecret);
      await this.db.insertInto('user_consents').values([
        { user_id: user.id, kind: 'cookies_preferences', version: COOKIE_POLICY_VERSION, granted: dto.preferences, ip_hash },
        { user_id: user.id, kind: 'cookies_analytics', version: COOKIE_POLICY_VERSION, granted: dto.analytics, ip_hash },
      ]).execute();
    }
    return { version: COOKIE_POLICY_VERSION, choice: { essential: true, preferences: dto.preferences, analytics: dto.analytics } };
  }
}
