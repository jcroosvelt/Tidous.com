import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import { videoList } from '../lib/video';
import { NavBar } from '../components/nav';
import { VideoTile } from '../components/video-tile';
import { AppBar, Avatar, Center, Icon, Spinner, Tile } from '../ui/ui';

export function ExplorePage({ signedIn }: { signedIn: boolean }) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  // On attend la fin de la frappe avant d'interroger le serveur.
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), 350);
    return () => clearTimeout(timer);
  }, [typed]);
  const found = useQuery(`videos:search:${q}`, async () => {
    const [creators, videos] = await Promise.all([
      api<{ items: { username: string; displayName: string }[] }>('GET', `/v1/creators?q=${encodeURIComponent(q)}`),
      videoList(q ? `/v1/videos?q=${encodeURIComponent(q)}` : '/v1/videos'),
    ]);
    return { creators: q ? creators.items : [], videos };
  });
  return (
    <div class="screen">
      <AppBar title={tr('Explorer')} />
      <main class="content screen">
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: '14px', top: '14px' }} class="muted">
            <Icon name="search" />
          </span>
          <input class="input" type="search" style={{ paddingLeft: '48px' }} maxLength={60} placeholder={tr('Rechercher une vidéo ou une chaîne')} aria-label={tr('Rechercher une vidéo ou une chaîne')} value={typed} onInput={(e) => setTyped(e.currentTarget.value)} />
        </div>
        <div style={{ height: '8px' }} />
        {found.data ? (
          found.data.creators.length === 0 && found.data.videos.length === 0 ? (
            <Center>{tr('Aucun résultat.')}</Center>
          ) : (
            <div>
              {found.data.creators.map((c) => (
                <Tile key={c.username} leading={<Avatar name={c.displayName} />} title={c.displayName} subtitle={`@${c.username}`} onClick={() => go(`/c/${c.username}`)} />
              ))}
              {found.data.videos.map((v) => (
                <VideoTile key={v.id} video={v} />
              ))}
            </div>
          )
        ) : found.error ? (
          <Center>{errorMessage(found.error)}</Center>
        ) : (
          <Spinner />
        )}
      </main>
      <NavBar current="/explorer" signedIn={signedIn} />
    </div>
  );
}
