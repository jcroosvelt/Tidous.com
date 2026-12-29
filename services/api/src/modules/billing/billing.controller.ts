import { randomUUID } from 'node:crypto';
import { Payments } from '../../integrations/payments/payments.js';
import { fulfil, openOrder, type Sale } from './sales.js';
import { requireCreator } from '../performers/creator.js';
import { PaymentChecks } from './checks.js';
import { gourdes } from '../../database/money.js';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min, ValidateIf } from 'class-validator';
import { CurrentUser, OptionalAuth, Public, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';

/** Prix en centimes : entre 1 et 1 000 000 d'unités. */
export const MAX_PRICE = 100_000_000;
const price = (value: string | null) => (value === null ? null : Number(value));

export class PricesDto {
  // null partout = pas d'offre. Gourdes vides : elles suivent le taux de change.
  @ValidateIf((o) => o.priceHtg !== null) @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg: number | null;
  @ValidateIf((o) => o.priceHtg !== null || o.priceUsd !== null) @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd: number | null;
}

export class RateDto {
  /** Gourdes pour 1 dollar US. */
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(1) @Max(100_000) htgPerUsd: number;
}

export class CommissionDto {
  /** Pourcentage, deux décimales au plus. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) percent: number;
}

export class GrantDto {
  @IsString() username: string;
  @IsIn(['monthly', 'annual']) plan: 'monthly' | 'annual';
  /** Abonnement à ce créateur plutôt qu'à la plateforme. */
  @IsOptional() @IsString() creator?: string;
  /** L'abonné a payé ce créateur : la vente compte dans ses revenus. Sinon l'abonnement est offert. */
  @IsOptional() @IsBoolean() paid?: boolean;
}

/** Offres, réglages et abonnements accordés par un administrateur. Les achats passent par PaymentsController. */
@Controller({ version: '1' })
export class BillingController {
  constructor(@Inject(DB) private readonly db: Db, private readonly payments: Payments, private readonly checks: PaymentChecks) {}

  @OptionalAuth() @Get('plans')
  async plans(@CurrentUser() user: AuthUser | undefined) {
    // Un paiement fait puis quitté trop tôt est confirmé dès le retour sur les offres.
    if (user) await this.checks.pending(user.id, 2);
    const rows = await this.db.selectFrom('platform_plans').select(['code', 'price_usd']).select(gourdes('price_htg', 'price_usd').as('price_htg')).orderBy('months').execute();
    const active = user && await this.db.selectFrom('entitlements').select('ends_at').where('user_id', '=', user.id).where('kind', '=', 'platform').where('ends_at', '>', new Date()).orderBy('ends_at', 'desc').executeTakeFirst();
    return { items: rows.map((r) => ({ code: r.code, priceHtg: price(r.price_htg), priceUsd: price(r.price_usd) })), activeUntil: active?.ends_at ?? null, paymentsAvailable: Boolean(this.payments.current) };
  }

  /** Visible par tout créateur : il doit savoir quelle part Tidous retient. */
  @Get('commission')
  async commission() {
    const row = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    return { percent: row.commission_bps === null ? null : row.commission_bps / 100 };
  }

  @Sensitive() @Roles('admin') @Put('admin/commission') @HttpCode(204)
  async setCommission(@CurrentUser() user: AuthUser, @Body() dto: CommissionDto) {
    const { commission_bps: before } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    await this.db.updateTable('platform_settings').set({ commission_bps: Math.round(dto.percent * 100) }).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'commission.set', target_type: 'platform', metadata_json: JSON.stringify({ ...dto, before: before === null ? null : before / 100 }) }).execute();
  }

  @Public() @Get('exchange-rate')
  async rate() {
    const row = await this.db.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow();
    return { htgPerUsd: price(row.htg_per_usd) };
  }

  @Sensitive() @Roles('admin') @Put('admin/exchange-rate') @HttpCode(204)
  async setRate(@CurrentUser() user: AuthUser, @Body() dto: RateDto) {
    const { htgPerUsd: before } = await this.rate();
    await this.db.updateTable('platform_settings').set({ htg_per_usd: String(dto.htgPerUsd) }).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'rate.set', target_type: 'platform', metadata_json: JSON.stringify({ ...dto, before }) }).execute();
  }

  @Get('creator/prices')
  async myPrices(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('creator_accounts').select(['sub_price_htg', 'sub_price_usd']).where('user_id', '=', user.id).executeTakeFirst();
    return { priceHtg: price(row?.sub_price_htg ?? null), priceUsd: price(row?.sub_price_usd ?? null) };
  }

  @Put('creator/prices') @HttpCode(204)
  async setMyPrices(@CurrentUser() user: AuthUser, @Body() dto: PricesDto) {
    await requireCreator(this.db, user.id);
    await this.requireGourdes(dto);
    const values = { sub_price_htg: dto.priceHtg, sub_price_usd: dto.priceUsd };
    await this.db.insertInto('creator_accounts').values({ user_id: user.id, ...values }).onConflict((c) => c.column('user_id').doUpdateSet(values)).execute();
  }

  @Sensitive() @Roles('admin') @Put('admin/plans/:code') @HttpCode(204)
  async setPlan(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: PricesDto) {
    if (dto.priceUsd !== null && dto.priceHtg === null && (await this.rate()).htgPerUsd === null) throw new Problem(400, 'htg_price_required', 'Enregistrez d’abord le taux de change.');
    await this.requireGourdes(dto);
    const before = await this.db.selectFrom('platform_plans').select(['price_htg', 'price_usd']).where('code', '=', code as 'monthly').executeTakeFirst();
    const result = await this.db.updateTable('platform_plans').set({ price_htg: dto.priceHtg, price_usd: dto.priceUsd }).where('code', '=', code as 'monthly').executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'plan_not_found', 'Offre inconnue.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'plan.price', target_type: 'plan', metadata_json: JSON.stringify({ code, ...dto, before: before && { priceHtg: price(before.price_htg), priceUsd: price(before.price_usd) } }) }).execute();
  }

  @Sensitive() @Roles('admin') @Post('admin/subscriptions') @HttpCode(204)
  async grant(@CurrentUser() user: AuthUser, @Body() dto: GrantDto) {
    const target = await this.db.selectFrom('user_profiles').select('user_id').where('username', '=', dto.username.toLowerCase()).executeTakeFirst();
    if (!target) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    let creator_id: string | null = null;
    let creator_user: string | null = null;
    let price_usd: string | null = null;
    if (dto.creator) {
      const creator = await this.db.selectFrom('creator_accounts').innerJoin('user_profiles', 'user_profiles.user_id', 'creator_accounts.user_id')
        .select(['creator_accounts.id', 'creator_accounts.user_id', 'creator_accounts.sub_price_usd']).where('username', '=', dto.creator.toLowerCase()).executeTakeFirst();
      if (!creator) throw new Problem(404, 'creator_not_found', 'Créateur introuvable.');
      creator_id = creator.id;
      creator_user = creator.user_id;
      price_usd = creator.sub_price_usd;
    }
    const months = dto.plan === 'annual' ? 12 : 1;
    if (dto.paid) {
      if (!creator_id || price_usd === null) throw new Problem(409, 'creator_price_missing', 'Ce créateur n’a pas fixé le prix de son abonnement.');
      const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
      if (commission_bps === null) throw new Problem(409, 'commission_missing', 'Fixez d’abord la part de Tidous.');
      const sale: Sale = { buyer: target.user_id, kind: 'creator', creatorId: creator_id, months, amountUsd: Number(price_usd) * months, commissionBps: commission_bps, provider: 'manual', idempotencyKey: randomUUID() };
      await this.db.transaction().execute(async (trx) => fulfil(trx, await openOrder(trx, sale), user.id));
    } else {
      const ends = new Date();
      ends.setMonth(ends.getMonth() + months);
      await this.db.insertInto('entitlements').values({ user_id: target.user_id, kind: creator_id ? 'creator' : 'platform', creator_id, ends_at: ends, source: 'admin', granted_by: user.id }).execute();
      // S'abonner à un créateur, c'est aussi le suivre.
      if (creator_user && creator_user !== target.user_id) await this.db.insertInto('follows').values({ follower_user_id: target.user_id, creator_user_id: creator_user }).onConflict((c) => c.doNothing()).execute();
    }
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'subscription.grant', target_type: 'user', target_id: target.user_id, metadata_json: JSON.stringify({ plan: dto.plan, creator: dto.creator ?? null, paid: Boolean(dto.paid) }) }).execute();
  }

  private async requireGourdes(dto: PricesDto) {
    if (dto.priceHtg !== null && dto.priceUsd === null) throw new Problem(400, 'usd_price_required', 'Indiquez aussi le prix en dollars.');
    if (dto.priceUsd !== null && dto.priceHtg === null && (await this.rate()).htgPerUsd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
  }
}
