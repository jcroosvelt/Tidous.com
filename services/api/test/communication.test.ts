import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { Rooms } from '../src/integrations/rooms/rooms.js';

/**
 * Règles d'accès des appels et des directs. Les salles LiveKit sont simulées ici (qui est présent, envois) ;
 * les jetons, eux, sont signés pour de vrai.
 */
const url = process.env.TEST_DATABASE_URL!;
const env = { APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: mkdtempSync(join(tmpdir(), 'tidous-live-')) };
const livekit = { LIVEKIT_URL: 'ws://127.0.0.1:9', LIVEKIT_API_KEY: 'testkey', LIVEKIT_API_SECRET: 'secret-de-test-'.repeat(3), COMMUNICATION_MODULES: 'video,live' };
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
const present = new Map<string, string[]>();
const sent: unknown[] = [];
const removed: string[] = [];

const call = (method: 'GET' | 'POST' | 'PUT', path: string, token?: string, payload?: object | Buffer) =>
  app.inject({ method, url: path, payload, headers: { ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }), 'x-forwarded-for': `10.2.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });

async function account(name: string, role?: 'admin') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}
const id = async (name: string) => (await sql.query('SELECT user_id FROM user_profiles WHERE username=$1', [name])).rows[0].user_id as string;
/** Créateur vérifié par le même chemin que l'application : pièce envoyée puis validée. */
const verify = async (token: string) => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
  const upload = (await call('POST', '/v1/uploads', token, { kind: 'identity', mime: 'image/png', size: png.length })).json();
  await call('PUT', upload.uploadUrl, token, png);
  const performer = (await call('POST', '/v1/performers', token, { legalName: 'Personne Fictive', dateOfBirth: '1990-01-01', identityUploadId: upload.id, self: true })).json();
  expect((await call('POST', `/v1/moderation/performers/${performer.id}`, admin, { approve: true })).statusCode).toBe(204);
};
const claims = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { sub: string; exp: number; nbf: number; video: Record<string, unknown> };

let creator: string, fan: string, stranger: string, admin: string;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ ...env, ...livekit }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const rooms = app.get(Rooms);
  vi.spyOn(rooms, 'participants').mockImplementation(async (room) => present.get(room) ?? []);
  vi.spyOn(rooms, 'send').mockImplementation(async (_room, message) => void sent.push(message));
  vi.spyOn(rooms, 'close').mockResolvedValue();
  vi.spyOn(rooms, 'remove').mockImplementation(async (_room, identity) => void removed.push(identity));
  admin = await account('patron', 'admin');
  creator = await account('vedette');
  fan = await account('abonnee');
  stranger = await account('inconnu');
  await verify(creator);
  expect((await call('PUT', '/v1/creators/vedette/follow', stranger)).statusCode).toBe(204);
  await sql.query('UPDATE creator_accounts SET sub_price_usd = 500 WHERE user_id = $1', [await id('vedette')]);
  await call('PUT', '/v1/admin/commission', admin, { percent: 20 });
  await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 130 });
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('modules de communication', () => {
  it('sont désactivés tant que rien n’est configuré', async () => {
    expect(loadConfig(env).modules).toEqual({ video: false, live: false });
    expect(loadConfig({ ...env, COMMUNICATION_MODULES: 'video,live' }).modules.video).toBe(false);
    // Il n'existe pas de module audio : « audio » ne donne rien.
    expect(loadConfig({ ...env, ...livekit, COMMUNICATION_MODULES: 'audio,video' }).modules).toEqual({ video: true, live: false });
    expect((await call('GET', '/v1/communication/config')).json()).toEqual({ video: true, live: true });
    expect(() => loadConfig({ ...env, ...livekit, APP_ENV: 'production' })).toThrow('wss://');
  });
});

describe('appels vidéo payants', () => {
  const offer = async (token: string) => (await call('GET', '/v1/communication/calls/offer/vedette', token)).json();
  const ring = (token: string, username: string) => call('POST', '/v1/communication/calls', token, { username });
  const end = (token: string, callId: string) => call('POST', `/v1/communication/calls/${callId}/end`, token);
  const answer = (token: string, callId: string) => call('POST', `/v1/communication/calls/${callId}/answer`, token);
  const sell = (paid = true) => call('POST', '/v1/communication/calls/sales', admin, { username: 'abonnee', creator: 'vedette', paid });

  it('le créateur fixe le prix ; sans achat, pas d’appel', async () => {
    expect((await offer(fan)).available).toBe(false);
    expect((await call('PUT', '/v1/communication/calls/price', stranger, { priceHtg: null, priceUsd: 1000, minutes: 10 })).statusCode).toBe(403);
    expect((await sell()).json().code).toBe('call_price_missing');
    expect((await call('PUT', '/v1/communication/calls/price', creator, { priceHtg: null, priceUsd: 1000, minutes: 10 })).statusCode).toBe(204);
    expect(await offer(fan)).toEqual({ available: true, priceUsd: 1000, priceHtg: 130000, minutes: 10, paid: false });
    expect((await ring(fan, 'vedette')).json().code).toBe('call_payment_required');
    expect((await ring(creator, 'abonnee')).json().code).toBe('call_payment_required');
    // Le compte administrateur appelle sans acheter.
    expect(await offer(admin)).toMatchObject({ available: true, paid: true, priceUsd: null, minutes: 10 });
    const gift = await ring(admin, 'vedette');
    expect(gift.statusCode).toBeLessThan(300);
    await end(admin, gift.json().id);
    expect((await call('POST', '/v1/communication/calls/sales', fan, { username: 'abonnee', creator: 'vedette', paid: false })).statusCode).toBe(403);
  });
  it('un achat compte dans les revenus et donne un appel, avec un jeton court limité à la salle', async () => {
    expect((await sell()).statusCode).toBe(204);
    expect((await call('GET', '/v1/creator/earnings', creator)).json().items[0]).toMatchObject({ grossUsd: 1000, commissionUsd: 200, netUsd: 800 });
    expect((await offer(fan)).paid).toBe(true);
    const started = await ring(fan, 'vedette');
    expect(started.statusCode).toBe(201);
    const { id: callId, token, url: server } = started.json();
    expect(server).toBe(livekit.LIVEKIT_URL);
    const grant = claims(token);
    expect(grant.sub).toBe('abonnee');
    expect(grant.video).toMatchObject({ room: callId, roomJoin: true, canPublish: true, canPublishData: false });
    expect(grant.exp - grant.nbf).toBeLessThanOrEqual(300);
    expect((await call('GET', '/v1/communication/calls/incoming', creator)).json().call).toEqual({ id: callId, from: 'abonnee' });
    // Ni un tiers ni l'appelant ne peuvent décrocher ; la ligne est occupée.
    expect((await answer(stranger, callId)).statusCode).toBe(404);
    expect((await answer(fan, callId)).statusCode).toBe(404);
    expect((await ring(creator, 'abonnee')).json().code).toBe('busy');
    // Refusé ou jamais connecté : l'appel payé reste dû.
    await end(creator, callId);
    expect((await offer(fan)).paid).toBe(true);
  });
  it('raccroché tout de suite par le créateur : toujours dû ; une fois rendu : consommé', async () => {
    const first = (await ring(fan, 'vedette')).json().id;
    await answer(creator, first);
    present.set(first, ['abonnee', 'vedette']);
    await end(creator, first);
    expect((await offer(fan)).paid).toBe(true);
    const second = (await ring(creator, 'abonnee')).json().id;
    await answer(fan, second);
    present.set(second, ['abonnee', 'vedette']);
    expect((await call('GET', `/v1/communication/calls/${second}`, fan)).json().status).toBe('active');
    await end(fan, second);
    expect((await offer(fan)).paid).toBe(false);
    expect((await ring(fan, 'vedette')).json().code).toBe('call_payment_required');
    expect((await call('GET', '/v1/communication/calls', creator)).json().items[0]).toMatchObject({ status: 'ended', outgoing: true, with: 'abonnee' });
  });
  it('dure ce que le créateur a fixé avec son prix, pas plus', async () => {
    expect((await call('PUT', '/v1/communication/calls/price', creator, { priceHtg: null, priceUsd: 1000 })).statusCode).toBe(400);
    expect((await sell()).statusCode).toBe(204);
    // La durée achetée ne change pas quand le créateur la modifie ensuite.
    await call('PUT', '/v1/communication/calls/price', creator, { priceHtg: null, priceUsd: 1000, minutes: 30 });
    expect((await offer(fan)).minutes).toBe(10);
    const callId = (await ring(fan, 'vedette')).json().id;
    await answer(creator, callId);
    present.set(callId, ['abonnee', 'vedette']);
    const running = (await call('GET', `/v1/communication/calls/${callId}`, fan)).json();
    expect(running.secondsLeft).toBeGreaterThan(590);
    await sql.query("UPDATE communication_sessions SET started_at = now() - interval '11 minutes' WHERE id = $1", [callId]);
    expect((await call('GET', `/v1/communication/calls/${callId}`, fan)).json()).toEqual({ status: 'ended', secondsLeft: null });
    expect((await offer(fan)).paid).toBe(false);
  });
  it('un blocage empêche d’appeler, même payé', async () => {
    expect((await sell(false)).statusCode).toBe(204);
    expect((await call('GET', '/v1/communication/calls', creator)).json().due).toEqual([{ with: 'abonnee', bought: false }]);
    expect((await call('PUT', `/v1/users/${await id('vedette')}/block`, fan)).statusCode).toBe(204);
    expect((await ring(fan, 'vedette')).statusCode).toBe(404);
    expect((await ring(creator, 'abonnee')).statusCode).toBe(404);
  });
});

describe('directs', () => {
  let live: string;
  const start = (token: string, extra: object = {}) => call('POST', '/v1/communication/live', token, { title: 'Soirée en direct', access: 'free', performerIds: [], attestRights: true, ...extra });

  it('seul un créateur vérifié en lance, avec un titre acceptable', async () => {
    expect((await start(stranger)).json().code).toBe('creator_required');
    expect((await start(creator, { attestRights: false })).statusCode).toBe(400);
    await sql.query("INSERT INTO moderation_words (word) VALUES ('interditxyz') ON CONFLICT DO NOTHING");
    expect((await start(creator, { title: 'Soirée interditxyz' })).json().code).toBe('title_flagged');
    const res = await start(creator);
    expect(res.statusCode).toBe(201);
    live = res.json().id;
    expect(claims(res.json().token).video).toMatchObject({ room: live, canPublish: true });
    present.set(live, ['vedette']);
    expect((await call('GET', '/v1/notifications', stranger)).json().items.map((n: { kind: string }) => n.kind)).toContain('live');
  });
  it('un spectateur regarde sans pouvoir diffuser ; ses messages passent par le serveur', async () => {
    const joined = (await call('POST', `/v1/communication/live/${live}/join`, stranger)).json();
    expect(joined.host).toBe(false);
    expect(claims(joined.token).video).toMatchObject({ room: live, canPublish: false, canPublishData: false });
    expect((await call('POST', `/v1/communication/live/${live}/chat`, stranger, { body: ' Bonsoir ! ' })).statusCode).toBe(204);
    expect(sent.at(-1)).toEqual({ from: 'inconnu', body: 'Bonsoir !' });
    expect((await call('GET', '/v1/communication/live', stranger)).json().items[0]).toMatchObject({ author: 'vedette', locked: false });
  });
  it('l’auteur exclut un spectateur', async () => {
    expect((await call('POST', `/v1/communication/live/${live}/remove`, fan, { username: 'inconnu' })).statusCode).toBe(404);
    expect((await call('POST', `/v1/communication/live/${live}/remove`, creator, { username: 'inconnu' })).statusCode).toBe(204);
    expect((await call('POST', `/v1/communication/live/${live}/join`, stranger)).json().code).toBe('removed_from_live');
    expect((await call('POST', `/v1/communication/live/${live}/chat`, stranger, { body: 'encore' })).json().code).toBe('removed_from_live');
    // Revenu avec son ancien jeton : ressorti dès que l'application de l'auteur interroge le direct.
    removed.length = 0;
    present.set(live, ['vedette', 'inconnu']);
    expect((await call('GET', `/v1/communication/live/${live}`, creator)).statusCode).toBe(200);
    expect(removed).toEqual(['inconnu']);
    expect((await call('GET', `/v1/communication/live/${live}`, fan)).statusCode).toBe(404);
    present.set(live, ['vedette']);
  });
  it('un signalement fondé arrête le direct', async () => {
    const viewer = await account('temoin');
    expect((await call('POST', `/v1/communication/live/${live}/reports`, viewer, { reason: 'minor' })).statusCode).toBe(204);
    const report = (await call('GET', '/v1/moderation/queue', admin)).json().liveReports[0];
    expect(report).toMatchObject({ liveId: live, author: 'vedette', reason: 'minor' });
    expect((await call('POST', `/v1/communication/live/reports/${report.id}`, stranger, { approve: true })).statusCode).toBe(403);
    expect((await call('POST', `/v1/communication/live/reports/${report.id}`, admin, { approve: true })).statusCode).toBe(204);
    expect((await call('POST', `/v1/communication/live/${live}/join`, viewer)).statusCode).toBe(404);
  });
  it('réservé aux abonnés, et refermé si l’auteur s’en va', async () => {
    const { id: closed } = (await start(creator, { access: 'subscribers' })).json();
    present.set(closed, ['vedette']);
    const other = await account('curieux');
    expect((await call('POST', `/v1/communication/live/${closed}/join`, other)).json().code).toBe('subscription_required');
    expect((await call('GET', '/v1/communication/live', other)).json().items[0].locked).toBe(true);
    await call('POST', '/v1/admin/subscriptions', admin, { username: 'curieux', creator: 'vedette', plan: 'monthly' });
    expect((await call('POST', `/v1/communication/live/${closed}/join`, other)).statusCode).toBe(201);
    present.set(closed, ['curieux']);
    await sql.query("UPDATE communication_sessions SET started_at = now() - interval '5 minutes' WHERE id = $1", [closed]);
    expect((await call('GET', '/v1/communication/live', other)).json().items).toEqual([]);
  });
});
