import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { IsIn, IsInt, IsString, Max, Min, ValidateIf } from 'class-validator';
import { CurrentUser, OptionalAuth, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';

/** Prix en centimes : entre 1 et 1 000 000 d'unités. */
export const MAX_PRICE = 100_000_000;
const price = (value: string | null) => (value === null ? null : Number(value));

export class PricesDto {
  // null = pas d'offre ; les deux devises vont ensemble.
  @ValidateIf((o) => o.priceHtg !== null || o.priceUsd !== null) @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg: number | null;
  @ValidateIf((o) => o.priceHtg !== null || o.priceUsd !== null) @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd: number | null;
}

export class GrantDto {
  @IsString() username: string;
  @IsIn(['monthly', 'annual']) plan: 'monthly' | 'annual';
}

/**
 * Offres et droits. Aucun paiement n'est encaissé ici : tant que MonCash, NatCash ou la carte ne sont pas
 * reliés, personne ne peut acheter, et seul un administrateur peut accorder un abonnement.
 */
@Controller({ version: '1' })
export class BillingController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @OptionalAuth() @Get('plans')
  async plans(@CurrentUser() user: AuthUser | undefined) {
    const rows = await this.db.selectFrom('platform_plans').selectAll().orderBy('months').execute();
    const active = user && await this.db.selectFrom('entitlements').select('ends_at').where('user_id', '=', user.id).where('kind', '=', 'platform').where('ends_at', '>', new Date()).orderBy('ends_at', 'desc').executeTakeFirst();
    return { items: rows.map((r) => ({ code: r.code, priceHtg: price(r.price_htg), priceUsd: price(r.price_usd) })), activeUntil: active?.ends_at ?? null, paymentsAvailable: false };
  }

  @Get('creator/prices')
  async myPrices(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('creator_accounts').select(['sub_price_htg', 'sub_price_usd']).where('user_id', '=', user.id).executeTakeFirst();
    return { priceHtg: price(row?.sub_price_htg ?? null), priceUsd: price(row?.sub_price_usd ?? null) };
  }

  @Put('creator/prices') @HttpCode(204)
  async setMyPrices(@CurrentUser() user: AuthUser, @Body() dto: PricesDto) {
    const values = { sub_price_htg: dto.priceHtg, sub_price_usd: dto.priceUsd };
    await this.db.insertInto('creator_accounts').values({ user_id: user.id, ...values }).onConflict((c) => c.column('user_id').doUpdateSet(values)).execute();
  }

  @Roles('admin') @Put('admin/plans/:code') @HttpCode(204)
  async setPlan(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: PricesDto) {
    const result = await this.db.updateTable('platform_plans').set({ price_htg: dto.priceHtg, price_usd: dto.priceUsd }).where('code', '=', code as 'monthly').executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'plan_not_found', 'Offre inconnue.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'plan.price', target_type: 'plan', metadata_json: JSON.stringify({ code, ...dto }) }).execute();
  }

  @Roles('admin') @Post('admin/subscriptions') @HttpCode(204)
  async grant(@CurrentUser() user: AuthUser, @Body() dto: GrantDto) {
    const target = await this.db.selectFrom('user_profiles').select('user_id').where('username', '=', dto.username.toLowerCase()).executeTakeFirst();
    if (!target) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    const ends = new Date();
    ends.setMonth(ends.getMonth() + (dto.plan === 'annual' ? 12 : 1));
    await this.db.insertInto('entitlements').values({ user_id: target.user_id, kind: 'platform', ends_at: ends, source: 'admin', granted_by: user.id }).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'subscription.grant', target_type: 'user', target_id: target.user_id, metadata_json: JSON.stringify({ plan: dto.plan }) }).execute();
  }
}
