import { sql, type Transaction } from 'kysely';
import type { Database, Db, OrderKind } from '../../database/db.js';

export interface Sale {
  buyer: string;
  kind: OrderKind;
  creatorId: string | null;
  videoId?: string | null;
  /** Durée d'un abonnement ; null pour une publication ou un appel. */
  months: number | null;
  amountUsd: number;
  amountMinor?: number;
  currency?: 'USD' | 'HTG';
  commissionBps: number | null;
  provider: string;
  idempotencyKey: string;
}

export type Order = Awaited<ReturnType<typeof openOrder>>;

export const openOrder = (db: Db | Transaction<Database>, s: Sale) =>
  db.insertInto('orders').values({
    buyer_user_id: s.buyer, kind: s.kind, creator_id: s.creatorId, video_id: s.videoId ?? null, months: s.months,
    amount_usd: s.amountUsd, amount_minor: s.amountMinor ?? s.amountUsd, currency: s.currency ?? 'USD',
    commission_bps: s.commissionBps, provider: s.provider, idempotency_key: s.idempotencyKey,
  }).returningAll().executeTakeFirstOrThrow();

const share = (amount: number, bps: number) => Math.round((amount * bps) / 10_000);

/** La commande est payée : accès ouvert, registre écrit. À appeler dans une transaction, commande verrouillée. */
export async function fulfil(trx: Transaction<Database>, order: Order, grantedBy: string | null = null) {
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
    source: grantedBy ? 'admin' : 'payment',
    ...(order.creator_id && { amount_usd: order.amount_usd, commission_bps: order.commission_bps }),
  }).returning('id').executeTakeFirstOrThrow();
  await trx.updateTable('orders').set({ status: 'succeeded', paid_at: new Date(), entitlement_id: right.id }).where('id', '=', order.id).execute();
  if (!order.creator_id) return;
  await trx.insertInto('creator_ledger_entries').values([
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'sale', amount_usd: order.amount_usd },
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'commission', amount_usd: -share(order.amount_usd, order.commission_bps!) },
  ]).execute();
  // S'abonner à un créateur, c'est aussi le suivre.
  if (order.kind === 'creator') {
    await sql`INSERT INTO follows (follower_user_id, creator_user_id)
      SELECT ${order.buyer_user_id}, user_id FROM creator_accounts WHERE id = ${order.creator_id} AND user_id <> ${order.buyer_user_id}
      ON CONFLICT DO NOTHING`.execute(trx);
  }
}

/** Argent rendu ou contesté : accès retiré, écritures contraires au registre. Rien n'est effacé. */
export async function revoke(trx: Transaction<Database>, order: Order, status: 'refunded' | 'disputed') {
  const now = new Date();
  await trx.updateTable('orders').set({ status, refunded_at: now }).where('id', '=', order.id).execute();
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
  if (!order.creator_id) return;
  await trx.insertInto('creator_ledger_entries').values([
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'refund', amount_usd: -order.amount_usd },
    { creator_id: order.creator_id, order_id: order.id, entry_type: 'commission_refund', amount_usd: share(order.amount_usd, order.commission_bps!) },
  ]).execute();
}
