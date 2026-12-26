import { requireCreator } from '../performers/creator.js';
import { gourdes } from '../../database/money.js';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min, ValidateIf } from 'class-validator';
import { CurrentUser, OptionalAuth, Public, Roles, type AuthUser } from '../../common/auth.guard.js';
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

/**
 * Offres et droits. Aucun paiement n'est encaissé ici : tant que MonCash, NatCash ou la carte ne sont pas
 * reliés, personne ne peut acheter, et seul un administrateur peut accorder un abonnement.
 */
@Controller({ version: '1' })
export class BillingController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @OptionalAuth() @Get('plans')
  async plans(@CurrentUser() user: AuthUser | undefined) {
    const rows = await this.db.selectFrom('platform_plans').select(['code', 'price_usd']).select(gourdes('price_htg', 'price_usd').as('price_htg')).orderBy('months').execute();
    const active = user && await this.db.selectFrom('entitlements').select('ends_at').where('user_id', '=', user.id).where('kind', '=', 'platform').where('ends_at', '>', new Date()).orderBy('ends_at', 'desc').executeTakeFirst();
    return { items: rows.map((r) => ({ code: r.code, priceHtg: price(r.price_htg), priceUsd: price(r.price_usd) })), activeUntil: active?.ends_at ?? null, paymentsAvailable: false };
  }

  /** Visible par tout créateur : il doit savoir quelle part Tidous retient. */
  @Get('commission')
  async commission() {
    const row = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    return { percent: row.commission_bps === null ? null : row.commission_bps / 100 };
  }

  @Roles('admin') @Put('admin/commission') @HttpCode(204)
  async setCommission(@CurrentUser() user: AuthUser, @Body() dto: CommissionDto) {
    await this.db.updateTable('platform_settings').set({ commission_bps: Math.round(dto.percent * 100) }).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'commission.set', target_type: 'platform', metadata_json: JSON.stringify(dto) }).execute();
  }

  @Public() @Get('exchange-rate')
  async rate() {
    const row = await this.db.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow();
    return { htgPerUsd: price(row.htg_per_usd) };
  }

  @Roles('admin') @Put('admin/exchange-rate') @HttpCode(204)
  async setRate(@CurrentUser() user: AuthUser, @Body() dto: RateDto) {
    await this.db.updateTable('platform_settings').set({ htg_per_usd: String(dto.htgPerUsd) }).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'rate.set', target_type: 'platform', metadata_json: JSON.stringify(dto) }).execute();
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

  @Roles('admin') @Put('admin/plans/:code') @HttpCode(204)
  async setPlan(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: PricesDto) {
    await this.requireGourdes(dto);
    const result = await this.db.updateTable('platform_plans').set({ price_htg: dto.priceHtg, price_usd: dto.priceUsd }).where('code', '=', code as 'monthly').executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'plan_not_found', 'Offre inconnue.');
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'plan.price', target_type: 'plan', metadata_json: JSON.stringify({ code, ...dto }) }).execute();
  }

  @Roles('admin') @Post('admin/subscriptions') @HttpCode(204)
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
    let sale: { amount_usd: number; commission_bps: number } | undefined;
    if (dto.paid) {
      if (!creator_id || price_usd === null) throw new Problem(409, 'creator_price_missing', 'Ce créateur n’a pas fixé le prix de son abonnement.');
      const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
      if (commission_bps === null) throw new Problem(409, 'commission_missing', 'Fixez d’abord la part de Tidous.');
      sale = { amount_usd: Number(price_usd) * (dto.plan === 'annual' ? 12 : 1), commission_bps };
    }
    const ends = new Date();
    ends.setMonth(ends.getMonth() + (dto.plan === 'annual' ? 12 : 1));
    await this.db.insertInto('entitlements').values({ user_id: target.user_id, kind: creator_id ? 'creator' : 'platform', creator_id, ends_at: ends, source: 'admin', granted_by: user.id, ...sale }).execute();
    // S'abonner à un créateur, c'est aussi le suivre.
    if (creator_user && creator_user !== target.user_id) await this.db.insertInto('follows').values({ follower_user_id: target.user_id, creator_user_id: creator_user }).onConflict((c) => c.doNothing()).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'subscription.grant', target_type: 'user', target_id: target.user_id, metadata_json: JSON.stringify({ plan: dto.plan, creator: dto.creator ?? null, paid: sale?.amount_usd ?? null }) }).execute();
  }

  private async requireGourdes(dto: PricesDto) {
    if (dto.priceHtg !== null && dto.priceUsd === null) throw new Problem(400, 'usd_price_required', 'Indiquez aussi le prix en dollars.');
    if (dto.priceUsd !== null && dto.priceHtg === null && (await this.rate()).htgPerUsd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
  }
}
