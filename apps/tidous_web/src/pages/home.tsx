import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useCreator, useFeed, useStories, type Video } from '../lib/video';
import { Drawer, NavBar } from '../components/nav';
import { VideoTile } from '../components/video-tile';
import { AppBar, Avatar, Brand, Button, Center, Icon, IconButton, Loaded } from '../ui/ui';
import { useInbox } from './notifications';

function Stories({ signedIn }: { signedIn: boolean }) {
  const creator = useCreator(signedIn);
  const byAuthor = useStories(signedIn).data ?? new Map<string, Video[]>();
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
            <Avatar name={author} username={author} radius={28} />
          </span>
          <span class="ellipsis">{author}</span>
        </button>
      ))}
    </div>
  );
}

export function HomePage({ user }: { user: Profile | null }) {
  const feed = useFeed();
  const creator = useCreator(!!user);
  const inbox = useInbox(!!user);
  const unread = inbox.data?.unread ?? 0;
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
        <Loaded query={feed}>
          {(published) =>
            published.length === 0 ? (
              <Center>
                <p>{tr('Aucune publication pour le moment.')}</p>
                <p>{tr('Les vidéos et photos des créateurs apparaîtront ici.')}</p>
                {creator && <Button onClick={() => go('/publier')}>{tr('Publier')}</Button>}
              </Center>
            ) : (
              <>
                <h2 class="section">{tr('Nouveautés')}</h2>
                {published.map((v) => (
                  <VideoTile key={v.id} video={v} />
                ))}
              </>
            )
          }
        </Loaded>
      </main>
      <NavBar current="/" signedIn={!!user} />
    </div>
  );
}
