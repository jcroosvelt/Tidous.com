import { useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go, replace } from '../lib/router';
import { toVideo, useCreator, type Video } from '../lib/video';
import { Button, Field, Icon, IconButton, Modal } from '../ui/ui';

export type Playlist = { id: string; title: string; public: boolean; count: number; contains?: boolean };
export type PlaylistDetail = { title: string; public: boolean; owner: string; mine: boolean; items: Video[] };

export const usePlaylist = (id: string | null) =>
  useQuery(id && `playlist:${id}`, async () => {
    const detail = await api<PlaylistDetail>('GET', `/v1/playlists/${id}`);
    return { ...detail, items: detail.items.map(toVideo) };
  });

/** Nom et visibilité d'une liste. */
export function PlaylistForm({ initial, onDone, onClose }: { initial?: { title: string; public: boolean }; onDone: (list: { title: string; public: boolean }) => void; onClose: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [visible, setVisible] = useState(initial?.public ?? false);
  const creator = useCreator(true);
  const heading = initial ? tr('Modifier la liste') : tr('Nouvelle liste');
  return (
    <Modal dialog label={heading} onClose={onClose}>
      <form
        style={{ display: 'contents' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) onDone({ title: title.trim(), public: visible });
        }}
      >
        <h3 style={{ fontSize: '22px', fontWeight: 400 }}>{heading}</h3>
        <Field label={tr('Nom de la liste')} autoFocus maxLength={80} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        {/* Seul un créateur peut montrer une liste sur sa chaîne. */}
        {creator && (
          <label class="checkbox">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.currentTarget.checked)} />
            {tr('Visible sur ma chaîne')}
          </label>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <Button variant="text" onClick={onClose}>
            {tr('Annuler')}
          </Button>
          <Button type="submit">{tr('Valider')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Sous le lecteur, quand on lit une liste : place dans la liste, précédent et suivant. */
export function PlaylistBar({ playlist, video }: { playlist: string; video: string }) {
  const list = usePlaylist(playlist).data;
  const at = list?.items.findIndex((v) => v.id === video) ?? -1;
  if (!list || at < 0) return null;
  const step = (to: number) => () => replace(`/video/${list.items[to]!.id}?liste=${playlist}`);
  return (
    <div class="card">
      <div class="tile">
        <span class="tile-leading pink">
          <Icon name="playlist_play" />
        </span>
        <button type="button" class="tile-text" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left' }} onClick={() => go(`/listes/${playlist}`)}>
          <span class="tile-title ellipsis">{list.title}</span>
          <span class="tile-subtitle">{tr('{0} sur {1}', [at + 1, list.items.length])}</span>
        </button>
        <span class="tile-trailing">
          <IconButton icon="skip_previous" label={tr('Vidéo précédente')} disabled={at === 0} onClick={step(at - 1)} />
          <IconButton icon="skip_next" label={tr('Vidéo suivante')} disabled={at === list.items.length - 1} onClick={step(at + 1)} />
        </span>
      </div>
    </div>
  );
}
