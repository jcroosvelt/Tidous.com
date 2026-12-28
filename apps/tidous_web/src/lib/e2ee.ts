import { x25519 } from '@noble/curves/ed25519.js';

/**
 * Chiffrement de bout en bout des messages : le même format que l'application (e2ee.dart).
 *
 * Chaque appareil a sa paire de clés X25519 ; la clé privée ne le quitte jamais. Un message est chiffré
 * avec une clé neuve (AES-256-GCM), elle-même chiffrée pour chaque appareil des deux participants. Cette
 * enveloppe mêle une clé à usage unique et la clé de l'expéditeur : le destinataire sait de qui elle vient.
 */
export type DeviceKey = { userId: string; deviceId: string; publicKey: string };
export type Identity = { deviceId: string; seed: Uint8Array; publicKey: string };
export type Envelope = { v: number; from: string; eph: string; box: string; keys: Record<string, string> };
export type Backup = { salt: string; box: string };

type Bytes = Uint8Array<ArrayBuffer>;

const utf8 = (text: string): Bytes => new TextEncoder().encode(text) as Bytes;
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fromBase64 = (value: string): Bytes => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

const identity = (deviceId: string, seed: Uint8Array): Identity => ({ deviceId, seed, publicKey: toBase64(x25519.getPublicKey(seed)) });

export const createIdentity = (): Identity => identity(crypto.randomUUID(), random(32));

export const serialize = (me: Identity) => JSON.stringify({ id: me.deviceId, seed: toBase64(me.seed) });

export function restoreIdentity(stored: string): Identity {
  const { id, seed } = JSON.parse(stored) as { id: string; seed: string };
  return identity(id, fromBase64(seed));
}

const aes = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** Douze octets d'aléa, le texte chiffré puis son code d'authentification, en base64. */
async function seal(clear: Bytes, raw: Bytes, context: string): Promise<string> {
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(context) }, await aes(raw), clear));
  const all = new Uint8Array(12 + sealed.length);
  all.set(iv);
  all.set(sealed, 12);
  return toBase64(all);
}

async function open(sealed: string, raw: Bytes, context: string): Promise<Bytes> {
  const all = fromBase64(sealed);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: utf8(context) }, await aes(raw), all.subarray(12)));
}

/** Clé qui protège la clé du message pour un appareil. */
async function wrapKey(first: Uint8Array, firstPublic: string, second: Uint8Array, secondPublic: string): Promise<Bytes> {
  const shared = new Uint8Array(64);
  shared.set(x25519.getSharedSecret(first, fromBase64(firstPublic)));
  shared.set(x25519.getSharedSecret(second, fromBase64(secondPublic)), 32);
  const key = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8('tidous-e2ee-v1') }, key, 256));
}

/** `context` lie le message à sa conversation et à son expéditeur : il ne peut pas être rejoué ailleurs. */
export async function encryptMessage(clear: string, me: Identity, devices: DeviceKey[], context: string): Promise<Envelope> {
  const ephemeral = random(32);
  const messageKey = random(32);
  const keys: Record<string, string> = {};
  for (const d of devices) keys[d.deviceId] = await seal(messageKey, await wrapKey(ephemeral, d.publicKey, me.seed, d.publicKey), `${context}|${d.deviceId}`);
  return { v: 1, from: me.deviceId, eph: toBase64(x25519.getPublicKey(ephemeral)), box: await seal(utf8(clear), messageKey, context), keys };
}

/** Le texte, ou null si ce message n'est pas destiné à cet appareil ou a été altéré. */
export async function decryptMessage(envelope: Envelope, me: Identity, senderKey: string | null, context: string): Promise<string | null> {
  const wrapped = envelope.keys[me.deviceId];
  if (!wrapped || !senderKey) return null;
  try {
    const kek = await wrapKey(me.seed, envelope.eph, me.seed, senderKey);
    const messageKey = await open(wrapped, kek, `${context}|${me.deviceId}`);
    return text(await open(envelope.box, messageKey, context));
  } catch {
    return null;
  }
}

/** Code identique chez les deux participants tant que personne n'a glissé une autre clé. */
export async function safetyCode(devices: DeviceKey[]): Promise<string> {
  const lines = devices.map((d) => `${d.userId}:${d.publicKey}`).sort();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(lines.join('\n'))));
  return [0, 2, 4, 6, 8, 10].map((i) => String(((hash[i]! << 8) | hash[i + 1]!) % 100000).padStart(5, '0')).join(' ');
}

// Sauvegarde de la clé : chiffrée ici avec un mot de passe que le serveur ne reçoit jamais.
export const backupIterations = 310000;

async function passwordKey(password: string, salt: Bytes, iterations: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function sealBackup(me: Identity, password: string, iterations = backupIterations): Promise<Backup> {
  const salt = random(16);
  return { salt: toBase64(salt), box: await seal(utf8(serialize(me)), await passwordKey(password, salt, iterations), 'tidous-backup-v1') };
}

/** La clé retrouvée, ou null si le mot de passe n'est pas le bon. */
export async function openBackup(backup: Backup, password: string, iterations = backupIterations): Promise<Identity | null> {
  try {
    return restoreIdentity(text(await open(backup.box, await passwordKey(password, fromBase64(backup.salt), iterations), 'tidous-backup-v1')));
  } catch {
    return null;
  }
}

/** Chiffre un son avec une clé neuve ; la clé voyage ensuite dans le message. */
export async function sealAudio(bytes: Bytes): Promise<{ data: string; key: string }> {
  const key = random(32);
  return { data: await seal(bytes, key, 'tidous-audio-v1'), key: toBase64(key) };
}

export const openAudio = (data: string, key: string) => open(data, fromBase64(key), 'tidous-audio-v1');
