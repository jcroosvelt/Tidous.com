import { useEffect, useRef, useState } from 'preact/hooks';
import type { Track } from 'livekit-client';
import { tr } from '../lib/i18n';
import { RoomSession, type RoomState } from '../lib/rooms';
import { useSignal } from '../lib/store';
import type { IconName } from '../ui/icons';
import { Button, Icon, IconButton } from '../ui/ui';

/** Une session par écran, fermée quand on le quitte. */
export function useRoom(): [RoomSession, RoomState] {
  const [session] = useState(() => new RoomSession());
  useEffect(() => () => session.dispose(), [session]);
  return [session, useSignal(session.state)];
}

export function RoundButton({ icon, label, color, onClick }: { icon: IconName; label: string; color?: string; onClick: () => void }) {
  return <IconButton class="room-button" style={color ? { background: color } : undefined} icon={icon} label={label} onClick={onClick} />;
}

/** Micro, caméra et bascule avant/arrière. */
export function MediaButtons({ session, state }: { session: RoomSession; state: RoomState }) {
  return (
    <>
      <RoundButton icon={state.microphone ? 'mic' : 'mic_off'} label={state.microphone ? tr('Couper le micro') : tr('Activer le micro')} onClick={() => void session.toggleMicrophone()} />
      <RoundButton icon={state.camera ? 'videocam' : 'videocam_off'} label={state.camera ? tr('Couper la caméra') : tr('Activer la caméra')} onClick={() => void session.toggleCamera()} />
      <RoundButton icon="cameraswitch" label={tr('Changer de caméra')} onClick={() => void session.flipCamera()} />
    </>
  );
}

/** Une image vidéo, ou une icône quand la caméra est coupée. */
export function VideoView({ track, mirror, class: extra = '' }: { track: Track | null; mirror?: boolean; class?: string }) {
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = element.current;
    if (!track || !video) return;
    track.attach(video);
    return () => void track.detach(video);
  }, [track]);
  return (
    <div class={`room-video ${extra}`}>
      {track ? <video ref={element} class={mirror ? 'mirror' : ''} autoPlay playsInline muted /> : <Icon name="videocam_off" size={40} />}
    </div>
  );
}

/** Ce qui ne va pas : connexion, réseau faible, permissions, son bloqué par le navigateur. */
export function RoomStatus({ session, state }: { session: RoomSession; state: RoomState }) {
  const text =
    state.failure === 'network' ? tr('Connexion impossible. Vérifiez votre réseau et réessayez.')
    : state.failure === 'media' ? tr('Autorisez la caméra et le micro pour être vu et entendu.')
    : state.connecting ? tr('Connexion…')
    : state.weak ? tr('Réseau faible')
    : null;
  return (
    <div class="room-status" role="status">
      {text && <span class="pill">{text}</span>}
      {!state.connecting && state.needsSound && (
        <Button icon="volume_up" onClick={() => session.startSound()}>
          {tr('Activer le son')}
        </Button>
      )}
    </div>
  );
}
