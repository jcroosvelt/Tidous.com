import { useState } from 'preact/hooks';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useCreator, useCurrency, videoList } from '../lib/video';
import { useChannel } from '../components/follow';
import { NavBar } from '../components/nav';
import { PicturePicker } from '../components/picture-picker';
import { ProfileAbout, ProfileGrid, ProfileTabs, ProfileTop, shareProfile, type ProfileTab } from '../components/profile';
import { Avatar, BackButton, Button, IconButton, Loaded } from '../ui/ui';
import { useMine } from './studio';

/** Son propre profil : ses publications, ses compteurs et les raccourcis de gestion. */
export function MyChannelPage({ user }: { user: Profile }) {
  const creator = useCreator(true);
  const channel = useChannel(user.username).data;
  const currency = useCurrency();
  const mine = useMine();
  const saved = useQuery('videos:saved', () => videoList('/v1/videos/saved'));
  const [tab, setTab] = useState<string | null>(null);
  // Redessine après un changement de photo : son adresse a changé.
  const [, setPictured] = useState(0);
  const pictured = () => setPictured((n) => n + 1);

  const tabs: ProfileTab[] = [
    ...(creator
      ? ([
          { key: 'all', icon: 'grid_on', label: tr('Publications') },
          { key: 'videos', icon: 'movie_outlined', label: tr('Vidéos') },
          { key: 'shorts', icon: 'smart_display_outlined', label: tr('Shorts') },
          { key: 'photos', icon: 'photo', label: tr('Photos') },
          { key: 'stories', icon: 'motion_photos_on_outlined', label: tr('Stories') },
        ] satisfies ProfileTab[])
      : []),
    { key: 'saved', icon: 'bookmark_border', label: tr('Enregistrés') },
    { key: 'about', icon: 'info_outline', label: tr('À propos') },
  ];
  const current = tab ?? tabs[0]!.key;
  const price = channel?.subscriptionUsd == null ? null : money(channel.subscriptionHtg, channel.subscriptionUsd, currency);

  return (
    <div class="screen">
      <main class="profile">
        <ProfileTop
          signedIn
          user={user}
          channel={channel}
          publications={channel?.publications ?? 0}
          left={<BackButton />}
          right={<IconButton icon="settings_outlined" label={tr('Paramètres')} onClick={() => go('/parametres')} />}
          coverPicker={creator && <PicturePicker username={user.username} kind="banner" onChange={pictured} />}
          avatarPicker={creator && <PicturePicker username={user.username} kind="avatar" onChange={pictured} />}
        >
          <Button small onClick={() => go('/profil')}>
            {tr('Modifier mon profil')}
          </Button>
          {/* Seul un créateur vérifié a un studio et des tarifs : le serveur refuse les autres. */}
          {creator && (
            <>
              <Button small variant="tonal" onClick={() => go('/studio')}>
                {tr('Studio')}
              </Button>
              <IconButton class="tonal" icon="sell_outlined" size={20} label={tr('Mes tarifs')} onClick={() => go('/tarifs')} />
            </>
          )}
          <IconButton class="tonal" icon="share" size={20} label={tr('Partager le profil')} onClick={() => void shareProfile(user.username)} />
        </ProfileTop>

        {creator && (
          <div class="profile-composer">
            <Avatar name={user.displayName} username={user.username} radius={20} />
            <button type="button" class="composer-field" onClick={() => go('/publier')}>
              {tr('Quoi de neuf ?')}
            </button>
            <IconButton class="tonal" icon="add_photo_alternate_outlined" size={20} label={tr('Publier')} onClick={() => go('/publier')} />
            <IconButton class="tonal" icon="motion_photos_on_outlined" size={20} label={tr('Ajouter une story')} onClick={() => go('/publier?story=1')} />
          </div>
        )}

        <ProfileTabs tabs={tabs} current={current} onSelect={setTab} />
        {current === 'about' ? (
          <ProfileAbout user={user} channel={channel} price={price} />
        ) : current === 'saved' ? (
          <Loaded query={saved}>{(videos) => <ProfileGrid videos={videos} />}</Loaded>
        ) : (
          <Loaded query={mine}>
            {(videos) => (
              <ProfileGrid
                mine
                videos={videos.filter((v) => {
                  if (current === 'stories') return v.isStory;
                  // Une publication à plusieurs médias n'a qu'une vignette.
                  if (v.isStory || (v.groupCount > 1 && v.group.length > 0 && v.group[0]!.id !== v.id)) return false;
                  return current === 'videos' ? v.kind === 'video' && !v.short : current === 'shorts' ? v.short : current === 'photos' ? v.kind === 'photo' : true;
                })}
                empty={
                  <Button small onClick={() => go(current === 'stories' ? '/publier?story=1' : '/publier')}>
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
