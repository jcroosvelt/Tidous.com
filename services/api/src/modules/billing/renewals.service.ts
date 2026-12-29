import { Inject, Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { gourdes } from '../../database/money.js';
import { Payments } from '../../integrations/payments/payments.js';
import { PaymentProcessor } from './processor.js';
import { openOrder } from './sales.js';

const EVERY_MS = 10 * 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Après trois refus, à un jour d'intervalle, l'abonnement s'arrête. */
const ATTEMPTS = 3;

/** Prélève les abonnements arrivés à échéance ; sans prélèvement possible, prévient avant la fin. */
@Injectable()
export class Renewals implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Renewals');
  private timer?: NodeJS.Timeout;

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly payments: Payments, private readonly processor: PaymentProcessor) {}

  onModuleInit() {
    // Les tests déclenchent eux-mêmes les échéances.
    if (this.config.env === 'test') return;
    this.timer = setInterval(() => void this.run().catch((e) => this.logger.error(String(e))), EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  async run(now = new Date()) {
    await this.remind(now);
    const soon = new Date(now.getTime() + HOUR);
    const due = await this.db.selectFrom('subscriptions').select('id').where('status', 'in', ['active', 'past_due'])
      .where(sql<boolean>`coalesce(next_attempt_at, renews_at) <= ${soon}`).orderBy('renews_at').limit(200).execute();
    for (const { id } of due) {
      try {
        await this.renew(id, now);
      } catch (e) {
        this.logger.error(`abonnement ${id} : ${String(e)}`);
      }
    }
  }

  /** Trois jours avant la fin d'une période payée qui ne se renouvellera pas seule : un avis, une seule fois par période. */
  private async remind(now: Date) {
    const soon = new Date(now.getTime() + 3 * DAY);
    await sql`
      INSERT INTO notifications (user_id, kind, actor_id)
      SELECT e.user_id, 'expiring', c.user_id
      FROM (SELECT user_id, kind, creator_id, max(ends_at) AS ends FROM entitlements WHERE kind IN ('platform', 'creator') AND ends_at IS NOT NULL GROUP BY 1, 2, 3) e
      LEFT JOIN creator_accounts c ON c.id = e.creator_id
      WHERE e.ends > ${now} AND e.ends <= ${soon}
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = e.user_id AND s.kind = e.kind AND s.creator_id IS NOT DISTINCT FROM e.creator_id AND s.status IN ('active', 'past_due'))
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = e.user_id AND n.kind = 'expiring' AND n.actor_id IS NOT DISTINCT FROM c.user_id AND n.created_at > e.ends - interval '4 days')
      ON CONFLICT (user_id, kind, actor_id, video_id) WHERE kind NOT IN ('comment', 'reply') DO UPDATE SET created_at = now(), read_at = NULL`.execute(this.db);
  }

  private async renew(id: string, now: Date) {
    const sub = await this.db.selectFrom('subscriptions').selectAll().where('id', '=', id).executeTakeFirst();
    const provider = sub && this.payments.byName(sub.provider);
    // Sans moyen de prélever, rien n'est tenté ni annulé.
    if (!sub || !provider?.recurring || !provider.charge || !provider.verify) return;
    const price = await this.price(sub);
    if (!price) return void (await this.db.updateTable('subscriptions').set({ status: 'ended' }).where('id', '=', id).execute());
    // Jamais plus cher que ce qui a été accepté.
    const cheaper = price.usd < sub.amount_usd;
    const amountUsd = cheaper ? price.usd : sub.amount_usd;
    const amountMinor = cheaper ? (sub.currency === 'HTG' && price.htg !== null ? price.htg : sub.currency === 'USD' ? price.usd : Number(sub.amount_minor)) : Number(sub.amount_minor);
    // Une clé par échéance et par essai : un arrêt en cours de route ne prélève pas deux fois.
    const key = `renew:${id}:${sub.renews_at.getTime()}:${sub.failures}`;
    const find = () => this.db.selectFrom('orders').selectAll().where('buyer_user_id', '=', sub.user_id).where('idempotency_key', '=', key).executeTakeFirst();
    const order = (await find()) ?? await openOrder(this.db, {
      buyer: sub.user_id, kind: sub.kind, creatorId: sub.creator_id, months: sub.months, amountUsd, amountMinor, currency: sub.currency,
      commissionBps: price.commissionBps, provider: sub.provider, idempotencyKey: key, subscriptionId: id,
    });
    if (order.status === 'pending') {
      const answer = await provider.charge({ id: order.id, amountMinor: Number(order.amount_minor), currency: order.currency });
      const event = provider.verify(answer.body, answer.signature);
      if (event) await this.processor.process(provider.name, event);
    }
    const after = await find();
    if (after?.status === 'succeeded') return this.notify(sub, 'renewed');
    const failures = sub.failures + 1;
    await this.db.updateTable('subscriptions').set({ failures, status: failures >= ATTEMPTS ? 'ended' : 'past_due', next_attempt_at: new Date(now.getTime() + DAY) }).where('id', '=', id).execute();
    await this.notify(sub, 'renewal_failed');
  }

  /** Le prix du jour, ou null si l'offre n'existe plus (ou que les deux personnes se sont bloquées). */
  private async price(sub: { user_id: string; kind: 'platform' | 'creator'; creator_id: string | null; months: number }) {
    const value = (v: string | null) => (v === null ? null : Number(v));
    const active = await this.db.selectFrom('users').select('id').where('id', '=', sub.user_id).where('status', '=', 'active').executeTakeFirst();
    if (!active) return null;
    if (sub.kind === 'platform') {
      const plan = await this.db.selectFrom('platform_plans').select('price_usd').select(gourdes('price_htg', 'price_usd').as('price_htg')).where('months', '=', sub.months).executeTakeFirst();
      return plan?.price_usd ? { usd: Number(plan.price_usd), htg: value(plan.price_htg), commissionBps: null } : null;
    }
    const creator = await this.db.selectFrom('creator_accounts as c').innerJoin('users', 'users.id', 'c.user_id').select(['c.sub_price_usd', 'c.user_id'])
      .select(gourdes('c.sub_price_htg', 'c.sub_price_usd').as('htg')).where('c.id', '=', sub.creator_id!).where('users.status', '=', 'active').executeTakeFirst();
    const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
    if (!creator?.sub_price_usd || commission_bps === null) return null;
    const blocked = await this.db.selectFrom('user_blocks').select('blocker_user_id')
      .where((eb) => eb.or([eb.and([eb('blocker_user_id', '=', creator.user_id), eb('blocked_user_id', '=', sub.user_id)]), eb.and([eb('blocker_user_id', '=', sub.user_id), eb('blocked_user_id', '=', creator.user_id)])])).executeTakeFirst();
    return blocked ? null : { usd: Number(creator.sub_price_usd) * sub.months, htg: value(creator.htg) === null ? null : Number(creator.htg) * sub.months, commissionBps: commission_bps };
  }

  private async notify(sub: { user_id: string; creator_id: string | null }, kind: 'renewed' | 'renewal_failed') {
    await sql`INSERT INTO notifications (user_id, kind, actor_id) VALUES (${sub.user_id}, ${kind}, (SELECT user_id FROM creator_accounts WHERE id = ${sub.creator_id}))
      ON CONFLICT (user_id, kind, actor_id, video_id) WHERE kind NOT IN ('comment','reply') DO UPDATE SET created_at = now(), read_at = NULL`.execute(this.db);
  }
}
