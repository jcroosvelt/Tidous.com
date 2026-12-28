import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

const path = (url: string) => url.split('?')[0]!;
export const isPicture = (url: string) => /\.(jpe?g|png|webp)$/i.test(path(url));

/** Le même média sous un nouveau lien signé : on ne recharge pas, sinon la lecture repartirait du début. */
export const sameMedia = (url: string) => url.replace(/\/bcdn_token=[^/]+/, '').replace(/[?&](sig|exp|u|token|expires)=[^&]*/g, '');

/**
 * Donne la vidéo à l'élément `<video>`. La diffusion par segments (HLS) de l'hébergeur vidéo est lue telle
 * quelle par Safari ; ailleurs, la bibliothèque hls.js est chargée à la demande.
 */
export function useSource(video: RefObject<HTMLVideoElement | null>, url: string | null, onError: () => void) {
  const failed = useRef(onError);
  failed.current = onError;
  const id = url ? sameMedia(url) : null;
  useEffect(() => {
    const element = video.current;
    if (!element || !url) return;
    if (!path(url).endsWith('.m3u8') || element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = url;
      return () => {
        element.removeAttribute('src');
        element.load();
      };
    }
    let gone = false;
    let player: { destroy(): void } | undefined;
    import('hls.js/light')
      .then(({ default: Hls }) => {
        if (gone) return;
        if (!Hls.isSupported()) return failed.current();
        const hls = new Hls();
        hls.on(Hls.Events.ERROR, (_, data) => data.fatal && failed.current());
        hls.loadSource(url);
        hls.attachMedia(element);
        player = hls;
      })
      .catch(() => failed.current());
    return () => {
      gone = true;
      player?.destroy();
    };
  }, [id]);
}
