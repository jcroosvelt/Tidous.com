import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { signal, useSignal } from '../lib/store';
import { Button, Icon, Modal, Spinner, toast } from '../ui/ui';

/** Ce qui est demandé au serveur, qui fixe le prix. */
export type Sale = { title: string; price: string; terms: string; item: Record<string, unknown>; renews?: boolean; onPaid: () => void };

const sale = signal<Sale | null>(null);
const NAMES: Record<string, string> = { moncash: 'MonCash', natcash: 'NatCash', card: 'Carte bancaire' };
type Config = { available: boolean; test: boolean; recurring?: boolean; methods?: string[]; unavailable?: string[] };
type Waiting = { id: string; url: string; amount: string };
/** Dix minutes de vérification, une toutes les cinq secondes. */
const CHECKS = 120;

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
  const config = useQuery('payments', () => api<Config>('GET', '/v1/payments/config')).data;
  const close = () => sale.set(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  // L'onglet de paiement : fermé dès que le serveur confirme. [away] : bloqué ou fermé par l'acheteur.
  const tab = useRef<Window | null>(null);
  const [away, setAway] = useState(false);
  const [late, setLate] = useState(false);
  const [done, setDone] = useState(false);
  const methods = config?.methods ?? [];
  // Un serveur qui ne le précise pas encore : la carte n'est pas ouverte.
  const closed = config?.unavailable ?? ['card'];

  const paid = () => {
    tab.current?.close();
    setWaiting(null);
    setDone(true);
    onPaid();
  };
  // Le serveur interroge le fournisseur ; la page de paiement ne décide rien.
  const check = async (id: string) => {
    try {
      const order = await api<{ status: string }>('POST', `/v1/orders/${id}/check`);
      if (order.status === 'succeeded') paid();
    } catch {
      // Réseau coupé ou fournisseur muet : la vérification suivante reprend.
    }
  };
  useEffect(() => {
    if (!waiting) return;
    let left = CHECKS;
    const timer = setInterval(() => {
      setAway(!tab.current || tab.current.closed);
      if (left-- > 0) return void check(waiting.id);
      clearInterval(timer);
      setLate(true);
    }, 5000);
    // De retour de la page de paiement : vérification immédiate.
    const back = () => void (document.visibilityState === 'visible' && check(waiting.id));
    document.addEventListener('visibilitychange', back);
    // La page de paiement garde un lien avec cet onglet : le navigateur demande avant de le quitter.
    const leaving = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', leaving);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('beforeunload', leaving);
    };
  }, [waiting]);

  const open = async (method: string) => {
    // La page s'ouvre pendant l'appui : plus tard, le navigateur la bloquerait.
    const page = window.open('', '_blank');
    // Le lien avec l'onglet est gardé (comme pour les fenêtres de paiement usuelles) : sans lui, on ne peut pas le refermer.
    tab.current = page;
    setAway(!page);
    setLate(false);
    setBusy(true);
    setMessage(null);
    try {
      const order = await api<{ id: string; status: string; paymentUrl: string | null; amountMinor: number; currency: 'USD' | 'HTG' }>('POST', '/v1/orders', { ...item, method, idempotencyKey: `${key.current}-${method}` });
      if (order.status === 'succeeded') {
        page?.close();
        return paid();
      }
      if (!order.paymentUrl) throw new Error(tr('Le paiement a échoué. Aucun accès n’a été ouvert.'));
      if (page) page.location.href = order.paymentUrl;
      const amount = order.currency === 'HTG' ? money(order.amountMinor, null, 'HTG') : money(null, order.amountMinor, 'USD');
      setWaiting({ id: order.id, url: order.paymentUrl, amount: `${NAMES[method] ? tr(NAMES[method]!) : method} · ${amount}` });
    } catch (error) {
      page?.close();
      setMessage(errorMessage(error));
    }
    setBusy(false);
  };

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
      {done ? (
        <>
          <p class="paid">
            <Icon name="check_circle" color="#4ade80" /> {tr('Paiement confirmé.')}
          </p>
          <Button onClick={close}>{tr('Continuer')}</Button>
        </>
      ) : !config ? (
        <Spinner />
      ) : waiting ? (
        <>
          <p style={{ fontWeight: 700 }}>{waiting.amount}</p>
          {late ? (
            <p class="muted">{tr('Le paiement n’est pas encore confirmé. Dès qu’il le sera, l’accès s’ouvrira et il apparaîtra dans « Mes achats ».')}</p>
          ) : (
            <>
              <Spinner />
              <p class="muted" role="status">{tr('En attente de la confirmation du paiement.')}</p>
            </>
          )}
          {away && (
            <a class="btn text block" href={waiting.url} target="_blank" rel="noopener noreferrer">
              {tr('Ouvrir la page de paiement')}
            </a>
          )}
        </>
      ) : config.available && methods.length ? (
        methods.map((method) => (
          <Button key={method} variant="outlined" disabled={busy || closed.includes(method)} onClick={() => void open(method)}>
            {tr(NAMES[method] ?? method)}
            {closed.includes(method) && ` (${tr('indisponible')})`}
          </Button>
        ))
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
