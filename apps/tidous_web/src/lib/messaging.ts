import { api } from './api';
import {
  createIdentity, decryptMessage, encryptMessage, openAudio, openBackup, restoreIdentity, sealAudio, sealBackup, serialize,
  type Backup, type DeviceKey, type Envelope, type Identity,
} from './e2ee';
import { storedValue, storeValue, tr } from './i18n';
import { invalidate } from './query';

/** ready : tout est en place. needsPassword : la clé n'est pas encore sauvegardée.
 *  locked : des conversations existent, il faut le mot de passe de messagerie. */
export type MessagingKey = { status: 'ready' | 'needsPassword'; identity: Identity; backup: Backup | null } | { status: 'locked'; identity: null; backup: Backup };

const keyName = (userId: string) => `tidous.e2ee.${userId}`;
/** Sel de la sauvegarde connue de cet appareil ; il change si la clé est refaite ailleurs. */
const markName = (userId: string) => `tidous.e2ee.backup.${userId}`;

/** Appareils déjà annoncés au serveur depuis l'ouverture de la page. */
const registered = new Set<string>();

/** La clé de messagerie du compte, la même sur tous ses appareils.
 *  Elle reste après la déconnexion, sinon les anciens messages deviendraient illisibles. */
export async function loadKey(userId: string): Promise<MessagingKey> {
  const { backup } = await api<{ backup: Backup | null }>('GET', '/v1/key-backup');
  const stored = storedValue(keyName(userId));
  const mark = storedValue(markName(userId));
  if (backup && mark !== 'reset' && (!stored || mark !== backup.salt)) return { status: 'locked', identity: null, backup };
  const identity = stored ? restoreIdentity(stored) : createIdentity();
  if (!stored) storeValue(keyName(userId), serialize(identity));
  if (!registered.has(identity.deviceId)) {
    await api('PUT', `/v1/devices/${identity.deviceId}`, { publicKey: identity.publicKey });
    registered.add(identity.deviceId);
  }
  return { status: backup && mark === backup.salt ? 'ready' : 'needsPassword', identity, backup };
}

export async function saveKey(userId: string, identity: Identity, password: string): Promise<void> {
  const backup = await sealBackup(identity, password);
  await api('PUT', '/v1/key-backup', backup);
  storeValue(markName(userId), backup.salt);
  invalidate('e2ee:');
}

/** Faux si le mot de passe n'est pas le bon. */
export async function restoreKey(userId: string, backup: Backup, password: string): Promise<boolean> {
  const identity = await openBackup(backup, password);
  if (!identity) return false;
  storeValue(keyName(userId), serialize(identity));
  storeValue(markName(userId), backup.salt);
  invalidate('e2ee:');
  return true;
}

/** Mot de passe oublié : une clé neuve. Les anciens messages ne seront plus lisibles. */
export function resetKey(userId: string): void {
  storeValue(keyName(userId), serialize(createIdentity()));
  storeValue(markName(userId), 'reset');
  invalidate('e2ee:');
}

/** Compte supprimé : ses clés quittent aussi cet appareil. */
export function forgetKey(userId: string): void {
  storeValue(keyName(userId), null);
  storeValue(markName(userId), null);
}

/** Contenu d'un message : texte, sticker ou son. Ni photo, ni vidéo, ni fichier, ni lien. */
export type Content =
  | { type: 'text'; text: string }
  | { type: 'sticker'; sticker: string }
  /** `wave` : la forme du son, mesurée à l'enregistrement (0 à 100) ; absente des anciens messages. */
  | { type: 'audio'; id: string; key: string; mime: string; seconds: number; wave?: number[] };

export function encodeContent(c: Content): string {
  switch (c.type) {
    case 'sticker': return JSON.stringify({ t: 'sticker', v: c.sticker });
    case 'audio': return JSON.stringify({ t: 'audio', id: c.id, k: c.key, m: c.mime, s: c.seconds, ...(c.wave && { w: c.wave }) });
    default: return JSON.stringify({ t: 'text', v: c.text });
  }
}

export function decodeContent(clear: string): Content {
  try {
    const j = JSON.parse(clear) as { t?: unknown; v?: unknown; id?: unknown; k?: unknown; m?: unknown; s?: unknown; w?: unknown };
    if (j.t === 'sticker' && typeof j.v === 'string') return { type: 'sticker', sticker: j.v };
    if (j.t === 'audio' && typeof j.id === 'string' && typeof j.k === 'string') {
      // La forme du son vient de l'autre appareil : seules des hauteurs plausibles sont dessinées.
      const wave = Array.isArray(j.w) && j.w.length > 0 && j.w.length <= 64 && j.w.every((n) => typeof n === 'number' && n >= 0 && n <= 100) ? (j.w as number[]) : undefined;
      return { type: 'audio', id: j.id, key: j.k, mime: String(j.m), seconds: Number(j.s) || 0, ...(wave && { wave }) };
    }
    if (j.t === 'text' && typeof j.v === 'string') return { type: 'text', text: j.v };
  } catch {
    // Texte brut.
  }
  return { type: 'text', text: clear };
}

// Le serveur ne peut pas lire les messages : l'interdiction des liens est appliquée par le site,
// à l'envoi comme à l'affichage.
const link = /(https?:\/\/|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(com|net|org|ht|fr|io|info|biz|xyz|tv|site|online|link|gg|ly|app)\b(\/\S*)?|\b[a-z0-9-]+\.(me|co|be|to)\/\S*/gi;

export const containsLink = (text: string) => new RegExp(link.source, 'i').test(text);
export const maskLinks = (text: string) => text.replace(link, () => tr('[lien masqué]'));

/** Ligne montrée dans la liste des conversations. */
export function preview(c: Content | null): string {
  if (!c) return tr('Message chiffré');
  return c.type === 'sticker' ? tr('Sticker') : c.type === 'audio' ? tr('Message vocal') : maskLinks(c.text);
}

/** Ce qui lie un message chiffré à sa conversation et à son expéditeur. */
const contextOf = (conversationId: string, senderId: string) => `${conversationId}|${senderId}`;

type Sealed = { envelope: Envelope; senderId: string; senderKey: string | null };

async function read(m: Sealed, conversationId: string, me: Identity): Promise<Content | null> {
  const clear = await decryptMessage(m.envelope, me, m.senderKey, contextOf(conversationId, m.senderId));
  return clear === null ? null : decodeContent(clear);
}

export type Conversation = { id: string; username: string; displayName: string; lastAt: string; unread: number; mine: boolean; content: Content | null };

export async function conversations(me: Identity, myUserId: string): Promise<Conversation[]> {
  const { items } = await api<{ items: (Omit<Conversation, 'content' | 'mine'> & Sealed)[] }>('GET', '/v1/conversations');
  return Promise.all(items.map(async (c) => ({ ...c, mine: c.senderId === myUserId, content: await read(c, c.id, me) })));
}

export type Message = { id: string; mine: boolean; content: Content | null; at: string; read: boolean };
export type Thread = { userId: string; username: string; displayName: string; blocked: boolean; iBlocked: boolean; canWrite: boolean; gone: boolean; devices: DeviceKey[]; more: boolean; items: Message[] };

export async function thread(id: string, me: Identity, limit: number): Promise<Thread> {
  const data = await api<Omit<Thread, 'items'> & { items: (Sealed & { id: string; mine: boolean; createdAt: string; read: boolean })[] }>('GET', `/v1/conversations/${id}?limit=${limit}`);
  const items = await Promise.all(data.items.map(async (m) => ({ id: m.id, mine: m.mine, content: await read(m, id, me), at: m.createdAt, read: m.read })));
  return { ...data, items };
}

export const startConversation = (username: string) => api<{ id: string }>('POST', '/v1/conversations', { username }).then((d) => d.id);

/** L'autre personne n'a pas encore ouvert une version chiffrée de Tidous. */
export class RecipientNotReady extends Error {}

/** Chiffre sur l'appareil puis envoie : le texte ne part jamais en clair. */
export async function sendMessage(id: string, to: Thread, myUserId: string, me: Identity, content: Content): Promise<void> {
  if (!to.devices.some((d) => d.userId === to.userId)) throw new RecipientNotReady();
  const envelope = await encryptMessage(encodeContent(content), me, to.devices, contextOf(id, myUserId));
  await api('POST', `/v1/conversations/${id}/messages`, { envelope });
}

/** Chiffre le son, le dépose, puis envoie le message qui en contient la clé. */
export async function sendAudio(id: string, to: Thread, myUserId: string, me: Identity, bytes: ArrayBuffer, mime: string, seconds: number, wave?: number[]): Promise<void> {
  if (!to.devices.some((d) => d.userId === to.userId)) throw new RecipientNotReady();
  const sealed = await sealAudio(new Uint8Array(bytes));
  const audio = await api<{ id: string }>('POST', `/v1/conversations/${id}/audio`, { data: sealed.data });
  await sendMessage(id, to, myUserId, me, { type: 'audio', id: audio.id, key: sealed.key, mime, seconds, ...(wave && { wave }) });
}

/** La forme d'un son : sa force moyenne sur `bars` tranches, ramenée entre 8 et 100. */
export function peaks(samples: ArrayLike<number>, bars = 32): number[] | undefined {
  const size = Math.floor(samples.length / bars);
  if (size < 1) return undefined;
  const levels = Array.from({ length: bars }, (_, bar) => {
    let sum = 0;
    for (let i = bar * size; i < (bar + 1) * size; i++) sum += samples[i]! * samples[i]!;
    return Math.sqrt(sum / size);
  });
  const top = Math.max(...levels);
  return top > 0 ? levels.map((level) => Math.max(8, Math.round((level / top) * 100))) : undefined;
}

/** Mesure le son enregistré ; sans décodeur sur l'appareil, le message part sans dessin. */
export async function waveform(bytes: ArrayBuffer): Promise<number[] | undefined> {
  try {
    const context = new AudioContext();
    try {
      // La copie garde les octets d'origine pour le chiffrement : le décodage les consomme.
      return peaks((await context.decodeAudioData(bytes.slice(0))).getChannelData(0));
    } finally {
      void context.close();
    }
  } catch {
    return undefined;
  }
}

export async function loadAudio(conversationId: string, content: Content & { type: 'audio' }): Promise<Blob> {
  const { data } = await api<{ data: string }>('GET', `/v1/conversations/${conversationId}/audio/${content.id}`);
  return new Blob([await openAudio(data, content.key)], { type: content.mime });
}
