import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { resetQueries, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useCurrency, videoList } from '../lib/video';
import { CallOfferCard } from '../components/call-offer';
import { startConversation } from '../lib/messaging';
import { run } from './library';
import { FollowButton, subscribeTo, useChannel } from '../components/follow';
import type { Playlist } from '../components/playlists';
import { VideoTile } from '../components/video-tile';
import { RequestCard } from './orders';
import { AppBar, Avatar, BackButton, Button, Center, Confirm, Icon, IconButton, Spinner, Tile, toast } from '../ui/ui';
import { Picture } from '../components/picture';
import { pictureReasons, ReportSheet } from '../components/report';

/** Chaîne publique d'un créateur. */
export function PublicChannelPage({ username, signedIn }: { username: string; signedIn: boolean }) {
  const query = useChannel(username);
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const block = () =>
    void run(async () => {
      const { id } = await api<{ id: string }>('GET', `/v1/profiles/${encodeURIComponent(username)}`);
      await api('PUT', `/v1/users/${id}/block`);
      // Ses publications disparaissent partout.
      resetQueries();
      toast(tr('@{0} est bloqué : vous ne verrez plus ses publications ni ses messages.', [username]));
      go('/');
    });
  const channel = query.data;
  const currency = useCurrency();
  const videos = useQuery(`videos:author:${username}`, () => videoList(`/v1/videos?author=${encodeURIComponent(username)}`)).data ?? [];
  const lists = useQuery(`playlists:creator:${username}`, () => api<{ items: Playlist[] }>('GET', `/v1/creators/${encodeURIComponent(username)}/playlists`)).data?.items ?? [];
  const plural = (one: string, many: string, n: number) => tr(n > 1 ? many : one, [n]);
  return (
    <div class="screen">
      <AppBar
        leading={<BackButton />}
        title={`@${username}`}
        actions={
          channel &&
          !channel.self && (
            <>
              {(channel.pictures?.avatar || channel.pictures?.banner) && <IconButton icon="flag_outlined" label={tr('Signaler la photo')} onClick={() => (signedIn ? setReporting(true) : go('/connexion'))} />}
              {signedIn && <IconButton icon="block" label={tr('Bloquer @{0}', [username])} onClick={() => setBlocking(true)} />}
            </>
          )
        }
      />
      {!channel ? (
        <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>
      ) : (
        <main class="content watch">
          {channel.pictures?.banner && (
            <div class="channel-banner">
              <Picture username={username} kind="banner" />
            </div>
          )}
          <div class="channel-head">
            <Avatar name={channel.displayName} username={username} radius={46} />
            <h2>{channel.displayName}</h2>
            <p class="muted">{[plural('{0} fan', '{0} fans', channel.followers), plural('{0} vue', '{0} vues', channel.views), plural('{0} publication', '{0} publications', videos.length)].join(' • ')}</p>
            {channel.bio && <p>{channel.bio}</p>}
            <div class="channel-actions">
              <FollowButton username={username} signedIn={signedIn} />
              {!channel.self && (
                <Button variant="outlined" icon="mail_outline" onClick={() => (signedIn ? void run(async () => go(`/messages/${await startConversation(username)}`)) : go('/connexion'))}>
                  {tr('Message')}
                </Button>
              )}
            </div>
          </div>
          {channel.subscriptionUsd != null && !channel.self && (
            <div class="card">
              <Tile
                leading={<Icon name="lock_outline" color="var(--pink)" />}
                title={tr('Abonnement : {0} / mois', [money(channel.subscriptionHtg, channel.subscriptionUsd, currency)])}
                subtitle={channel.subscribed ? tr('Abonnement actif') : tr('Toucher pour s’abonner')}
                onClick={() => (signedIn ? subscribeTo(username, money(channel.subscriptionHtg, channel.subscriptionUsd, currency)) : go('/connexion'))}
              />
            </div>
          )}
          {!channel.self && <CallOfferCard username={username} currency={currency} signedIn={signedIn} />}
          {!channel.self && <RequestCard username={username} signedIn={signedIn} />}
          <div style={{ height: '10px' }} />
          {lists.map((list) => (
            <div key={list.id} class="card">
              <Tile leading={<Icon name="playlist_play" size={30} color="var(--pink)" />} title={list.title} subtitle={plural('{0} vidéo', '{0} vidéos', list.count)} onClick={() => go(`/listes/${list.id}`)} />
            </div>
          ))}
          {videos.length === 0 ? <Center>{tr('Aucune publication pour le moment.')}</Center> : videos.map((v) => <VideoTile key={v.id} video={v} />)}
        </main>
      )}
      {reporting && <ReportSheet title={tr('Signaler la photo')} path={`/v1/profiles/${encodeURIComponent(username)}/picture-reports`} reasons={pictureReasons} details={false} onClose={() => setReporting(false)} />}
      {blocking && <Confirm question={tr('Bloquer @{0} ? Vous ne verrez plus ses publications ni ses messages.', [username])} action={tr('Bloquer')} onYes={block} onClose={() => setBlocking(false)} />}
    </div>
  );
}
