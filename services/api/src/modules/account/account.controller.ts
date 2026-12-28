import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { CONFIG, type Config } from '../../config/env.js';
import { sharedCookieDomain } from '../addresses/hosts.js';
import { AccountService } from './account.service.js';

const strict = { default: { limit: 5, ttl: 60_000 } };

export class ChangePasswordDto {
  @IsOptional() @IsString() @MaxLength(128) current?: string;
  /** Compte Google sans mot de passe : nouvelle confirmation Google. */
  @IsOptional() @IsString() @MaxLength(4096) google?: string;
  @IsString() @Length(10, 128) password: string;
}

export class DeleteAccountDto {
  @IsOptional() @IsString() @MaxLength(128) password?: string;
  @IsOptional() @IsString() @MaxLength(4096) google?: string;
}

/** Ce qu'une personne décide pour son propre compte : le mot de passe (ou Google, à défaut) est redemandé à chaque fois. */
@Controller({ path: 'account', version: '1' })
export class AccountController {
  constructor(private readonly account: AccountService, @Inject(CONFIG) private readonly config: Config) {}

  @Throttle(strict) @Post('password') @HttpCode(204)
  password(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.account.changePassword(user, { password: dto.current, google: dto.google }, dto.password);
  }

  @Throttle(strict) @Post('delete') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteAccountDto, @Req() req: FastifyRequest, @Res({ passthrough: true }) res: FastifyReply) {
    await this.account.delete(user, { password: dto.password, google: dto.google });
    res.clearCookie('tidous_rt', { path: '/v1/auth', domain: sharedCookieDomain(this.config, req.headers.origin) });
  }
}
