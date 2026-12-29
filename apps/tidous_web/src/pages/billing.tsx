import { useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { dayLabel, money, percentLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useCurrency } from '../lib/video';
import { checkout } from '../components/checkout';
import { dollars, netLabel, payoutMethods, useCommission, window as payWindow, type Order, type Payout } from '../components/money';
import { OrderTile } from '../components/order-tile';
import { AppBar, BackButton, Button, Center, Chips, Field, Icon, Loaded, Modal, Spinner, Tile } from '../ui/ui';
import type { IconName } from '../ui/icons';
import { run } from './library';

type Plan = { code: string; priceHtg: number | null; priceUsd: number | null };

/** Abonnement Tidous, mensuel ou annuel. */
export function PlansPage() {
  const currency = useCurrency();
  const payable = useQuery('payments', () => api<{ available: boolean; test: boolean; recurring?: boolean }>('GET', '/v1/payments/config')).data?.available ?? false;
  const plans = useQuery('plans', () => api<{ items: Plan[]; activeUntil: string | null }>('GET', '/v1/plans'));
  const perks: [IconName, string][] = [
    ['download', tr('Le téléchargement des vidéos et des photos')],
    ['screenshot_outlined', tr('Les captures d’écran')],
    ['apps', tr('Le choix de l’icône de l’application')],
  ];
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Abonnement Tidous')} />
      <main class="content screen watch">
        <Loaded query={plans}>
          {({ items, activeUntil }) => (
            <>
              {activeUntil && (
                <div class="card">
                  <Tile leading={<Icon name="check_circle" color="#4ade80" />} title={tr('Abonnement actif')} subtitle={tr('Jusqu’au {0}', [dayLabel(activeUntil)])} />
                </div>
              )}
              <p style={{ padding: '12px 0' }}>{tr('Les contenus gratuits restent gratuits. L’abonnement ajoute :')}</p>
              {perks.map(([icon, label]) => (
                <Tile key={label} leading={<Icon name={icon} color="var(--pink)" />} title={label} />
              ))}
              {items.map((plan) => {
                const label = plan.code === 'annual' ? tr('Annuel') : tr('Mensuel');
                const price = money(plan.priceHtg, plan.priceUsd, currency);
                return (
                  <div key={plan.code} class="plan">
                    <div>
                      <span class="tile-text">
                        <strong>{label}</strong>
                        <span class="muted">{plan.priceUsd === null ? tr('Prix à venir') : `${price} / ${plan.code === 'annual' ? tr('an') : tr('mois')}`}</span>
                      </span>
                      <Button
                        disabled={!payable || plan.priceUsd === null}
                        onClick={() => checkout({ title: `${tr('Abonnement Tidous')} · ${label}`, price, terms: tr('Abonnement Tidous.'), renews: true, item: { kind: 'platform', plan: plan.code }, onPaid: () => invalidate('plans') })}
                      >
                        {payable ? tr('Choisir') : tr('Bientôt')}
                      </Button>
                    </div>
                  </div>
                );
              })}
              {!payable && <p class="muted" style={{ paddingTop: '18px' }}>{tr('Le paiement par MonCash, NatCash et carte bancaire n’est pas encore activé.')}</p>}
            </>
          )}
        </Loaded>
      </main>
    </div>
  );
}

type Subscription = { id: string; creator: string | null; amountMinor: number; currency: string; status: string; renewsAt: string };

/** Les abonnements qui se renouvellent et les commandes de la personne connectée. */
export function PurchasesPage() {
  const orders = useQuery('orders', () => api<{ items: Order[] }>('GET', '/v1/orders/mine'));
  const subscriptions = useQuery('subscriptions', () => api<{ items: Subscription[] }>('GET', '/v1/subscriptions/mine')).data?.items ?? [];
  const [leaving, setLeaving] = useState<Subscription | null>(null);
  const cancel = async (id: string) => {
    setLeaving(null);
    await run(() => api('POST', `/v1/subscriptions/${id}/cancel`));
    invalidate('subscriptions');
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mes achats')} />
      <main class="content screen watch">
        <Loaded query={orders}>
          {({ items }) =>
            items.length === 0 && subscriptions.length === 0 ? (
              <Center>{tr('Aucun achat pour le moment.')}</Center>
            ) : (
              <>
                {subscriptions.map((s) => (
                  <div key={s.id} class="card">
                    <Tile
                      leading={<Icon name="autorenew" color="var(--pink)" />}
                      title={s.creator === null ? tr('Abonnement Tidous') : tr('Abonnement à @{0}', [s.creator])}
                      subtitle={s.status === 'past_due' ? tr('Paiement refusé : un nouvel essai aura lieu.') : tr('Prochain prélèvement : {0}, le {1}', [s.currency === 'HTG' ? money(s.amountMinor, null, 'HTG') : dollars(s.amountMinor), dayLabel(s.renewsAt)])}
                      trailing={
                        <Button variant="text" onClick={() => setLeaving(s)}>
                          {tr('Annuler')}
                        </Button>
                      }
                    />
                  </div>
                ))}
                {items.map((o) => (
                  <OrderTile key={o.id} order={o} />
                ))}
                <Button variant="text" onClick={() => go('/contact?sujet=payment')}>
                  {tr('Un problème avec un achat ? Écrivez à l’équipe.')}
                </Button>
              </>
            )
          }
        </Loaded>
      </main>
      {leaving && (
        <Modal dialog label={tr('Annuler le renouvellement ?')} onClose={() => setLeaving(null)}>
          <h3>{tr('Annuler le renouvellement ?')}</h3>
          <p>{tr('Vous gardez l’accès jusqu’à la fin de la période payée.')}</p>
          <div class="modal-actions">
            <Button variant="text" onClick={() => setLeaving(null)}>
              {tr('Fermer')}
            </Button>
            <Button onClick={() => void cancel(leaving.id)}>{tr('Confirmer')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

type Account = { method: string; holderName: string; number: string; detail: string | null };

/** Le créateur choisit comment il veut être payé. Aucun numéro de carte n'est demandé. */
function PayoutAccountForm({ saved }: { saved: Account | null }) {
  const [method, setMethod] = useState(saved?.method ?? 'moncash');
  const [name, setName] = useState(saved?.holderName ?? '');
  const [number, setNumber] = useState(saved?.number ?? '');
  const [detail, setDetail] = useState(saved?.detail ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const mobile = method === 'moncash' || method === 'natcash';
  // Libellés du champ propre au moyen choisi (aucun pour MonCash et NatCash) et de l'identifiant.
  const [detailLabel, numberLabel] =
    method === 'bank'
      ? [tr('Nom de la banque'), tr('Numéro de compte bancaire')]
      : method === 'western_union'
        ? [tr('Ville et pays de retrait'), tr('Numéro de téléphone')]
        : method === 'other'
          ? [tr('Nom du service'), tr('Numéro, e-mail ou identifiant du compte')]
          : [null, tr('Numéro de téléphone du compte')];
  const save = async () => {
    if (name.trim().length < 2 || number.trim().length < 3 || (!mobile && detail.trim().length < 2)) return setMessage(tr('Remplissez tous les champs.'));
    try {
      await api('PUT', '/v1/creator/payout-account', { method, holderName: name.trim(), number: number.trim(), ...(method === 'bank' || !mobile ? { detail: detail.trim() } : {}) });
      invalidate('payout-account');
      setMessage(tr('Compte enregistré.'));
    } catch (error) {
      setMessage(errorMessage(error));
    }
  };
  return (
    <form
      class="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3>{tr('Comment recevoir mes revenus')}</h3>
      <Chips
        label={tr('Comment recevoir mes revenus')}
        value={method}
        options={Object.entries(payoutMethods).map(([key, label]) => [key, tr(label)])}
        onChange={(next) => {
          setMethod(next);
          setMessage(null);
          setDetail('');
        }}
      />
      <Field label={method === 'western_union' ? tr('Nom complet (comme sur la pièce)') : tr('Nom du titulaire du compte')} maxLength={120} value={name} onInput={(e) => setName(e.currentTarget.value)} />
      {detailLabel && <Field label={detailLabel} maxLength={120} value={detail} onInput={(e) => setDetail(e.currentTarget.value)} />}
      <Field label={numberLabel} maxLength={60} inputMode={method === 'bank' || method === 'other' ? 'text' : 'tel'} value={number} onInput={(e) => setNumber(e.currentTarget.value)} />
      <small class="muted">{tr('Vérifiez bien le numéro. N’indiquez jamais un numéro de carte ni un code secret.')}</small>
      {message && <p>{message}</p>}
      <Button block type="submit">
        {tr('Enregistrer le compte')}
      </Button>
    </form>
  );
}

/** Ce que le créateur a gagné, ce qui lui reste à recevoir et ce qui lui a été versé. */
export function EarningsPage() {
  const earnings = useQuery('earnings', () => api<{ items: Payout[] }>('GET', '/v1/creator/earnings'));
  const account = useQuery('payout-account', () => api<{ account: Account | null }>('GET', '/v1/creator/payout-account')).data;
  const commission = useCommission().data;
  // Les champs sont remplis une seule fois avec le compte déjà enregistré.
  const first = useRef<Account | null | undefined>(undefined);
  if (first.current === undefined && account) first.current = account.account;
  const statusOf = (p: Payout) => {
    const [from, to] = payWindow(p.period);
    switch (p.status) {
      case 'paid': return tr('Payé : {0}, transaction {1}', [tr(payoutMethods[p.method!]!), p.reference]);
      case 'due': return tr('Paiement attendu avant le {0}', [to]);
      case 'late': return tr('En retard depuis le {0}', [to]);
      case 'offset': return tr('Retenu pour un remboursement');
      default: return tr('En cours : se paie à partir du {0}', [from]);
    }
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mes revenus')} />
      <main class="content screen watch">
        <Loaded query={earnings}>
          {({ items }) => {
            const waiting = items.filter((p) => p.status !== 'paid');
            const usd = waiting.reduce((sum, p) => sum + p.netUsd, 0);
            // Sans taux de change fixé, le total ne s'affiche qu'en dollars.
            const htg = waiting.some((p) => p.netHtg === null) ? null : waiting.reduce((sum, p) => sum + p.netHtg!, 0);
            return (
              <>
                <p class="muted">{tr('À recevoir')}</p>
                <p class="total">{netLabel({ netHtg: htg, netUsd: usd })}</p>
                <p class="muted">{tr('Les créateurs sont payés entre le 25 et le 5.')}</p>
                {commission != null && <p class="muted">{tr('Tidous retient {0} de vos revenus.', [percentLabel(commission)])}</p>}
                {first.current === undefined ? <Spinner /> : <PayoutAccountForm saved={first.current} />}
                {items.length === 0 && <p style={{ padding: '24px 0' }}>{tr('Aucune vente pour le moment.')}</p>}
                {items.map((p) => (
                  <div key={p.period} class="card period">
                    <strong>{tr('Période {0} · ventes : {1}', [p.period.split('-').reverse().join('/'), p.sales])}</strong>
                    <span>{tr('Encaissé : {0} · part Tidous : {1}', [dollars(p.grossUsd), dollars(p.commissionUsd)])}</span>
                    {p.deductedUsd > 0 && <span>{tr('Remboursements retenus : {0}', [dollars(p.deductedUsd)])}</span>}
                    <strong>{tr('Pour vous : {0}', [netLabel(p)])}</strong>
                    <span class={p.status === 'late' ? 'pink' : 'muted'}>{statusOf(p)}</span>
                  </div>
                ))}
              </>
            );
          }}
        </Loaded>
      </main>
    </div>
  );
}

