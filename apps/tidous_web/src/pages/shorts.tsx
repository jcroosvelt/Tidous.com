import { useEffect, useRef, useState } from 'preact/hooks';
import { buyVideo, downloadVideo, shareVideo } from '../lib/actions';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { tr } from '../lib/i18n';
import { isPicture, useSource } from '../lib/media';
import { invalidate, useQuery } from '../lib/query';
import { back, go } from '../lib/router';
import type { Profile } from '../lib/session';
import { toVideo, useCurrency, type Video } from '../lib/video';
import { Comments } from '../components/comments';
import { FollowButton } from '../components/follow';
import { NavBar } from '../components/nav';
import { VideoReportSheet } from '../components/report';
import { ReelIcon, type ReelIconName } from '../ui/reel-icons';
import { Avatar, Button, Center, Icon, Mark, Modal, Spinner, toast } from '../ui/ui';

type Feed = { items: Video[]; nextBefore: string | null };

const feed = async (before?: string): Promise<Feed> => {
  const page = await api<{ items: Video[]; nextBefore: string | null }>('GET', `/v1/videos?shorts=true${before ? `&before=${encodeURIComponent(before)}` : ''}`);
  return { items: page.items.map(toVideo), nextBefore: page.nextBefore };
};

export function ShortsPage({ user }: { user: Profile | null }) {
  return <ReelsFeed user={user} />;
}

/** Les reels en plein écran, l'un après l'autre. `first` : celui qu'on a touché ailleurs, montré en premier. */
export function ReelsFeed({ first, user }: { first?: Video; user: Profile | null }) {
  const query = useQuery('videos:shorts', () => feed());
  const [older, setOlder] = useState<Video[]>([]);
  const [before, setBefore] = useState<string | null | undefined>(undefined);
  // Au bout de la liste, elle recommence : il y a toujours un reel après.
  const [rounds, setRounds] = useState(1);
  const [current, setCurrent] = useState(0);
  // Le navigateur n'autorise le démarrage qu'en silence ; une fois le son mis, il reste d'un reel à l'autre.
  const [muted, setMuted] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const loading = useRef(false);

  const loaded = [...(query.data?.items ?? []), ...older];
  const base = first ? [first, ...loaded.filter((v) => v.id !== first.id)] : loaded;
  const next = before === undefined ? (query.data?.nextBefore ?? null) : before;
  const items = Array.from({ length: rounds }, (_, round) => base.map((video) => ({ video, key: `${round}-${video.id}` }))).flat();

  useEffect(() => {
    if (!query.data || current < items.length - 2 || loading.current) return;
    if (next === null) {
      if (base.length > 1) setRounds((n) => n + 1);
      return;
    }
    loading.current = true;
    feed(next)
      .then((page) => {
        setOlder((all) => [...all, ...page.items]);
        setBefore(page.nextBefore);
      })
      .catch(() => {})
      .finally(() => (loading.current = false));
  }, [current, items.length, next, !query.data]);

  // Au clavier, les flèches passent au reel voisin.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      const box = list.current;
      if (!step || !box || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      box.scrollBy({ top: step * box.clientHeight, behavior: 'smooth' });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  return (
    <main class="shorts-screen">
      <div class="shorts-stage">
        {items.length === 0 ? (
          <Center>
            {query.data ? <p style={{ whiteSpace: 'pre-line' }}>{tr('Aucun reel pour le moment.\nEn publiant une vidéo, choisissez « Reels ».')}</p> : query.error ? <p>{errorMessage(query.error)}</p> : <Spinner />}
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
            {items.map(({ video, key }, i) => (
              <section key={key}>
                {/* Seuls le reel regardé et ses voisins chargent leur vidéo. */}
                {Math.abs(i - current) <= 1 && <Reel short={video} active={i === current} user={user} muted={muted} onSound={() => setMuted(false)} />}
              </section>
            ))}
          </div>
        )}
        <div class="short-top">
          <button type="button" class="icon-btn" aria-label={first ? tr('Retour') : tr('Rechercher')} title={first ? tr('Retour') : tr('Rechercher')} onClick={() => (first ? back() : go('/explorer'))}>
            <ReelIcon name={first ? 'back' : 'search'} size={28} />
          </button>
          <strong>{tr('Reels')}</strong>
        </div>
      </div>
      {!first && <NavBar signedIn={!!user} />}
    </main>
  );
}

function Reel({ short, active, user, muted, onSound }: { short: Video; active: boolean; user: Profile | null; muted: boolean; onSound: () => void }) {
  const signedIn = !!user;
  const currency = useCurrency();
  // « peek » : préparer le reel voisin ne compte pas de vue.
  const query = useQuery(`reel:${short.id}`, async () => toVideo(await api<Video>('GET', `/v1/videos/${short.id}?peek=true`)));
  const detail = query.data;
  const video = detail ?? short;
  const url = detail ? (detail.playbackUrl ?? detail.previewUrl) : null;
  const player = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const tapped = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [paused, setPaused] = useState(false);
  const [tall, setTall] = useState(false);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [burst, setBurst] = useState(0);
  const failed = broken || (!!detail && !url) || (!detail && !!query.error);
  const picture = !!url && isPicture(url);
  useSource(player, picture ? null : url, () => setBroken(true));
  // « onLoadedData » relance aussi : le HLS arrive après le premier essai.
  useEffect(() => {
    if (active) void player.current?.play().catch(() => {});
    else player.current?.pause();
  }, [active, url, ready]);
  // La vue compte quand le reel arrive à l'écran ; le serveur ignore l'auteur et les contenus verrouillés.
  useEffect(() => {
    if (active && signedIn && detail?.playbackUrl) void api('POST', `/v1/videos/${short.id}/view`).catch(() => {});
  }, [active, !!detail?.playbackUrl]);
  useEffect(() => () => clearTimeout(tapped.current), []);

  const act = async (action: () => Promise<unknown>) => {
    if (!signedIn) return go('/connexion');
    try {
      await action();
      invalidate(`reel:${short.id}`);
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const react = (value: number) => act(() => api('PUT', `/v1/videos/${video.id}/reaction`, { value }));

  const toggle = () => {
    const element = player.current;
    if (!element) return;
    // Premier toucher : le son ; ensuite pause et reprise.
    if (muted) {
      onSound();
      element.muted = false;
      if (element.paused) void element.play().catch(() => {});
      return;
    }
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };
  // Un toucher : pause. Deux : « j'aime ».
  const tap = () => {
    if (tapped.current) {
      clearTimeout(tapped.current);
      tapped.current = undefined;
      setBurst((n) => n + 1);
      if (video.myReaction !== 1) void react(1);
      return;
    }
    tapped.current = setTimeout(() => {
      tapped.current = undefined;
      toggle();
    }, 260);
  };

  const rail = (icon: ReelIconName, label: string, onClick: () => void, count?: number, active?: boolean) => (
    <button type="button" class={active ? 'on' : ''} aria-label={count === undefined ? label : `${label} : ${count}`} aria-pressed={active} title={label} onClick={onClick}>
      <ReelIcon name={icon} size={34} />
      {count !== undefined && <span aria-hidden>{count}</span>}
    </button>
  );

  return (
    <div class="short">
      <div class="short-view" onClick={tap}>
        {url && !picture && (
          <video
            ref={player}
            class={tall ? 'tall' : ''}
            loop
            muted={muted}
            playsInline
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              // Remplir l'écran seulement si cela ne rogne que les côtés : le haut et le bas restent visibles.
              // Un logo ou un pseudo gravé dans l'image est près du bord : l'image reste alors entière.
              setTall(!!video.overlayAuthor && v.videoHeight >= v.videoWidth * 1.5 && v.clientHeight * v.videoWidth >= v.clientWidth * v.videoHeight * 0.98);
            }}
            onLoadedData={() => setReady(true)}
            onPlay={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (bar.current) bar.current.style.width = `${v.duration ? (v.currentTime / v.duration) * 100 : 0}%`;
            }}
            onError={() => setBroken(true)}
          />
        )}
        {picture && <img src={url} alt={video.title} onLoad={() => setReady(true)} onError={() => setBroken(true)} />}
      </div>
      {video.overlayAuthor && (
        <>
          <Mark />
          <span class="by">{`@${video.author}`}</span>
        </>
      )}
      {!ready && <span class="short-wait">{failed ? <p>{tr('Lecture impossible sur cet appareil.')}</p> : <Spinner />}</span>}
      {ready && active && paused && !picture && (
        <span class="short-paused">
          <ReelIcon name="play" size={76} />
        </span>
      )}
      {burst > 0 && (
        <span class="short-burst" key={burst}>
          <ReelIcon name="liked" size={104} />
        </span>
      )}
      {active && muted && ready && !picture && (
        <button type="button" class="icon-btn short-sound" aria-label={tr('Activer le son')} title={tr('Activer le son')} onClick={toggle}>
          <ReelIcon name="muted" size={24} />
        </button>
      )}
      <div class="short-foot">
        {video.locked && (
          <span class="story-chip">
            <Icon name="lock_outline" size={16} color="var(--pink)" />
            {tr('Aperçu')}
          </span>
        )}
        <button type="button" class="author" onClick={() => go(`/c/${video.author}`)}>
          <span class="ellipsis">{`@${video.author}`}</span>
        </button>
        <button type="button" class={open ? 'caption open' : 'caption'} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>{video.title}</span>
          {video.description && <span>{video.description}</span>}
        </button>
        {signedIn && video.locked && (
          <Button small onClick={() => buyVideo(video, currency, () => invalidate(`reel:${short.id}`))}>
            {video.access === 'paid'
              ? `${tr('Acheter')} · ${money(video.priceHtg, video.priceUsd, currency)}`
              : `${tr('S’abonner')} · ${money(video.subscriptionHtg, video.subscriptionUsd, currency)}`}
          </Button>
        )}
        {!signedIn && (
          <Button small onClick={() => go('/connexion')}>
            {tr('Se connecter')}
          </Button>
        )}
      </div>
      <div class="short-rail">
        <span class="face">
          <button type="button" aria-label={`@${video.author}`} onClick={() => go(`/c/${video.author}`)}>
            <Avatar name={video.author} username={video.author} radius={23} />
          </button>
          <FollowButton username={video.author} signedIn={signedIn} badge />
        </span>
        {rail(video.myReaction === 1 ? 'liked' : 'like', tr('J’aime'), () => void react(video.myReaction === 1 ? 0 : 1), video.likes, video.myReaction === 1)}
        {rail('comment', tr('Commentaires'), () => setComments(true), video.comments)}
        {signedIn && rail(video.saved ? 'saved' : 'save', video.saved ? tr('Enregistré') : tr('Enregistrer'), () => void act(() => api('PUT', `/v1/videos/${video.id}/saved`, { saved: !video.saved })), undefined, video.saved)}
        {signedIn && rail('share', tr('Partager'), () => void shareVideo(video))}
        {signedIn && !video.locked && rail('download', tr('Télécharger'), () => void downloadVideo(video))}
        {rail('report', tr('Signaler'), () => (signedIn ? setReporting(true) : go('/connexion')))}
      </div>
      <span class="short-progress" aria-hidden>
        <i ref={bar} />
      </span>
      {comments && (
        <Modal
          label={tr('Commentaires')}
          onClose={() => {
            setComments(false);
            // Le compteur à droite suit ce qui vient d'être écrit.
            invalidate(`reel:${short.id}`);
          }}
        >
          <div class="reel-comments">
            <Comments videoId={video.id} signedIn={signedIn} locked={video.locked} owner={video.mine} open />
          </div>
        </Modal>
      )}
      {reporting && <VideoReportSheet videoId={video.id} onClose={() => setReporting(false)} />}
    </div>
  );
}
