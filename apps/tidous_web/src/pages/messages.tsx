import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { safetyCode, type Identity } from '../lib/e2ee';
import { tr } from '../lib/i18n';
import {
  containsLink, conversations, loadAudio, loadKey, maskLinks, RecipientNotReady, resetKey, restoreKey, saveKey, sendAudio, sendMessage, thread,
  type Content, type Message, type MessagingKey, type Thread,
} from '../lib/messaging';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useModules } from '../lib/rooms';
import { commentReasons } from '../components/comments';
import { NavBar } from '../components/nav';
import { emoticons, Sticker, stickers } from '../components/stickers';
import { AppBar, Avatar, BackButton, Button, Center, Field, Icon, IconButton, Loaded, Menu, Modal, Spinner, Tile, toast } from '../ui/ui';
import { startCall } from './calls';
import { run } from './library';

/** N'ouvre la messagerie qu'une fois la clé sauvegardée, ou retrouvée sur un nouvel appareil. */
function KeyGate({ user, children }: { user: Profile; children: (identity: Identity) => ComponentChildren }) {
  const key = useQuery(`e2ee:${user.id}`, () => loadKey(user.id));
  if (key.data?.status === 'ready') return <>{children(key.data.identity)}</>;
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Messages')} />
      <Loaded query={key}>{(data) => <PasswordForm key={data.status} user={user} state={data} />}</Loaded>
    </div>
  );
}

function PasswordForm({ user, state }: { user: Profile; state: MessagingKey }) {
  const setup = state.status === 'needsPassword';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const submit = async () => {
    const problem = password.length < 8 ? tr('8 caractères au moins.') : setup && password !== confirm ? tr('Les deux mots de passe sont différents.') : null;
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      if (state.status === 'needsPassword') await saveKey(user.id, state.identity, password);
      else if (state.status === 'locked' && !(await restoreKey(user.id, state.backup, password))) setError(tr('Mot de passe incorrect.'));
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };
  return (
    <main style={{ display: 'contents' }}>
      <form
        class="content screen watch form keygate"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Icon name="lock_outline" size={48} color="var(--pink)" />
        <h2>{setup ? tr('Protégez vos conversations') : tr('Retrouvez vos conversations')}</h2>
        <p class="muted">
          {setup
            ? tr('Choisissez un mot de passe de messagerie. Il vous servira à relire vos messages sur un nouveau téléphone. Tidous ne le connaît pas et ne peut pas le retrouver.')
            : tr('Entrez votre mot de passe de messagerie pour relire vos messages sur cet appareil.')}
        </p>
        <Field label={tr('Mot de passe de messagerie')} type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={password} error={error} onInput={(e) => {
          setPassword(e.currentTarget.value);
          setError(null);
        }} />
        {setup && <Field label={tr('Confirmez le mot de passe')} type="password" autoComplete="new-password" value={confirm} onInput={(e) => setConfirm(e.currentTarget.value)} />}
        <Button block type="submit" disabled={busy}>
          {busy ? tr('Un instant…') : setup ? tr('Activer') : tr('Retrouver mes messages')}
        </Button>
        {!setup && (
          <Button variant="text" disabled={busy} onClick={() => setForgetting(true)}>
            {tr('J’ai oublié ce mot de passe')}
          </Button>
        )}
        {forgetting && (
          <Modal dialog label={tr('Repartir de zéro ?')} onClose={() => setForgetting(false)}>
            <h3>{tr('Repartir de zéro ?')}</h3>
            <p>{tr('Vos anciens messages ne pourront plus être lus, sur aucun téléphone.')}</p>
            <div class="modal-actions">
              <Button variant="text" onClick={() => setForgetting(false)}>
                {tr('Annuler')}
              </Button>
              <Button
                onClick={() => {
                  setForgetting(false);
                  resetKey(user.id);
                }}
              >
                {tr('Repartir de zéro')}
              </Button>
            </div>
          </Modal>
        )}
      </form>
    </main>
  );
}

const hour = (iso: string) => {
  const at = new Date(iso);
  return `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
};

export function ConversationsPage({ user }: { user: Profile }) {
  return <KeyGate user={user}>{(identity) => <Conversations identity={identity} />}</KeyGate>;
}

function Conversations({ identity }: { identity: Identity }) {
  const query = useQuery(`conversations:${identity.deviceId}`, () => conversations(identity));
  // La connexion temps réel annonce les nouveaux messages ; ceci la remplace si elle manque.
  useEffect(() => {
    const timer = setInterval(() => invalidate('conversations:'), 20_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Messages')} />
      <main class="content screen watch">
        <Loaded query={query}>
          {(items) =>
            items.length === 0 ? (
              <Center>{tr('Aucun message.\nOuvrez la chaîne d’une personne pour lui écrire.')}</Center>
            ) : (
              items.map((c) => (
                <Tile
                  key={c.id}
                  class={c.unread > 0 ? 'unread' : ''}
                  leading={<Avatar name={c.displayName} username={c.username} radius={24} />}
                  title={c.displayName}
                  subtitle={c.last}
                  trailing={c.unread > 0 ? <span class="badge">{c.unread}</span> : undefined}
                  onClick={() => go(`/messages/${c.id}`)}
                />
              ))
            )
          }
        </Loaded>
      </main>
      <NavBar signedIn />
    </div>
  );
}

export function ChatPage({ id, user }: { id: string; user: Profile }) {
  return <KeyGate user={user}>{(identity) => <Chat id={id} user={user} identity={identity} />}</KeyGate>;
}

function Chat({ id, user, identity }: { id: string; user: Profile; identity: Identity }) {
  const limit = useRef(100);
  const query = useQuery(`thread:${id}:${identity.deviceId}`, () => thread(id, identity, limit.current));
  const video = useModules()?.video;
  const [code, setCode] = useState<string | null>(null);
  const [reporting, setReporting] = useState<Message | null>(null);
  const to = query.data;
  const bottom = useRef<HTMLDivElement>(null);
  const last = to?.items.at(-1)?.id;
  useEffect(() => {
    const timer = setInterval(() => invalidate(`thread:${id}`), 20_000);
    return () => {
      clearInterval(timer);
      invalidate('conversations:');
    };
  }, [id]);
  // Un nouveau message : la liste descend jusqu'à lui.
  useEffect(() => bottom.current?.scrollIntoView({ block: 'end' }), [last]);

  /** Envoie et rend vrai si le message est parti. */
  const deliver = async (send: (to: Thread) => Promise<void>) => {
    if (!to) return false;
    try {
      await send(to);
      invalidate(`thread:${id}`);
      return true;
    } catch (e) {
      toast(e instanceof RecipientNotReady ? tr('{0} doit d’abord rouvrir Tidous pour recevoir des messages chiffrés.', [to.displayName]) : errorMessage(e));
      return false;
    }
  };

  const options = to
    ? [
        { label: tr('Code de sécurité'), onSelect: () => void safetyCode(to.devices).then(setCode) },
        {
          label: to.iBlocked ? tr('Débloquer') : tr('Bloquer'),
          onSelect: () => void run(() => api(to.iBlocked ? 'DELETE' : 'PUT', `/v1/users/${to.userId}/block`)).then(() => invalidate(`thread:${id}`)),
        },
      ]
    : [];

  return (
    <div class="screen chat">
      <AppBar
        leading={<BackButton />}
        title={
          to && (
            <button type="button" class="chat-head" onClick={() => go(`/c/${to.username}`)}>
              <Avatar name={to.displayName} username={to.username} />
              <span>{to.displayName}</span>
            </button>
          )
        }
        actions={
          to && (
            <>
              {video && <IconButton icon="videocam" label={tr('Appel vidéo')} onClick={() => void startCall(to.username)} />}
              <Menu label={tr('Options')} trigger={<Icon name="more_vert" />} items={options} />
            </>
          )
        }
      />
      {!to ? (
        <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>
      ) : (
        <>
          <p class="e2ee-note">{tr('Messages chiffrés de bout en bout : Tidous ne peut pas les lire.')}</p>
          <main class="bubbles">
            {to.more && (
              <Button
                variant="text"
                onClick={() => {
                  limit.current += 100;
                  invalidate(`thread:${id}`);
                }}
              >
                {tr('Voir les messages précédents')}
              </Button>
            )}
            {to.items.map((m) => (
              <div key={m.id} class={m.mine ? 'line mine' : 'line'}>
                {!m.mine && <Avatar name={to.displayName} username={to.username} radius={14} />}
                <Bubble conversation={id} message={m} onReport={m.mine ? undefined : () => setReporting(m)} />
                <small>{hour(m.at)}</small>
                {m.mine && <Icon name={m.read ? 'done_all' : 'done'} size={14} color={m.read ? '#2F9BFF' : 'var(--muted)'} />}
              </div>
            ))}
            <div ref={bottom} />
          </main>
          {to.blocked ? (
            <p class="chat-closed">{tr('Vous ne pouvez plus vous écrire.')}</p>
          ) : to.gone ? (
            <p class="chat-closed">{tr('Ce compte n’est plus disponible.')}</p>
          ) : !to.canWrite ? (
            <div class="chat-closed">
              <p>{tr('Seuls les abonnés de {0} peuvent lui écrire.', [to.displayName])}</p>
              <Button variant="text" onClick={() => go(`/c/${to.username}`)}>
                {tr('Voir sa chaîne')}
              </Button>
            </div>
          ) : (
            <Composer
              onSend={(content) => deliver((to) => sendMessage(id, to, user.id, identity, content))}
              onAudio={(bytes, mime, seconds) => deliver((to) => sendAudio(id, to, user.id, identity, bytes, mime, seconds))}
            />
          )}
        </>
      )}
      {code !== null && to && (
        <Modal dialog label={tr('Code de sécurité')} onClose={() => setCode(null)}>
          <h3>{tr('Code de sécurité')}</h3>
          <p class="pre">{tr('{0}\n\nComparez ce code avec {1}, de vive voix. S’il est identique, personne ne s’est glissé entre vous. Il change quand l’un de vous utilise un nouvel appareil.', [code, to.displayName])}</p>
          <div class="modal-actions">
            <Button onClick={() => setCode(null)}>{tr('Fermer')}</Button>
          </div>
        </Modal>
      )}
      {reporting && <ReportSheet conversation={id} message={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}

/** Signaler joint le texte déchiffré : la personne le sait avant d'envoyer. */
function ReportSheet({ conversation, message, onClose }: { conversation: string; message: Message; onClose: () => void }) {
  const c = message.content;
  const excerpt = !c ? '' : c.type === 'sticker' ? `[sticker ${c.sticker}]` : c.type === 'audio' ? '[message vocal]' : c.text;
  const send = async (reason: string) => {
    onClose();
    if (await run(() => api('POST', `/v1/conversations/${conversation}/messages/${message.id}/reports`, { reason, excerpt: excerpt.slice(0, 2000) }))) toast(tr('Signalement envoyé. Merci.'));
  };
  return (
    <Modal label={tr('Signaler')} onClose={onClose}>
      <p class="muted">{tr('Signaler ce message. Son texte sera envoyé à l’équipe, qui pourra le lire.')}</p>
      {Object.entries(commentReasons).map(([key, label]) => (
        <Tile key={key} title={tr(label)} onClick={() => void send(key)} />
      ))}
    </Modal>
  );
}

/** Appui long ou clic droit sur le message d'une autre personne : le signaler. */
function Bubble({ conversation, message, onReport }: { conversation: string; message: Message; onReport?: () => void }) {
  const press = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => clearTimeout(press.current);
  useEffect(() => stop, []);
  const content = message.content;
  const events = onReport
    ? {
        tabIndex: 0,
        title: tr('Signaler'),
        onContextMenu: (e: Event) => {
          e.preventDefault();
          stop();
          onReport();
        },
        // iOS n'annonce pas l'appui long : on le compte.
        onPointerDown: () => void (press.current = setTimeout(onReport, 600)),
        onPointerUp: stop,
        onPointerLeave: stop,
        onPointerCancel: stop,
        onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && e.target === e.currentTarget && onReport(),
      }
    : {};
  if (content?.type === 'sticker')
    return (
      <span class="sticker-line" {...events}>
        <Sticker id={content.sticker} />
      </span>
    );
  return (
    <span class="bubble" {...events}>
      {content?.type === 'audio' ? <AudioBubble conversation={conversation} content={content} /> : content ? maskLinks(content.text) : <em>{tr('Illisible sur cet appareil')}</em>}
    </span>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Message vocal : déchiffré sur l'appareil au moment de l'écouter. */
function AudioBubble({ conversation, content }: { conversation: string; content: Content & { type: 'audio' } }) {
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLAudioElement | null>(null);
  useEffect(
    () => () => {
      player.current?.pause();
      if (player.current) URL.revokeObjectURL(player.current.src);
    },
    [],
  );
  const toggle = async () => {
    try {
      if (playing) {
        player.current!.pause();
        player.current!.currentTime = 0;
        return setPlaying(false);
      }
      if (!player.current) {
        player.current = new Audio(URL.createObjectURL(await loadAudio(conversation, content)));
        player.current.onended = () => setPlaying(false);
      }
      await player.current.play();
      setPlaying(true);
    } catch (e) {
      // Certains navigateurs refusent la première lecture après le téléchargement : un second appui suffit.
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) toast(errorMessage(e));
    }
  };
  return (
    <span class="audio">
      <IconButton icon={playing ? 'stop_circle' : 'play_circle'} size={30} label={playing ? tr('Arrêter') : tr('Écouter le message vocal')} onClick={() => void toggle()} />
      <Icon name="graphic_eq" />
      <span>{clock(content.seconds)}</span>
    </span>
  );
}

const maxSeconds = 120;

/** Zone de saisie : texte, émoticônes, stickers et message vocal. Aucun média ni lien. */
function Composer({ onSend, onAudio }: { onSend: (content: Content) => Promise<boolean>; onAudio: (bytes: ArrayBuffer, mime: string, seconds: number) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [panel, setPanel] = useState<'emoji' | 'sticker' | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const busy = useRef(false);
  // L'enregistrement en cours : sa fin dit s'il faut l'envoyer ou le jeter.
  const stopper = useRef<((send: boolean) => void) | null>(null);
  useEffect(() => () => stopper.current?.(false), []);

  const sendText = async () => {
    const value = text.trim();
    if (!value || busy.current) return;
    if (containsLink(value)) return toast(tr('Les liens ne sont pas autorisés dans la messagerie.'));
    busy.current = true;
    if (await onSend({ type: 'text', text: value })) setText('');
    busy.current = false;
  };

  const record = async () => {
    if (stopper.current || busy.current) return;
    busy.current = true;
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        return toast(tr('Autorisez le micro pour envoyer un message vocal.'));
      }
      // AAC d'abord : tous les appareils le lisent.
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 24_000 });
      const parts: Blob[] = [];
      let seconds = 0;
      const clockTimer = setInterval(() => {
        setRecording(++seconds);
        if (seconds >= maxSeconds) stopper.current?.(true);
      }, 1000);
      let send = false;
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!send) return;
        const mime = recorder.mimeType.split(';')[0] || 'audio/webm';
        void new Blob(parts, { type: mime })
          .arrayBuffer()
          .then((bytes) => onAudio(bytes, mime, Math.max(1, seconds)))
          .catch(() => toast(tr('Le message vocal n’est pas parti.')));
      };
      stopper.current = (keep) => {
        send = keep;
        stopper.current = null;
        clearInterval(clockTimer);
        setRecording(null);
        recorder.stop();
      };
      recorder.start();
      setPanel(null);
      setRecording(0);
    } catch {
      toast(tr('Impossible d’enregistrer sur cet appareil.'));
    } finally {
      busy.current = false;
    }
  };

  return (
    <footer class="chat-composer">
      {recording !== null ? (
        <div class="chat-composer-row">
          <IconButton icon="delete_outline" label={tr('Annuler')} onClick={() => stopper.current?.(false)} />
          <Icon name="mic" color="var(--pink)" />
          <span class="grow">{tr('Enregistrement {0}', [clock(recording)])}</span>
          <IconButton class="round" icon="send" label={tr('Envoyer le message vocal')} onClick={() => stopper.current?.(true)} />
        </div>
      ) : (
        <form
          class="chat-composer-row"
          onSubmit={(e) => {
            e.preventDefault();
            void sendText();
          }}
        >
          <IconButton icon={panel ? 'keyboard' : 'emoji_emotions_outlined'} label={tr('Émoticônes et stickers')} onClick={() => setPanel(panel ? null : 'emoji')} />
          <input class="input grow" aria-label={tr('Écrire un message…')} placeholder={tr('Écrire un message…')} maxLength={1000} autoComplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} />
          {text.trim() ? <IconButton class="round" icon="send" label={tr('Envoyer')} onClick={() => void sendText()} /> : <IconButton class="round" icon="mic" label={tr('Message vocal')} onClick={() => void record()} />}
        </form>
      )}
      {panel && recording === null && (
        <div class="picker">
          <div class="tabs" role="tablist">
            {(['emoji', 'sticker'] as const).map((tab) => (
              <button type="button" role="tab" key={tab} aria-selected={panel === tab} class={panel === tab ? 'active' : ''} onClick={() => setPanel(tab)}>
                {tab === 'emoji' ? tr('Émoticônes') : tr('Stickers')}
              </button>
            ))}
          </div>
          <div class={panel === 'emoji' ? 'emoji-grid' : 'sticker-grid'}>
            {panel === 'emoji'
              ? emoticons.map((e) => (
                  <button type="button" key={e} onClick={() => setText((value) => value + e)}>
                    {e}
                  </button>
                ))
              : Object.keys(stickers).map((id) => (
                  <button
                    type="button"
                    key={id}
                    onClick={() => {
                      setPanel(null);
                      void onSend({ type: 'sticker', sticker: id });
                    }}
                  >
                    <Sticker id={id} size={78} />
                  </button>
                ))}
          </div>
        </div>
      )}
    </footer>
  );
}
