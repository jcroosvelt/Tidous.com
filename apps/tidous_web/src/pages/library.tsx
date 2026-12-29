import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { toVideo, videoList, type Video } from '../lib/video';
import { VideoTile } from '../components/video-tile';
import { AppBar, BackButton, Center, Confirm, IconButton, Loaded, toast } from '../ui/ui';

/** Lance une action ; une erreur est affichée en bas de l'écran. */
export async function run(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    toast(errorMessage(error));
    return false;
  }
}

/** Publications enregistrées pour plus tard. */
export function SavedPage() {
  const saved = useQuery('videos:saved', () => videoList('/v1/videos/saved'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Enregistrés')} />
      <main class="content screen watch">
        <Loaded query={saved}>{(items) => (items.length === 0 ? <Center>{tr('Aucune publication enregistrée.')}</Center> : items.map((v) => <VideoTile key={v.id} video={v} />))}</Loaded>
      </main>
    </div>
  );
}

/** Une vignette suivie de sa croix. */
const Removable = ({ video, label, onRemove }: { video: Video; label: string; onRemove: () => void }) => (
  <div class="removable">
    <VideoTile video={video} />
    <IconButton icon="close" size={18} label={label} onClick={onRemove} />
  </div>
);

/** Ce que l'on a regardé, du plus récent au plus ancien. */
export function HistoryPage() {
  const history = useQuery('history', async () => (await api<{ items: Video[] }>('GET', '/v1/history')).items.map(toVideo));
  const [clearing, setClearing] = useState(false);
  const forget = async (id?: string) => {
    await run(() => api('DELETE', id ? `/v1/history/${id}` : '/v1/history'));
    invalidate('history');
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Historique')} actions={!!history.data?.length && <IconButton icon="delete_sweep_outlined" label={tr('Tout effacer')} onClick={() => setClearing(true)} />} />
      <main class="content screen watch">
        <Loaded query={history}>
          {(items) => (items.length === 0 ? <Center>{tr('Aucune vidéo regardée.')}</Center> : items.map((v) => <Removable key={v.id} video={v} label={tr('Retirer de l’historique')} onRemove={() => void forget(v.id)} />))}
        </Loaded>
      </main>
      {clearing && <Confirm question={tr('Effacer tout l’historique ?')} onClose={() => setClearing(false)} onYes={() => void forget()} />}
    </div>
  );
}
