import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { amount } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { back, go } from '../lib/router';
import { useVideo, videoList, type Video } from '../lib/video';
import { PriceFields, readPrices, type Prices } from '../components/price-fields';
import { localInput, scheduleDate, ScheduleFields } from '../components/schedule';
import { VideoTile } from '../components/video-tile';
import { AppBar, BackButton, Button, Center, Chips, Confirm, Field, Icon, IconButton, Loaded, Switch, TextArea, toast } from '../ui/ui';
import { run } from './library';

type Stats = { publications: number; views: number; views28: number; likes: number; comments: number; followers: number; subscribers: number };

/** Mes publications ; la liste se relit tant qu'une vidéo est en traitement. */
export function useMine() {
  const mine = useQuery('videos:mine', () => videoList('/v1/videos/mine'));
  const processing = mine.data?.some((v) => v.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => invalidate('videos:mine'), 3000);
    return () => clearInterval(timer);
  }, [processing]);
  return mine;
}

/** Tableau de bord du créateur : ses chiffres et la gestion de ses publications. */
export function StudioPage() {
  const stats = useQuery('studio', () => api<Stats>('GET', '/v1/creator/studio'));
  const videos = useMine().data ?? [];
  const [erasing, setErasing] = useState<Video | null>(null);
  const erase = async (video: Video) => {
    await run(() => api('DELETE', `/v1/videos/${video.id}`));
    invalidate('videos:');
    invalidate('studio');
  };
  const retry = async (video: Video) => {
    if (await run(() => api('POST', `/v1/videos/${video.id}/retry`))) toast(tr('Le traitement est relancé.'));
    invalidate('videos:');
  };
  const count = (icon: 'visibility_outlined' | 'thumb_up_outlined' | 'chat_bubble_outline', label: string, value: number) => (
    <span title={label}>
      <Icon name={icon} size={16} label={label} />
      {value}
    </span>
  );
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Studio')} />
      <main class="content screen watch">
        <Loaded query={stats}>
          {(s) => (
            <>
              <div class="figures">
                {(
                  [
                    [tr('Vues'), s.views],
                    [tr('Vues sur 28 jours'), s.views28],
                    [tr('J’aime'), s.likes],
                    [tr('Commentaires'), s.comments],
                    [tr('Abonnés'), s.followers],
                    [tr('Abonnements actifs'), s.subscribers],
                    [tr('Publications'), s.publications],
                  ] as [string, number][]
                ).map(([label, value]) => (
                  <span key={label}>
                    <strong>{value}</strong>
                    <small>{label}</small>
                  </span>
                ))}
              </div>
              <div class="wrap">
                <Button icon="upload" onClick={() => go('/publier')}>
                  {tr('Publier')}
                </Button>
                <Button variant="tonal" icon="bar_chart" onClick={() => go('/statistiques')}>
                  {tr('Statistiques')}
                </Button>
                <Button variant="tonal" icon="account_balance_wallet_outlined" onClick={() => go('/revenus')}>
                  {tr('Mes revenus')}
                </Button>
                <Button variant="tonal" icon="sell_outlined" onClick={() => go('/tarifs')}>
                  {tr('Mes tarifs')}
                </Button>
                <Button variant="tonal" icon="link" onClick={() => go('/adresse')}>
                  {tr('Mon adresse')}
                </Button>
              </div>
              <h2 class="section sub">{tr('Mes publications')}</h2>
              {videos.length === 0 && <Center>{tr('Aucune publication pour le moment.')}</Center>}
              {videos.map((v) => (
                <div key={v.id} class="managed">
                  <VideoTile video={v} showStatus />
                  {v.status === 'failed' && (
                    <Button variant="tonal" icon="autorenew" onClick={() => void retry(v)}>
                      {tr('Relancer le traitement')}
                    </Button>
                  )}
                  <div class="counts">
                    {count('visibility_outlined', tr('Vues'), v.views)}
                    {count('thumb_up_outlined', tr('J’aime'), v.likes)}
                    {count('chat_bubble_outline', tr('Commentaires'), v.comments)}
                    <span style={{ flex: 1 }} />
                    {v.status !== 'removed' && <IconButton icon="edit_outlined" size={20} label={tr('Modifier')} onClick={() => go(`/studio/${v.id}`)} />}
                    <IconButton icon="delete_outline" size={20} label={tr('Effacer')} onClick={() => setErasing(v)} />
                  </div>
                </div>
              ))}
            </>
          )}
        </Loaded>
      </main>
      {erasing && <Confirm question={tr('Effacer « {0} » ? Cette action est définitive.', [erasing.title])} onClose={() => setErasing(null)} onYes={() => void erase(erasing)} />}
    </div>
  );
}

/** Titre, légende, visibilité et accès d'une publication déjà envoyée. */
export function EditVideoPage({ id }: { id: string }) {
  const query = useVideo(id);
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Modifier la publication')} />
      <main class="content screen watch">
        <Loaded query={query}>{(video) => (video.mine ? <EditForm video={video} /> : <Center>{tr('Cette vidéo n’appartient pas à ce compte.')}</Center>)}</Loaded>
      </main>
    </div>
  );
}

function EditForm({ video }: { video: Video }) {
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [hidden, setHidden] = useState(video.visibility === 'private');
  const [access, setAccess] = useState(video.access);
  const [prices, setPrices] = useState<Prices>({ htg: amount(video.fixedPriceHtg), usd: amount(video.priceUsd) });
  const [busy, setBusy] = useState(false);
  // Seule une publication jamais mise en ligne se programme. Undefined : la programmation reste telle quelle.
  const waiting = !video.publishedAt && video.status !== 'removed' && !video.isStory;
  const [schedule, setSchedule] = useState<string | null>(video.publishAt ? localInput(new Date(video.publishAt)) : null);
  const save = async () => {
    const price = readPrices(prices);
    if (title.trim().length < 3) return toast(tr('Donnez un titre d’au moins 3 caractères.'));
    if (access === 'paid' && !price) return toast(tr('Indiquez un prix valide.'));
    const changed = waiting && schedule !== (video.publishAt ? localInput(new Date(video.publishAt)) : null);
    if (changed && schedule !== null && !scheduleDate(schedule)) return toast(tr('Choisissez une date à venir, dans les 90 jours.'));
    setBusy(true);
    try {
      await api('PUT', `/v1/videos/${video.id}`, { title, description, visibility: hidden ? 'private' : 'public', access, ...(access === 'paid' && { priceHtg: price!.htg, priceUsd: price!.usd }), ...(changed && { publishAt: schedule === null ? null : scheduleDate(schedule)!.toISOString() }) });
      invalidate(`video:${video.id}`);
      invalidate('videos:');
      toast(tr('Modifications enregistrées.'));
      back();
    } catch (error) {
      setBusy(false);
      toast(errorMessage(error));
    }
  };
  return (
    <div class="form">
      <Field label={tr('Titre')} maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      <TextArea label={tr('Légende')} maxLength={2000} value={description} onValue={setDescription} />
      <Switch title={tr('Publication privée')} subtitle={tr('Visible par vous seul.')} checked={hidden} onChange={setHidden} />
      <h3>{tr('Qui peut voir ?')}</h3>
      <Chips
        label={tr('Qui peut voir ?')}
        value={access}
        onChange={setAccess}
        options={[
          ['free', tr('Gratuit')],
          ['subscribers', tr('Mes abonnés')],
          ['paid', tr('Payant à l’unité')],
        ]}
      />
      {access === 'paid' && <PriceFields value={prices} onChange={setPrices} />}
      {waiting && <ScheduleFields value={schedule} onChange={setSchedule} />}
      <p class="muted">{tr('Un titre ou une légende avec un mot surveillé retire la publication du fil jusqu’à la décision de l’administration.')}</p>
      <Button block disabled={busy} onClick={() => void save()}>
        {tr('Enregistrer les modifications')}
      </Button>
    </div>
  );
}
