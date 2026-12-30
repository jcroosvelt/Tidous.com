import { useState } from 'preact/hooks';
import { buyVideo, downloadVideo, shareVideo } from '../lib/actions';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { isPicture, sameMedia } from '../lib/media';
import { tr } from '../lib/i18n';
import { invalidate } from '../lib/query';
import { go, replace } from '../lib/router';
import type { Profile } from '../lib/session';
import { statusLabel, useCurrency, useVideo, type Video } from '../lib/video';
import { Comments } from '../components/comments';
import { FollowButton } from '../components/follow';
import { Player, PlayerPlaceholder } from '../components/player';
import { VideoReportSheet } from '../components/report';
import { Suggestions } from '../components/suggestions';
import { ReelsFeed } from './shorts';
import { AppBar, Avatar, BackButton, Button, Center, Icon, IconButton, Spinner, Tile, toast, Mark } from '../ui/ui';
import type { IconName } from '../ui/icons';

/** Retient où la lecture s'est arrêtée ; un échec du réseau est sans conséquence. */
const remember = (id: string, seconds: number) => void api('PUT', `/v1/videos/${id}/position`, { seconds }).catch(() => {});

/** Lecture d'une vraie publication, par lien signé. */
export function WatchPage({ id, user }: { id: string; user: Profile | null }) {
  const query = useVideo(id);
  const video = query.data;
  // Un reel publié s'ouvre dans le défilement vertical ; en traitement ou refusé, la fiche dit où il en est.
  if (video?.short && video.status === 'published' && !video.isStory && video.group.length <= 1) return <ReelsFeed key={id} first={video} user={user} />;
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} />
      {video ? <Publication key={id} video={video} user={user} /> : query.error ? <Center>{errorMessage(query.error)}</Center> : <Center><Spinner /></Center>}
    </div>
  );
}

function Publication({ video, user }: { video: Video; user: Profile | null }) {
  const currency = useCurrency();
  const [reporting, setReporting] = useState(false);
  const signedIn = !!user;
  const photo = video.kind === 'photo';

  /** Lance une action réservée aux comptes, puis relit la publication. */
  const act = async (action: () => Promise<unknown>) => {
    if (!signedIn) return go('/connexion');
    try {
      await action();
      invalidate(`video:${video.id}`);
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  const download = () => (signedIn ? downloadVideo(video) : go('/connexion'));
  const buy = () => buyVideo(video, currency, () => invalidate(`video:${video.id}`));

  const src = video.playbackUrl ?? (signedIn && !video.locked ? null : video.previewUrl);
  const photoSrc = video.playbackUrl ?? video.previewUrl;
  const counted = (icon: IconName, count: number, label: string, value: number) => (
    <Button small icon={icon} class={video.myReaction === value ? 'active' : ''} aria-label={`${count} ${label}`} aria-pressed={video.myReaction === value} title={label} onClick={() => void act(() => api('PUT', `/v1/videos/${video.id}/reaction`, { value: video.myReaction === value ? 0 : value }))}>
      {count}
    </Button>
  );

  return (
    <main class="content watch">
      {photo ? (
        photoSrc ? <img class="photo" src={photoSrc} alt={video.title} /> : <PlayerPlaceholder />
      ) : src ? (
        isPicture(src) ? (
          // Aperçu animé d'une vidéo verrouillée, ou montrée à un visiteur.
          <div class={video.short ? 'player-box reel' : 'player-box'}>
            <div class="player">
              <img class="still" src={src} alt={video.title} />
              {video.overlayAuthor && <Mark />}
            </div>
          </div>
        ) : (
          <Player key={sameMedia(src)} url={src} viewer={user?.username} author={video.overlayAuthor ? video.author : undefined} reel={video.short} start={video.resumeAt} onPosition={signedIn && video.playbackUrl ? (seconds) => remember(video.id, seconds) : undefined} onDownload={video.status === 'published' && !video.locked ? () => void download() : undefined} />
        )
      ) : (
        <PlayerPlaceholder />
      )}
      {signedIn && video.locked && (
        <div class="card">
          <Tile
            leading={<Icon name="lock_outline" color="var(--pink)" />}
            title={
              video.access === 'paid'
                ? tr('Prix : {0}', [money(video.priceHtg, video.priceUsd, currency)])
                : tr('Réservé aux abonnés : {0} / mois', [money(video.subscriptionHtg, video.subscriptionUsd, currency)])
            }
            trailing={<Button small onClick={buy}>{video.access === 'paid' ? tr('Acheter') : tr('S’abonner')}</Button>}
          />
        </div>
      )}
      {!signedIn && (
        <div class="card">
          <Tile leading={<Icon name="lock_outline" color="var(--pink)" />} title={tr('Ceci est un aperçu')} subtitle={tr('Connectez-vous pour voir toute la vidéo.')} trailing={<Button small onClick={() => go('/connexion')}>{tr('Se connecter')}</Button>} />
        </div>
      )}
      {video.group.length > 1 && (
        <div class="media-strip">
          {video.group.map((m, i) => (
            <button type="button" key={m.id} aria-label={tr('Média {0} sur {1}', [i + 1, video.group.length])} aria-current={m.id === video.id} onClick={() => replace(`/video/${m.id}`)}>
              {m.thumbnailUrl ? <img src={m.thumbnailUrl} alt="" /> : <Icon name="hourglass_empty" />}
            </button>
          ))}
        </div>
      )}
      <h1>{video.title}</h1>
      <p class="muted" style={{ marginTop: '10px' }}>{tr(video.views > 1 ? '{0} vues' : '{0} vue', [video.views])}</p>
      <div class="author-row">
        <button type="button" class="author" onClick={() => go(`/c/${video.author}`)}>
          <Avatar name={video.author} username={video.author} />
          <span class="ellipsis">{`@${video.author}`}</span>
        </button>
        <FollowButton username={video.author} signedIn={signedIn} />
      </div>
      {video.status === 'published' && (
        <div class="actions-row">
          {counted('thumb_up', video.likes, tr('J’aime'), 1)}
          {counted('thumb_down', video.dislikes, tr('Je n’aime pas'), -1)}
          {signedIn && <IconButton class="tonal" icon="reply" size={20} label={tr('Partager')} onClick={() => void shareVideo(video)} />}
          {signedIn && <IconButton class="tonal" icon={video.saved ? 'bookmark' : 'bookmark_border'} size={20} active={video.saved} label={video.saved ? tr('Enregistré') : tr('Enregistrer')} onClick={() => void act(() => api('PUT', `/v1/videos/${video.id}/saved`, { saved: !video.saved }))} />}
          {signedIn && !video.locked && <IconButton class="tonal" icon="download" size={20} label={tr('Télécharger')} onClick={() => void download()} />}
          <IconButton class="tonal" icon="flag_outlined" size={20} label={tr('Signaler')} onClick={() => (signedIn ? setReporting(true) : go('/connexion'))} />
        </div>
      )}
      {video.status !== 'published' && (
        <div class="card">
          <Tile leading={<Icon name="info_outline" />} title={statusLabel(video)} subtitle={video.rejectionReason ? tr(video.rejectionReason) : undefined} />
        </div>
      )}
      {video.description && <p class="description">{video.description}</p>}
      {video.status === 'published' && <Comments videoId={video.id} signedIn={signedIn} locked={video.locked} owner={video.mine} />}
      {video.status === 'published' && <Suggestions current={video.id} />}
      {reporting && <VideoReportSheet videoId={video.id} onClose={() => setReporting(false)} />}
    </main>
  );
}
