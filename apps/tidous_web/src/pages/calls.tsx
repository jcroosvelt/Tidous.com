import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { back, go, replace } from '../lib/router';
import { useModules, type RoomAccess } from '../lib/rooms';
import { MediaButtons, RoomStatus, RoundButton, useRoom, VideoView } from '../components/room';
import { AppBar, BackButton, Center, Icon, IconButton, Loaded, Spinner, Tile } from '../ui/ui';
import { run } from './library';

type Access = RoomAccess & { with: string };

/** L'appel ouvert, donné à l'écran d'appel : le jeton ne passe pas par l'adresse de la page. */
let current: { call: Access; outgoing: boolean } | null = null;

const open = async (path: string, body: unknown, outgoing: boolean) => {
  current = { call: await api<Access>('POST', path, body), outgoing };
  go('/appel');
};

/** Appelle `username` puis ouvre l'écran d'appel ; un refus du serveur s'affiche en bas. */
export const startCall = (username: string) => run(() => open('/v1/communication/calls', { username }, true));
export const answerCall = (id: string) => open(`/v1/communication/calls/${id}/answer`, undefined, false);
export const endCall = (id: string) => api('POST', `/v1/communication/calls/${id}/end`);

export function CallPage() {
  const [entry] = useState(() => current);
  // Une adresse ouverte sans appel (page rechargée) revient à l'historique.
  useEffect(() => {
    if (!entry) replace('/appels');
  }, [entry]);
  return entry ? <Call {...entry} /> : null;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Appel vidéo à deux. L'état (sonnerie, refus, fin) est suivi auprès du serveur. */
function Call({ call, outgoing }: { call: Access; outgoing: boolean }) {
  const [session, state] = useRoom();
  const [status, setStatus] = useState(outgoing ? 'ringing' : 'active');
  const [, tick] = useState(0);
  const live = useRef(status);
  live.current = status;
  const since = useRef(outgoing ? 0 : Date.now());
  const until = useRef(0);
  const open = status === 'ringing' || status === 'active';

  useEffect(() => {
    void session.connect(call, true);
    const follow = async () => {
      if (live.current !== 'ringing' && live.current !== 'active') return;
      try {
        const next = await api<{ status: string; secondsLeft: number | null }>('GET', `/v1/communication/calls/${call.id}`);
        if (next.secondsLeft != null) until.current = Date.now() + next.secondsLeft * 1000;
        if (next.status === 'active') since.current ||= Date.now();
        setStatus(next.status);
      } catch {
        // Réseau coupé : on réessaie au prochain tour.
      }
    };
    const timers = [setInterval(follow, 2000), setInterval(() => tick((n) => n + 1), 1000)];
    return () => {
      timers.forEach(clearInterval);
      current = null;
      // Quitter l'écran raccroche, quelle que soit la façon de sortir.
      if (live.current === 'ringing' || live.current === 'active') void endCall(call.id).catch(() => {});
      invalidate('calls');
    };
  }, [session, call]);

  useEffect(() => {
    if (open) return;
    const timer = setTimeout(back, 2000);
    return () => clearTimeout(timer);
  }, [open]);

  let label = status === 'declined' ? tr('Appel refusé') : status === 'missed' ? tr('Pas de réponse') : status === 'ended' ? tr('Appel terminé') : status === 'ringing' ? tr('Ça sonne…') : '';
  if (!label) {
    const elapsed = clock(Math.floor((Date.now() - (since.current || Date.now())) / 1000));
    label = until.current ? tr('{0} · reste {1}', [elapsed, clock(Math.max(0, Math.round((until.current - Date.now()) / 1000)))]) : elapsed;
  }

  return (
    <div class="room">
      <VideoView class="room-main" track={state.remote} />
      <div class="room-overlay">
        <strong class="room-title">{`@${call.with}`}</strong>
        <span class="room-title">{label}</span>
        <RoomStatus session={session} state={state} />
        <span class="grow" />
        <VideoView class="room-self" track={state.local} mirror />
        <div class="room-controls">
          <MediaButtons session={session} state={state} />
          <RoundButton icon="call_end" label={tr('Raccrocher')} color="#C1121F" onClick={back} />
        </div>
      </div>
    </div>
  );
}

type History = {
  due: { with: string; bought: boolean }[];
  items: { status: string; outgoing: boolean; with: string; at: string; seconds: number | null }[];
};

const when = (iso: string) => {
  const at = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(at.getDate())}/${two(at.getMonth() + 1)} ${at.getHours()}:${two(at.getMinutes())}`;
};

/** Les appels payés à faire et l'historique. */
export function CallsPage() {
  const modules = useModules();
  const query = useQuery(modules?.video ? 'calls' : null, () => api<History>('GET', '/v1/communication/calls'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Appels')} />
      <main class="content screen watch">
        {!modules ? (
          <Center>
            <Spinner />
          </Center>
        ) : !modules.video ? (
          <Center>{tr('Cette fonction n’est pas encore disponible.')}</Center>
        ) : (
          <Loaded query={query}>
            {({ due, items }) =>
              due.length + items.length === 0 ? (
                <Center>{tr('Aucun appel pour le moment.')}</Center>
              ) : (
                <>
                  {due.map((c) => (
                    <div class="card" key={`due-${c.with}-${c.bought}`}>
                      <Tile
                        leading={<Icon name="videocam_outlined" color="var(--pink)" />}
                        title={`@${c.with}`}
                        subtitle={c.bought ? tr('Appel payé, à faire') : tr('Vous a acheté un appel')}
                        trailing={<IconButton class="round" icon="videocam" label={tr('Appel vidéo')} onClick={() => void startCall(c.with)} />}
                      />
                    </div>
                  ))}
                  {items.map((c) => (
                    <Tile
                      key={`${c.at}-${c.with}`}
                      leading={<Icon name={c.outgoing ? 'call_made' : 'call_received'} color={c.status === 'missed' || c.status === 'declined' ? 'var(--pink)' : undefined} />}
                      title={`@${c.with}`}
                      subtitle={
                        c.status === 'missed' ? (c.outgoing ? tr('Pas de réponse') : tr('Appel manqué'))
                        : c.status === 'declined' ? tr('Appel refusé')
                        : c.seconds != null ? clock(c.seconds)
                        : tr('En cours')
                      }
                      trailing={<small class="muted">{when(c.at)}</small>}
                    />
                  ))}
                </>
              )
            }
          </Loaded>
        )}
      </main>
    </div>
  );
}
