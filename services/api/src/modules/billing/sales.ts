import { sql, type Transaction } from 'kysely';
import type { Database, Db, OrderKind } from '../../database/db.js';

export interface Sale {
  buyer: string;
  kind: OrderKind;
  creatorId: string | null;
  videoId?: string | null;
  /** Durée d'un abonnement ; null pour une publication ou un appel. */
  months: number | null;
  /** Durée d'un appel vidéo. */
  minutes?: number | null;
  amountUsd: number;
  amountMinor?: number;
  currency?: 'USD' | 'HTG';
  commissionBps: number | null;
  provider: string;
  idempotencyKey: string;
  /** Renouvellement d'un abonnement existant. */
  subscriptionId?: string;
  /** Commande privée payée. */
  requestId?: string;
  method?: 'moncash' | 'natcash' | 'card';
}

export type Order = Awaited<ReturnType<typeof openOrder>>;

export const openOrder = (db: Db | Transaction<Database>, s: Sale) =>
  db.insertInto('orders').values({
    buyer_user_id: s.buyer, kind: s.kind, creator_id: s.creatorId, video_id: s.videoId ?? null, months: s.months, minutes: s.minutes ?? null,
    amount_usd: s.amountUsd, amount_minor: s.amountMinor ?? s.amountUsd, currency: s.currency ?? 'USD',
    commission_bps: s.commissionBps, provider: s.provider, idempotency_key: s.idempotencyKey, subscription_id: s.subscriptionId ?? null, request_id: s.requestId ?? null, method: s.method ?? null,
  }).returningAll().executeTakeFirstOrThrow();

const share = (amount: number, bps: number) => Math.round((amount * bps) / 10_000);

/**
 * Ce que vaut en dollars la somme encaissée. Un créateur fixe lui-même son prix en gourdes : s'il est
 * sous le taux, ses revenus suivent l'argent reçu et non le prix affiché en dollars.
 */
async function collected(trx: Transaction<Database>, order: Order): Promise<number> {
  if (order.currency !== 'HTG') return order.amount_usd;
  const { htg_per_usd } = await trx.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow();
  if (htg_per_usd === null) return order.amount_usd;
  const paid = Math.round(Number(order.amount_minor) / Number(htg_per_usd));
  // Un arrondi ou un petit mouvement du taux ne change rien au prix affiché.
  return paid >= order.amount_usd * 0.98 ? order.amount_usd : paid;
}

/** La vente entre dans les revenus du créateur. */
export async function bookSale(trx: Transaction<Database>, order: Order) {
  const amount = await collected(trx, order);
  await trx.insertInto('creator_ledger_entries').values([
    { creator_id: order.creator_id!, order_id: order.id, entry_type: 'sale', amount_usd: amount },
    { creator_id: order.creator_id!, order_id: order.id, entry_type: 'commission', amount_usd: -share(amount, order.commission_bps!) },
  ]).execute();
}

/** Prévient l'autre partie d'une commande privée. */
export async function notifyRequest(db: Db | Transaction<Database>, requestId: string, kind: 'request' | 'quote' | 'request_paid' | 'request_declined' | 'delivered') {
  const toCreator = kind === 'request' || kind === 'request_paid';
  await sql`INSERT INTO notifications (user_id, kind, actor_id)
    SELECT ${sql.raw(toCreator ? 'c.user_id, ' : 'r.client_user_id, ')} ${kind}, ${sql.raw(toCreator ? 'r.client_user_id' : 'c.user_id')}
    FROM custom_requests r JOIN creator_accounts c ON c.id = r.creator_id WHERE r.id = ${requestId}
    ON CONFLICT (user_id, kind, actor_id, video_id) WHERE kind NOT IN ('comment','reply') DO UPDATE SET created_at = now(), read_at = NULL`.execute(db);
}

/**
 * La commande est payée : accès ouvert, registre écrit. À appeler dans une transaction, commande verrouillée.
 * Rend le problème à signaler quand l'argent reçu est à rembourser.
 */
export async function fulfil(trx: Transaction<Database>, order: Order, grantedBy: string | null = null, recurring = false): Promise<string | undefined> {
  // Deux paiements du même acheteur confirmés en même temps se suivent : aucun mois n'est perdu.
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${order.buyer_user_id}, 0))`.execute(trx);
  // Commande privée : rien n'est dû au créateur avant la livraison (voir bookSale).
  if (order.kind === 'custom') {
    await trx.updateTable('orders').set({ status: 'succeeded', paid_at: new Date() }).where('id', '=', order.id).execute();
    const paid = await trx.updateTable('custom_requests').set({ status: 'paid', paid_at: new Date(), updated_at: new Date() })
      .where('id', '=', order.request_id!).where('status', '=', 'quoted').where('price_usd', '=', order.amount_usd).executeTakeFirst();
    // Annulée, déjà payée ou au prix changé entre-temps : la commande reste à rembourser.
    if (!paid.numUpdatedRows) return 'commande privée déjà payée, annulée ou au prix changé : à rembourser';
    await notifyRequest(trx, order.request_id!, 'request_paid');
    return;
  }
  const twice = order.kind === 'post' && Boolean(await trx.selectFrom('entitlements').select('id').where('user_id', '=', order.buyer_user_id).where('kind', '=', 'post').where('video_id', '=', order.video_id)
    .where((eb) => eb.or([eb('ends_at', 'is', null), eb('ends_at', '>', new Date())])).executeTakeFirst());
  const problem = twice ? 'publication payée deux fois : à rembourser' : undefined;
  let ends: Date | null = null;
  if (order.months) {
    // Un abonnement racheté avant sa fin prolonge celui en cours.
    let current = trx.selectFrom('entitlements').select((eb) => eb.fn.max('ends_at').as('end')).where('user_id', '=', order.buyer_user_id).where('kind', '=', order.kind);
    if (order.creator_id) current = current.where('creator_id', '=', order.creator_id);
    const end = (await current.executeTakeFirst())?.end as Date | null | undefined;
    ends = new Date(Math.max(Date.now(), end ? new Date(end).getTime() : 0));
    ends.setMonth(ends.getMonth() + order.months);
  } else if (order.kind === 'call') {
    ends = new Date();
    ends.setFullYear(ends.getFullYear() + 1);
  }
  const right = await trx.insertInto('entitlements').values({
    user_id: order.buyer_user_id, kind: order.kind, ends_at: ends, granted_by: grantedBy,
    creator_id: order.kind === 'creator' || order.kind === 'call' ? order.creator_id : null,
    video_id: order.kind === 'post' ? order.video_id : null,
    minutes: order.minutes,
    source: grantedBy ? 'admin' : 'payment',
    ...(order.creator_id && { amount_usd: order.amount_usd, commission_bps: order.commission_bps }),
  }).returning('id').executeTakeFirstOrThrow();
  await trx.updateTable('orders').set({ status: 'succeeded', paid_at: new Date(), entitlement_id: right.id }).where('id', '=', order.id).execute();
  if (order.subscription_id) {
    // Une annulation faite entre-temps reste : la période payée est due, la suivante non.
    await trx.updateTable('subscriptions').set((eb) => ({ renews_at: ends!, failures: 0, next_attempt_at: null, status: eb.case().when('status', '=', 'past_due').then('active' as const).else(eb.ref('status')).end() }))
      .where('id', '=', order.subscription_id).execute();
  } else if (recurring && order.months && (order.kind === 'platform' || order.kind === 'creator')) {
    let previous = trx.updateTable('subscriptions').set({ status: 'ended' }).where('user_id', '=', order.buyer_user_id).where('kind', '=', order.kind).where('status', 'in', ['active', 'past_due']);
    if (order.creator_id) previous = previous.where('creator_id', '=', order.creator_id);
    await previous.execute();
    const { id } = await trx.insertInto('subscriptions').values({
      user_id: order.buyer_user_id, kind: order.kind, creator_id: order.creator_id, months: order.months, amount_minor: Number(order.amount_minor),
      currency: order.currency, amount_usd: order.amount_usd, provider: order.provider, renews_at: ends!,
    }).returning('id').executeTakeFirstOrThrow();
    await trx.updateTable('orders').set({ subscription_id: id }).where('id', '=', order.id).execute();
  }
  if (!order.creator_id) return problem;
  await bookSale(trx, order);
  // S'abonner à un créateur, c'est aussi le suivre.
  if (order.kind === 'creator') {
    await sql`INSERT INTO follows (follower_user_id, creator_user_id)
      SELECT ${order.buyer_user_id}, user_id FROM creator_accounts WHERE id = ${order.creator_id} AND user_id <> ${order.buyer_user_id}
      ON CONFLICT DO NOTHING`.execute(trx);
  }
  return problem;
}

/** Argent rendu ou contesté : accès retiré, écritures contraires au registre. Rien n'est effacé. */
export async function revoke(trx: Transaction<Database>, order: Order, status: 'refunded' | 'disputed') {
  const now = new Date();
  await trx.updateTable('orders').set({ status, refunded_at: now }).where('id', '=', order.id).execute();
  // Argent rendu : plus de prélèvement à venir.
  if (order.subscription_id) await trx.updateTable('subscriptions').set({ status: 'canceled' }).where('id', '=', order.subscription_id).where('status', 'in', ['active', 'past_due']).execute();
  const right = order.entitlement_id
    ? await trx.selectFrom('entitlements').select('ends_at').where('id', '=', order.entitlement_id).executeTakeFirst()
    : undefined;
  if (right) {
    await trx.updateTable('entitlements').set({ ends_at: now }).where('id', '=', order.entitlement_id!).execute();
    // Les périodes achetées à la suite de celle-ci avancent d'autant.
    if (order.months && right.ends_at) {
      await sql`UPDATE entitlements SET ends_at = ends_at - make_interval(months => ${order.months}::int)
        WHERE user_id = ${order.buyer_user_id} AND kind = ${order.kind} AND creator_id IS NOT DISTINCT FROM ${order.creator_id} AND ends_at > ${right.ends_at}`.execute(trx);
    }
  }
  // Rembourser un paiement en double ne touche pas à la commande qu'un autre paiement couvre.
  if (order.request_id) {
    await sql`UPDATE custom_requests r SET status = 'refunded', updated_at = ${now} WHERE r.id = ${order.request_id}
      AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.request_id = r.id AND o.status = 'succeeded' AND o.amount_usd = r.price_usd)`.execute(trx);
  }
  if (!order.creator_id) return;
  // Commande privée non livrée : rien n'avait été compté au créateur.
  // On retire exactement ce qui avait été compté.
  const booked = await trx.selectFrom('creator_ledger_entries').select('amount_usd').where('order_id', '=', order.id).where('entry_type', '=', 'sale').executeTakeFirst();
  if (!booked) return;
  await trx.insertInto('creator_ledger_entries').values([
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'refund', amount_usd: -booked.amount_usd },
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'commission_refund', amount_usd: share(booked.amount_usd, order.commission_bps!) },
  ]).execute();
}
