import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { toVideo, type Video } from '../lib/video';
import { Button, Spinner, toast } from '../ui/ui';
import { VideoCard } from './video-tile';

const STEP = 12;

/** Autres vidéos sous le lecteur : douze (des lignes complètes sur chaque écran), puis douze de plus à la demande. */
export function Suggestions({ current }: { current: string }) {
  const [state, setState] = useState<{ videos: Video[]; next: string | null; busy: boolean }>({ videos: [], next: null, busy: true });

  const load = async (videos: Video[], next: string | null) => {
    setState({ videos, next, busy: true });
    try {
      // Une de plus la première fois : la vidéo regardée est écartée.
      const query = new URLSearchParams({ limit: String(videos.length ? STEP : STEP + 1) });
      if (next) query.set('before', next);
      const page = await api<{ items: Video[]; nextBefore?: string | null }>('GET', `/v1/videos?${query}`);
      setState({ videos: [...videos, ...page.items.filter((v) => v.id !== current).map(toVideo)], next: page.nextBefore ?? null, busy: false });
    } catch (error) {
      toast(errorMessage(error));
      setState({ videos, next, busy: false });
    }
  };
  useEffect(() => void load([], null), [current]);

  return (
    <section>
      {state.videos.length > 0 && <h3 style={{ margin: '24px 0 8px', fontSize: '16px', fontWeight: 800 }}>{tr('Autres vidéos')}</h3>}
      <div class="grid suggestions">
        {state.videos.map((v) => (
          <VideoCard key={v.id} video={v} />
        ))}
      </div>
      {state.busy ? (
        <Spinner />
      ) : (
        state.next && (
          <Button variant="outlined" block style={{ marginTop: '16px' }} onClick={() => void load(state.videos, state.next)}>
            {tr('Voir plus')}
          </Button>
        )
      )}
    </section>
  );
}
