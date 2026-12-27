import { useEffect, useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useCreator, videoList } from '../lib/video';
import { useChannel } from '../components/follow';
import { NavBar } from '../components/nav';
import { VideoTile } from '../components/video-tile';
import { Avatar, BackButton, Button, Center, DemoArt, Loaded } from '../ui/ui';

/** Chaîne de la personne connectée : ses publications et les compteurs du serveur. */
export function MyChannelPage({ user }: { user: Profile }) {
  const creator = useCreator(true);
  const channel = useChannel(user.username).data;
  const mine = useQuery('videos:mine', () => videoList('/v1/videos/mine'));
  const shorts = useQuery(`videos:shorts:${user.username}`, () => videoList(`/v1/videos?shorts=true&author=${encodeURIComponent(user.username)}`)).data ?? [];
  const [tab, setTab] = useState(0);
  // Tant qu'une vidéo est en traitement, la liste se recharge toute seule.
  const processing = mine.data?.some((v) => v.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => invalidate('videos:mine'), 3000);
    return () => clearInterval(timer);
  }, [processing]);

  const stat = (value: number, label: string) => (
    <span>
      <strong>{value}</strong>
      <small>{label}</small>
    </span>
  );
  const tabs = [tr('Vidéos'), tr('Shorts'), tr('En direct'), tr('Stories')];
  return (
    <div class="screen">
      <div class="watch" style={{ width: '100%', flex: 1 }}>
        <div class="cover">
          <DemoArt seed={3} icon="landscape_outlined" />
          <BackButton />
          <span class="cover-avatar">
            <Avatar name={user.displayName} radius={46} />
          </span>
        </div>
        <main class="content">
          <h2 style={{ fontSize: '24px' }}>{user.displayName}</h2>
          <p class="muted">{`@${user.username}`}</p>
          {user.bio && <p style={{ marginTop: '6px' }}>{user.bio}</p>}
          <div class="stats">
            {stat(channel?.followers ?? 0, tr('Abonnés'))}
            {stat(channel?.views ?? 0, tr('Vues'))}
            {stat(mine.data?.length ?? 0, tr('Publications'))}
          </div>
          <div class="stack">
            <Button block icon="edit" onClick={() => go('/profil')}>
              {tr('Modifier mon profil')}
            </Button>
            {creator && (
              <Button block variant="tonal" icon="dashboard_outlined" onClick={() => go('/studio')}>
                {tr('Studio')}
              </Button>
            )}
            <Button block variant="outlined" icon="sell_outlined" onClick={() => go('/tarifs')}>
              {tr('Mes tarifs')}
            </Button>
          </div>
          <div class="tabs" role="tablist">
            {tabs.map((label, i) => (
              <button type="button" role="tab" key={label} aria-selected={tab === i} onClick={() => setTab(i)}>
                {label}
              </button>
            ))}
          </div>
          <Loaded query={mine}>
            {(videos) => {
              const listed = videos.filter((v) => (tab === 0 ? !v.isStory : tab === 1 ? shorts.some((s) => s.id === v.id) : tab === 3 ? v.isStory : false));
              return listed.length === 0 ? <Center>{tr('Aucune publication pour le moment.')}</Center> : listed.map((v) => <VideoTile key={v.id} video={v} showStatus />);
            }}
          </Loaded>
        </main>
      </div>
      <NavBar current="/chaine" signedIn />
    </div>
  );
}
