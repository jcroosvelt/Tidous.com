import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { clock } from '../lib/format';
import { tr } from '../lib/i18n';
import { useSource } from '../lib/media';
import { Icon, IconButton, Mark, Menu, Spinner, toast } from '../ui/ui';

const SPOTS = [
  ['10%', '25%'],
  ['75%', '20%'],
  ['22%', '70%'],
  ['62%', '74%'],
];
const EVENTS = ['play', 'pause', 'timeupdate', 'progress', 'volumechange', 'ratechange', 'durationchange', 'ended', 'waiting', 'playing', 'canplay', 'seeked'];

/** Lecteur Tidous : commandes dessinées pour Tidous, plein écran compris. */
/**
 * `reel` : format vertical des Shorts ; sinon le format 16:9 des vidéos.
 * `start` : seconde où reprendre ; `onPosition` reçoit où en est la lecture, pour y revenir plus tard.
 */
export function Player({ url, viewer, author, reel, start, onPosition, onDownload }: { url: string; viewer?: string; author?: string; reel?: boolean; start?: number; onPosition?: (seconds: number) => void; onDownload?: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const hide = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tap = useRef<{ time: number; timer?: ReturnType<typeof setTimeout> }>({ time: 0 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [shown, setShown] = useState(true);
  const [waiting, setWaiting] = useState(false);
  // Plein écran dessiné par la page quand le navigateur ne le permet pas (iPhone).
  const [full, setFull] = useState(false);
  useSource(video, url, () => setState('failed'));
  const resume = useRef(start ?? 0);
  const report = useRef(onPosition);
  report.current = onPosition;

  // La position est envoyée toutes les 10 s de lecture, à la pause et en quittant la page.
  useEffect(() => {
    const element = video.current!;
    let sent = -1;
    const send = () => {
      const seconds = Math.floor(element.currentTime);
      // Rien tant que la lecture n'a pas commencé : la position connue ne doit pas être remise à zéro.
      if (!element.played.length || seconds === sent) return;
      sent = seconds;
      report.current?.(seconds);
    };
    const played = () => Math.abs(element.currentTime - sent) >= 10 && send();
    element.addEventListener('timeupdate', played);
    element.addEventListener('pause', send);
    window.addEventListener('pagehide', send);
    return () => {
      send();
      element.removeEventListener('timeupdate', played);
      element.removeEventListener('pause', send);
      window.removeEventListener('pagehide', send);
    };
  }, []);

  useEffect(() => {
    const element = video.current!;
    const changed = (event: Event) => {
      if (event.type === 'waiting') setWaiting(true);
      if (event.type === 'playing' || event.type === 'canplay') setWaiting(false);
      redraw(0);
    };
    for (const name of EVENTS) element.addEventListener(name, changed);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      for (const name of EVENTS) element.removeEventListener(name, changed);
      document.removeEventListener('fullscreenchange', changed);
      clearTimeout(hide.current);
      clearTimeout(tap.current.timer);
    };
  }, []);

  const element = video.current;
  const playing = !!element && !element.paused && !element.ended;
  const duration = element && Number.isFinite(element.duration) ? element.duration : 0;
  const position = element?.currentTime ?? 0;
  const loaded = element?.buffered.length ? element.buffered.end(element.buffered.length - 1) : 0;
  const fullscreen = full || (!!box.current && document.fullscreenElement === box.current);
  const visible = shown || !playing;

  /** Les commandes s'effacent après 3 s de lecture. */
  const show = () => {
    clearTimeout(hide.current);
    setShown(true);
    hide.current = setTimeout(() => !video.current?.paused && setShown(false), 3000);
  };
  const toggle = () => {
    const player = video.current!;
    if (player.paused || player.ended) void player.play().catch(() => {});
    else player.pause();
    show();
  };
  const jump = (seconds: number) => {
    video.current!.currentTime = Math.min(Math.max(0, position + seconds), duration);
    show();
  };
  // Un appui : afficher ou masquer. Deux appuis : reculer ou avancer de 10 s.
  const touch = (step: number) => {
    const now = Date.now();
    clearTimeout(tap.current.timer);
    if (now - tap.current.time < 300) {
      tap.current.time = 0;
      return jump(step);
    }
    tap.current = { time: now, timer: setTimeout(() => (visible && playing ? setShown(false) : show()), 300) };
  };
  const toggleFullscreen = async () => {
    if (fullscreen) {
      setFull(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      screen.orientation?.unlock?.();
      return;
    }
    try {
      await box.current!.requestFullscreen();
      if (video.current!.videoWidth > video.current!.videoHeight) await (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => {});
    } catch {
      setFull(true);
    }
  };
  const seek = (event: PointerEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    video.current!.currentTime = duration * Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    show();
  };

  const ratio = (value: number) => `${duration ? Math.min(1, value / duration) * 100 : 0}%`;
  const spot = SPOTS[Math.floor(position / 10) % SPOTS.length]!;

  return (
    <div class={reel ? 'player-box reel' : 'player-box'}>
      <div ref={box} class={`player${full ? ' full' : ''}`} onPointerMove={(e) => e.pointerType === 'mouse' && show()} onContextMenu={(e) => e.preventDefault()}>
        <video
          ref={video}
          playsInline
          preload="metadata"
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          disableRemotePlayback
          onLoadedMetadata={() => {
            setState('ready');
            if (!resume.current) return;
            video.current!.currentTime = resume.current;
            toast(tr('Reprise à {0}', [clock(resume.current)]));
            resume.current = 0;
          }}
          onError={() => setState('failed')}
        />
        {state !== 'ready' ? (
          <div class="center" style={{ position: 'absolute', inset: 0 }}>
            {state === 'failed' ? <p>{tr('Lecture impossible sur cet appareil.')}</p> : <Spinner />}
          </div>
        ) : (
          <>
            {/* Le pseudo reste sur l'image elle-même, pas sur les bandes noires autour. */}
            {author && (
              <span class="frame" style={{ '--ar': element && element.videoHeight ? element.videoWidth / element.videoHeight : 16 / 9 }}>
                <Mark />
                <span class="by">{`@${author}`}</span>
              </span>
            )}
            {/* Le nom change de place toutes les 10 s pour ne pas pouvoir être rogné. */}
            {viewer && <span class="viewer" style={{ left: spot[0], top: spot[1] }}>{`@${viewer}`}</span>}
            <div class="zones">
              <button type="button" tabIndex={-1} aria-hidden onClick={() => touch(-10)} />
              <button type="button" tabIndex={-1} aria-hidden onClick={() => touch(10)} />
            </div>
            {waiting && <Spinner />}
            {visible && (
              <>
                <div class="middle">
                  <IconButton icon="replay_10" size={34} label={tr('Reculer de 10 secondes')} onClick={() => jump(-10)} />
                  <IconButton class="main" icon={element?.ended ? 'replay' : playing ? 'pause' : 'play_arrow'} size={38} label={playing ? tr('Pause') : tr('Lire')} onClick={toggle} />
                  <IconButton icon="forward_10" size={34} label={tr('Avancer de 10 secondes')} onClick={() => jump(10)} />
                </div>
                <div class="controls">
                  <div
                    class="seek"
                    role="slider"
                    tabIndex={0}
                    aria-label={tr('Position')}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(duration)}
                    aria-valuenow={Math.round(position)}
                    aria-valuetext={clock(position)}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      seek(e);
                    }}
                    onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seek(e)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') jump(-10);
                      if (e.key === 'ArrowRight') jump(10);
                    }}
                  >
                    <span class="track" />
                    <span class="loaded" style={{ width: ratio(loaded) }} />
                    <span class="played" style={{ width: ratio(position) }} />
                    <span class="knob" style={{ left: ratio(position) }} />
                  </div>
                  <div class="row">
                    <span class="time">{`${clock(position)} / ${clock(duration)}`}</span>
                    <IconButton icon={element?.muted || element?.volume === 0 ? 'volume_off' : 'volume_up'} label={element?.muted ? tr('Activer le son') : tr('Couper le son')} onClick={() => (video.current!.muted = !video.current!.muted)} />
                    <IconButton
                      icon={element?.loop ? 'repeat_on' : 'repeat'}
                      label={tr('Lire en boucle')}
                      onClick={() => {
                        video.current!.loop = !video.current!.loop;
                        redraw(0);
                      }}
                    />
                    <Menu
                      class="speed"
                      label={tr('Vitesse')}
                      trigger={`×${element?.playbackRate ?? 1}`}
                      items={[0.5, 1, 1.25, 1.5, 2].map((s) => ({ label: `×${s}`, checked: element?.playbackRate === s, onSelect: () => (video.current!.playbackRate = s) }))}
                    />
                    {onDownload && (
                      <IconButton
                        icon="download"
                        label={tr('Télécharger la vidéo')}
                        onClick={() => {
                          // On quitte le plein écran d'abord : la page d'abonnement s'ouvrirait sinon derrière.
                          if (fullscreen) void toggleFullscreen();
                          onDownload();
                        }}
                      />
                    )}
                    <IconButton icon={fullscreen ? 'fullscreen_exit' : 'fullscreen'} label={fullscreen ? tr('Quitter le plein écran') : tr('Plein écran')} onClick={() => void toggleFullscreen()} />
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export const PlayerPlaceholder = () => (
  <div style={{ aspectRatio: '16 / 9' }}>
    <div class="art" style={{ borderRadius: '16px', background: 'linear-gradient(135deg, #240046, #7B2CBF)' }}>
      <span class="art-icon">
        <Icon name="hourglass_empty" size={48} />
      </span>
    </div>
  </div>
);
