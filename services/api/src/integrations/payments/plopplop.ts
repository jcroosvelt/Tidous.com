import type { Currency, PaymentEvent, PaymentOrder, PaymentProvider, PayMethod } from './payments.js';

/** Préfixe de nos références : le compte marchand sert aussi à un autre site. */
const PREFIX = 'TD-';
const NAMES: Record<PayMethod, string> = { moncash: 'moncash', natcash: 'natcash', card: 'carte' };

/**
 * Pay'm (PlopPlop) : MonCash, NatCash et carte, en gourdes, avec le seul identifiant marchand.
 * La page de retour et les webhooks sont réglés pour tout le compte : Tidous ne s'en sert pas,
 * le serveur interroge api/paiement-verify. Pas de prélèvement automatique ni de mode d'essai.
 */
export class PlopPlopProvider implements PaymentProvider {
  readonly name = 'plopplop';
  readonly test = false;
  readonly recurring = false;
  readonly methods = ['card', 'moncash', 'natcash'] as const;
  readonly closed: readonly PayMethod[];
  /** 20 HTG, en centimes. */
  readonly minimumMinor = 2000;

  constructor(private readonly settings: { clientId: string; apiUrl: string; card?: boolean }) {
    this.closed = settings.card ? [] : ['card'];
  }

  currencies(): readonly Currency[] {
    return ['HTG'];
  }

  private async post(path: string, body: object) {
    const res = await fetch(`${this.settings.apiUrl}/api/${path}`, {
      method: 'POST', signal: AbortSignal.timeout(8000), redirect: 'error',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ client_id: this.settings.clientId, ...body }),
    });
    if (!res.ok) throw new Error(`${path} : réponse ${res.status}`);
    const answer = (await res.json()) as Record<string, unknown>;
    if (answer.status !== true) throw new Error(`${path} : ${String(answer.message ?? 'refusé').slice(0, 120)}`);
    return answer;
  }

  async start(order: PaymentOrder) {
    const answer = await this.post('paiement-marchand', { refference_id: PREFIX + order.id, montant: order.amountMinor / 100, payment_method: NAMES[order.method] });
    if (typeof answer.url !== 'string') throw new Error('paiement-marchand : pas de page de paiement');
    return answer.url;
  }

  async check(order: PaymentOrder): Promise<PaymentEvent | null> {
    const answer = await this.post('paiement-verify', { refference_id: PREFIX + order.id });
    const transaction = String(answer.transaction_id ?? '');
    if (answer.trans_status !== 'ok') return null;
    // Confirmé mais incohérent : rien n'est ouvert, et le journal du serveur le dit.
    if (answer.refference_id !== PREFIX + order.id || !transaction) throw new Error('paiement-verify : confirmation incohérente');
    // Le montant confirmé est comparé à celui de la commande avant d'ouvrir quoi que ce soit.
    return { eventId: `${transaction}:ok`, orderId: order.id, transactionId: transaction, status: 'succeeded', amountMinor: Math.round(Number(answer.montant) * 100), currency: 'HTG' };
  }
}
