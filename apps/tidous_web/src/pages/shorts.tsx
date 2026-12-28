import { useEffect, useRef, useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import { isPicture, useSource } from '../lib/media';
import { useQuery } from '../lib/query';
import { go } from '../lib/router';
import { useVideo, videoList, type Video } from '../lib/video';
import { FollowButton } from '../components/follow';
import { NavBar } from '../components/nav';
import { Brand, Center, Icon, IconButton, Loaded, Spinner } from '../ui/ui';

/** Vidéos verticales de 90 secondes au plus, à faire défiler. */
export function ShortsPage() {
  const shorts = useQuery('videos:shorts', () => videoList('/v1/videos?shorts=true'));
  const list = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  return (
    <main class="shorts-screen">
      <Loaded query={shorts}>
        {(items) =>
          items.length === 0 ? (
            <Center>
              <p style={{ whiteSpace: 'pre-line' }}>{tr('Aucun Short pour le moment.\nPubliez une vidéo verticale de 90 secondes au plus.')}</p>
            </Center>
          ) : (
            <div
              class="shorts"
              ref={list}
              onScroll={() => {
                const box = list.current!;
                setCurrent(Math.round(box.scrollTop / box.clientHeight));
              }}
            >
              {items.map((v, i) => (
                <section key={v.id}>
                  {/* Seuls le Short regardé et ses voisins chargent leur vidéo. */}
                  {Math.abs(i - current) <= 1 && <Short short={v} active={i === current} />}
                </section>
              ))}
            </div>
          )
        }
      </Loaded>
      <NavBar signedIn />
    </main>
  );
}

function Short({ short, active }: { short: Video; active: boolean }) {
  // Le lien complet n'est donné que par la fiche ; un Short verrouillé montre son aperçu.
  const query = useVideo(short.id);
  const detail = query.data;
  const video = detail ?? short;
  const url = detail ? (detail.playbackUrl ?? detail.previewUrl) : null;
  const player = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [tall, setTall] = useState(false);
  const failed = broken || (!!detail && !url) || (!detail && !!query.error);
  const picture = !!url && isPicture(url);
  useSource(player, picture ? null : url, () => setBroken(true));
  // « onLoadedData » relance aussi : le HLS arrive après le premier essai.
  useEffect(() => {
    if (active) void player.current?.play().catch(() => {});
    else player.current?.pause();
  }, [active, url, ready]);
  // Premier toucher : le son ; ensuite pause et reprise.
  const tap = () => {
    const element = player.current;
    if (!element) return;
    if (muted) return setMuted(false);
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };
  return (
    <div class="short" onClick={tap}>
      {url && !picture && <video ref={player} class={tall ? 'tall' : ''} loop muted={muted} playsInline disablePictureInPicture onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        // Remplir l'écran seulement si cela ne rogne que les côtés : le haut et le bas restent visibles.
        setTall(v.videoHeight >= v.videoWidth * 1.5 && v.clientHeight * v.videoWidth >= v.clientWidth * v.videoHeight * 0.98);
      }} onLoadedData={() => setReady(true)} onError={() => setBroken(true)} />}
      {picture && <img src={url} alt={video.title} onLoad={() => setReady(true)} onError={() => setBroken(true)} />}
      {video.overlayAuthor && <span class="by">{`@${video.author}`}</span>}
      {!ready && <span class="short-wait">{failed ? <p>{tr('Lecture impossible sur cet appareil.')}</p> : <Spinner />}</span>}
      <div class="short-over" onClick={(e) => e.stopPropagation()}>
        <div class="short-head">
          <strong>{tr('Shorts')}</strong>
          <IconButton icon="search" label={tr('Rechercher')} onClick={() => go('/explorer')} />
          <span class="grow" />
          <Brand height={17} />
        </div>
        <div class="short-foot">
          {video.locked && (
            <span class="story-chip">
              <Icon name="lock_outline" size={16} color="var(--pink)" />
              {tr('Aperçu')}
            </span>
          )}
          <div class="short-author">
            <button type="button" class="author" onClick={() => go(`/c/${video.author}`)}>
              <span class="ellipsis">{`@${video.author}`}</span>
            </button>
            <FollowButton username={video.author} signedIn />
          </div>
          <p>{video.title}</p>
          <button type="button" class="short-counts" onClick={() => go(`/video/${video.id}`)}>
            <Icon name="chat_bubble_outline" size={18} />
            {`${tr('{0} j’aime', [video.likes])} • ${tr(video.comments > 1 ? '{0} commentaires' : '{0} commentaire', [video.comments])}`}
          </button>
        </div>
      </div>
    </div>
  );
}
