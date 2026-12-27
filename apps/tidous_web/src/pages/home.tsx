import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { toVideo, useCreator, useFeed, type Video } from '../lib/video';
import { Drawer, NavBar } from '../components/nav';
import { VideoTile } from '../components/video-tile';
import { AppBar, Avatar, Brand, Button, DemoArt, Icon, IconButton } from '../ui/ui';
import { demoVideos } from './demo-data';

function Stories({ signedIn }: { signedIn: boolean }) {
  const creator = useCreator(signedIn);
  const list = useQuery(signedIn ? 'stories' : null, async () => (await api<{ items: Video[] }>('GET', '/v1/stories')).items.map(toVideo)).data ?? [];
  const byAuthor = new Map<string, Video[]>();
  for (const story of list) byAuthor.set(story.author, [...(byAuthor.get(story.author) ?? []), story]);
  if (!creator && byAuthor.size === 0) return null;
  return (
    <div class="stories">
      {creator && (
        <button type="button" class="story" aria-label={tr('Ajouter une story')} onClick={() => go('/publier?story=1')}>
          <span class="ring">
            <span class="add">
              <Icon name="add" />
            </span>
          </span>
          <span class="ellipsis">{tr('Ma story')}</span>
        </button>
      )}
      {[...byAuthor].map(([author, items]) => (
        <button type="button" key={author} class="story" aria-label={tr('Story de {0}', [author])} onClick={() => go(`/stories/${author}`)}>
          <span class={items.some((s) => !s.seen) ? 'ring unseen' : 'ring'}>
            <Avatar name={author} radius={28} />
          </span>
          <span class="ellipsis">{author}</span>
        </button>
      ))}
    </div>
  );
}

export function HomePage({ user }: { user: Profile | null }) {
  const published = useFeed().data ?? [];
  const inbox = useQuery(user ? 'inbox' : null, () => api<{ unread: number | null }>('GET', '/v1/notifications'));
  const unread = inbox.data?.unread ?? 0;
  const [hero, ...others] = demoVideos;
  return (
    <div class="screen">
      <AppBar
        leading={user && <Drawer user={user} />}
        title={<span style={{ display: 'flex', paddingLeft: user ? 0 : '8px' }}><Brand /></span>}
        actions={
          <>
            {!user && (
              <Button variant="text" onClick={() => go('/connexion')}>
                {tr('Se connecter')}
              </Button>
            )}
            <IconButton icon="search" label={tr('Rechercher')} onClick={() => go('/explorer')} />
            {user && (
              <span class="badged">
                <IconButton icon="notifications_none" label={tr('Notifications')} onClick={() => go('/notifications')} />
                {unread > 0 && <span class="badge">{unread}</span>}
              </span>
            )}
          </>
        }
      />
      <main class="content" style={{ paddingTop: '4px' }}>
        {user && <Stories signedIn />}
        <div style={{ height: '8px' }} />
        {published.length > 0 && (
          <div style={{ marginBottom: '14px' }}>
            <h2 class="section">{tr('Nouveautés')}</h2>
            {published.map((v) => (
              <VideoTile key={v.id} video={v} />
            ))}
          </div>
        )}
        <button type="button" class="hero" aria-label={tr('Regarder {0}', [hero!.title])} onClick={() => go(`/video/${hero!.id}`)}>
          <DemoArt seed={hero!.id} icon="favorite_border" radius={20}>
            <span class="caption">
              <span>
                <strong>{hero!.title}</strong>
                <span>{tr('Découvrez, vibrez, partagez !')}</span>
              </span>
              <span class="play">
                <Icon name="play_arrow" size={28} />
              </span>
            </span>
          </DemoArt>
        </button>
        <div class="section-head" style={{ margin: '18px 0 8px' }}>
          <h2 class="section">
            {tr('Vidéos recommandées')}
            <span class="demo-badge">DÉMO</span>
          </h2>
          <Button variant="text" style={{ color: '#fff' }} onClick={() => go('/explorer')}>
            {tr('Voir tout')}
          </Button>
        </div>
        <div class="grid demo">
          {others.map((v) => (
            <button type="button" key={v.id} class="demo-card" onClick={() => go(`/video/${v.id}`)}>
              <DemoArt seed={v.id} radius={14}>
                <span class="duration">{v.duration}</span>
              </DemoArt>
              <strong class="ellipsis">{v.title}</strong>
              <small class="ellipsis">{v.stats}</small>
            </button>
          ))}
        </div>
      </main>
      <NavBar current="/" signedIn={!!user} />
    </div>
  );
}
