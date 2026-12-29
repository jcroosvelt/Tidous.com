import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { Processor } from '../src/modules/videos/processor.service.js';

const url = process.env.TEST_DATABASE_URL!;
const dir = mkdtempSync(join(tmpdir(), 'tidous-'));
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (method: Method, path: string, token?: string, payload?: object | Buffer) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.8.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
  });

async function account(name: string, role?: 'admin' | 'moderator') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}

async function upload(token: string, kind: string, mime: string, data: Buffer) {
  const created = (await call('POST', '/v1/uploads', token, { kind, mime, size: data.length })).json();
  const put = await call('PUT', created.uploadUrl, token, data);
  return { id: created.id as string, status: put.statusCode, url: created.uploadUrl as string };
}

const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
let video: Buffer;
let author: string, moderator: string, admin: string;

const performer = async (token: string, dateOfBirth = '1995-05-05', self = false) =>
  call('POST', '/v1/performers', token, { legalName: 'Personne Fictive', dateOfBirth, identityUploadId: (await upload(token, 'identity', 'image/png', png)).id, self });
const submit = async (token: string, performerIds: string[], noPeople = false) =>
  call('POST', '/v1/videos', token, { uploadId: (await upload(token, 'video', 'video/mp4', video)).id, title: 'Vidéo de test', description: '', visibility: 'public', performerIds, noPeople, attestRights: true });
const processed = () => app.get(Processor).idle();
const decide = (kind: 'performers' | 'reports', id: string, token: string, approve = true) => call('POST', `/v1/moderation/${kind}/${id}`, token, { approve });

beforeAll(async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'source.mp4')]);
  video = readFileSync(join(dir, 'source.mp4'));
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down'); // annule la dernière migration seulement
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: join(dir, 'storage') }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  author = await account('auteur');
  moderator = await account('controle', 'moderator');
  admin = await account('patron', 'admin');
  // L'auteur et le contrôleur sont créateurs : pièce envoyée puis validée par l'administration.
  for (const token of [author, moderator]) {
    const own = (await performer(token, '1990-01-01', true)).json().id;
    await decide('performers', own, admin);
  }
});
afterAll(async () => { await app.close(); await sql.end(); rmSync(dir, { recursive: true, force: true }); });

type Event = { type: string; conversation?: string; closed?: number };
/** Un appareil connecté au temps réel ; [events] se remplit au fil de l'eau. */
async function device(token: string) {
  const events: Event[] = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/v1/realtime`);
  ws.on('message', (data) => events.push(JSON.parse(String(data)) as Event));
  ws.on('close', (code) => events.push({ type: 'closed', closed: code }));
  await new Promise((done, fail) => ws.once('open', done).once('error', fail));
  ws.send(JSON.stringify({ token }));
  await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
  return { ws, events };
}
let base: string;
const id = async (name: string) => (await sql.query('SELECT user_id FROM user_profiles WHERE username=$1', [name])).rows[0].user_id as string;
const key = (char: string) => `${char.repeat(43)}=`;
const phone = async (token: string) => {
  const deviceId = crypto.randomUUID();
  await call('PUT', `/v1/devices/${deviceId}`, token, { publicKey: key(deviceId[0]!) });
  return deviceId;
};

describe('temps réel, signalement de message et suspension', () => {
  let conversation: string, message: string, pest: string, victim: string, outsider: string;

  beforeAll(async () => {
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    pest = await account('importun');
    victim = await account('cible');
    outsider = await account('tiers');
  });

  it('refuse un jeton faux et ne prévient que les personnes concernées, sans contenu', async () => {
    const intruder = await device('faux-jeton');
    await vi.waitFor(() => expect(intruder.events.at(-1)).toMatchObject({ closed: 4001 }));

    const [mine, theirs, other] = [await device(victim), await device(pest), await device(outsider)];
    expect(mine.events).toEqual([{ type: 'ready' }]);
    conversation = (await call('POST', '/v1/conversations', pest, { username: 'cible' })).json().id;
    const [from, to] = [await phone(pest), await phone(victim)];
    const envelope = { v: 1, from, eph: key('E'), box: 'A'.repeat(40), keys: { [from]: 'K'.repeat(44), [to]: 'K'.repeat(44) } };
    expect((await call('POST', `/v1/conversations/${conversation}/messages`, pest, { envelope })).statusCode).toBe(204);
    await vi.waitFor(() => expect(mine.events).toContainEqual({ type: 'message', conversation }));
    await vi.waitFor(() => expect(theirs.events).toContainEqual({ type: 'message', conversation }));
    expect(other.events).toEqual([{ type: 'ready' }]);
    expect(JSON.stringify(mine.events)).not.toContain('AAAA');

    await call('PUT', '/v1/creator/prices', author, { priceHtg: null, priceUsd: null });
    await sql.query("INSERT INTO follows (follower_user_id, creator_user_id) VALUES ($1, $2)", [await id('importun'), await id('cible')]);
    await vi.waitFor(() => expect(mine.events).toContainEqual({ type: 'notification' }));
    for (const d of [mine, theirs, other]) d.ws.close();
  });

  it('signale un message reçu avec le texte que la personne choisit de joindre', async () => {
    message = (await call('GET', `/v1/conversations/${conversation}`, victim)).json().items[0].id;
    const report = (token: string) => call('POST', `/v1/conversations/${conversation}/messages/${message}/reports`, token, { reason: 'harassment', excerpt: 'Texte blessant' });
    expect((await report(outsider)).statusCode).toBe(404);
    expect((await report(pest)).statusCode).toBe(404); // pas son propre message
    expect((await report(victim)).statusCode).toBe(204);
    expect((await report(victim)).statusCode).toBe(204);
    const items = (await call('GET', '/v1/moderation/queue', moderator)).json().messageReports;
    expect(items).toMatchObject([{ reason: 'harassment', excerpt: 'Texte blessant', author: 'importun' }]);
  });

  it('suspend le compte, coupe ses sessions et le rétablit', async () => {
    const [report] = (await call('GET', '/v1/moderation/queue', admin)).json().messageReports;
    const decide = (token: string) => call('POST', `/v1/moderation/message-reports/${report.id}`, token, { approve: true, suspend: true });
    expect((await decide(moderator)).statusCode).toBe(403);
    expect((await decide(admin)).statusCode).toBe(204);
    expect((await call('GET', '/v1/conversations', pest)).statusCode).toBe(401);
    const banned = await device(pest);
    await vi.waitFor(() => expect(banned.events.at(-1)).toMatchObject({ closed: 4001 }));
    const login = () => call('POST', '/v1/auth/login', undefined, { email: 'importun@example.test', password: 'mot-de-passe-long' });
    expect((await login()).statusCode).toBe(401);
    expect((await call('GET', '/v1/admin/suspended', admin)).json().items).toEqual([{ username: 'importun' }]);
    expect((await call('POST', '/v1/admin/accounts/patron/suspend', admin, { reason: 'essai' })).json().code).toBe('cannot_suspend');
    expect((await call('POST', '/v1/admin/accounts/importun/restore', victim)).statusCode).toBe(403);
    expect((await call('POST', '/v1/admin/accounts/importun/restore', admin)).statusCode).toBe(204);
    expect((await login()).statusCode).toBeLessThan(300);
  });

  it('relance une publication en échec sans renvoyer le fichier', async () => {
    const { id: video } = (await submit(author, [], true)).json();
    await processed();
    const state = async () => (await call('GET', `/v1/videos/${video}`, author)).json().status as string;
    expect((await call('POST', `/v1/videos/${video}/retry`, author)).json().code).toBe('not_failed');
    await sql.query("UPDATE videos SET status = 'failed' WHERE id = $1", [video]);
    expect((await call('POST', `/v1/videos/${video}/retry`, victim)).statusCode).toBe(404);
    expect((await call('POST', `/v1/videos/${video}/retry`, author)).statusCode).toBe(204);
    await processed();
    expect(await state()).toBe('published');
  });

  it('ne montre plus les publications d’un créateur suspendu', async () => {
    const { id: video } = (await submit(author, [], true)).json();
    await processed();
    const seen = async () => (await call('GET', `/v1/videos/${video}`, victim)).statusCode;
    expect(await seen()).toBe(200);
    await call('POST', '/v1/admin/accounts/auteur/suspend', admin, { reason: 'essai' });
    expect(await seen()).toBe(404);
    await call('POST', '/v1/admin/accounts/auteur/restore', admin);
    expect(await seen()).toBe(200);
  });
});

describe('voir plus', () => {
  it('rend les listes longues page après page', async () => {
    const author = await account('longauteur');
    const reader = await account('longlecteur');
    const [a, r] = [await id('longauteur'), await id('longlecteur')];
    const one = async (text: string, values: unknown[]) => (await sql.query(text, values)).rows[0].id as string;
    const channel = await one('INSERT INTO creator_accounts (user_id) VALUES ($1) RETURNING id', [a]);
    const upload = await one("INSERT INTO uploads (owner_user_id, kind, mime_type, size_bytes, storage_key, status) VALUES ($1, 'video', 'video/mp4', 10, 'originals/longue', 'used') RETURNING id", [a]);
    const media = await one("INSERT INTO media_assets (owner_user_id, upload_id, playback_key, preview_key, thumbnail_key, processing_status) VALUES ($1, $2, 'm', 'm', 'm', 'ready') RETURNING id", [a, upload]);
    const video = await one("INSERT INTO videos (creator_id, media_asset_id, title, visibility, status, no_people, published_at) VALUES ($1, $2, 'Longue', 'public', 'in_review', true, now()) RETURNING id", [channel, media]);
    await sql.query("INSERT INTO video_comments (video_id, user_id, body, created_at) SELECT $1, $2, 'avis ' || n, now() - (60 - n) * interval '1 minute' FROM generate_series(1, 53) n", [video, r]);
    await sql.query("INSERT INTO video_comments (video_id, user_id, parent_id, body) SELECT $1, $2, id, 'réponse' FROM video_comments WHERE body = 'avis 53'", [video, a]);
    const comments = async (query = '') => (await call('GET', `/v1/videos/${video}/comments${query}`, author)).json();
    const first = await comments();
    expect(first).toMatchObject({ more: true, total: 54 });
    expect(first.items.filter((c: { parentId: string | null }) => c.parentId === null)).toHaveLength(50);
    expect(first.items.map((c: { body: string }) => c.body)).toContain('réponse');
    const all = await comments('?limit=100');
    expect(all).toMatchObject({ more: false, total: 54 });
    expect(all.items).toHaveLength(54);
    expect((await call('GET', `/v1/videos/${video}/comments?limit=100000`, author)).statusCode).toBe(400);

    const [ua, ub] = [a, r].sort();
    const conversation = (await sql.query('INSERT INTO conversations (user_a, user_b) VALUES ($1, $2) RETURNING id', [ua, ub])).rows[0].id as string;
    const envelope = JSON.stringify({ v: 1, from: 'x', eph: 'x', box: 'x', keys: {} });
    await sql.query("INSERT INTO messages (conversation_id, sender_id, body, created_at) SELECT $1, $2, $3, now() - (200 - n) * interval '1 second' FROM generate_series(1, 120) n", [conversation, a, envelope]);
    const thread = async (query = '') => (await call('GET', `/v1/conversations/${conversation}${query}`, reader)).json();
    expect(await thread()).toMatchObject({ more: true });
    expect((await thread()).items).toHaveLength(100);
    expect(await thread('?limit=200')).toMatchObject({ more: false });
    expect((await thread('?limit=200')).items).toHaveLength(120);

    await sql.query("INSERT INTO notifications (user_id, actor_id, kind) SELECT $1, $2, 'comment' FROM generate_series(1, 55)", [a, r]);
    const inbox = async (query = '') => (await call('GET', `/v1/notifications${query}`, author)).json();
    const page = await inbox();
    expect(page.more).toBe(true);
    expect(page.items).toHaveLength(50);
    expect((await inbox('?limit=500')).more).toBe(false);
  });
});
