import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { sharedCookieDomain } from '../addresses/hosts.js';
import { CONFIG, type Config } from '../../config/env.js';
import { ConfirmDto, EmailDto, GoogleDto, LoginDto, RefreshDto, RegisterDto, ResetPasswordDto, TokenDto } from './auth.dto.js';
import { AuthService, REFRESH_DAYS, type Tokens } from './auth.service.js';

const COOKIE = 'tidous_rt';
const strict = { default: { limit: 10, ttl: 60_000 } };
/** Pas de création de comptes en série. Assez large pour une adresse partagée par plusieurs téléphones. */
const signups = { default: { limit: 20, ttl: 3_600_000 } };
/** Le navigateur envoie cet en-tête ; un formulaire tiers ne peut pas le faire (protection CSRF). */
const isWeb = (req: FastifyRequest) => req.headers['x-tidous-client'] === 'web';
const client = (req: FastifyRequest) => ({ ip: req.ip, device: req.headers['user-agent'] });

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService, @Inject(CONFIG) private readonly config: Config) {}

  @Public() @Throttle(signups) @Post('register')
  async register(@Body() dto: RegisterDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    return this.deliver(await this.auth.register(dto, client(req)), req, res);
  }

  @Public() @Throttle(strict) @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    return this.deliver(await this.auth.login(dto, client(req)), req, res);
  }

  @Public() @Throttle(strict) @Post('google') @HttpCode(200)
  async google(@Body() dto: GoogleDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    return this.deliver(await this.auth.google(dto, client(req)), req, res);
  }

  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Body() dto: RefreshDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    const token = isWeb(req) ? req.cookies[COOKIE] : dto.refreshToken;
    if (!token) throw new Problem(401, 'invalid_refresh_token', 'Aucune session.');
    return this.deliver(await this.auth.refresh(token), req, res);
  }

  @Post('logout') @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    await this.auth.revoke(user.id, user.sessionId);
    res.clearCookie(COOKIE, { path: '/v1/auth', domain: sharedCookieDomain(this.config, req.headers.origin) });
  }

  @Throttle(strict) @Post('confirm') @HttpCode(204)
  confirm(@CurrentUser() user: AuthUser, @Body() dto: ConfirmDto) {
    return this.auth.confirm(user.id, user.sessionId, dto.password);
  }

  @Get('sessions')
  async sessions(@CurrentUser() user: AuthUser) {
    return { items: (await this.auth.sessions(user.id)).map((s) => ({ ...s, current: s.id === user.sessionId })) };
  }

  @Delete('sessions/:id') @HttpCode(204)
  revoke(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.revoke(user.id, id);
  }

  @Public() @Throttle(strict) @Post('verify-email/request') @HttpCode(202)
  requestVerification(@Body() dto: EmailDto) {
    return this.auth.requestEmailToken(dto.email, 'verify_email');
  }

  @Public() @Throttle(strict) @Post('verify-email/confirm') @HttpCode(204)
  verifyEmail(@Body() dto: TokenDto) {
    return this.auth.verifyEmail(dto.token);
  }

  @Public() @Throttle(strict) @Post('password/forgot') @HttpCode(202)
  forgot(@Body() dto: EmailDto) {
    return this.auth.requestEmailToken(dto.email, 'reset_password');
  }

  @Public() @Throttle(strict) @Post('password/reset') @HttpCode(204)
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  private deliver(tokens: Tokens, req: FastifyRequest, res: FastifyReply) {
    if (!isWeb(req)) return tokens;
    res.setCookie(COOKIE, tokens.refreshToken, {
      httpOnly: true, sameSite: 'strict', path: '/v1/auth', maxAge: REFRESH_DAYS * 86_400, domain: sharedCookieDomain(this.config, req.headers.origin),
      secure: this.config.env === 'staging' || this.config.env === 'production',
    });
    return { accessToken: tokens.accessToken };
  }
}
