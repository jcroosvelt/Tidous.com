import { useEffect, useRef, useState } from 'preact/hooks';
import { buyVideo, downloadVideo, shareVideo } from '../lib/actions';
import { api, errorMessage } from '../lib/api';
import { clock, money } from '../lib/format';
import { tr } from '../lib/i18n';
import { isPicture, useSource } from '../lib/media';
import { invalidate, useQuery } from '../lib/query';
import { back, go, replace } from '../lib/router';
import type { Profile } from '../lib/session';
import { toVideo, useCurrency, useStories, type Video } from '../lib/video';
import { Comments } from '../components/comments';
import { FollowButton } from '../components/follow';
import { NavBar } from '../components/nav';
import { VideoReportSheet } from '../components/report';
import { Stories } from '../components/stories-row';
import { ReelIcon, type ReelIconName } from '../ui/reel-icons';
import { Avatar, Brand, Button, Center, Modal, Spinner, toast } from '../ui/ui';
import { InstallBanner } from './install';

export type FeedTab = 'new' | 'following';

type Feed = { items: Video[]; nextBefore: string | null };

const load = async (tab: FeedTab, before?: string): Promise<Feed> => {
  const params = new URLSearchParams();
  if (tab === 'following') params.set('following', 'true');
  if (before) params.set('before', before);
  const page = await api<{ items: Video[]; nextBefore: string | null }>('GET', `/v1/videos${params.size ? `?${params}` : ''}`);
  return { items: page.items.map(toVideo), nextBefore: page.nextBefore };
};

/** L'accueil : toutes les publications en plein écran, l'une après l'autre. */
export function HomePage({ user, tab }: { user: Profile | null; tab: FeedTab }) {
  return (
    <>
      <VideoFeed key={tab} user={user} tab={tab} />
      <InstallBanner />
    </>
  );
}

/** `first` : la publication touchée ailleurs (profil, Explorer, notification), montrée en premier. */
export function VideoFeed({ first, user, tab = 'new' }: { first?: Video; user: Profile | null; tab?: FeedTab }) {
  const visitorOnFollowing = tab === 'following' && !user;
  const query = useQuery(visitorOnFollowing ? null : `videos:feed:${tab}`, () => load(tab));
  const [older, setOlder] = useState<Video[]>([]);
  const [before, setBefore] = useState<string | null | undefined>(undefined);
  // Au bout de la liste, elle recommence : il y a toujours une publication après.
  const [rounds, setRounds] = useState(1);
  const [current, setCurrent] = useState(0);
  // Le navigateur n'autorise le démarrage qu'en silence ; une fois le son mis, il reste d'une vidéo à l'autre.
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
    load(tab, next)
      .then((page) => {
        setOlder((all) => [...all, ...page.items]);
        setBefore(page.nextBefore);
      })
      .catch(() => {})
      .finally(() => (loading.current = false));
  }, [current, items.length, next, !query.data]);

  // Au clavier, les flèches passent à la publication voisine.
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

  const tabButton = (value: FeedTab, label: string) => (
    <button type="button" role="tab" aria-selected={tab === value} onClick={() => tab !== value && replace(value === 'new' ? '/' : '/?onglet=abonnements')}>
      {label}
    </button>
  );

  return (
    <main class="shorts-screen">
      <div class={tab === 'following' && user ? 'shorts-stage with-stories' : 'shorts-stage'}>
        {items.length === 0 ? (
          <Center>
            {visitorOnFollowing ? (
              <>
                <p>{tr('Connectez-vous pour voir les publications de vos abonnements.')}</p>
                <Button onClick={() => go('/connexion')}>{tr('Se connecter')}</Button>
              </>
            ) : query.data ? (
              <>
                <p>{tab === 'following' ? tr('Les publications des créateurs que vous suivez apparaîtront ici.') : tr('Aucune publication pour le moment.')}</p>
                {tab === 'following' && <Button onClick={() => go('/explorer')}>{tr('Trouver des créateurs')}</Button>}
              </>
            ) : query.error ? (
              <p>{errorMessage(query.error)}</p>
            ) : (
              <Spinner />
            )}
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
                {/* Seules la publication regardée et ses voisines chargent leur vidéo. */}
                {Math.abs(i - current) <= 1 && <Post post={video} active={i === current} user={user} muted={muted} onSound={() => setMuted(false)} />}
              </section>
            ))}
          </div>
        )}
        <header class="short-top">
          <button type="button" class="icon-btn" aria-label={first ? tr('Retour') : tr('Rechercher')} title={first ? tr('Retour') : tr('Rechercher')} onClick={() => (first ? back() : go('/explorer'))}>
            <ReelIcon name={first ? 'back' : 'search'} size={27} />
          </button>
          {!first && (
            <div class="feed-tabs" role="tablist">
              {tabButton('new', tr('Nouveautés'))}
              {tabButton('following', tr('Abonnements'))}
            </div>
          )}
          <Brand height={19} />
        </header>
        {tab === 'following' && user && <Stories />}
      </div>
      {!first && <NavBar current="/" signedIn={!!user} />}
    </main>
  );
}

const peek = async (id: string) => toVideo(await api<Video>('GET', `/v1/videos/${id}?peek=true`));

/** Une publication ; plusieurs photos ou vidéos se feuillettent de côté. */
function Post({ post, active, user, muted, onSound }: { post: Video; active: boolean; user: Profile | null; muted: boolean; onSound: () => void }) {
  // « peek » : préparer la publication voisine ne compte pas de vue.
  const query = useQuery(`post:${post.id}`, () => peek(post.id));
  const group = query.data?.group ?? [];
  const [index, setIndex] = useState<number | null>(null);
  const start = Math.max(0, group.findIndex((m) => m.id === post.id));
  const shown = index ?? start;
  const member = group.length > 1 ? (group[shown]?.id ?? post.id) : post.id;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    if (box && start) box.scrollLeft = start * box.clientWidth;
  }, [group.length > 1]);

  const media = (id: string, on: boolean) => <Media key={id} post={id === post.id ? post : undefined} id={id} active={on} user={user} muted={muted} onSound={onSound} />;
  if (group.length <= 1) return media(post.id, active);
  return (
    <div class="group">
      <div
        class="group-strip"
        ref={strip}
        onScroll={() => {
          const box = strip.current!;
          setIndex(Math.round(box.scrollLeft / box.clientWidth));
        }}
      >
        {group.map((m, i) => (
          <div key={m.id}>{Math.abs(i - shown) <= 1 && media(m.id, active && m.id === member)}</div>
        ))}
      </div>
      <span class="group-dots" aria-label={tr('Média {0} sur {1}', [shown + 1, group.length])}>
        {group.map((m, i) => (
          <i key={m.id} class={i === shown ? 'on' : ''} />
        ))}
      </span>
    </div>
  );
}

const SPOTS = [
  ['10%', '30%'],
  ['68%', '24%'],
  ['22%', '62%'],
  ['56%', '56%'],
];

function Media({ id, post, active, user, muted, onSound }: { id: string; post?: Video; active: boolean; user: Profile | null; muted: boolean; onSound: () => void }) {
  const signedIn = !!user;
  const currency = useCurrency();
  const query = useQuery(`post:${id}`, () => peek(id));
  const detail = query.data;
  const video = detail ?? post ?? toVideo({ id });
  const url = detail ? (detail.playbackUrl ?? detail.previewUrl) : null;
  const locked = signedIn && video.locked;
  const player = useRef<HTMLVideoElement>(null);
  const tapped = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const [paused, setPaused] = useState(false);
  const [wide, setWide] = useState(false);
  const [time, setTime] = useState({ at: 0, total: 0 });
  const [seeking, setSeeking] = useState(false);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [burst, setBurst] = useState(0);
  const story = useStories(signedIn).data?.get(video.author);
  const unseen = !!story?.some((s) => !s.seen);
  const failed = broken || (!!detail && !url) || (!detail && !!query.error);
  // Une photo, ou l'aperçu fixe d'une vidéo verrouillée : l'adresse ne le dit pas toujours (serveur local).
  const picture = !!url && (video.kind === 'photo' || isPicture(url));
  useSource(player, picture ? null : url, () => setBroken(true));
  // « onLoadedData » relance aussi : le HLS arrive après le premier essai.
  useEffect(() => {
    if (active) void player.current?.play().catch(() => {});
    else player.current?.pause();
  }, [active, url, ready]);
  // La vue compte quand la publication arrive à l'écran ; le serveur ignore l'auteur et les contenus verrouillés.
  useEffect(() => {
    if (active && signedIn && detail?.playbackUrl) void api('POST', `/v1/videos/${id}/view`).catch(() => {});
  }, [active, !!detail?.playbackUrl]);
  useEffect(() => () => clearTimeout(tapped.current), []);

  // Vidéo longue : on reprend où l'on s'était arrêté, et la position est envoyée toutes les 10 secondes.
  const resumed = useRef(false);
  const sent = useRef(0);
  const remember = (seconds: number) => {
    if (!signedIn || !detail?.playbackUrl || seconds === sent.current) return;
    sent.current = seconds;
    void api('PUT', `/v1/videos/${id}/position`, { seconds }).catch(() => {});
  };
  useEffect(() => {
    if (active) return;
    const element = player.current;
    if (element?.played.length) remember(Math.floor(element.currentTime));
  }, [active]);

  const act = async (action: () => Promise<unknown>) => {
    if (!signedIn) return go('/connexion');
    try {
      await action();
      invalidate(`post:${id}`);
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  const react = (value: number) => act(() => api('PUT', `/v1/videos/${id}/reaction`, { value }));
  const refresh = () => invalidate(`post:${id}`);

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
  const seek = (event: PointerEvent) => {
    const element = player.current;
    if (!element?.duration) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    element.currentTime = element.duration * Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setTime({ at: element.currentTime, total: element.duration });
  };
  const jump = (seconds: number) => {
    const element = player.current;
    if (element?.duration) element.currentTime = Math.min(element.duration, Math.max(0, element.currentTime + seconds));
  };

  const rail = (icon: ReelIconName, label: string, onClick: () => void, count?: number, on?: boolean) => (
    <button type="button" class={on ? 'on' : ''} aria-label={count === undefined ? label : `${label} : ${count}`} aria-pressed={on} title={label} onClick={onClick}>
      <ReelIcon name={icon} size={34} />
      {count !== undefined && <span aria-hidden>{count}</span>}
    </button>
  );
  const ratio = time.total ? (time.at / time.total) * 100 : 0;
  const spot = SPOTS[Math.floor(time.at / 10) % SPOTS.length]!;

  return (
    <div class={['short', wide && 'wide', picture && video.kind === 'photo' && 'photo-post', locked && 'locked'].filter(Boolean).join(' ')}>
      <div class="short-view" onClick={tap}>
        {url && !picture && (
          <video
            ref={player}
            loop
            muted={muted}
            playsInline
            disablePictureInPicture
            disableRemotePlayback
            controlsList="nodownload noremoteplayback"
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setWide(v.videoWidth > v.videoHeight);
              const at = detail?.playbackUrl ? (detail.resumeAt ?? 0) : 0;
              if (at && !resumed.current) {
                resumed.current = true;
                v.currentTime = at;
                toast(tr('Reprise à {0}', [clock(at)]));
              }
            }}
            onLoadedData={() => setReady(true)}
            onPlay={() => setPaused(false)}
            onPause={(e) => {
              setPaused(true);
              if (e.currentTarget.played.length) remember(Math.floor(e.currentTarget.currentTime));
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              setTime({ at: v.currentTime, total: Number.isFinite(v.duration) ? v.duration : 0 });
              if (v.duration > 60 && Math.abs(v.currentTime - sent.current) >= 10) remember(Math.floor(v.currentTime));
            }}
            onError={() => setBroken(true)}
          />
        )}
        {picture && (
          <img
            src={url}
            alt={video.title}
            onContextMenu={(e) => e.preventDefault()}
            onLoad={(e) => {
              setWide(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight);
              setReady(true);
            }}
            onError={() => setBroken(true)}
          />
        )}
      </div>
      {video.overlayAuthor && !locked && <span class="by">{`@${video.author}`}</span>}
      {/* Le nom de la personne connectée change de place : une capture reste traçable. */}
      {user && video.overlayAuthor && !video.locked && (
        <span class="viewer" style={{ left: spot[0], top: spot[1] }}>{`@${user.username}`}</span>
      )}
      {!ready && <span class="short-wait">{failed ? <p>{tr('Lecture impossible sur cet appareil.')}</p> : <Spinner />}</span>}
      {ready && active && paused && !picture && !locked && (
        <span class="short-paused">
          <ReelIcon name="play" size={76} />
        </span>
      )}
      {burst > 0 && (
        <span class="short-burst" key={burst}>
          <ReelIcon name="liked" size={104} />
        </span>
      )}
      {active && muted && ready && !picture && !locked && (
        <button type="button" class="icon-btn short-sound" aria-label={tr('Activer le son')} title={tr('Activer le son')} onClick={toggle}>
          <ReelIcon name="muted" size={24} />
        </button>
      )}
      {locked && (
        <div class="paywall">
          <ReelIcon name="lock" size={56} />
          <strong>{video.access === 'paid' ? tr('Contenu payant') : tr('Réservé aux abonnés')}</strong>
          <Button onClick={() => buyVideo(video, currency, refresh)}>
            {video.access === 'paid'
              ? `${tr('Acheter')} · ${money(video.priceHtg, video.priceUsd, currency)}`
              : `${tr('S’abonner')} · ${money(video.subscriptionHtg, video.subscriptionUsd, currency)}`}
          </Button>
          <small>{video.access === 'paid' ? tr('payé une fois') : tr('par mois')}</small>
        </div>
      )}
      <div class="short-foot">
        <button type="button" class="author" onClick={() => go(`/c/${video.author}`)}>
          <span class="ellipsis">{`@${video.author}`}</span>
        </button>
        <button type="button" class={open ? 'caption open' : 'caption'} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span>{video.title}</span>
          {video.description && <span>{video.description}</span>}
        </button>
        {(video.locked || (!signedIn && detail)) && <span class="preview-chip">{tr('Aperçu')}</span>}
        {!signedIn && (
          <Button small onClick={() => go('/connexion')}>
            {tr('Se connecter')}
          </Button>
        )}
      </div>
      <div class="short-rail">
        <span class={unseen ? 'face unseen' : 'face'}>
          <button type="button" aria-label={unseen ? tr('Story de {0}', [video.author]) : `@${video.author}`} onClick={() => go(unseen ? `/stories/${video.author}` : `/c/${video.author}`)}>
            <Avatar name={video.author} username={video.author} radius={23} />
          </button>
          <FollowButton username={video.author} signedIn={signedIn} badge />
        </span>
        {rail(video.myReaction === 1 ? 'liked' : 'like', tr('J’aime'), () => void react(video.myReaction === 1 ? 0 : 1), video.likes, video.myReaction === 1)}
        {rail('comment', tr('Commentaires'), () => setComments(true), video.comments)}
        {signedIn && rail(video.saved ? 'saved' : 'save', video.saved ? tr('Enregistré') : tr('Enregistrer'), () => void act(() => api('PUT', `/v1/videos/${id}/saved`, { saved: !video.saved })), undefined, video.saved)}
        {signedIn && rail('share', tr('Partager'), () => void shareVideo(video))}
        {signedIn && !video.locked && rail('download', tr('Télécharger'), () => void downloadVideo(video))}
        {rail('report', tr('Signaler'), () => (signedIn ? setReporting(true) : go('/connexion')))}
      </div>
      {!picture && (
        <div
          class={seeking ? 'short-progress seeking' : 'short-progress'}
          role="slider"
          tabIndex={0}
          aria-label={tr('Position')}
          aria-valuemin={0}
          aria-valuemax={Math.round(time.total)}
          aria-valuenow={Math.round(time.at)}
          aria-valuetext={clock(time.at)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setSeeking(true);
            seek(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seek(e)}
          onPointerUp={() => setSeeking(false)}
          onPointerCancel={() => setSeeking(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') jump(-10);
            if (e.key === 'ArrowRight') jump(10);
          }}
        >
          {seeking && <span class="short-time">{`${clock(time.at)} / ${clock(time.total)}`}</span>}
          <span class="track">
            <i style={{ width: `${ratio}%` }} />
          </span>
        </div>
      )}
      {comments && (
        <Modal
          label={tr('Commentaires')}
          onClose={() => {
            setComments(false);
            // Le compteur à droite suit ce qui vient d'être écrit.
            refresh();
          }}
        >
          <div class="reel-comments">
            <Comments videoId={id} signedIn={signedIn} locked={video.locked} owner={video.mine} open />
          </div>
        </Modal>
      )}
      {reporting && <VideoReportSheet videoId={id} onClose={() => setReporting(false)} />}
    </div>
  );
}
