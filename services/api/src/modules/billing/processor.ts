import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { DB, type Database, type Db } from '../../database/db.js';
import { Payments, type PaymentEvent } from '../../integrations/payments/payments.js';
import { fulfil, revoke } from './sales.js';

@Injectable()
export class PaymentProcessor {
  constructor(@Inject(DB) private readonly db: Db, private readonly payments: Payments) {}

  /** Traite une confirmation signée, une seule fois. Une panne annule tout : le fournisseur la renverra. */
  async process(provider: string, event: PaymentEvent) {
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
    if (event.status === 'succeeded' && unpaid) {
      const problem = await fulfil(trx, order, null, this.payments.byName(provider)?.recurring ?? false);
      return problem ? error(problem) : undefined;
    }
    if (event.status === 'failed' && order.status === 'pending') return void (await trx.updateTable('orders').set({ status: 'failed' }).where('id', '=', order.id).execute());
    if ((event.status === 'refunded' || event.status === 'disputed') && order.status === 'succeeded') return void (await revoke(trx, order, event.status));
    return { processing_status: 'ignored' as const };
  }
}
