import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { amount, percentLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useCommission } from '../components/money';
import { CallPriceSection } from '../components/call-offer';
import { useModules } from '../lib/rooms';
import { PriceFields, readPrices, type Prices } from '../components/price-fields';
import { AppBar, BackButton, Button, Confirm, Field, IconButton, Loaded, Switch, toast } from '../ui/ui';
import { run } from './library';

/** Le créateur fixe le prix de l'abonnement à son profil. */
export function CreatorPricesPage() {
  const prices = useQuery('creator-prices', () => api<{ priceHtg: number | null; priceUsd: number | null }>('GET', '/v1/creator/prices'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mes tarifs')} />
      <main class="content screen watch">
        <Loaded query={prices}>{(current) => <PricesForm htg={current.priceHtg} usd={current.priceUsd} />}</Loaded>
      </main>
    </div>
  );
}

function PricesForm({ htg, usd }: { htg: number | null; usd: number | null }) {
  const [value, setValue] = useState<Prices>({ htg: amount(htg), usd: amount(usd) });
  const [message, setMessage] = useState<string | null>(null);
  const commission = useCommission().data;
  const video = useModules()?.video;
  const accepts = useQuery('requests:settings', () => api<{ accepts: boolean }>('GET', '/v1/custom-requests/settings')).data?.accepts ?? false;
  const save = async () => {
    const empty = !value.htg.trim() && !value.usd.trim();
    const price = readPrices(value);
    if (!empty && !price) return setMessage(tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    try {
      await api('PUT', '/v1/creator/prices', { priceHtg: price?.htg ?? null, priceUsd: price?.usd ?? null });
      invalidate('channel:');
      setMessage(empty ? tr('Abonnement désactivé.') : tr('Prix enregistrés.'));
    } catch (error) {
      setMessage(errorMessage(error));
    }
  };
  return (
    <div class="form">
      <h3>{tr('Abonnement à mon profil (par mois)')}</h3>
      <p class="muted">{tr('Laissez vide pour ne pas proposer d’abonnement. Le prix d’une vidéo ou d’une photo à l’unité se fixe au moment de la publier.')}</p>
      <p>{commission == null ? tr('La part retenue par Tidous n’est pas encore fixée.') : tr('Tidous retient {0} de vos revenus.', [percentLabel(commission)])}</p>
      <PriceFields value={value} onChange={setValue} />
      {message && <p>{message}</p>}
      <Button block onClick={() => void save()}>
        {tr('Enregistrer')}
      </Button>
      {video && <CallPriceSection />}
      <hr />
      <Switch
        title={tr('Accepter les commandes privées')}
        subtitle={tr('Vous proposez le prix et le délai de chaque demande.')}
        checked={accepts}
        onChange={(next) => void run(() => api('PUT', '/v1/custom-requests/settings', { accepts: next })).then(() => invalidate('requests:settings'))}
      />
    </div>
  );
}

type Address = {
  verified: boolean; eligible: boolean; live: boolean; followers: number; required: number; baseDomain: string;
  handle: string | null; domain: string | null; domainStatus: string; record: { name: string; value: string } | null;
};

/** « pseudo.tidous.com » et le nom de domaine du créateur. */
export function AddressPage() {
  const address = useQuery('address', () => api<Address>('GET', '/v1/addresses/me'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mon adresse')} />
      <main class="content screen watch">
        <Loaded query={address}>{(a) => <AddressForm address={a} />}</Loaded>
      </main>
    </div>
  );
}

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <div class="tile">
      <span class="tile-text">
        <span class="tile-subtitle">{label}</span>
        <span class="selectable">{value}</span>
      </span>
      <IconButton icon="content_copy" label={tr('Copier')} onClick={() => void navigator.clipboard.writeText(value).then(() => toast(tr('Copié.')), () => {})} />
    </div>
  );
}

function AddressForm({ address }: { address: Address }) {
  const [handle, setHandle] = useState(address.handle ?? '');
  const [domain, setDomain] = useState(address.domain ?? '');
  const [removing, setRemoving] = useState(false);
  // Une adresse obtenue reste modifiable à l'écran ; le serveur revérifie à chaque changement.
  const open = address.eligible || address.handle !== null;
  const change = async (action: () => Promise<unknown>, done?: string) => {
    if ((await run(action)) && done) toast(done);
    invalidate('address');
  };
  const check = () =>
    change(async () => {
      const result = await api<{ domainStatus: string }>('POST', '/v1/addresses/me/domain/check');
      if (result.domainStatus === 'pending') toast(tr('Preuve pas encore trouvée. Le DNS peut prendre quelques heures.'));
    });
  return (
    <div class="form">
      <p>{tr('Les créateurs vérifiés suivis par au moins {0} abonnés ont leur propre adresse.', [address.required])}</p>
      {!address.live && <p style={{ color: '#ffc300' }}>{tr('Ces adresses répondront dès que {0} sera en service.', [address.baseDomain])}</p>}
      {!address.verified ? (
        <>
          <p>{tr('Faites d’abord vérifier votre identité.')}</p>
          <Button block onClick={() => go('/publier')}>
            {tr('Devenir créateur')}
          </Button>
        </>
      ) : !open ? (
        <>
          <p>{tr('Abonnés : {0} sur {1}.', [address.followers, address.required])}</p>
          <progress max={address.required} value={address.followers} />
        </>
      ) : (
        <>
          <h3>{tr('Mon adresse Tidous')}</h3>
          <div class="suffixed">
            <input class="input" aria-label={tr('Mon adresse Tidous')} placeholder="maria" maxLength={30} autoCapitalize="none" spellcheck={false} value={handle} onInput={(e) => setHandle(e.currentTarget.value)} />
            <span>{`.${address.baseDomain}`}</span>
          </div>
          <small class="muted">{tr('Lettres, chiffres et tirets.')}</small>
          <Button block onClick={() => void change(() => api('PUT', '/v1/addresses/me/handle', { handle: handle.trim() }), tr('Adresse enregistrée.'))}>
            {tr('Enregistrer')}
          </Button>
          {address.handle && <Copy label={tr('Mon lien')} value={`https://${address.handle}.${address.baseDomain}`} />}
          <h3>{tr('Mon nom de domaine')}</h3>
          <Field label={tr('Mon nom de domaine')} placeholder="exemple.com" helper={tr('Un nom que vous avez acheté.')} inputMode="url" autoCapitalize="none" spellcheck={false} maxLength={253} value={domain} onInput={(e) => setDomain(e.currentTarget.value)} />
          <Button block variant="tonal" onClick={() => void change(() => api('PUT', '/v1/addresses/me/domain', { domain: domain.trim() }), tr('Domaine enregistré.'))}>
            {tr('Relier ce domaine')}
          </Button>
          {address.record && (
            <>
              <p>{tr('Prouvez que ce domaine est à vous : chez votre vendeur de domaine, ajoutez un enregistrement DNS de type TXT, puis appuyez sur Vérifier.')}</p>
              <Copy label={tr('Nom')} value={address.record.name} />
              <Copy label={tr('Valeur')} value={address.record.value} />
              <Button variant="outlined" onClick={() => void check()}>
                {tr('Vérifier')}
              </Button>
            </>
          )}
          {address.domainStatus === 'verified' && <p>{tr('Preuve reçue. L’équipe Tidous va relier le domaine.')}</p>}
          {address.domainStatus === 'active' && <p>{tr('Votre domaine est relié.')}</p>}
          {address.domain && (
            <Button variant="text" onClick={() => setRemoving(true)}>
              {tr('Retirer le domaine')}
            </Button>
          )}
        </>
      )}
      {removing && (
        <Confirm
          question={tr('Retirer ce nom de domaine ?')}
          action={tr('Retirer')}
          onClose={() => setRemoving(false)}
          onYes={() => {
            setDomain('');
            void change(() => api('DELETE', '/v1/addresses/me/domain'));
          }}
        />
      )}
    </div>
  );
}
