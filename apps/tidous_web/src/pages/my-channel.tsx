import { useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useCreator, useStories, videoList } from '../lib/video';
import { useChannel } from '../components/follow';
import { Drawer, NavBar } from '../components/nav';
import { compact, ProfileGrid } from '../components/profile';
import { Avatar, Button, Center, Icon, Loaded } from '../ui/ui';
import { useMine } from './studio';

/** Son propre profil : ses compteurs, ses publications, ses enregistrements. Le menu est en haut à droite. */
export function MyChannelPage({ user }: { user: Profile }) {
  const creator = useCreator(true);
  const channel = useChannel(user.username).data;
  const story = useStories(true).data?.has(user.username) ?? false;
  const mine = useMine();
  const saved = useQuery('videos:saved', () => videoList('/v1/videos/saved'));
  const [tab, setTab] = useState<'posts' | 'saved' | null>(null);
  // Seul un créateur publie : les autres comptes n'ont que leurs enregistrements.
  const current = creator ? (tab ?? 'posts') : 'saved';
  const stat = (value: number | undefined, label: string) => (
    <span>
      <strong>{value === undefined ? '–' : compact(value)}</strong>
      <small>{label}</small>
    </span>
  );
  const pill = (key: 'posts' | 'saved', label: string) => (
    <button type="button" role="tab" aria-selected={current === key} onClick={() => setTab(key)}>
      {label}
    </button>
  );
  const picture = <Avatar name={user.displayName} username={user.username} radius={46} />;

  return (
    <div class="screen">
      <header class="me-head">
        <span />
        <h1>
          {`@${user.username}`}
          {channel?.verified && <Icon name="verified" size={16} label={tr('Identité vérifiée')} color="var(--pink)" />}
        </h1>
        <Drawer user={user} />
      </header>
      <main class="me">
        {story ? (
          <button type="button" class="me-avatar" aria-label={tr('Voir la story')} onClick={() => go(`/stories/${user.username}`)}>
            {picture}
          </button>
        ) : (
          <span class="me-avatar">{picture}</span>
        )}
        <div class="me-stats">
          {stat(channel?.followers, tr('abonnés'))}
          {stat(channel?.following, tr('suivis'))}
          {stat(channel?.likes, tr('j’aime'))}
        </div>
        {user.bio && <p class="me-bio">{user.bio}</p>}
        <div class="me-actions">
          <Button small variant="tonal" onClick={() => go('/profil')}>
            {tr('Modifier le profil')}
          </Button>
          {/* Seul un créateur vérifié a un studio et des revenus : le serveur refuse les autres. */}
          {creator && (
            <>
              <Button small variant="tonal" onClick={() => go('/studio')}>
                {tr('Studio')}
              </Button>
              <Button small variant="tonal" onClick={() => go('/revenus')}>
                {tr('Mes revenus')}
              </Button>
            </>
          )}
        </div>
        <div class="pills centered" role="tablist">
          {creator && pill('posts', tr('Publications'))}
          {pill('saved', tr('Enregistrés'))}
        </div>
        {current === 'saved' ? (
          <Loaded query={saved}>{(videos) => (videos.length ? <ProfileGrid videos={videos} /> : <Center>{tr('Aucune publication enregistrée.')}</Center>)}</Loaded>
        ) : (
          <Loaded query={mine}>
            {(videos) => (
              <ProfileGrid
                mine
                // Une publication à plusieurs médias n'a qu'une vignette ; les stories ont leur cercle.
                videos={videos.filter((v) => !v.isStory && !(v.groupCount > 1 && v.group.length > 0 && v.group[0]!.id !== v.id))}
                empty={
                  <Button small onClick={() => go('/publier')}>
                    {tr('Publier')}
                  </Button>
                }
              />
            )}
          </Loaded>
        )}
      </main>
      <NavBar current="/chaine" signedIn />
    </div>
  );
}
