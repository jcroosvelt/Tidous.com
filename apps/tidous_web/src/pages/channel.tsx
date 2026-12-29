import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { resetQueries, useQuery } from '../lib/query';
import { go, replace } from '../lib/router';
import { toVideo, useCurrency, type Video } from '../lib/video';
import { CallOfferCard } from '../components/call-offer';
import { startConversation } from '../lib/messaging';
import { run } from './library';
import { FollowButton, subscribeTo, useChannel } from '../components/follow';
import type { Playlist } from '../components/playlists';
import { RequestCard } from './orders';
import { AppBar, BackButton, Button, Center, Confirm, Icon, IconButton, Menu, Spinner, Tile, toast } from '../ui/ui';
import { pictureReasons, ReportSheet } from '../components/report';
import { NavBar } from '../components/nav';
import { More, ProfileAbout, ProfileGrid, ProfileTabs, ProfileTop, shareProfile, type ProfileTab } from '../components/profile';

/** Publications publiques d'un créateur, par pages de 30. */
function usePublications(username: string) {
  const load = async (before?: string) => {
    const page = await api<{ items: Video[]; nextBefore: string | null }>('GET', `/v1/videos?limit=30&author=${encodeURIComponent(username)}${before ? `&before=${encodeURIComponent(before)}` : ''}`);
    return { items: page.items.map(toVideo), next: page.nextBefore };
  };
  const first = useQuery(`videos:author:${username}`, () => load()).data;
  const [more, setMore] = useState<{ of: unknown; items: Video[]; next: string | null } | null>(null);
  // Une relecture de la première page rend les suivantes caduques.
  const extra = more && more.of === first ? more : null;
  const next = extra ? extra.next : (first?.next ?? null);
  return {
    videos: [...(first?.items ?? []), ...(extra?.items ?? [])],
    loaded: !!first,
    more: next
      ? async () => {
          const page = await load(next).catch((error: unknown) => {
            toast(errorMessage(error));
            return null;
          });
          if (page) setMore({ of: first, items: [...(extra?.items ?? []), ...page.items], next: page.next });
        }
      : null,
  };
}

/** Profil public d'un compte. */
export function PublicChannelPage({ username, signedIn }: { username: string; signedIn: boolean }) {
  const query = useChannel(username);
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [tab, setTab] = useState('all');
  const channel = query.data;
  const currency = useCurrency();
  const published = usePublications(username);
  const lists = useQuery(`playlists:creator:${username}`, () => api<{ items: Playlist[] }>('GET', `/v1/creators/${encodeURIComponent(username)}/playlists`)).data?.items ?? [];
  // Sur son propre profil, on veut les boutons de gestion.
  useEffect(() => {
    if (channel?.self) replace('/chaine');
  }, [channel?.self]);
  const block = () =>
    void run(async () => {
      const { id } = await api<{ id: string }>('GET', `/v1/profiles/${encodeURIComponent(username)}`);
      await api('PUT', `/v1/users/${id}/block`);
      // Ses publications disparaissent partout.
      resetQueries();
      toast(tr('@{0} est bloqué : vous ne verrez plus ses publications ni ses messages.', [username]));
      go('/');
    });

  if (!channel || channel.self) {
    return (
      <div class="screen">
        <AppBar leading={<BackButton />} title={`@${username}`} />
        <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>
      </div>
    );
  }
  const price = channel.subscriptionUsd == null ? null : money(channel.subscriptionHtg, channel.subscriptionUsd, currency);
  const tabs: ProfileTab[] = [
    { key: 'all', icon: 'grid_on', label: tr('Publications') },
    { key: 'videos', icon: 'movie_outlined', label: tr('Vidéos') },
    { key: 'shorts', icon: 'smart_display_outlined', label: tr('Shorts') },
    { key: 'photos', icon: 'photo', label: tr('Photos') },
    ...(lists.length ? [{ key: 'lists', icon: 'playlist_play' as const, label: tr('Listes') }] : []),
    { key: 'about', icon: 'info_outline', label: tr('À propos') },
  ];
  const listed = published.videos.filter((v) => (tab === 'videos' ? v.kind === 'video' && !v.short : tab === 'shorts' ? v.short : tab === 'photos' ? v.kind === 'photo' : true));
  const menu = [
    ...(channel.pictures?.avatar || channel.pictures?.banner ? [{ label: tr('Signaler la photo'), onSelect: () => (signedIn ? setReporting(true) : go('/connexion')) }] : []),
    ...(signedIn ? [{ label: tr('Bloquer @{0}', [username]), onSelect: () => setBlocking(true) }] : []),
  ];

  return (
    <div class="screen">
      <main class="profile">
        <ProfileTop
          signedIn={signedIn}
          user={channel}
          channel={channel}
          publications={channel.publications}
          left={<BackButton />}
          right={menu.length > 0 && <Menu label={tr('Plus d’options')} trigger={<Icon name="more_vert" />} items={menu} />}
        >
          <FollowButton username={username} signedIn={signedIn} />
          <Button small variant="tonal" icon="mail_outline" onClick={() => (signedIn ? void run(async () => go(`/messages/${await startConversation(username)}`)) : go('/connexion'))}>
            {tr('Message')}
          </Button>
          <IconButton class="tonal" icon="share" size={20} label={tr('Partager le profil')} onClick={() => void shareProfile(username)} />
        </ProfileTop>

        <div class="profile-offers">
          {price && (
            <div class="card">
              <Tile
                leading={<Icon name="lock_outline" color="var(--pink)" />}
                title={tr('Abonnement : {0} / mois', [price])}
                subtitle={channel.subscribed ? tr('Abonnement actif') : tr('Toucher pour s’abonner')}
                onClick={() => (signedIn ? subscribeTo(username, price) : go('/connexion'))}
              />
            </div>
          )}
          <CallOfferCard username={username} currency={currency} signedIn={signedIn} />
          <RequestCard username={username} signedIn={signedIn} />
        </div>

        <ProfileTabs tabs={tabs} current={tab} onSelect={setTab} />
        {tab === 'about' ? (
          <ProfileAbout user={channel} channel={channel} price={price} />
        ) : tab === 'lists' ? (
          lists.map((list) => (
            <div key={list.id} class="card">
              <Tile leading={<Icon name="playlist_play" size={30} color="var(--pink)" />} title={list.title} subtitle={tr(list.count > 1 ? '{0} vidéos' : '{0} vidéo', [list.count])} onClick={() => go(`/listes/${list.id}`)} />
            </div>
          ))
        ) : !published.loaded ? (
          <Center>
            <Spinner />
          </Center>
        ) : (
          <>
            <ProfileGrid videos={listed} />
            {published.more && <More onMore={published.more} />}
          </>
        )}
      </main>
      <NavBar signedIn={signedIn} />
      {reporting && <ReportSheet title={tr('Signaler la photo')} path={`/v1/profiles/${encodeURIComponent(username)}/picture-reports`} reasons={pictureReasons} details={false} onClose={() => setReporting(false)} />}
      {blocking && <Confirm question={tr('Bloquer @{0} ? Vous ne verrez plus ses publications ni ses messages.', [username])} action={tr('Bloquer')} onYes={block} onClose={() => setBlocking(false)} />}
    </div>
  );
}
