import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, type Db } from '../../database/db.js';
import { Payments } from '../../integrations/payments/payments.js';
import { PaymentProcessor } from './processor.js';

/**
 * Demande au fournisseur où en sont les commandes en attente. Seule sa réponse, obtenue par le serveur,
 * ouvre un accès : ce que dit l'acheteur ou la page de retour ne compte pas.
 */
@Injectable()
export class PaymentChecks {
  private readonly logger = new Logger('Paiements');

  constructor(@Inject(DB) private readonly db: Db, private readonly payments: Payments, private readonly processor: PaymentProcessor) {}

  /** Une vérification par commande toutes les quelques secondes au plus. Une panne ne change rien. */
  async settle(orderId: string) {
    const order = await this.db.updateTable('orders').set({ checked_at: new Date() }).where('id', '=', orderId).where('status', 'in', ['pending', 'canceled'])
      .where('method', 'is not', null).where(sql<boolean>`(checked_at IS NULL OR checked_at < now() - interval '4 seconds')`).returningAll().executeTakeFirst();
    const provider = order && this.payments.byName(order.provider);
    if (!order || !provider?.check) return;
    try {
      const event = await provider.check({ id: order.id, amountMinor: Number(order.amount_minor), currency: order.currency, method: order.method! });
      if (event) await this.processor.process(provider.name, event);
    } catch (e) {
      this.logger.warn(`Vérification impossible : ${e instanceof Error ? e.message : 'erreur'}`);
    }
  }

  /** Les commandes récentes restées en attente, par exemple si l'acheteur a fermé la page trop tôt. */
  async pending(buyer?: string, limit = 50) {
    let query = this.db.selectFrom('orders').select('id').where('status', '=', 'pending').where('method', 'is not', null)
      .where(sql<boolean>`created_at > now() - interval '3 days'`).orderBy('created_at', 'desc').limit(limit);
    if (buyer) query = query.where('buyer_user_id', '=', buyer);
    const ids = await query.execute();
    // Quelques-unes à la fois : ni attente interminable, ni rafale chez le fournisseur.
    for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(({ id }) => this.settle(id)));
  }
}
