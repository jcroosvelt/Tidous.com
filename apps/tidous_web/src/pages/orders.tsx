import { useState } from 'preact/hooks';
import { api, errorMessage, mediaUrl } from '../lib/api';
import { dayLabel, money, parsePrice } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useCurrency } from '../lib/video';
import { checkout } from '../components/checkout';
import { PriceFields, type Prices } from '../components/price-fields';
import { Thumbnail } from '../components/video-tile';
import { AppBar, BackButton, Button, Center, Field, Icon, IconButton, Loaded, Modal, Tile } from '../ui/ui';
import { run } from './library';

const statuses: Record<string, string> = {
  requested: 'En attente du prix',
  quoted: 'Prix proposé',
  declined: 'Refusée',
  canceled: 'Annulée',
  paid: 'Payée, en préparation',
  delivered: 'Livrée',
  refunded: 'Remboursée',
};

type CustomRequest = {
  id: string; status: string; details: string; outgoing: boolean; creator: string; client: string;
  priceUsd: number | null; priceHtg: number | null; days: number | null; dueAt: string | null;
  media: { id: string; thumbnailUrl: string | null }[];
};

/** Commandes privées : celles que j'ai passées et celles que mes clients m'ont passées. */
export function OrdersPage() {
  const requests = useQuery('requests', () => api<{ items: CustomRequest[] }>('GET', '/v1/custom-requests'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Commandes privées')} actions={<IconButton icon="refresh" label={tr('Actualiser')} onClick={() => invalidate('requests')} />} />
      <main class="content screen watch">
        <Loaded query={requests}>{({ items }) => (items.length === 0 ? <Center>{tr('Aucune commande pour le moment.')}</Center> : items.map((r) => <RequestItem key={r.id} request={r} />))}</Loaded>
      </main>
    </div>
  );
}

function RequestItem({ request: r }: { request: CustomRequest }) {
  const currency = useCurrency();
  const [quoting, setQuoting] = useState(false);
  const price = r.priceUsd === null ? null : money(r.priceHtg, r.priceUsd, currency);
  const open = r.status === 'requested' || r.status === 'quoted';
  const late = r.status === 'paid' && r.dueAt !== null && new Date(r.dueAt) < new Date();
  const act = async (action: 'cancel' | 'decline' | 'deliver') => {
    await run(() => api('POST', `/v1/custom-requests/${r.id}/${action}`));
    invalidate('requests');
  };
  return (
    <div class="card request">
      <strong>{r.outgoing ? tr('Commande à @{0}', [r.creator]) : tr('Commande de @{0}', [r.client])}</strong>
      <p>{r.details}</p>
      <small class="muted">
        {[tr(statuses[r.status] ?? r.status), price, r.days !== null && open && tr('Livraison sous {0} jours', [r.days]), r.status === 'paid' && r.dueAt && tr('Attendue le {0}', [dayLabel(r.dueAt)])].filter(Boolean).join(' · ')}
      </small>
      {late && (
        <>
          <small class="pink">{tr('En retard. Vous pouvez demander un remboursement à l’équipe.')}</small>
          <Button variant="text" onClick={() => go('/contact?sujet=payment')}>
            {tr('Écrire à l’équipe')}
          </Button>
        </>
      )}
      {r.media.length > 0 && (
        <div class="request-media">
          {r.media.map((m) => (
            <button type="button" key={m.id} aria-label={tr('Regarder')} onClick={() => go(`/video/${m.id}`)}>
              <Thumbnail url={mediaUrl(m.thumbnailUrl)} />
            </button>
          ))}
        </div>
      )}
      <div class="modal-actions">
        {r.outgoing && open && (
          <Button variant="text" onClick={() => void act('cancel')}>
            {tr('Annuler')}
          </Button>
        )}
        {r.outgoing && r.status === 'quoted' && (
          <Button onClick={() => checkout({ title: tr('Commande à @{0}', [r.creator]), price: price!, terms: tr('Payé une fois. Livraison sous {0} jours.', [r.days]), item: { kind: 'custom', requestId: r.id }, onPaid: () => invalidate('requests') })}>
            {tr('Payer')}
          </Button>
        )}
        {!r.outgoing && open && (
          <>
            <Button variant="text" onClick={() => void act('decline')}>
              {tr('Refuser')}
            </Button>
            <Button onClick={() => setQuoting(true)}>{tr('Proposer un prix')}</Button>
          </>
        )}
        {!r.outgoing && r.status === 'paid' && (
          <>
            <Button variant="outlined" icon="add_photo_alternate_outlined" onClick={() => go(`/publier?commande=${r.id}`)}>
              {tr('Ajouter les médias')}
            </Button>
            <Button disabled={r.media.length === 0} onClick={() => void act('deliver')}>
              {tr('Livrer')}
            </Button>
          </>
        )}
      </div>
      {quoting && <QuoteSheet id={r.id} onClose={() => setQuoting(false)} />}
    </div>
  );
}

/** Le créateur propose son prix et son délai. */
function QuoteSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [prices, setPrices] = useState<Prices>({ htg: '', usd: '' });
  const [days, setDays] = useState('7');
  const [message, setMessage] = useState<string | null>(null);
  const send = async () => {
    const usd = parsePrice(prices.usd);
    const htg = parsePrice(prices.htg);
    const delay = Number(days.trim());
    if (usd === null || (htg === null && prices.htg.trim() !== '')) return setMessage(tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    if (!Number.isInteger(delay) || delay < 1 || delay > 90) return setMessage(tr('Indiquez un délai de 1 à 90 jours.'));
    try {
      await api('POST', `/v1/custom-requests/${id}/quote`, { priceUsd: usd, ...(htg !== null && { priceHtg: htg }), days: delay });
      invalidate('requests');
      onClose();
    } catch (error) {
      setMessage(errorMessage(error));
    }
  };
  return (
    <Modal label={tr('Proposer un prix')} onClose={onClose}>
      <h3 style={{ fontSize: '18px', fontWeight: 800 }}>{tr('Proposer un prix')}</h3>
      <PriceFields value={prices} onChange={setPrices} />
      <Field label={tr('Délai de livraison (jours)')} inputMode="numeric" value={days} onInput={(e) => setDays(e.currentTarget.value)} />
      {message && <p class="pink">{message}</p>}
      <Button onClick={() => void send()}>{tr('Envoyer')}</Button>
    </Modal>
  );
}

/** Sur la chaîne d'un créateur qui prend des commandes. */
export function RequestCard({ username, signedIn }: { username: string; signedIn: boolean }) {
  const offered = useQuery(signedIn ? `offer:${username}` : null, () => api<{ available: boolean }>('GET', `/v1/custom-requests/offer/${encodeURIComponent(username)}`)).data?.available;
  const [asking, setAsking] = useState(false);
  const [details, setDetails] = useState('');
  if (!offered) return null;
  const send = async () => {
    setAsking(false);
    if (await run(() => api('POST', '/v1/custom-requests', { creator: username, details }))) {
      setDetails('');
      invalidate('requests');
      go('/commandes');
    }
  };
  return (
    <div class="card">
      <Tile leading={<Icon name="photo_camera_outlined" color="var(--pink)" />} title={tr('Commander des vidéos ou photos en privé')} subtitle={tr('Vous seul les verrez.')} onClick={() => setAsking(true)} />
      {asking && (
        <Modal dialog label={tr('Commande à @{0}', [username])} onClose={() => setAsking(false)}>
          <h3>{tr('Commande à @{0}', [username])}</h3>
          {/* Cette demande n'est pas chiffrée : l'équipe peut la lire en cas de signalement. */}
          <small class="muted">{tr('Décrivez les vidéos ou photos voulues. Le créateur propose ensuite un prix. Ce texte n’est pas chiffré.')}</small>
          <textarea class="input" rows={4} maxLength={2000} autoFocus value={details} onInput={(e) => setDetails(e.currentTarget.value)} />
          <div class="modal-actions">
            <Button variant="text" onClick={() => setAsking(false)}>
              {tr('Fermer')}
            </Button>
            <Button onClick={() => void send()}>{tr('Envoyer')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
