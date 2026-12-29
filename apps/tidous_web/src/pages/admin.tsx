import type { ComponentChildren } from 'preact';
import { commentReasons } from '../components/comments';
import { liveReasons, useModules } from '../lib/rooms';
import { useState } from 'preact/hooks';
import { accessToken, api, apiUrl, errorMessage } from '../lib/api';
import { dayLabel, money, parsePrice, percentLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { isAdmin, type Profile } from '../lib/session';
import { toVideo, type Video } from '../lib/video';
import { dollars, netLabel, orderAmount, payoutMethods, useCommission, window as payWindow, type Order, type Payout } from '../components/money';
import { OrderTile } from '../components/order-tile';
import { PriceFields, type Prices } from '../components/price-fields';
import { Picture } from '../components/picture';
import { pictureReasons, reportReasons } from '../components/report';
import { VideoTile } from '../components/video-tile';
import { AppBar, Avatar, BackButton, Button, Center, Check, Chips, Field, Icon, IconButton, Loaded, Modal, Tile, toast } from '../ui/ui';
import type { IconName } from '../ui/icons';
import { run } from './library';


type Queue = {
  performers: { id: string; legalName: string; dateOfBirth: string; isSelf: boolean; identity: { id: string; mime: string } | null }[];
  reports: { id: string; reason: string; details: string; video: Video }[];
  commentReports: { id: string; reason: string; author: string; body: string }[];
  liveReports: { id: string; liveId: string; reason: string; author: string; title: string }[];
  messageReports: { id: string; reason: string; author: string; excerpt: string }[];
  pictureReports: { id: string; reason: string; author: string }[];
};

/** Bloc qui se déplie ; son contenu n'est lu qu'une fois ouvert. */
function Section({ icon, title, subtitle, children }: { icon?: IconName; title: string; subtitle?: string; children: () => ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <details class="section-box" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {icon && <Icon name={icon} />}
        <span class="tile-text">
          <strong>{title}</strong>
          {subtitle && <span class="tile-subtitle">{subtitle}</span>}
        </span>
      </summary>
      {open && <div class="form">{children()}</div>}
    </details>
  );
}

const Item = ({ title, lines, actions }: { title: string; lines: ComponentChildren; actions: ComponentChildren }) => (
  <div class="card request">
    <strong style={{ color: '#ffc300' }}>{title}</strong>
    {lines}
    <div class="modal-actions">{actions}</div>
  </div>
);

/** Réservé aux modérateurs : le serveur vérifie le rôle à chaque appel. */
export function ModerationPage({ user }: { user: Profile }) {
  const admin = isAdmin(user);
  const allowed = admin || (user.roles?.includes('moderator') ?? false);
  const queue = useQuery(allowed ? 'queue' : null, () => api<Partial<Queue>>('GET', '/v1/moderation/queue'));
  const [document, setDocument] = useState<{ url: string; pdf: boolean } | null>(null);
  const act = async (action: () => Promise<unknown>) => {
    await run(action);
    invalidate('queue');
    invalidate('suspended');
  };
  const decide = (kind: string, id: string, approve: boolean, reason?: string) => act(() => api('POST', `/v1/moderation/${kind}/${id}`, { approve, ...(reason && { reason }) }));

  // La pièce n'a pas d'adresse publique : elle est lue avec le jeton, puis montrée.
  const view = async (file: { id: string; mime: string }) => {
    try {
      const response = await fetch(`${apiUrl}/v1/moderation/documents/${file.id}`, { headers: { authorization: `Bearer ${accessToken()}`, 'x-tidous-client': 'web' }, credentials: 'include' });
      if (!response.ok) throw new Error(String(response.status));
      setDocument({ url: URL.createObjectURL(await response.blob()), pdf: file.mime === 'application/pdf' });
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const closeDocument = () => {
    if (document?.url) URL.revokeObjectURL(document.url);
    setDocument(null);
  };

  const heading = (label: string, n: number) => <h2 class="section sub">{`${label} (${n})`}</h2>;
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={admin ? tr('Administration') : tr('Modération')} />
      <main class="content screen watch">
        {!allowed ? (
          <Center>{tr('Cette page est réservée à l’administrateur. Connectez-vous avec le compte administrateur.')}</Center>
        ) : (
          <Loaded query={queue}>
            {({ performers = [], reports = [], commentReports = [], liveReports = [], messageReports = [], pictureReports = [] }) => (
              <>
                {admin && (
                  <>
                    <AdminOffers />
                    <AdminPayouts />
                    <AdminDomains />
                    <Tile leading={<Icon name="query_stats" />} title={tr('Finances et remboursements')} trailing={<Icon name="chevron_right" />} onClick={() => go('/finances')} />
                    <Tile leading={<Icon name="mail_outline" />} title={tr('Messages reçus')} trailing={<Icon name="chevron_right" />} onClick={() => go('/assistance')} />
                    <Tile leading={<Icon name="history" />} title={tr('Journal d’administration')} trailing={<Icon name="chevron_right" />} onClick={() => go('/journal')} />
                    <ModerationWords />
                  </>
                )}
                {liveReports.length > 0 && heading(tr('Directs signalés'), liveReports.length)}
                {liveReports.map((r) => (
                  <Item
                    key={r.id}
                    title={tr(liveReasons[r.reason] ?? '')}
                    lines={<p>{`@${r.author} : ${r.title}`}</p>}
                    actions={
                      <>
                        <IconButton icon="visibility_outlined" label={tr('Regarder')} onClick={() => go(`/direct/${r.liveId}`)} />
                        <IconButton icon="check" label={tr('Ignorer')} onClick={() => void act(() => api('POST', `/v1/moderation/live-reports/${r.id}`, { approve: false }))} />
                        <IconButton icon="stop_circle_outlined" label={tr('Arrêter le direct')} onClick={() => void act(() => api('POST', `/v1/moderation/live-reports/${r.id}`, { approve: true }))} />
                      </>
                    }
                  />
                ))}
                {heading(tr('Signalements'), reports.length)}
                {reports.map((r) => (
                  <Item
                    key={r.id}
                    title={r.reason === 'keyword' ? tr('Signalement automatique') : tr((reportReasons as Record<string, string>)[r.reason] ?? '')}
                    lines={
                      <>
                        {r.details && <p class="muted">{r.reason === 'keyword' ? tr('Mots détectés : {0}', [r.details.split(' : ').at(-1)]) : r.details}</p>}
                        <VideoTile video={toVideo(r.video)} />
                      </>
                    }
                    actions={
                      <>
                        <Button variant="outlined" onClick={() => void decide('reports', r.id, false)}>
                          {r.reason === 'keyword' ? tr('Autoriser') : tr('Ignorer')}
                        </Button>
                        <Button onClick={() => void decide('reports', r.id, true)}>{tr('Retirer la vidéo')}</Button>
                      </>
                    }
                  />
                ))}
                {pictureReports.length > 0 && heading(tr('Photos signalées'), pictureReports.length)}
                {pictureReports.map((r) => (
                  <Item
                    key={r.id}
                    title={tr((pictureReasons as Record<string, string>)[r.reason] ?? '')}
                    lines={
                      <>
                        <p>{`@${r.author}`}</p>
                        <div class="channel-banner">
                          <Picture username={r.author} kind="banner" />
                        </div>
                        <Avatar name={r.author} username={r.author} radius={46} />
                      </>
                    }
                    actions={
                      <>
                        <Button small onClick={() => void act(() => api('POST', `/v1/moderation/picture-reports/${r.id}`, { approve: true }))}>
                          {tr('Retirer les photos')}
                        </Button>
                        <Button small variant="outlined" onClick={() => void act(() => api('POST', `/v1/moderation/picture-reports/${r.id}`, { approve: false }))}>
                          {tr('Ignorer')}
                        </Button>
                      </>
                    }
                  />
                ))}
                {commentReports.length > 0 && heading(tr('Commentaires signalés'), commentReports.length)}
                {commentReports.map((r) => (
                  <Item
                    key={r.id}
                    title={tr(commentReasons[r.reason] ?? '')}
                    lines={<p>{`@${r.author} : ${r.body}`}</p>}
                    actions={
                      <>
                        <Button variant="outlined" onClick={() => void decide('comment-reports', r.id, false)}>
                          {tr('Ignorer')}
                        </Button>
                        <Button onClick={() => void decide('comment-reports', r.id, true)}>{tr('Retirer')}</Button>
                      </>
                    }
                  />
                ))}
                <MessageReports reports={messageReports} admin={admin} act={act} />
                {admin && <SuspendedAccounts />}
                {admin && (
                  <>
                    {heading(tr('Personnes à vérifier'), performers.length)}
                    {performers.map((p) => (
                      <div key={p.id} class="card request">
                        <strong>{`${p.legalName}${p.isSelf ? ' (créateur)' : ''}`}</strong>
                        <span class="muted">{tr('Né(e) le {0}', [p.dateOfBirth.split('-').reverse().join('/')])}</span>
                        <Button variant="text" icon="visibility_outlined" disabled={!p.identity} onClick={() => void view(p.identity!)}>
                          {tr('Pièce d’identité')}
                        </Button>
                        <div class="modal-actions">
                          <Button variant="outlined" onClick={() => void decide('performers', p.id, false, tr('Contenu non conforme.'))}>
                            {tr('Refuser')}
                          </Button>
                          <Button onClick={() => void decide('performers', p.id, true)}>{tr('Valider')}</Button>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </Loaded>
        )}
      </main>
      {document && (
        <Modal dialog label={tr('Pièce d’identité')} onClose={closeDocument}>
          {document.pdf ? (
            // Le navigateur du téléphone n'affiche pas un PDF dans la page : il l'ouvre comme un fichier.
            <a class="btn filled block" href={document.url} download="piece-identite.pdf">
              {tr('Ouvrir le PDF')}
            </a>
          ) : (
            <img class="document" src={document.url} alt={tr('Pièce d’identité')} />
          )}
          <div class="modal-actions">
            <Button onClick={closeDocument}>{tr('Fermer')}</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Messages signalés : le texte montré est celui que la personne a choisi de joindre. */
function MessageReports({ reports, admin, act }: { reports: Queue['messageReports']; admin: boolean; act: (action: () => Promise<unknown>) => Promise<void> }) {
  const [suspending, setSuspending] = useState<string | null>(null);
  const decide = (id: string, approve: boolean, suspend = false) => act(() => api('POST', `/v1/moderation/message-reports/${id}`, { approve, ...(suspend && { suspend: true }) }));
  return (
    <>
      {reports.length > 0 && <h2 class="section sub">{`${tr('Messages signalés')} (${reports.length})`}</h2>}
      {reports.map((r) => (
        <Item
          key={r.id}
          title={tr(commentReasons[r.reason] ?? '')}
          lines={
            <>
              <p>{`@${r.author} : ${r.excerpt}`}</p>
              <small class="muted">{tr('Texte joint par la personne qui signale ; le serveur ne peut pas le vérifier.')}</small>
            </>
          }
          actions={
            <>
              <Button variant="outlined" onClick={() => void decide(r.id, false)}>
                {tr('Ignorer')}
              </Button>
              <Button variant="outlined" onClick={() => void decide(r.id, true)}>
                {tr('Fondé')}
              </Button>
              {admin && <Button onClick={() => setSuspending(r.id)}>{tr('Suspendre le compte')}</Button>}
            </>
          }
        />
      ))}
      {suspending && (
        <Modal dialog label={tr('Suspendre le compte')} onClose={() => setSuspending(null)}>
          <p>{tr('Suspendre ce compte ? Il ne pourra plus se connecter.')}</p>
          <div class="modal-actions">
            <Button variant="text" onClick={() => setSuspending(null)}>
              {tr('Annuler')}
            </Button>
            <Button
              onClick={() => {
                setSuspending(null);
                void decide(suspending, true, true);
              }}
            >
              {tr('Suspendre le compte')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Comptes suspendus, à rétablir si besoin (administrateur). */
function SuspendedAccounts() {
  return <Section icon="person_off_outlined" title={tr('Comptes suspendus')}>{() => <Suspended />}</Section>;
}

function Suspended() {
  const list = useQuery('suspended', () => api<{ items: { username: string }[] }>('GET', '/v1/admin/suspended'));
  const [username, setUsername] = useState('');
  const [reason, setReason] = useState('');
  const change = async (action: () => Promise<unknown>) => {
    await run(action);
    invalidate('suspended');
  };
  const name = username.trim().replace(/^@/, '');
  return (
    <>
      {list.data?.items.map((a) => (
        <Tile
          key={a.username}
          title={`@${a.username}`}
          trailing={
            <Button variant="text" onClick={() => void change(() => api('POST', `/v1/admin/accounts/${encodeURIComponent(a.username)}/restore`))}>
              {tr('Rétablir')}
            </Button>
          }
        />
      ))}
      <Field label={tr('Pseudo')} maxLength={30} autoCapitalize="none" value={username} onInput={(e) => setUsername(e.currentTarget.value)} />
      <Field label={tr('Motif')} maxLength={300} value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
      <Button variant="outlined" disabled={!name} onClick={() => void change(() => api('POST', `/v1/admin/accounts/${encodeURIComponent(name)}/suspend`, { reason: reason.trim() }))}>
        {tr('Suspendre un compte')}
      </Button>
    </>
  );
}

/** La liste des mots qui retiennent une publication, modifiable par l'administration. */
function ModerationWords() {
  return (
    <Section title={tr('Mots surveillés')} subtitle={tr('Un de ces mots dans un titre ou une légende signale la publication.')}>
      {() => <Words />}
    </Section>
  );
}

function Words() {
  const words = useQuery('words', () => api<{ items: string[] }>('GET', '/v1/moderation/words')).data?.items ?? [];
  const [word, setWord] = useState('');
  const change = async (action: () => Promise<unknown>) => {
    await run(action);
    invalidate('words');
  };
  const add = () => {
    const next = word.trim();
    if (next.length < 2) return;
    setWord('');
    void change(() => api('POST', '/v1/moderation/words', { word: next }));
  };
  return (
    <>
      <form
        class="inline"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Field label={tr('Ajouter un mot')} maxLength={40} value={word} onInput={(e) => setWord(e.currentTarget.value)} />
        <IconButton icon="add" label={tr('Ajouter le mot')} onClick={add} />
      </form>
      <div class="chips">
        {words.map((w) => (
          <button type="button" key={w} title={tr('Retirer {0}', [w])} aria-label={tr('Retirer {0}', [w])} onClick={() => void change(() => api('DELETE', `/v1/moderation/words/${encodeURIComponent(w)}`))}>
            {w}
            <Icon name="close" size={16} />
          </button>
        ))}
      </div>
    </>
  );
}

/** Prix des offres, taux, commission et abonnements accordés à la main. */
function AdminOffers() {
  return <Section title={tr('Prix, taux et commission')}>{() => <Offers />}</Section>;
}

const decimal = (text: string) => Number(text.trim().replace(',', '.') || Number.NaN);

function Offers() {
  const rate = useQuery('rate', () => api<{ htgPerUsd: number | string | null }>('GET', '/v1/exchange-rate').then((d) => (d.htgPerUsd == null ? null : Number(d.htgPerUsd)))).data;
  const commission = useCommission().data;
  const video = useModules()?.video;
  const [newRate, setRate] = useState('');
  const [newCommission, setCommission] = useState('');
  const [prices, setPrices] = useState<Record<string, Prices>>({ monthly: { htg: '', usd: '' }, annual: { htg: '', usd: '' } });
  const [username, setUsername] = useState('');
  const [creator, setCreator] = useState('');
  const [paid, setPaid] = useState(false);
  const save = async (done: string, valid: boolean, action: () => Promise<unknown>) => {
    if (!valid) return toast(tr('Une erreur est survenue.'));
    if (!(await run(action))) return;
    toast(done);
    for (const key of ['plans', 'payouts', 'commission', 'rate']) invalidate(key);
  };
  return (
    <>
      <Field label={tr('Taux : gourdes pour 1 dollar US')} inputMode="decimal" helper={rate == null ? tr('Pas encore fixé.') : tr('Actuel : 1 $ US = {0} HTG', [String(rate).replace('.', ',')])} value={newRate} onInput={(e) => setRate(e.currentTarget.value)} />
      <Button variant="text" onClick={() => void save(tr('Taux enregistré.'), Number.isFinite(decimal(newRate)), () => api('PUT', '/v1/admin/exchange-rate', { htgPerUsd: decimal(newRate) }))}>
        {tr('Enregistrer le taux')}
      </Button>
      <Field label={tr('Ma part sur les revenus des créateurs (%)')} inputMode="decimal" helper={commission == null ? tr('Pas encore fixée.') : tr('Actuelle : {0}', [percentLabel(commission)])} value={newCommission} onInput={(e) => setCommission(e.currentTarget.value)} />
      <Button variant="text" onClick={() => void save(tr('Commission enregistrée.'), Number.isFinite(decimal(newCommission)), () => api('PUT', '/v1/admin/commission', { percent: decimal(newCommission) }))}>
        {tr('Enregistrer la commission')}
      </Button>
      {(['monthly', 'annual'] as const).map((code) => {
        const value = prices[code]!;
        const htg = parsePrice(value.htg);
        const usd = parsePrice(value.usd);
        return (
          <div key={code} class="form" style={{ paddingBottom: 0 }}>
            <span class="muted">{code === 'annual' ? tr('Annuel') : tr('Mensuel')}</span>
            <PriceFields value={value} onChange={(next) => setPrices({ ...prices, [code]: next })} />
            <Button variant="text" onClick={() => void save(tr('Prix enregistrés.'), usd !== null && (htg !== null || !value.htg.trim()), () => api('PUT', `/v1/admin/plans/${code}`, { priceHtg: htg, priceUsd: usd }))}>
              {tr('Enregistrer le prix')}
            </Button>
          </div>
        );
      })}
      <Field label={tr('Pseudo à abonner')} maxLength={30} autoCapitalize="none" value={username} onInput={(e) => setUsername(e.currentTarget.value)} />
      <Field label={tr('Au créateur (vide : abonnement Tidous)')} maxLength={30} autoCapitalize="none" value={creator} onInput={(e) => setCreator(e.currentTarget.value)} />
      <Check title={tr('L’abonné a payé ce créateur (compte dans ses revenus)')} checked={paid} onChange={setPaid} />
      <div class="modal-actions">
        {(
          [
            ['monthly', paid ? tr('Accorder 1 mois') : tr('Offrir 1 mois')],
            ['annual', paid ? tr('Accorder 1 an') : tr('Offrir 1 an')],
          ] as const
        ).map(([plan, label]) => (
          <Button
            key={plan}
            variant="text"
            disabled={!username.trim()}
            onClick={() => void save(tr('Abonnement accordé.'), true, () => api('POST', '/v1/admin/subscriptions', { username: username.trim(), plan, ...(creator.trim() && { creator: creator.trim() }), ...(paid && { paid: true }) }))}
          >
            {label}
          </Button>
        ))}
        {video && (
          <Button
            variant="text"
            icon="videocam_outlined"
            disabled={!username.trim() || !creator.trim()}
            onClick={() => void save(tr('Appel vidéo enregistré.'), true, () => api('POST', '/v1/communication/calls/sales', { username: username.trim(), creator: creator.trim(), paid }))}
          >
            {paid ? tr('Enregistrer un appel vidéo payé') : tr('Offrir un appel vidéo')}
          </Button>
        )}
      </div>
    </>
  );
}

/** Ce qui est dû aux créateurs, payé entre le 25 et le 5, puis noté ici avec son numéro de transaction. */
function AdminPayouts() {
  const payouts = useQuery('payouts', () => api<{ items: Payout[] }>('GET', '/v1/admin/payouts')).data?.items ?? [];
  const toPay = payouts.filter((p) => p.status === 'due' || p.status === 'late').length;
  return <Section title={`${tr('Paiements des créateurs')} (${toPay})`}>{() => <Payouts payouts={payouts} />}</Section>;
}

function Payouts({ payouts }: { payouts: Payout[] }) {
  const [recording, setRecording] = useState<Payout | null>(null);
  const statusOf = (p: Payout) => {
    const [from, to] = payWindow(p.period);
    switch (p.status) {
      case 'paid': return tr('Payé : {0}, transaction {1}', [tr(payoutMethods[p.method!]!), p.reference]);
      case 'due': return tr('À payer avant le {0}', [to]);
      case 'late': return tr('En retard depuis le {0}', [to]);
      case 'offset': return tr('Retenu pour un remboursement');
      default: return tr('En cours : se paie à partir du {0}', [from]);
    }
  };
  return (
    <>
      <p class="muted">{tr('Les créateurs sont payés entre le 25 et le 5. Envoyez l’argent par le moyen choisi par le créateur, puis notez-le ici.')}</p>
      {payouts.length > 0 ? (
        <strong class="pink">{tr('Votre part sur les ventes des créateurs : {0}', [dollars(payouts.reduce((sum, p) => sum + p.commissionUsd, 0))])}</strong>
      ) : (
        <p>{tr('Aucune vente à payer.')}</p>
      )}
      {payouts.map((p) => (
        <div key={`${p.username}-${p.period}`} class="card period">
          <strong>{`${p.displayName} (@${p.username})`}</strong>
          <span>{tr('Période {0} · ventes : {1}', [p.period.split('-').reverse().join('/'), p.sales])}</span>
          <span>{tr('Encaissé : {0} · part Tidous : {1}', [dollars(p.grossUsd), dollars(p.commissionUsd)])}</span>
          {p.deductedUsd > 0 && <span>{tr('Remboursements retenus : {0}', [dollars(p.deductedUsd)])}</span>}
          <strong>{tr('À verser : {0}', [netLabel(p)])}</strong>
          {p.destination ? <span class="selectable">{tr('Compte : {0}', [p.destination])}</span> : p.status !== 'paid' && <span>{tr('Le créateur n’a pas encore indiqué son compte.')}</span>}
          <span class={p.status === 'late' ? 'pink' : 'muted'}>{statusOf(p)}</span>
          {(p.status === 'due' || p.status === 'late') && <Button onClick={() => setRecording(p)}>{tr('Noter le paiement')}</Button>}
        </div>
      ))}
      {recording && <RecordDialog payout={recording} onClose={() => setRecording(null)} />}
    </>
  );
}

function RecordDialog({ payout, onClose }: { payout: Payout; onClose: () => void }) {
  const [method, setMethod] = useState(payout.accountMethod ?? 'moncash');
  const [reference, setReference] = useState('');
  const save = async () => {
    onClose();
    if (await run(() => api('POST', '/v1/admin/payouts', { username: payout.username, period: payout.period, method, reference: reference.trim() }))) toast(tr('Paiement enregistré.'));
    invalidate('payouts');
  };
  const title = `@${payout.username} : ${netLabel(payout)}`;
  return (
    <Modal dialog label={title} onClose={onClose}>
      <h3>{title}</h3>
      <Chips label={tr('Comment recevoir mes revenus')} value={method} onChange={setMethod} options={Object.entries(payoutMethods).map(([key, label]) => [key, tr(label)])} />
      <Field label={tr('Numéro de transaction')} maxLength={100} value={reference} onInput={(e) => setReference(e.currentTarget.value)} />
      <div class="modal-actions">
        <Button variant="text" onClick={onClose}>
          {tr('Annuler')}
        </Button>
        <Button disabled={reference.trim().length < 3} onClick={() => void save()}>
          {tr('Enregistrer')}
        </Button>
      </div>
    </Modal>
  );
}

type Domain = { creatorId: string; username: string; domain: string; status: string };

/** Domaines prouvés par les créateurs : à ajouter chez l'hébergeur avant de les activer. */
function AdminDomains() {
  const domains = useQuery('domains', () => api<{ items: Domain[] }>('GET', '/v1/addresses/domains')).data?.items ?? [];
  const [activating, setActivating] = useState<Domain | null>(null);
  return (
    <>
      <Section icon="language" title={`${tr('Noms de domaine')} (${domains.filter((d) => d.status !== 'active').length})`}>
        {() =>
          domains.map((d) => (
            <Tile
              key={d.creatorId}
              title={d.domain}
              subtitle={`@${d.username}`}
              trailing={d.status === 'active' ? <Icon name="check_circle_outline" /> : <Button small onClick={() => setActivating(d)}>{tr('Activer')}</Button>}
            />
          ))
        }
      </Section>
      {activating && (
        <Modal dialog label={tr('Activer')} onClose={() => setActivating(null)}>
          <p>{tr('Ce domaine est-il déjà ajouté chez l’hébergeur ?')}</p>
          <div class="modal-actions">
            <Button variant="text" onClick={() => setActivating(null)}>
              {tr('Annuler')}
            </Button>
            <Button
              onClick={() => {
                setActivating(null);
                void run(() => api('POST', `/v1/addresses/domains/${activating.creatorId}/activate`)).then(() => invalidate('domains'));
              }}
            >
              {tr('Activer')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

type Finance = { salesUsd: number; platformUsd: number; refundedUsd: number; owedUsd: number; paidUsd: number; testUsd: number; errors: number };

/** Ce qui a été vendu, ce qui revient à Tidous et aux créateurs, et les remboursements. */
export function FinancePage({ user }: { user: Profile }) {
  const admin = isAdmin(user);
  const finance = useQuery(admin ? 'finance' : null, () => api<Finance>('GET', '/v1/admin/finance'));
  const orders = useQuery(admin ? 'orders:all' : null, () => api<{ items: Order[] }>('GET', '/v1/admin/orders')).data?.items ?? [];
  const [refunding, setRefunding] = useState<Order | null>(null);
  const [reference, setReference] = useState('');
  const refund = async (order: Order) => {
    setRefunding(null);
    if (await run(() => api('POST', `/v1/admin/orders/${order.id}/refund`, { reference: reference.trim() }))) toast(tr('Remboursement enregistré.'));
    invalidate('orders:all');
    invalidate('finance');
  };
  const title = refunding ? tr('Rembourser {0} à @{1}', [orderAmount(refunding), refunding.buyer ?? '']) : '';
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Finances')} />
      <main class="content screen watch">
        {!admin ? (
          <Center>{tr('Cette page est réservée à l’administrateur. Connectez-vous avec le compte administrateur.')}</Center>
        ) : (
          <Loaded query={finance}>
            {(f) => (
              <>
                <div class="figures">
                  {(
                    [
                      [tr('Ventes'), f.salesUsd],
                      [tr('Part de Tidous'), f.platformUsd],
                      [tr('À payer aux créateurs'), f.owedUsd],
                      [tr('Déjà payé'), f.paidUsd],
                      [tr('Remboursé'), f.refundedUsd],
                    ] as [string, number][]
                  ).map(([label, cents]) => (
                    <span key={label}>
                      <small>{label}</small>
                      <strong>{money(null, cents, 'USD')}</strong>
                    </span>
                  ))}
                </div>
                {f.testUsd > 0 && <p class="pink">{tr('Dont paiements de test : {0}', [money(null, f.testUsd, 'USD')])}</p>}
                {f.errors > 0 && <p class="pink">{tr('Confirmations de paiement à vérifier : {0}', [f.errors])}</p>}
                <h2 class="section sub">{tr('Commandes')}</h2>
                {orders.length === 0 && <p style={{ padding: '16px' }}>{tr('Aucune vente pour le moment.')}</p>}
                {orders.map((o) => (
                  <OrderTile
                    key={o.id}
                    order={o}
                    action={
                      o.status === 'succeeded' ? (
                        <IconButton
                          icon="undo"
                          label={tr('Rembourser')}
                          onClick={() => {
                            setReference('');
                            setRefunding(o);
                          }}
                        />
                      ) : (
                        <span style={{ display: 'inline-block', width: '48px' }} />
                      )
                    }
                  />
                ))}
              </>
            )}
          </Loaded>
        )}
      </main>
      {refunding && (
        <Modal dialog label={title} onClose={() => setRefunding(null)}>
          <h3>{title}</h3>
          <p>{tr('Rendez d’abord l’argent hors de l’application, puis notez la transaction ici. L’accès sera retiré.')}</p>
          <Field label={tr('Numéro de transaction')} maxLength={100} value={reference} onInput={(e) => setReference(e.currentTarget.value)} />
          <div class="modal-actions">
            <Button variant="text" onClick={() => setRefunding(null)}>
              {tr('Annuler')}
            </Button>
            <Button disabled={reference.trim().length < 3} onClick={() => void refund(refunding)}>
              {tr('Rembourser')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const auditLabels: Record<string, string> = {
  'role.grant': 'Rôle ajouté',
  'account.suspend': 'Compte suspendu',
  'account.restore': 'Compte rétabli',
  'account.delete': 'Compte supprimé',
  'document.view': 'Pièce d’identité consultée',
  'performer.verify': 'Personne vérifiée',
  'performer.reject': 'Pièce d’identité refusée',
  'report.uphold': 'Signalement d’une publication : fondé',
  'report.dismiss': 'Signalement d’une publication : ignoré',
  'comment_report.uphold': 'Signalement d’un commentaire : fondé',
  'comment_report.dismiss': 'Signalement d’un commentaire : ignoré',
  'picture_report.uphold': 'Signalement d’une photo : fondé',
  'picture_report.dismiss': 'Signalement d’une photo : ignoré',
  'message_report.uphold': 'Signalement d’un message : fondé',
  'message_report.dismiss': 'Signalement d’un message : ignoré',
  'live_report.uphold': 'Signalement d’un direct : fondé',
  'live_report.dismiss': 'Signalement d’un direct : ignoré',
  'live.stop': 'Direct arrêté',
  'video.download': 'Publication téléchargée',
  'order.refund': 'Commande remboursée',
  'payout.account': 'Compte de paiement modifié',
  'payout.record': 'Paiement à un créateur noté',
  'commission.set': 'Commission modifiée',
  'rate.set': 'Taux de change modifié',
  'plan.price': 'Prix d’une offre modifié',
  'subscription.grant': 'Abonnement accordé',
  'call.grant': 'Appel accordé',
  'domain.activate': 'Nom de domaine activé',
  'support.reply': 'Message reçu : répondu',
  'support.close': 'Message reçu : classé',
};
const roleLabels: Record<string, string> = { creator: 'Créateur', moderator: 'Modérateur', admin: 'Administrateur' };

type AuditEntry = {
  id: string;
  action: string;
  actor: string | null;
  person: string | null;
  video: string | null;
  created_at: string;
  metadata_json: { reason?: string; role?: string; reference?: string; amountUsd?: number; netUsd?: number; htgPerUsd?: number; percent?: number; plan?: string; code?: string; priceHtg?: number | null; priceUsd?: number | null };
};
type AuditList = { items: AuditEntry[]; nextBefore: string | null };

function AuditItem({ entry }: { entry: AuditEntry }) {
  const { reason, role, reference, amountUsd, netUsd, htgPerUsd, percent, code, priceHtg, priceUsd } = entry.metadata_json;
  const plan = entry.metadata_json.plan ?? code;
  const cents = amountUsd ?? netUsd;
  const at = new Date(entry.created_at);
  const target = entry.video ?? (entry.person && `@${entry.person}`);
  const details = [
    target,
    role && tr(roleLabels[role] ?? role),
    plan && tr(plan === 'annual' ? 'Annuel' : 'Mensuel'),
    cents !== undefined && money(null, cents, 'USD'),
    priceUsd != null && money(priceHtg, priceUsd, 'HTG'),
    htgPerUsd !== undefined && `1 $ US = ${String(htgPerUsd).replace('.', ',')} HTG`,
    percent !== undefined && percentLabel(percent),
    reference,
    reason && `${tr('Motif')} : ${reason}`,
  ].filter(Boolean);
  return (
    <div class="card request">
      <strong>{tr(auditLabels[entry.action] ?? entry.action)}</strong>
      {details.length > 0 && <span>{details.join(' · ')}</span>}
      <small class="muted">{`${entry.actor ? `@${entry.actor}` : '—'} · ${dayLabel(entry.created_at)} · ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`}</small>
    </div>
  );
}

/** Qui a fait quoi, du plus récent au plus ancien. */
export function AuditPage({ user }: { user: Profile }) {
  const admin = isAdmin(user);
  const first = useQuery(admin ? 'audit' : null, () => api<AuditList>('GET', '/v1/admin/audit-logs'));
  const [older, setOlder] = useState<AuditList | null>(null);
  const [busy, setBusy] = useState(false);
  const more = async (before: string) => {
    setBusy(true);
    await run(async () => {
      const page = await api<AuditList>('GET', `/v1/admin/audit-logs?before=${encodeURIComponent(before)}`);
      setOlder({ items: [...(older?.items ?? []), ...page.items], nextBefore: page.nextBefore });
    });
    setBusy(false);
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Journal d’administration')} />
      <main class="content screen watch">
        {!admin ? (
          <Center>{tr('Cette page est réservée à l’administrateur. Connectez-vous avec le compte administrateur.')}</Center>
        ) : (
          <Loaded query={first}>
            {(data) => {
              const items = [...data.items, ...(older?.items ?? [])];
              const next = older ? older.nextBefore : data.nextBefore;
              return (
                <>
                  {items.length === 0 && <p style={{ padding: '16px' }}>{tr('Aucune action enregistrée.')}</p>}
                  {items.map((entry) => (
                    <AuditItem key={entry.id} entry={entry} />
                  ))}
                  {next && (
                    <Button variant="text" disabled={busy} onClick={() => void more(next)}>
                      {tr('Voir plus')}
                    </Button>
                  )}
                </>
              );
            }}
          </Loaded>
        )}
      </main>
    </div>
  );
}
