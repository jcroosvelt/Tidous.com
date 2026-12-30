import { Trim } from '../../common/input.js';
import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Logger, Param, ParseUUIDPipe, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { CurrentUser, Public, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { gourdes } from '../../database/money.js';
import { METHODS, Payments, type PaymentProvider, type PayMethod } from '../../integrations/payments/payments.js';
import { currencyFor, GeoService } from '../context/geo.service.js';
import { VideoQueries } from '../videos/videos.service.js';
import { PaymentChecks } from './checks.js';
import { PaymentProcessor } from './processor.js';
import { payoutLines } from './payouts.controller.js';
import { openOrder, revoke, type Order, type Sale } from './sales.js';

export class OrderDto {
  @IsIn(['platform', 'creator', 'post', 'call', 'custom']) kind: 'platform' | 'creator' | 'post' | 'call' | 'custom';
  /** Commande privée dont le créateur a proposé le prix. */
  @IsOptional() @IsUUID() requestId?: string;
  /** Offre de la plateforme. */
  @IsOptional() @IsIn(['monthly', 'annual']) plan?: 'monthly' | 'annual';
  /** Pseudo du créateur (abonnement ou appel). */
  @IsOptional() @IsString() creator?: string;
  @IsOptional() @IsUUID() videoId?: string;
  /** MonCash, NatCash ou carte, quand le fournisseur le demande. */
  @IsOptional() @IsIn(METHODS) method?: PayMethod;
  /** Choisie par l'application : la même demande répétée ne crée qu'une commande. */
  @IsString() @Length(8, 80) idempotencyKey: string;
}

export class SimulateDto {
  @IsIn(['succeeded', 'failed']) outcome: 'succeeded' | 'failed';
}

export class RefundDto {
  /** Numéro de la transaction de remboursement faite hors de l'application. */
  @Trim() @IsString() @Length(3, 80) reference: string;
}

type Item = Pick<Sale, 'kind' | 'creatorId' | 'videoId' | 'months' | 'minutes' | 'requestId' | 'amountUsd' | 'commissionBps'> & { htg: number | null };

/** Demandes non payées par heure, et durée pendant laquelle leur page reste servie. */
const MAX_PENDING = 10;
const ORDER_MS = 60 * 60_000;
const missingPrice = () => new Problem(409, 'price_missing', 'Cette offre n’a pas encore de prix.');
const orderView = (o: Order) => ({ id: o.id, kind: o.kind, status: o.status, amountMinor: Number(o.amount_minor), currency: o.currency, method: o.method, test: o.provider === 'sandbox', createdAt: o.created_at });

@Controller({ version: '1' })
export class PaymentsController {
  private readonly logger = new Logger('Paiements');

  constructor(@Inject(DB) private readonly db: Db, private readonly payments: Payments, private readonly geo: GeoService, private readonly videos: VideoQueries, private readonly processor: PaymentProcessor, private readonly checks: PaymentChecks) {}

  @Public() @Get('payments/config')
  config() {
    const current = this.payments.current;
    return { available: Boolean(current), test: current?.test ?? false, recurring: current?.recurring ?? false, methods: current?.methods ?? [], unavailable: current?.closed ?? [] };
  }

  @Get('subscriptions/mine')
  async subscriptions(@CurrentUser() user: AuthUser) {
    const rows = await this.db.selectFrom('subscriptions as s').leftJoin('creator_accounts as c', 'c.id', 's.creator_id').leftJoin('user_profiles as p', 'p.user_id', 'c.user_id')
      .select(['s.id', 's.kind', 's.months', 's.amount_minor', 's.currency', 's.status', 's.renews_at', 'p.username'])
      .where('s.user_id', '=', user.id).where('s.status', 'in', ['active', 'past_due']).orderBy('s.renews_at').execute();
    return { items: rows.map((r) => ({ id: r.id, kind: r.kind, months: r.months, amountMinor: Number(r.amount_minor), currency: r.currency, status: r.status, renewsAt: r.renews_at, creator: r.username })) };
  }

  /** Arrête le renouvellement ; l'accès reste jusqu'à la fin de la période payée. */
  @Post('subscriptions/:id/cancel') @HttpCode(204)
  async stop(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const result = await this.db.updateTable('subscriptions').set({ status: 'canceled' }).where('id', '=', id).where('user_id', '=', user.id).where('status', 'in', ['active', 'past_due']).executeTakeFirst();
    if (!result.numUpdatedRows) throw new Problem(404, 'subscription_not_found', 'Abonnement introuvable.');
  }

  /** Ouvre une commande. Le prix vient toujours du serveur, et rien n'est débloqué avant la confirmation du fournisseur. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('orders')
  async create(@CurrentUser() user: AuthUser, @Body() dto: OrderDto, @Req() req: FastifyRequest) {
    const provider = this.payments.current;
    if (!provider) throw new Problem(503, 'payments_unavailable', 'Le paiement n’est pas encore activé.');
    const method = provider.methods.length ? dto.method : undefined;
    if (provider.methods.length && !(method && provider.methods.includes(method))) throw new Problem(400, 'method_required', 'Choisissez un moyen de paiement.');
    if (method && provider.closed?.includes(method)) throw new Problem(409, 'method_unavailable', 'Ce moyen de paiement est indisponible pour le moment.');
    const same = () => this.db.selectFrom('orders').selectAll().where('buyer_user_id', '=', user.id).where('idempotency_key', '=', dto.idempotencyKey).executeTakeFirst();
    let order = await same();
    if (!order) {
      // Pas de rafale de commandes chez le fournisseur.
      if (method) {
        const { n } = await this.db.selectFrom('orders').select((eb) => eb.fn.countAll().as('n')).where('buyer_user_id', '=', user.id).where('status', '=', 'pending')
          .where(sql<boolean>`created_at > now() - interval '1 hour'`).executeTakeFirstOrThrow();
        if (Number(n) >= MAX_PENDING) throw new Problem(429, 'too_many_orders', 'Trop d’essais de paiement. Réessayez dans une heure.');
      }
      const item = await this.item(user, dto);
      const preferred = currencyFor(this.geo.country(req.ip));
      // MonCash et NatCash encaissent en gourdes : le prix est alors converti au taux fixé par l'administrateur.
      const accepted = method && provider.currencies?.(method);
      const currency = accepted && !accepted.includes(preferred) ? accepted[0]! : preferred;
      if (currency === 'HTG' && item.htg === null && accepted && !accepted.includes('USD')) throw missingPrice();
      const local = currency === 'HTG' && item.htg !== null;
      try {
        order = await openOrder(this.db, { ...item, buyer: user.id, provider: provider.name, method, idempotencyKey: dto.idempotencyKey, currency: local ? 'HTG' : 'USD', amountMinor: local ? item.htg! : item.amountUsd });
      } catch (e) {
        // Deux demandes identiques en même temps.
        order = await same();
        if (!order) throw e;
      }
    }
    if (order.kind !== dto.kind || order.method !== (method ?? null)) throw new Problem(409, 'idempotency_conflict', 'Cette demande de paiement a déjà servi.');
    return { ...orderView(order), paymentUrl: await this.page(provider, order) };
  }

  /** L'acheteur revient de la page de paiement : le serveur interroge le fournisseur. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('orders/:id/check') @HttpCode(200)
  async check(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const mine = () => this.db.selectFrom('orders').selectAll().where('id', '=', id).where('buyer_user_id', '=', user.id).executeTakeFirst();
    if (!(await mine())) throw new Problem(404, 'order_not_found', 'Commande introuvable.');
    await this.checks.settle(id);
    return orderView((await mine())!);
  }

  @Get('orders/mine')
  async mine(@CurrentUser() user: AuthUser) {
    await this.checks.pending(user.id, 3);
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
    await this.processor.process(sandbox.name, sandbox.verify(body, signature)!);
    return orderView(await this.db.selectFrom('orders').selectAll().where('id', '=', id).executeTakeFirstOrThrow());
  }

  @Public() @Post('payments/webhooks/:provider') @HttpCode(200)
  async webhook(@Param('provider') name: string, @Req() req: RawBodyRequest<FastifyRequest>) {
    const provider = this.payments.byName(name);
    // Un fournisseur sans signature (PlopPlop) n'a pas d'adresse d'appel : rien n'est écrit.
    if (!provider?.verify) throw new Problem(404, 'provider_unknown', 'Moyen de paiement inconnu.');
    const header = req.headers['x-tidous-signature'];
    const event = req.rawBody && provider.verify(req.rawBody, typeof header === 'string' ? header : undefined);
    if (!event) {
      await this.db.insertInto('payment_webhook_events').values({ provider: name, event_id: `rejected:${randomUUID()}`, signature_valid: false, processing_status: 'rejected' }).execute();
      throw new Problem(401, 'signature_invalid', 'Signature invalide.');
    }
    await this.processor.process(name, event);
    return { received: true };
  }

  /** La page de paiement de la commande, demandée une fois au fournisseur puis gardée. */
  private async page(provider: PaymentProvider, order: Order) {
    if (order.status !== 'pending' || !order.method || !provider.start) return null;
    // Une vieille demande garderait un ancien prix.
    if (Date.now() - order.created_at.getTime() > ORDER_MS) throw new Problem(409, 'order_expired', 'Cette demande a expiré. Fermez et recommencez.');
    if (order.payment_url) return order.payment_url;
    if (provider.minimumMinor && Number(order.amount_minor) < provider.minimumMinor) {
      throw new Problem(409, 'amount_too_low', 'Ce montant est trop petit pour ce moyen de paiement (20 HTG au minimum).');
    }
    let url: string;
    try {
      url = await provider.start({ id: order.id, amountMinor: Number(order.amount_minor), currency: order.currency, method: order.method });
      if (!url.startsWith('https://')) throw new Error('adresse refusée');
    } catch (e) {
      this.logger.warn(`Paiement non ouvert : ${e instanceof Error ? e.message : 'erreur'}`);
      throw new Problem(502, 'payment_start_failed', 'Le service de paiement ne répond pas. Réessayez dans un instant.');
    }
    await this.db.updateTable('orders').set({ payment_url: url }).where('id', '=', order.id).execute();
    return url;
  }

  private async item(user: AuthUser, dto: OrderDto): Promise<Item> {
    const amount = (value: string | null) => (value === null ? null : Number(value));
    if (dto.kind === 'platform') {
      const plan = dto.plan && await this.db.selectFrom('platform_plans').select(['months', 'price_usd']).select(gourdes('price_htg', 'price_usd').as('price_htg')).where('code', '=', dto.plan).executeTakeFirst();
      if (!plan || plan.price_usd === null) throw missingPrice();
      await this.requireNotRenewing(user.id, 'platform', null);
      return { kind: 'platform', creatorId: null, months: plan.months, amountUsd: Number(plan.price_usd), htg: amount(plan.price_htg), commissionBps: null };
    }
    const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    const sold = (item: Omit<Item, 'commissionBps'>) => {
      if (commission_bps === null) throw missingPrice();
      return { ...item, commissionBps: commission_bps };
    };
    if (dto.kind === 'custom') {
      const request = dto.requestId ? await this.db.selectFrom('custom_requests as r').innerJoin('creator_accounts as c', 'c.id', 'r.creator_id')
        .select(['r.id', 'r.status', 'r.price_usd', 'r.price_htg', 'r.client_user_id', 'c.id as creatorId', 'c.user_id'])
        .select(gourdes('r.price_htg', 'r.price_usd').as('htg')).where('r.id', '=', dto.requestId).executeTakeFirst() : undefined;
      if (!request || request.client_user_id !== user.id || (await this.videos.blocked(user.id, request.user_id))) throw new Problem(404, 'request_not_found', 'Commande introuvable.');
      if (request.status !== 'quoted') throw new Problem(409, 'request_not_payable', 'Cette commande n’attend pas de paiement.');
      return sold({ kind: 'custom', creatorId: request.creatorId, requestId: request.id, months: null, amountUsd: request.price_usd!, htg: amount(request.htg) });
    }
    if (dto.kind === 'post') {
      const video = dto.videoId ? await this.videos.visible(user, dto.videoId) : undefined;
      if (!video || video.status !== 'published' || video.access !== 'paid') throw new Problem(404, 'video_not_found', 'Publication introuvable.');
      if ((await this.videos.unlocked(user, [video])).has(video.id)) throw new Problem(409, 'already_bought', 'Vous avez déjà accès à ce contenu.');
      return sold({ kind: 'post', creatorId: video.creator_id, videoId: video.id, months: null, amountUsd: Number(video.price_usd), htg: amount(video.price_htg) });
    }
    const creator = await this.db.selectFrom('creator_accounts as c').innerJoin('user_profiles as p', 'p.user_id', 'c.user_id')
      .select(['c.id', 'c.user_id', 'c.sub_price_usd', 'c.call_price_usd', 'c.call_minutes'])
      .select([gourdes('c.sub_price_htg', 'c.sub_price_usd').as('sub_htg'), gourdes('c.call_price_htg', 'c.call_price_usd').as('call_htg')])
      .where('p.username', '=', (dto.creator ?? '').toLowerCase()).executeTakeFirst();
    const blocked = creator && await this.db.selectFrom('user_blocks').select('blocker_user_id')
      .where((eb) => eb.or([eb.and([eb('blocker_user_id', '=', creator.user_id), eb('blocked_user_id', '=', user.id)]), eb.and([eb('blocker_user_id', '=', user.id), eb('blocked_user_id', '=', creator.user_id)])])).executeTakeFirst();
    if (!creator || blocked || creator.user_id === user.id) throw new Problem(404, 'creator_not_found', 'Créateur introuvable.');
    if (dto.kind === 'creator') {
      if (creator.sub_price_usd === null) throw missingPrice();
      await this.requireNotRenewing(user.id, 'creator', creator.id);
      return sold({ kind: 'creator', creatorId: creator.id, months: 1, amountUsd: Number(creator.sub_price_usd), htg: amount(creator.sub_htg) });
    }
    if (creator.call_price_usd === null) throw missingPrice();
    const unused = await this.db.selectFrom('entitlements').select('id').where('user_id', '=', user.id).where('kind', '=', 'call').where('creator_id', '=', creator.id)
      .where('used_at', 'is', null).where('ends_at', '>', new Date()).executeTakeFirst();
    if (unused) throw new Problem(409, 'already_bought', 'Vous avez déjà un appel payé avec ce créateur.');
    return sold({ kind: 'call', creatorId: creator.id, months: null, minutes: creator.call_minutes, amountUsd: creator.call_price_usd, htg: amount(creator.call_htg) });
  }

  private async requireNotRenewing(userId: string, kind: 'platform' | 'creator', creatorId: string | null) {
    let query = this.db.selectFrom('subscriptions').select('id').where('user_id', '=', userId).where('kind', '=', kind).where('status', '=', 'active');
    if (creatorId) query = query.where('creator_id', '=', creatorId);
    if (await query.executeTakeFirst()) throw new Problem(409, 'already_subscribed', 'Cet abonnement se renouvelle déjà tout seul.');
  }

  /** Seuls les paiements effectués apparaissent : une demande non payée reste en base, sans s'afficher nulle part. */
  private async list(buyer?: string) {
    const rows = await sql<Order & { buyer: string; creator: string | null; title: string | null; to_refund: boolean }>`
      SELECT o.*, b.username AS buyer, p.username AS creator, v.title,
        o.status = 'succeeded' AND (
          (o.kind = 'custom' AND EXISTS (SELECT 1 FROM custom_requests r WHERE r.id = o.request_id AND (r.status NOT IN ('paid','delivered') OR r.price_usd IS DISTINCT FROM o.amount_usd
            OR EXISTS (SELECT 1 FROM orders f WHERE f.request_id = o.request_id AND f.status = 'succeeded' AND f.amount_usd = r.price_usd AND (f.paid_at, f.id) < (o.paid_at, o.id)))))
          OR (o.kind = 'post' AND EXISTS (SELECT 1 FROM orders f WHERE f.buyer_user_id = o.buyer_user_id AND f.video_id = o.video_id AND f.status = 'succeeded' AND (f.paid_at, f.id) < (o.paid_at, o.id)))
        ) AS to_refund
      FROM orders o JOIN user_profiles b ON b.user_id = o.buyer_user_id
      LEFT JOIN creator_accounts c ON c.id = o.creator_id LEFT JOIN user_profiles p ON p.user_id = c.user_id
      LEFT JOIN videos v ON v.id = o.video_id
      WHERE o.status IN ('succeeded','refunded','disputed') ${buyer ? sql`AND o.buyer_user_id = ${buyer}` : sql``}
      ORDER BY o.created_at DESC LIMIT 200`.execute(this.db);
    return rows.rows.map((o) => ({ ...orderView(o), buyer: o.buyer, creator: o.creator, title: o.title, months: o.months, amountUsd: o.amount_usd, manual: o.provider === 'manual', toRefund: o.to_refund }));
  }

  @Roles('admin') @Get('admin/orders')
  async all() {
    // L'administrateur voit les paiements confirmés même si l'acheteur n'est pas revenu.
    await this.checks.pending(undefined, 8);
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
  @Sensitive() @Roles('admin') @Post('admin/orders/:id/refund') @HttpCode(204)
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
