import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { safetyCode, type Identity } from '../lib/e2ee';
import { language, tr } from '../lib/i18n';
import {
  containsLink, conversations, loadAudio, loadKey, maskLinks, preview, RecipientNotReady, resetKey, restoreKey, saveKey, sendAudio, sendMessage, thread, waveform,
  type Content, type Conversation, type Message, type MessagingKey, type Thread,
} from '../lib/messaging';
import silhouette from '@flutter/assets/images/silhouette.webp';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { Profile } from '../lib/session';
import { useModules } from '../lib/rooms';
import { commentReasons } from '../components/comments';
import { NavBar } from '../components/nav';
import { emoticons, Sticker, stickers } from '../components/stickers';
import { ReelIcon, type ReelIconName } from '../ui/reel-icons';
import { AppBar, Avatar, BackButton, Button, Center, Field, Icon, IconButton, Loaded, Menu, Modal, Spinner, Tile, toast } from '../ui/ui';
import { startCall } from './calls';
import { run } from './library';
import { useInbox, type NoticeCategory } from './notifications';

/** N'ouvre la messagerie qu'une fois la clé sauvegardée, ou retrouvée sur un nouvel appareil. */
function KeyGate({ user, back, children }: { user: Profile; back?: boolean; children: (identity: Identity) => ComponentChildren }) {
  const key = useQuery(`e2ee:${user.id}`, () => loadKey(user.id));
  if (key.data?.status === 'ready') return <>{children(key.data.identity)}</>;
  return (
    <>
      {back && <AppBar leading={<BackButton />} title={tr('Messages')} />}
      <Loaded query={key}>{(data) => <PasswordForm key={data.status} user={user} state={data} />}</Loaded>
    </>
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
        class="content form keygate"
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
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
};

/** Nombre de jours de calendrier entre `iso` et aujourd'hui. */
const daysAgo = (iso: string) => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** « 14:20 » aujourd'hui, puis « Hier », le jour de la semaine, et enfin la date. */
function moment(iso: string): string {
  const days = daysAgo(iso);
  if (days <= 0) return hour(iso);
  if (days === 1) return tr('Hier');
  const options: Intl.DateTimeFormatOptions = days < 7 ? { weekday: 'short' } : { day: '2-digit', month: '2-digit' };
  return capital(new Intl.DateTimeFormat(language.get(), options).format(new Date(iso)));
}

const dayLabel = (iso: string) => {
  const days = daysAgo(iso);
  if (days <= 0) return tr('Aujourd’hui');
  if (days === 1) return tr('Hier');
  return capital(new Intl.DateTimeFormat(language.get(), { day: 'numeric', month: 'long', ...(days > 300 && { year: 'numeric' }) }).format(new Date(iso)));
};

const shortcuts: [NoticeCategory, ReelIconName, string][] = [
  ['follows', 'person', 'Abonnés'],
  ['likes', 'like', 'j’aime'],
  ['comments', 'comment', 'Commentaires'],
  ['others', 'bell', 'Autres'],
];

/** Messages et notifications : les raccourcis en haut, les conversations dessous. */
export function ConversationsPage({ user }: { user: Profile }) {
  const unread = useInbox(true).data?.unreadKinds;
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  return (
    <div class="screen">
      <main class="inbox">
        <header class="inbox-head">
          <h1>{tr('Messages')}</h1>
          <button
            type="button"
            class="icon-btn"
            aria-label={tr('Rechercher')}
            title={tr('Rechercher')}
            aria-expanded={searching}
            onClick={() => {
              setSearching(!searching);
              setSearch('');
            }}
          >
            <ReelIcon name="search" size={25} />
          </button>
        </header>
        {searching && <input class="input inbox-search" type="search" autoFocus maxLength={60} placeholder={tr('Rechercher une conversation')} aria-label={tr('Rechercher une conversation')} value={search} onInput={(e) => setSearch(e.currentTarget.value)} />}
        <div class="inbox-shortcuts">
          {shortcuts.map(([category, icon, label]) => (
            <button type="button" key={category} onClick={() => go(`/notifications?type=${category}`)}>
              <span>
                <ReelIcon name={icon} size={27} />
                {!!unread?.[category] && <em class="badge">{unread[category]}</em>}
              </span>
              {capital(tr(label))}
            </button>
          ))}
        </div>
        <KeyGate user={user}>{(identity) => <Conversations identity={identity} userId={user.id} search={search.trim().toLowerCase()} />}</KeyGate>
      </main>
      <NavBar current="/messages" signedIn />
    </div>
  );
}

function Conversations({ identity, userId, search }: { identity: Identity; userId: string; search: string }) {
  const query = useQuery(`conversations:${identity.deviceId}`, () => conversations(identity, userId));
  const [unreadOnly, setUnreadOnly] = useState(false);
  // La connexion temps réel annonce les nouveaux messages ; ceci la remplace si elle manque.
  useEffect(() => {
    const timer = setInterval(() => invalidate('conversations:'), 20_000);
    return () => clearInterval(timer);
  }, []);
  const filter = (label: string, value: boolean) => (
    <button type="button" aria-pressed={unreadOnly === value} onClick={() => setUnreadOnly(value)}>
      {label}
    </button>
  );
  return (
    <>
      <div class="inbox-filters">
        {filter(tr('Toutes'), false)}
        {filter(tr('Non lues'), true)}
      </div>
      <Loaded query={query}>
        {(all) => {
          const items = all.filter((c) => (!unreadOnly || c.unread > 0) && (!search || `${c.username} ${c.displayName}`.toLowerCase().includes(search)));
          if (!items.length) return <Center>{all.length ? tr('Aucun résultat.') : tr('Aucun message.\nOuvrez la chaîne d’une personne pour lui écrire.')}</Center>;
          return (
            <>
              {items.map((c) => (
                <Row key={c.id} conversation={c} />
              ))}
              <p class="inbox-lock">
                <ReelIcon name="lock" size={14} />
                {tr('Messages chiffrés de bout en bout')}
              </p>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** La forme d'un message vocal ; `played` : la part déjà écoutée, de 0 à 1. */
function Wave({ values, played = 0 }: { values?: number[]; played?: number }) {
  if (!values) return <span class="wave flat" aria-hidden />;
  return (
    <span class="wave" aria-hidden>
      {values.map((v, i) => (
        <u key={i} class={i < played * values.length ? 'played' : ''} style={{ height: `${v}%` }} />
      ))}
    </span>
  );
}

function Row({ conversation: c }: { conversation: Conversation }) {
  const content = c.content;
  return (
    <button type="button" class={c.unread > 0 ? 'conv unread' : 'conv'} onClick={() => go(`/messages/${c.id}`)}>
      <Avatar name={c.displayName} username={c.username} radius={26} />
      <span class="conv-text">
        <strong class="ellipsis">{`@${c.username}`}</strong>
        {content?.type === 'audio' ? (
          <span class="conv-voice">
            {content.wave && <Wave values={content.wave.filter((_, i) => i % 2 === 0)} />}
            {`${tr('Message vocal')} ${clock(content.seconds)}`}
          </span>
        ) : (
          <span class="ellipsis">{c.mine && content?.type === 'text' ? tr('Vous : {0}', [preview(content)]) : preview(content)}</span>
        )}
      </span>
      <span class="conv-side">
        <span>{moment(c.lastAt)}</span>
        {c.unread > 0 && <em class="badge">{c.unread}</em>}
      </span>
    </button>
  );
}

export function ChatPage({ id, user }: { id: string; user: Profile }) {
  return (
    <div class="screen chat">
      <KeyGate user={user} back>
        {(identity) => <Chat id={id} user={user} identity={identity} />}
      </KeyGate>
    </div>
  );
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
    <>
      <img class="chat-mark" src={silhouette} alt="" />
      <header class="chat-bar">
        <BackButton />
        {to && (
          <>
            <button type="button" class="chat-head" onClick={() => go(`/c/${to.username}`)}>
              <Avatar name={to.displayName} username={to.username} radius={20} />
              <span>
                <strong class="ellipsis">{`@${to.username}`}</strong>
                <small>
                  <ReelIcon name="lock" size={11} />
                  {tr('Chiffré')}
                </small>
              </span>
            </button>
            {video && (
              <button type="button" class="icon-btn" aria-label={tr('Appel vidéo')} title={tr('Appel vidéo')} onClick={() => void startCall(to.username)}>
                <ReelIcon name="video" size={27} />
              </button>
            )}
            <Menu label={tr('Options')} trigger={<ReelIcon name="dots" size={23} />} items={options} />
          </>
        )}
      </header>
      {!to ? (
        <Center>{query.error ? errorMessage(query.error) : <Spinner />}</Center>
      ) : (
        <>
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
            {to.items.map((m, i) => (
              <div key={m.id} class="entry">
                {(i === 0 || daysAgo(to.items[i - 1]!.at) !== daysAgo(m.at)) && <span class="day">{dayLabel(m.at)}</span>}
                <Bubble conversation={id} message={m} onReport={m.mine ? undefined : () => setReporting(m)} />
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
              onAudio={(bytes, mime, seconds, wave) => deliver((to) => sendAudio(id, to, user.id, identity, bytes, mime, seconds, wave))}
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
    </>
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
  const meta = (
    <i>
      {hour(message.at)}
      {message.mine && <Icon name={message.read ? 'done_all' : 'done'} size={14} label={message.read ? tr('Lu') : tr('Envoyé')} />}
    </i>
  );
  const side = message.mine ? 'out' : 'in';
  if (content?.type === 'sticker')
    return (
      <span class={`sticker-line ${side}`} {...events}>
        <Sticker id={content.sticker} />
        {meta}
      </span>
    );
  if (content?.type === 'audio')
    return (
      <span class={`bubble voice ${side}`} {...events}>
        <AudioBubble conversation={conversation} content={content} />
        {meta}
      </span>
    );
  return (
    <span class={`bubble ${side}`} {...events}>
      {content ? maskLinks(content.text) : <em>{tr('Illisible sur cet appareil')}</em>}
      {meta}
    </span>
  );
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Message vocal : déchiffré sur l'appareil au moment de l'écouter. */
function AudioBubble({ conversation, content }: { conversation: string; content: Content & { type: 'audio' } }) {
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(0);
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
        setPlayed(0);
        return setPlaying(false);
      }
      if (!player.current) {
        const audio = new Audio(URL.createObjectURL(await loadAudio(conversation, content)));
        // Un enregistrement du navigateur n'annonce pas toujours sa durée : celle du message sert de repère.
        audio.ontimeupdate = () => setPlayed(Math.min(1, audio.currentTime / (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : content.seconds || 1)));
        audio.onended = () => {
          setPlaying(false);
          setPlayed(0);
        };
        player.current = audio;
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
      <IconButton icon={playing ? 'pause' : 'play_arrow'} size={26} label={playing ? tr('Arrêter') : tr('Écouter le message vocal')} onClick={() => void toggle()} />
      <Wave values={content.wave} played={played} />
      <span>{clock(content.seconds)}</span>
    </span>
  );
}

const maxSeconds = 120;

/** Zone de saisie : texte, émoticônes, stickers et message vocal. Aucun média ni lien. */
function Composer({ onSend, onAudio }: { onSend: (content: Content) => Promise<boolean>; onAudio: (bytes: ArrayBuffer, mime: string, seconds: number, wave?: number[]) => Promise<boolean> }) {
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
          .then(async (bytes) => onAudio(bytes, mime, Math.max(1, seconds), await waveform(bytes)))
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
          <ReelIcon name="mic" size={24} />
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
          <span class="chat-field">
            <button type="button" class="icon-btn" aria-label={tr('Émoticônes et stickers')} title={tr('Émoticônes et stickers')} aria-expanded={!!panel} onClick={() => setPanel(panel ? null : 'emoji')}>
              {panel ? <Icon name="keyboard" /> : <ReelIcon name="smile" size={25} />}
            </button>
            <input aria-label={tr('Écrire un message')} placeholder={tr('Écrire un message')} maxLength={1000} autoComplete="off" value={text} onInput={(e) => setText(e.currentTarget.value)} />
          </span>
          {text.trim() ? (
            <IconButton class="round" icon="send" label={tr('Envoyer')} onClick={() => void sendText()} />
          ) : (
            <button type="button" class="icon-btn round" aria-label={tr('Message vocal')} title={tr('Message vocal')} onClick={() => void record()}>
              <ReelIcon name="mic" size={26} accent="#fff" />
            </button>
          )}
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
