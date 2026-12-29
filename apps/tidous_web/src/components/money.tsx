import { api } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';

/** Ce qui est dû à un créateur pour une période (du 25 au 24), ou ce qui lui a été versé. */
export type Payout = {
  username: string; displayName: string; period: string; status: string; sales: number;
  grossUsd: number; commissionUsd: number; netUsd: number; deductedUsd: number; netHtg: number | null;
  method: string | null; reference: string | null; destination: string | null; accountMethod: string | null; accountChanged?: boolean;
};

/** Une commande, vue par l'acheteur ou par l'administrateur. */
export type Order = { id: string; kind: string; status: string; amountMinor: number; currency: string; test: boolean; createdAt: string; buyer: string | null; creator: string | null; title: string | null; toRefund?: boolean };

export const payoutMethods: Record<string, string> = { moncash: 'MonCash', natcash: 'NatCash', bank: 'Virement bancaire', western_union: 'Western Union', other: 'Autre moyen' };

export const useCommission = () => useQuery('commission', () => api<{ percent: number | string | null }>('GET', '/v1/commission').then((d) => (d.percent == null ? null : Number(d.percent))));

/** La période « 2026-07 » se paie du 25/07 au 05/08. */
export function window(period: string): [string, string] {
  const [year = 0, month = 0] = period.split('-').map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  const two = (n: number) => String(n).padStart(2, '0');
  return [`25/${two(month)}/${year}`, `05/${two(next.getUTCMonth() + 1)}/${next.getUTCFullYear()}`];
}

export const dollars = (cents: number) => money(null, cents, 'USD');
/** Ce qui est à verser, en gourdes aussi quand le taux est fixé. */
export const netLabel = (p: { netHtg: number | null; netUsd: number }) => money(p.netHtg, p.netUsd, p.netHtg === null ? 'USD' : 'HTG');

/** Le montant dans la devise où il a été payé. */
export const orderAmount = (o: Order) => (o.currency === 'HTG' ? money(o.amountMinor, null, 'HTG') : money(null, o.amountMinor, 'USD'));

const statuses: Record<string, string> = { pending: 'En attente', succeeded: 'Payée', failed: 'Échouée', canceled: 'Annulée', refunded: 'Remboursée', disputed: 'Contestée' };

export function orderLabel(o: Order): string {
  switch (o.kind) {
    case 'platform': return tr('Abonnement Tidous');
    case 'creator': return tr('Abonnement à @{0}', [o.creator ?? '']);
    case 'call': return tr('Appel vidéo avec @{0}', [o.creator ?? '']);
    case 'custom': return tr('Commande privée à @{0}', [o.creator ?? '']);
    default: return tr('Publication « {0} »', [o.title ?? '—']);
  }
}

export const orderStatus = (status: string) => tr(statuses[status] ?? status);
