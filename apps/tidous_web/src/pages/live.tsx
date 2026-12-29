import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { back, go } from '../lib/router';
import { liveReasons, useModules, type RoomAccess } from '../lib/rooms';
import { useCreator } from '../lib/video';
import { NavBar } from '../components/nav';
import { MediaButtons, RoomStatus, RoundButton, useRoom, VideoView } from '../components/room';
import { AppBar, Avatar, BackButton, Button, Center, Check, Chips, Icon, IconButton, Loaded, Modal, Spinner, Tile, toast } from '../ui/ui';
import { run } from './library';
import { usePerformers } from './publish';

type LiveItem = { id: string; title: string; author: string; access: string; viewers: number; locked: boolean; mine: boolean };
type LiveAccess = RoomAccess & { title: string; author: string; host: boolean };

/** Accès reçu au lancement d'un direct, repris par la salle : le jeton ne passe pas par l'adresse. */
const started = new Map<string, LiveAccess>();

export function LiveListPage() {
  const modules = useModules();
  const creator = useCreator(true);
  const lives = useQuery(modules?.live ? 'lives' : null, () => api<{ items: LiveItem[] }>('GET', '/v1/communication/live'));
  const [starting, setStarting] = useState(false);
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('En direct')} actions={<IconButton icon="refresh" label={tr('Actualiser')} onClick={() => invalidate('lives')} />} />
      <main class="content screen watch">
        {!modules ? (
          <Center>
            <Spinner />
          </Center>
        ) : !modules.live ? (
          <Center>{tr('Cette fonction n’est pas encore disponible.')}</Center>
        ) : (
          <Loaded query={lives}>
            {({ items }) =>
              items.length === 0 ? (
                <Center>{tr('Aucun direct en cours.')}</Center>
              ) : (
                items.map((live) => (
                  <div class="card" key={live.id}>
                    <Tile
                      leading={<Avatar name={live.author} username={live.author} radius={22} />}
                      title={live.title}
                      subtitle={[`@${live.author}`, tr(live.viewers > 1 ? '{0} spectateurs' : '{0} spectateur', [live.viewers]), ...(live.access === 'subscribers' ? [tr('Abonnés')] : [])].join(' · ')}
                      trailing={<Icon name={live.locked ? 'lock' : 'sensors'} color="var(--pink)" />}
                      onClick={() => go(live.locked ? `/c/${live.author}` : `/direct/${live.id}`)}
                    />
                  </div>
                ))
              )
            }
          </Loaded>
        )}
      </main>
      {creator && modules?.live && (
        <Button class="fab above-nav" icon="sensors" onClick={() => setStarting(true)}>
          {tr('Lancer un direct')}
        </Button>
      )}
      {starting && <StartLive onClose={() => setStarting(false)} />}
      <NavBar signedIn />
    </div>
  );
}

/** Ce qu'il faut pour lancer un direct : titre, public, personnes filmées, droits. */
function StartLive({ onClose }: { onClose: () => void }) {
  const others = usePerformers().data?.items.filter((p) => !p.isSelf && p.status === 'verified') ?? [];
  const [title, setTitle] = useState('');
  const [access, setAccess] = useState<'free' | 'subscribers'>('free');
  const [performers, setPerformers] = useState<string[]>([]);
  const [attest, setAttest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = attest && !busy && title.trim().length >= 3;
  const start = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const live = await api<LiveAccess>('POST', '/v1/communication/live', { title: title.trim(), access, performerIds: performers, attestRights: true });
      started.set(live.id, live);
      onClose();
      go(`/direct/${live.id}`);
    } catch (e) {
      setBusy(false);
      setError(errorMessage(e));
    }
  };
  return (
    <Modal label={tr('Lancer un direct')} onClose={onClose}>
      <form
        class="form"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <label class="field">
          <span>{tr('Titre du direct')}</span>
          <input maxLength={120} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        </label>
        <Chips label={tr('Lancer un direct')} value={access} options={[['free', tr('Gratuit')], ['subscribers', tr('Abonnés')]]} onChange={setAccess} />
        {others.length > 0 && (
          <>
            <p>{tr('Autres personnes à l’image')}</p>
            {others.map((p) => (
              <Check key={p.id} title={p.legalName} checked={performers.includes(p.id)} onChange={(on) => setPerformers(on ? [...performers, p.id] : performers.filter((id) => id !== p.id))} />
            ))}
          </>
        )}
        <Check title={tr('J’atteste que toute personne à l’image est majeure, consentante et déclarée ci-dessus.')} checked={attest} onChange={setAttest} />
        {error && <p class="pink">{error}</p>}
        <Button block type="submit" icon="sensors" disabled={!ready}>
          {tr('Lancer un direct')}
        </Button>
      </form>
    </Modal>
  );
}

/** La salle d'un direct : l'auteur diffuse, les spectateurs regardent et écrivent. */
export function LiveRoomPage({ id }: { id: string }) {
  const [session, state] = useRoom();
  const [live, setLive] = useState<LiveAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sheet, setSheet] = useState<'report' | 'viewers' | null>(null);
  const host = useRef(false);
  const ended = useRef(false);
  const chat = useRef<HTMLDivElement>(null);
  const base = `/v1/communication/live/${id}`;

  useEffect(() => {
    let gone = false;
    let watch: ReturnType<typeof setInterval> | undefined;
    const enter = async () => {
      try {
        const entry = started.get(id) ?? (await api<LiveAccess>('POST', `${base}/join`));
        started.delete(id);
        host.current = entry.host;
        // Parti pendant l'attente : l'auteur ne laisse pas un direct ouvert derrière lui.
        if (gone) return void (entry.host && api('POST', `${base}/end`).catch(() => {}));
        setLive(entry);
        await session.connect(entry, entry.host);
        // L'auteur interroge son direct : le serveur applique alors les exclusions.
        if (!gone && entry.host) watch = setInterval(() => void api('GET', base).catch(() => {}), 5000);
      } catch (e) {
        if (!gone) setError(errorMessage(e));
      }
    };
    void enter();
    return () => {
      gone = true;
      clearInterval(watch);
      // L'auteur qui quitte l'écran met fin au direct.
      if (host.current && !ended.current) void api('POST', `${base}/end`).catch(() => {});
      invalidate('lives');
    };
  }, [id, base, session]);
  useEffect(() => void (chat.current && (chat.current.scrollTop = chat.current.scrollHeight)), [state.messages]);

  const end = async () => {
    if (await run(() => api('POST', `${base}/end`))) {
      ended.current = true;
      back();
    }
  };
  const say = async () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    await run(() => api('POST', `${base}/chat`, { body }));
  };
  const report = async (reason: string) => {
    setSheet(null);
    if (await run(() => api('POST', `${base}/reports`, { reason }))) toast(tr('Merci, le signalement est envoyé.'));
  };

  if (!live)
    return (
      <div class="screen">
        <AppBar leading={<BackButton />} />
        <Center>{error ?? <Spinner />}</Center>
      </div>
    );
  return (
    <div class="room">
      <VideoView class="room-main" track={live.host ? state.local : state.remote} mirror={live.host} />
      <div class="room-overlay">
        <div class="room-top">
          <span class="pill live">{state.closed ? tr('Ce direct est terminé.') : tr('● EN DIRECT')}</span>
          <span class="pill">
            <Icon name="visibility" size={14} />
            {state.viewers.length}
          </span>
          <span class="grow" />
          {!live.host && !state.closed && <IconButton icon="flag_outlined" label={tr('Signaler')} onClick={() => setSheet('report')} />}
          <IconButton icon="close" label={tr('Fermer')} onClick={back} />
        </div>
        <strong class="room-title pre">{`${live.title}\n@${live.author}`}</strong>
        <RoomStatus session={session} state={state} />
        <div ref={chat} class="room-chat" aria-live="polite">
          <div>
            {state.messages.map((m, i) => (
              <p key={i}>
                <Avatar name={m.from} username={m.from} radius={14} />
                <span>
                  <strong>{m.from}</strong> {m.body}
                </span>
              </p>
            ))}
          </div>
        </div>
        {live.host && !state.closed && (
          <div class="room-controls">
            <MediaButtons session={session} state={state} />
            <RoundButton icon="group" label={tr('Spectateurs')} onClick={() => setSheet('viewers')} />
            <RoundButton icon="stop" label={tr('Terminer le direct')} color="#C1121F" onClick={() => void end()} />
          </div>
        )}
        {!state.closed && (
          <form
            class="room-input"
            onSubmit={(e) => {
              e.preventDefault();
              void say();
            }}
          >
            <input class="input grow" aria-label={tr('Écrire un message…')} placeholder={tr('Écrire un message…')} maxLength={300} autoComplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} />
            <IconButton class="round" icon="send" label={tr('Envoyer')} onClick={() => void say()} />
          </form>
        )}
      </div>
      {sheet === 'report' && (
        <Modal label={tr('Signaler')} onClose={() => setSheet(null)}>
          {Object.entries(liveReasons).map(([key, label]) => (
            <Tile key={key} title={tr(label)} onClick={() => void report(key)} />
          ))}
        </Modal>
      )}
      {sheet === 'viewers' && (
        <Modal label={tr('Spectateurs')} onClose={() => setSheet(null)}>
          {state.viewers.length === 0 && <Tile title={tr('Aucun spectateur.')} />}
          {state.viewers.map((name) => (
            <Tile
              key={name}
              title={`@${name}`}
              trailing={
                <IconButton
                  icon="person_remove_outlined"
                  label={tr('Exclure')}
                  onClick={() => {
                    setSheet(null);
                    void run(() => api('POST', `${base}/remove`, { username: name }));
                  }}
                />
              }
            />
          ))}
        </Modal>
      )}
    </div>
  );
}
