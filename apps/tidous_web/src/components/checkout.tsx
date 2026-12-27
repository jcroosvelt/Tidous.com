import { useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { signal, useSignal } from '../lib/store';
import { Button, Modal, Spinner, toast } from '../ui/ui';

/** Ce qui est demandé au serveur, qui fixe le prix. */
export type Sale = { title: string; price: string; terms: string; item: Record<string, unknown>; renews?: boolean; onPaid: () => void };

const sale = signal<Sale | null>(null);
/** Ouvre la feuille d'achat. */
export const checkout = (next: Sale) => sale.set(next);

export function Checkout() {
  const current = useSignal(sale);
  return current && <Sheet sale={current} />;
}

function Sheet({ sale: { title, price, terms, item, renews, onPaid } }: { sale: Sale }) {
  // Une seule clé par feuille : deux appuis ne font pas deux commandes.
  const key = useRef(crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const config = useQuery('payments', () => api<{ available: boolean; test: boolean; recurring?: boolean }>('GET', '/v1/payments/config')).data;
  const close = () => sale.set(null);

  // Le serveur seul dit si le paiement a réussi ; lui seul ouvre l'accès.
  const pay = async (success: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const order = await api<{ id: string }>('POST', '/v1/orders', { ...item, idempotencyKey: key.current });
      const result = await api<{ status: string }>('POST', `/v1/payments/sandbox/${order.id}`, { outcome: success ? 'succeeded' : 'failed' });
      if (result.status === 'succeeded') {
        close();
        toast(tr('Paiement confirmé.'));
        return onPaid();
      }
      setMessage(tr('Le paiement a échoué. Aucun accès n’a été ouvert.'));
    } catch (error) {
      setMessage(errorMessage(error));
    }
    setBusy(false);
  };

  return (
    <Modal label={title} onClose={close}>
      <h3 style={{ fontSize: '18px', fontWeight: 800 }}>{title}</h3>
      <p style={{ fontSize: '24px', fontWeight: 800 }}>{price}</p>
      <p class="muted">{terms}</p>
      {/* Les conditions de renouvellement sont dites avant de payer. */}
      {renews && config && <p class="muted">{config.recurring ? tr('Renouvelé automatiquement à chaque échéance, au même prix. Vous pouvez annuler à tout moment dans « Mes achats ».') : tr('Sans renouvellement automatique.')}</p>}
      {!config ? (
        <Spinner />
      ) : !config.available || !config.test ? (
        <p>{tr('Le paiement n’est pas encore activé.')}</p>
      ) : (
        <>
          <p style={{ padding: '10px', borderRadius: '12px', background: '#fbbf2433' }}>{tr('Paiement de test : aucun argent n’est prélevé.')}</p>
          <Button disabled={busy} onClick={() => void pay(true)}>
            {tr('Payer (test)')}
          </Button>
          <Button variant="text" disabled={busy} onClick={() => void pay(false)}>
            {tr('Simuler un échec')}
          </Button>
        </>
      )}
      {message && <p class="pink">{message}</p>}
    </Modal>
  );
}
