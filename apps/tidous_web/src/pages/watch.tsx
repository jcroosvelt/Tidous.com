import { useState } from 'preact/hooks';
import { api, ApiError, errorMessage, mediaUrl } from '../lib/api';
import { money } from '../lib/format';
import { isPicture, sameMedia } from '../lib/media';
import { tr } from '../lib/i18n';
import { invalidate } from '../lib/query';
import { go, replace } from '../lib/router';
import type { Profile } from '../lib/session';
import { statusLabel, useCurrency, useVideo, type Video } from '../lib/video';
import { checkout } from '../components/checkout';
import { Comments } from '../components/comments';
import { FollowButton } from '../components/follow';
import { PlaylistBar, PlaylistSheet } from '../components/playlists';
import { Player, PlayerPlaceholder } from '../components/player';
import { VideoReportSheet } from '../components/report';
import { Suggestions } from '../components/suggestions';
import { AppBar, Avatar, BackButton, Button, Center, Icon, IconButton, Spinner, Tile, toast, Mark } from '../ui/ui';
import type { IconName } from '../ui/icons';

/** Retient où la lecture s'est arrêtée ; un échec du réseau est sans conséquence. */
const remember = (id: string, seconds: number) => void api('PUT', `/v1/videos/${id}/position`, { seconds }).catch(() => {});

/** Le fichier est reçu par la page puis remis au navigateur, qui reste sur Tidous. */
async function saveFile(url: string, photo: boolean): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) throw new ApiError(response.status, undefined, undefined);
  const link = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: photo ? 'image/jpeg' : 'video/mp4' }));
  const anchor = document.createElement('a');
  anchor.href = link;
  anchor.download = `tidous.${photo ? 'jpg' : 'mp4'}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(link), 1000);
}

/** Lecture d'une vraie publication, par lien signé. */
export function WatchPage({ id, playlist, user }: { id: string; playlist: string | null; user: Profile | null }) {
  const query = useVideo(id);
  const video = query.data;
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} />
      {video ? <Publication key={id} video={video} playlist={playlist} user={user} /> : query.error ? <Center>{errorMessage(query.error)}</Center> : <Center><Spinner /></Center>}
    </div>
  );
}

function Publication({ video, playlist, user }: { video: Video; playlist: string | null; user: Profile | null }) {
  const currency = useCurrency();
  const [reporting, setReporting] = useState(false);
  const [listing, setListing] = useState(false);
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

  // Un abonné télécharge ; les autres sont envoyés vers les offres. C'est le serveur qui décide.
  const download = async () => {
    if (!signedIn) return go('/connexion');
    try {
      const { url } = await api<{ url: string }>('GET', `/v1/videos/${video.id}/download`);
      await saveFile(mediaUrl(url)!, photo);
      toast(tr('Enregistré sur votre appareil.'));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'subscription_required') return go('/abonnement');
      toast(errorMessage(error));
    }
  };

  // Copie un lien valable une heure.
  const share = async () => {
    try {
      const { token } = await api<{ token: string }>('POST', `/v1/videos/${video.id}/share`);
      await navigator.clipboard.writeText(`${window.location.origin}/#/p/${token}`);
      toast(tr('Lien copié, valable 1 heure.'));
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  const buy = () => {
    const sale = video.access === 'paid';
    checkout({
      title: sale ? video.title : tr('S’abonner à @{0}', [video.author]),
      price: sale ? money(video.priceHtg, video.priceUsd, currency) : money(video.subscriptionHtg, video.subscriptionUsd, currency),
      terms: sale ? tr('Accès à ce contenu, payé une fois.') : tr('Abonnement d’un mois.'),
      renews: !sale,
      item: sale ? { kind: 'post', videoId: video.id } : { kind: 'creator', creator: video.author },
      onPaid: () => invalidate(`video:${video.id}`),
    });
  };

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
          <div class="marked">
            <img class="photo" src={src} alt={video.title} />
            {video.overlayAuthor && <Mark />}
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
      {playlist && signedIn && <PlaylistBar playlist={playlist} video={video.id} />}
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
          {signedIn && <IconButton class="tonal" icon="reply" size={20} label={tr('Partager')} onClick={() => void share()} />}
          {signedIn && <IconButton class="tonal" icon={video.saved ? 'bookmark' : 'bookmark_border'} size={20} active={video.saved} label={video.saved ? tr('Enregistré') : tr('Enregistrer')} onClick={() => void act(() => api('PUT', `/v1/videos/${video.id}/saved`, { saved: !video.saved }))} />}
          {signedIn && !video.isStory && <IconButton class="tonal" icon="playlist_add" size={20} label={tr('Ajouter à une liste')} onClick={() => setListing(true)} />}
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
      {listing && <PlaylistSheet videoId={video.id} onClose={() => setListing(false)} />}
    </main>
  );
}
