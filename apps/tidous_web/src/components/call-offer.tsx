import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { amount, money, parsePrice } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { useModules } from '../lib/rooms';
import { startCall } from '../pages/calls';
import { Button, Field, Icon, IconButton, Loaded, Tile } from '../ui/ui';
import { checkout } from './checkout';
import { PriceFields, type Prices } from './price-fields';

type Offer = { available: boolean; priceHtg: number | null; priceUsd: number | null; minutes: number | null; paid: boolean };

/** Sur la chaîne d'un créateur : le prix de son appel vidéo, et le bouton quand il est payé. */
export function CallOfferCard({ username, currency, signedIn }: { username: string; currency: string; signedIn: boolean }) {
  const video = useModules()?.video;
  const offer = useQuery(signedIn && video ? `calls:offer:${username}` : null, () => api<Offer>('GET', `/v1/communication/calls/offer/${encodeURIComponent(username)}`)).data;
  const payable = useQuery(offer?.available ? 'payments' : null, () => api<{ available: boolean; test: boolean; recurring?: boolean }>('GET', '/v1/payments/config')).data?.available ?? false;
  if (!offer?.available) return null;
  const again = () => invalidate(`calls:offer:${username}`);
  const price = offer.priceUsd == null ? null : money(offer.priceHtg, offer.priceUsd, currency);
  const state = offer.paid ? tr('Appel payé, à faire') : payable ? tr('Un achat donne un appel.') : tr('Le paiement n’est pas encore activé.');
  return (
    <div class="card">
      <Tile
        leading={<Icon name="videocam_outlined" color="var(--pink)" />}
        title={price === null ? tr('Appel vidéo') : tr('Appel vidéo à deux : {0}', [price])}
        subtitle={[offer.minutes == null ? '' : tr('Durée : {0} min.', [offer.minutes]), state].join(' ')}
        trailing={
          offer.paid ? (
            <IconButton class="round" icon="videocam" label={tr('Appel vidéo')} onClick={() => void startCall(username).then(again)} />
          ) : payable && price !== null ? (
            <Button
              small
              onClick={() =>
                checkout({
                  title: tr('Appel vidéo avec @{0}', [username]),
                  price,
                  terms: tr('Un achat donne un appel de {0} minutes, valable un an.', [offer.minutes]),
                  item: { kind: 'call', creator: username },
                  onPaid: again,
                })
              }
            >
              {tr('Acheter')}
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}

type CallPrice = { priceHtg: number | null; priceUsd: number | null; minutes: number | null };

/** Le créateur fixe le prix de son appel vidéo à deux. */
export function CallPriceSection() {
  const price = useQuery('calls:price', () => api<CallPrice>('GET', '/v1/communication/calls/price'));
  return (
    <>
      <hr />
      <h3>{tr('Appel vidéo à deux (par appel)')}</h3>
      <p class="muted">{tr('Payant. Laissez vide pour ne pas recevoir d’appels.')}</p>
      <Loaded query={price}>{(current) => <CallPriceForm {...current} />}</Loaded>
    </>
  );
}

function CallPriceForm({ priceHtg, priceUsd, minutes }: CallPrice) {
  const [value, setValue] = useState<Prices>({ htg: amount(priceHtg), usd: amount(priceUsd) });
  const [length, setLength] = useState(minutes == null ? '' : String(minutes));
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    const empty = !value.htg.trim() && !value.usd.trim();
    const htg = parsePrice(value.htg);
    const usd = parsePrice(value.usd);
    if (!empty && (usd === null || (htg === null && value.htg.trim()))) return setMessage(tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    const whole = /^\d+$/.test(length.trim()) ? Number(length) : null;
    if (!empty && (whole === null || whole < 1 || whole > 180)) return setMessage(tr('Indiquez la durée de l’appel, de 1 à 180 minutes.'));
    try {
      await api('PUT', '/v1/communication/calls/price', { priceHtg: htg, priceUsd: usd, minutes: empty ? null : whole });
      invalidate('calls:');
      setMessage(empty ? tr('Appels vidéo désactivés.') : tr('Prix enregistrés.'));
    } catch (error) {
      setMessage(errorMessage(error));
    }
  };
  return (
    <>
      <PriceFields value={value} onChange={setValue} />
      <Field label={tr('Durée de l’appel (minutes)')} inputMode="numeric" value={length} onInput={(e) => setLength(e.currentTarget.value)} />
      {message && <p>{message}</p>}
      <Button block onClick={() => void save()}>
        {tr('Enregistrer le prix de l’appel')}
      </Button>
    </>
  );
}
