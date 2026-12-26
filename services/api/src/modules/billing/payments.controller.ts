import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { FastifyRequest } from 'fastify';
import { sql, type Transaction } from 'kysely';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Database, type Db } from '../../database/db.js';
import { gourdes } from '../../database/money.js';
import { Payments, type PaymentEvent } from '../../integrations/payments/payments.js';
import { currencyFor, GeoService } from '../context/geo.service.js';
import { VideoQueries } from '../videos/videos.service.js';
import { payoutLines } from './payouts.controller.js';
import { fulfil, openOrder, revoke, type Order, type Sale } from './sales.js';

export class OrderDto {
  @IsIn(['platform', 'creator', 'post', 'call']) kind: 'platform' | 'creator' | 'post' | 'call';
  /** Offre de la plateforme. */
  @IsOptional() @IsIn(['monthly', 'annual']) plan?: 'monthly' | 'annual';
  /** Pseudo du créateur (abonnement ou appel). */
  @IsOptional() @IsString() creator?: string;
  @IsOptional() @IsUUID() videoId?: string;
  /** Choisie par l'application : la même demande répétée ne crée qu'une commande. */
  @IsString() @Length(8, 80) idempotencyKey: string;
}

export class SimulateDto {
  @IsIn(['succeeded', 'failed']) outcome: 'succeeded' | 'failed';
}

export class RefundDto {
  /** Numéro de la transaction de remboursement faite hors de l'application. */
  @IsString() @Length(3, 80) reference: string;
}

type Item = Pick<Sale, 'kind' | 'creatorId' | 'videoId' | 'months' | 'amountUsd' | 'commissionBps'> & { htg: number | null };

const missingPrice = () => new Problem(409, 'price_missing', 'Cette offre n’a pas encore de prix.');
const orderView = (o: Order) => ({ id: o.id, kind: o.kind, status: o.status, amountMinor: Number(o.amount_minor), currency: o.currency, test: o.provider === 'sandbox', createdAt: o.created_at });

@Controller({ version: '1' })
export class PaymentsController {
  constructor(@Inject(DB) private readonly db: Db, private readonly payments: Payments, private readonly geo: GeoService, private readonly videos: VideoQueries) {}

  @Public() @Get('payments/config')
  config() {
    return { available: Boolean(this.payments.current), test: this.payments.current?.test ?? false };
  }

  /** Ouvre une commande. Le prix vient toujours du serveur, et rien n'est débloqué avant la confirmation signée. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('orders')
  async create(@CurrentUser() user: AuthUser, @Body() dto: OrderDto, @Req() req: FastifyRequest) {
    const provider = this.payments.current;
    if (!provider) throw new Problem(503, 'payments_unavailable', 'Le paiement n’est pas encore activé.');
    const same = () => this.db.selectFrom('orders').selectAll().where('buyer_user_id', '=', user.id).where('idempotency_key', '=', dto.idempotencyKey).executeTakeFirst();
    let order = await same();
    if (!order) {
      const item = await this.item(user, dto);
      const local = currencyFor(this.geo.country(req.ip)) === 'HTG' && item.htg !== null;
      try {
        order = await openOrder(this.db, { ...item, buyer: user.id, provider: provider.name, idempotencyKey: dto.idempotencyKey, currency: local ? 'HTG' : 'USD', amountMinor: local ? item.htg! : item.amountUsd });
      } catch (e) {
        // Deux demandes identiques en même temps.
        order = await same();
        if (!order) throw e;
      }
    }
    if (order.kind !== dto.kind) throw new Problem(409, 'idempotency_conflict', 'Cette demande de paiement a déjà servi.');
    return orderView(order);
  }

  @Get('orders/mine')
  async mine(@CurrentUser() user: AuthUser) {
    return { items: await this.list(user.id) };
  }

  @Post('orders/:id/cancel') @HttpCode(204)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.db.updateTable('orders').set({ status: 'canceled' }).where('id', '=', id).where('buyer_user_id', '=', user.id).where('status', '=', 'pending').execute();
  }

  /** Paiement de test seulement : fabrique la confirmation signée qu'enverrait un fournisseur. */
  @Post('payments/sandbox/:orderId')
  async simulate(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) id: string, @Body() dto: SimulateDto) {
    const sandbox = this.payments.sandbox;
    const order = await this.db.selectFrom('orders').selectAll().where('id', '=', id).where('buyer_user_id', '=', user.id).where('provider', '=', 'sandbox').executeTakeFirst();
    if (!sandbox || !order) throw new Problem(404, 'order_not_found', 'Commande introuvable.');
    const { body, signature } = sandbox.sign({ orderId: order.id, status: dto.outcome, amountMinor: Number(order.amount_minor), currency: order.currency });
    await this.process(sandbox.name, sandbox.verify(body, signature)!);
    return orderView(await this.db.selectFrom('orders').selectAll().where('id', '=', id).executeTakeFirstOrThrow());
  }

  @Public() @Post('payments/webhooks/:provider') @HttpCode(200)
  async webhook(@Param('provider') name: string, @Req() req: RawBodyRequest<FastifyRequest>) {
    const provider = this.payments.byName(name);
    if (!provider) throw new Problem(404, 'provider_unknown', 'Moyen de paiement inconnu.');
    const header = req.headers['x-tidous-signature'];
    const event = req.rawBody && provider.verify(req.rawBody, typeof header === 'string' ? header : undefined);
    if (!event) {
      await this.db.insertInto('payment_webhook_events').values({ provider: name, event_id: `rejected:${randomUUID()}`, signature_valid: false, processing_status: 'rejected' }).execute();
      throw new Problem(401, 'signature_invalid', 'Signature invalide.');
    }
    await this.process(name, event);
    return { received: true };
  }

  /** Traite une confirmation signée, une seule fois. Une panne annule tout : le fournisseur la renverra. */
  private async process(provider: string, event: PaymentEvent) {
    await this.db.transaction().execute(async (trx) => {
      const stored = await trx.insertInto('payment_webhook_events').values({ provider, event_id: event.eventId, signature_valid: true, processed_at: new Date() })
        .onConflict((c) => c.columns(['provider', 'event_id']).doNothing()).returning('id').executeTakeFirst();
      if (!stored) return;
      const problem = await this.apply(trx, provider, event);
      if (problem) await trx.updateTable('payment_webhook_events').set(problem).where('id', '=', stored.id).execute();
    });
  }

  private async apply(trx: Transaction<Database>, provider: string, event: PaymentEvent) {
    const error = (error_message: string) => ({ processing_status: 'error' as const, error_message });
    const order = await trx.selectFrom('orders').selectAll().where('id', '=', event.orderId).where('provider', '=', provider).forUpdate().executeTakeFirst();
    if (!order) return error('commande inconnue');
    if (event.amountMinor !== Number(order.amount_minor) || event.currency !== order.currency) return error('montant différent de la commande');
    const known = await trx.selectFrom('payment_transactions').select('order_id').where('provider', '=', provider).where('provider_transaction_id', '=', event.transactionId).executeTakeFirst();
    if (known && known.order_id !== order.id) return error('transaction déjà utilisée par une autre commande');
    await trx.insertInto('payment_transactions').values({ order_id: order.id, provider, provider_transaction_id: event.transactionId, amount_minor: event.amountMinor, currency: event.currency, status: event.status })
      .onConflict((c) => c.columns(['provider', 'provider_transaction_id']).doUpdateSet({ status: event.status, updated_at: new Date() })).execute();
    const unpaid = order.status === 'pending' || order.status === 'failed' || order.status === 'canceled';
    if (event.status === 'succeeded' && unpaid) return void (await fulfil(trx, order));
    if (event.status === 'failed' && order.status === 'pending') return void (await trx.updateTable('orders').set({ status: 'failed' }).where('id', '=', order.id).execute());
    if ((event.status === 'refunded' || event.status === 'disputed') && order.status === 'succeeded') return void (await revoke(trx, order, event.status));
    return { processing_status: 'ignored' as const };
  }

  private async item(user: AuthUser, dto: OrderDto): Promise<Item> {
    const amount = (value: string | null) => (value === null ? null : Number(value));
    if (dto.kind === 'platform') {
      const plan = dto.plan && await this.db.selectFrom('platform_plans').select(['months', 'price_usd']).select(gourdes('price_htg', 'price_usd').as('price_htg')).where('code', '=', dto.plan).executeTakeFirst();
      if (!plan || plan.price_usd === null) throw missingPrice();
      return { kind: 'platform', creatorId: null, months: plan.months, amountUsd: Number(plan.price_usd), htg: amount(plan.price_htg), commissionBps: null };
    }
    const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    const sold = (item: Omit<Item, 'commissionBps'>) => {
      if (commission_bps === null) throw missingPrice();
      return { ...item, commissionBps: commission_bps };
    };
    if (dto.kind === 'post') {
      const video = dto.videoId ? await this.videos.visible(user, dto.videoId) : undefined;
      if (!video || video.status !== 'published' || video.access !== 'paid') throw new Problem(404, 'video_not_found', 'Publication introuvable.');
      if ((await this.videos.unlocked(user, [video])).has(video.id)) throw new Problem(409, 'already_bought', 'Vous avez déjà accès à ce contenu.');
      return sold({ kind: 'post', creatorId: video.creator_id, videoId: video.id, months: null, amountUsd: Number(video.price_usd), htg: amount(video.price_htg) });
    }
    const creator = await this.db.selectFrom('creator_accounts as c').innerJoin('user_profiles as p', 'p.user_id', 'c.user_id')
      .select(['c.id', 'c.user_id', 'c.sub_price_usd', 'c.call_price_usd'])
      .select([gourdes('c.sub_price_htg', 'c.sub_price_usd').as('sub_htg'), gourdes('c.call_price_htg', 'c.call_price_usd').as('call_htg')])
      .where('p.username', '=', (dto.creator ?? '').toLowerCase()).executeTakeFirst();
    const blocked = creator && await this.db.selectFrom('user_blocks').select('blocker_user_id')
      .where((eb) => eb.or([eb.and([eb('blocker_user_id', '=', creator.user_id), eb('blocked_user_id', '=', user.id)]), eb.and([eb('blocker_user_id', '=', user.id), eb('blocked_user_id', '=', creator.user_id)])])).executeTakeFirst();
    if (!creator || blocked || creator.user_id === user.id) throw new Problem(404, 'creator_not_found', 'Créateur introuvable.');
    if (dto.kind === 'creator') {
      if (creator.sub_price_usd === null) throw missingPrice();
      return sold({ kind: 'creator', creatorId: creator.id, months: 1, amountUsd: Number(creator.sub_price_usd), htg: amount(creator.sub_htg) });
    }
    if (creator.call_price_usd === null) throw missingPrice();
    const unused = await this.db.selectFrom('entitlements').select('id').where('user_id', '=', user.id).where('kind', '=', 'call').where('creator_id', '=', creator.id)
      .where('used_at', 'is', null).where('ends_at', '>', new Date()).executeTakeFirst();
    if (unused) throw new Problem(409, 'already_bought', 'Vous avez déjà un appel payé avec ce créateur.');
    return sold({ kind: 'call', creatorId: creator.id, months: null, amountUsd: creator.call_price_usd, htg: amount(creator.call_htg) });
  }

  private async list(buyer?: string) {
    const rows = await sql<Order & { buyer: string; creator: string | null; title: string | null }>`
      SELECT o.*, b.username AS buyer, p.username AS creator, v.title
      FROM orders o JOIN user_profiles b ON b.user_id = o.buyer_user_id
      LEFT JOIN creator_accounts c ON c.id = o.creator_id LEFT JOIN user_profiles p ON p.user_id = c.user_id
      LEFT JOIN videos v ON v.id = o.video_id
      ${buyer ? sql`WHERE o.buyer_user_id = ${buyer}` : sql``}
      ORDER BY o.created_at DESC LIMIT 200`.execute(this.db);
    return rows.rows.map((o) => ({ ...orderView(o), buyer: o.buyer, creator: o.creator, title: o.title, months: o.months, amountUsd: o.amount_usd, manual: o.provider === 'manual' }));
  }

  @Roles('admin') @Get('admin/orders')
  async all() {
    return { items: await this.list() };
  }

  /** Les chiffres de la plateforme, en centimes de dollar. */
  @Roles('admin') @Get('admin/finance')
  async finance() {
    const { rows: [t] } = await sql<Record<string, string>>`SELECT
      coalesce(sum(amount_usd) FILTER (WHERE status = 'succeeded'), 0) AS sales,
      coalesce(sum(CASE WHEN creator_id IS NULL THEN amount_usd ELSE round(amount_usd * commission_bps / 10000.0) END) FILTER (WHERE status = 'succeeded'), 0) AS platform,
      coalesce(sum(amount_usd) FILTER (WHERE status IN ('refunded','disputed')), 0) AS refunded,
      count(*) FILTER (WHERE status = 'succeeded') AS orders,
      coalesce(sum(amount_usd) FILTER (WHERE status = 'succeeded' AND provider = 'sandbox'), 0) AS test
      FROM orders`.execute(this.db);
    const { rows: [paid] } = await sql<{ paid: string }>`SELECT coalesce(sum(net_usd), 0) AS paid FROM creator_payouts`.execute(this.db);
    const { rows: [bad] } = await sql<{ n: string }>`SELECT count(*) AS n FROM payment_webhook_events WHERE processing_status = 'error'`.execute(this.db);
    const owed = (await payoutLines(this.db)).filter((l) => l.status !== 'paid').reduce((total, l) => total + l.netUsd, 0);
    return { salesUsd: Number(t!.sales), platformUsd: Number(t!.platform), refundedUsd: Number(t!.refunded), orders: Number(t!.orders), testUsd: Number(t!.test), owedUsd: owed, paidUsd: Number(paid!.paid), errors: Number(bad!.n) };
  }

  /** L'administrateur rend l'argent hors de l'application, puis le note ici. */
  @Roles('admin') @Post('admin/orders/:id/refund') @HttpCode(204)
  async refund(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundDto) {
    await this.db.transaction().execute(async (trx) => {
      const order = await trx.selectFrom('orders').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!order) throw new Problem(404, 'order_not_found', 'Commande introuvable.');
      if (order.status !== 'succeeded') throw new Problem(409, 'not_refundable', 'Seule une commande payée peut être remboursée.');
      await revoke(trx, order, 'refunded');
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'order.refund', target_type: 'order', target_id: id, metadata_json: JSON.stringify({ reference: dto.reference.trim(), amountUsd: order.amount_usd }) }).execute();
    });
  }
}
