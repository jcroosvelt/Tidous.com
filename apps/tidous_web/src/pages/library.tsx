import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { back, go } from '../lib/router';
import { toVideo, videoList, type Video } from '../lib/video';
import { PlaylistForm, usePlaylist, type Playlist } from '../components/playlists';
import { VideoTile } from '../components/video-tile';
import { AppBar, BackButton, Button, Center, Confirm, Icon, IconButton, Loaded, Tile, toast } from '../ui/ui';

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
const Removable = ({ video, playlist, label, onRemove }: { video: Video; playlist?: string; label: string; onRemove?: () => void }) => (
  <div class="removable">
    <VideoTile video={video} playlist={playlist} />
    {onRemove && <IconButton icon="close" size={18} label={label} onClick={onRemove} />}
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

const count = (n: number) => tr(n > 1 ? '{0} vidéos' : '{0} vidéo', [n]);

export function PlaylistsPage() {
  const lists = useQuery('playlists', () => api<{ items: Playlist[] }>('GET', '/v1/playlists'));
  const [creating, setCreating] = useState(false);
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Listes de lecture')} />
      <main class="content screen watch with-fab">
        <Loaded query={lists}>
          {({ items }) =>
            items.length === 0 ? (
              <Center>{tr('Aucune liste pour le moment.')}</Center>
            ) : (
              items.map((list) => (
                <div key={list.id} class="card">
                  <Tile
                    leading={<Icon name="playlist_play" size={30} color="var(--pink)" />}
                    title={<strong>{list.title}</strong>}
                    subtitle={`${count(list.count)} • ${list.public ? tr('Publique') : tr('Privée')}`}
                    trailing={<Icon name="chevron_right" />}
                    onClick={() => go(`/listes/${list.id}`)}
                  />
                </div>
              ))
            )
          }
        </Loaded>
      </main>
      <Button class="fab" icon="add" onClick={() => setCreating(true)}>
        {tr('Nouvelle liste')}
      </Button>
      {creating && (
        <PlaylistForm
          onClose={() => setCreating(false)}
          onDone={(list) => {
            setCreating(false);
            void run(() => api('POST', '/v1/playlists', list)).then(() => invalidate('playlists'));
          }}
        />
      )}
    </div>
  );
}

/** Contenu d'une liste ; son auteur la renomme, la vide ou l'efface. */
export function PlaylistPage({ id }: { id: string }) {
  const query = usePlaylist(id);
  const list = query.data;
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const change = async (action: () => Promise<unknown>) => {
    await run(action);
    invalidate(`playlist:${id}`);
    invalidate('playlists');
  };
  return (
    <div class="screen">
      <AppBar
        leading={<BackButton />}
        title={list?.title ?? tr('Liste de lecture')}
        actions={
          list?.mine && (
            <>
              <IconButton icon="edit_outlined" label={tr('Modifier la liste')} onClick={() => setEditing(true)} />
              <IconButton icon="delete_outline" label={tr('Effacer la liste')} onClick={() => setDeleting(true)} />
            </>
          )
        }
      />
      <main class="content screen watch">
        <Loaded query={query}>
          {(detail) => (
            <>
              <p class="muted">{`@${detail.owner} • ${detail.public ? tr('Publique') : tr('Privée')}`}</p>
              {detail.items.length === 0 ? (
                <Center>{tr('Cette liste est vide.')}</Center>
              ) : (
                <>
                  <Button block icon="play_arrow" style={{ margin: '10px 0' }} onClick={() => go(`/video/${detail.items[0]!.id}?liste=${id}`)}>
                    {tr('Lire la liste')}
                  </Button>
                  {detail.items.map((v) => (
                    <Removable key={v.id} video={v} playlist={id} label={tr('Retirer de la liste')} onRemove={detail.mine ? () => void change(() => api('PUT', `/v1/playlists/${id}/videos/${v.id}`, { present: false })) : undefined} />
                  ))}
                </>
              )}
            </>
          )}
        </Loaded>
      </main>
      {editing && list && (
        <PlaylistForm
          initial={list}
          onClose={() => setEditing(false)}
          onDone={(next) => {
            setEditing(false);
            void change(() => api('PUT', `/v1/playlists/${id}`, next));
          }}
        />
      )}
      {deleting && (
        <Confirm
          question={tr('Effacer cette liste ? Les vidéos ne sont pas supprimées.')}
          onClose={() => setDeleting(false)}
          onYes={() =>
            void run(() => api('DELETE', `/v1/playlists/${id}`)).then((done) => {
              if (!done) return;
              invalidate('playlists');
              back();
            })
          }
        />
      )}
    </div>
  );
}
