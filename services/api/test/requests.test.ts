import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
    headers: { 'x-forwarded-for': `10.7.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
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
let author: string, viewer: string, moderator: string, admin: string;

const performer = async (token: string, dateOfBirth = '1995-05-05', self = false) =>
  call('POST', '/v1/performers', token, { legalName: 'Personne Fictive', dateOfBirth, identityUploadId: (await upload(token, 'identity', 'image/png', png)).id, self });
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
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', PAYMENT_SANDBOX_SECRET: 'bac-a-sable-'.repeat(4), STORAGE_DIR: join(dir, 'storage') }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  author = await account('auteur');
  viewer = await account('spectateur');
  moderator = await account('controle', 'moderator');
  admin = await account('patron', 'admin');
  // L'auteur et le contrôleur sont créateurs : pièce envoyée puis validée par l'administration.
  for (const token of [author, moderator]) {
    const own = (await performer(token, '1990-01-01', true)).json().id;
    await decide('performers', own, admin);
  }
});
afterAll(async () => { await app.close(); await sql.end(); rmSync(dir, { recursive: true, force: true }); });

const custom = (token: string, path = '') => call('GET', `/v1/custom-requests${path}`, token);
const list = async (token: string) => (await call('GET', '/v1/custom-requests', token)).json().items;
const earned = async () => (await sql.query("SELECT coalesce(sum(amount_usd), 0)::int AS n FROM creator_ledger_entries")).rows[0].n as number;
const order = async (token: string, requestId: string) => call('POST', '/v1/orders', token, { kind: 'custom', requestId, idempotencyKey: `cle-${requestId}-${++ip}` });
const pay = async (token: string, orderId: string) => call('POST', `/v1/payments/sandbox/${orderId}`, token, { outcome: 'succeeded' });
const deliver = (id: string, performerIds: string[] = [], extra: object = {}) => upload(author, 'video', 'video/mp4', video)
  .then((u) => call('POST', '/v1/videos', author, { uploadId: u.id, title: 'Pour toi', description: '', visibility: 'private', performerIds, noPeople: !performerIds.length, attestRights: true, requestId: id, ...extra }));

describe('commandes privées', () => {
  let requestId: string, videoId: string, stranger: string;

  it('n’est ouverte que si le créateur l’accepte, et filtre les mots interdits', async () => {
    stranger = await account('passante');
    expect((await custom(viewer, '/offer/auteur')).json()).toEqual({ available: false });
    const ask = (details: string) => call('POST', '/v1/custom-requests', viewer, { creator: 'auteur', details });
    expect((await ask('Une courte vidéo pour moi, sur la plage.')).statusCode).toBe(404);
    expect((await call('PUT', '/v1/custom-requests/settings', viewer, { accepts: true })).statusCode).toBe(403);
    expect((await call('PUT', '/v1/custom-requests/settings', author, { accepts: true })).statusCode).toBe(204);
    await sql.query("INSERT INTO moderation_words (word) VALUES ('motinterdit') ON CONFLICT DO NOTHING");
    expect((await ask('Une vidéo motinterdit pour moi')).json().code).toBe('request_flagged');
    requestId = (await ask('Une courte vidéo pour moi, sur la plage.')).json().id;
    expect((await list(author))[0]).toMatchObject({ outgoing: false, client: 'spectateur', status: 'requested' });
    expect(await list(stranger)).toEqual([]);
  });

  it('se paie au prix proposé par le créateur, sans rien verser avant la livraison', async () => {
    await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 130 });
    await call('PUT', '/v1/admin/commission', admin, { percent: 20 });
    expect((await order(viewer, requestId)).json().code).toBe('request_not_payable');
    expect((await call('POST', `/v1/custom-requests/${requestId}/quote`, stranger, { priceUsd: 3000, days: 5 })).statusCode).toBe(404);
    expect((await call('POST', `/v1/custom-requests/${requestId}/quote`, author, { priceUsd: 3000, days: 5 })).statusCode).toBe(204);
    expect((await order(stranger, requestId)).statusCode).toBe(404);
    expect((await deliver(requestId)).json().code).toBe('request_not_found'); // pas encore payée
    const res = await order(viewer, requestId);
    expect(res.json()).toMatchObject({ amountMinor: 3000, status: 'pending' });
    await pay(viewer, res.json().id);
    expect((await list(viewer))[0]).toMatchObject({ status: 'paid', priceUsd: 3000, days: 5 });
    expect(await earned()).toBe(0);
  });

  it('livre en privé au seul client, puis compte la vente', async () => {
    expect((await call('POST', `/v1/custom-requests/${requestId}/deliver`, author)).json().code).toBe('media_not_ready');
    expect((await deliver(requestId, [], { visibility: 'public' })).json().code).toBe('request_private');
    videoId = (await deliver(requestId)).json().id;
    await processed();
    expect((await call('GET', `/v1/videos/${videoId}`, viewer)).statusCode).toBe(404); // pas encore livrée
    expect((await call('POST', `/v1/custom-requests/${requestId}/deliver`, author)).statusCode).toBe(204);
    expect(await earned()).toBe(2400);
    const seen = await call('GET', `/v1/videos/${videoId}`, viewer);
    expect(seen.json().playbackUrl).toBeTruthy();
    expect((await list(viewer))[0].media.map((m: { id: string }) => m.id)).toEqual([videoId]);
    expect((await call('GET', `/v1/videos/${videoId}`, stranger)).statusCode).toBe(404);
    expect((await call('GET', '/v1/videos', viewer)).json().items).toEqual([]);
    expect((await call('PUT', `/v1/videos/${videoId}`, author, { title: 'Pour toi', description: '', visibility: 'public', access: 'free' })).json().code).toBe('request_private');
    expect((await call('DELETE', `/v1/videos/${videoId}`, author)).json().code).toBe('request_delivered');
    expect((await call('POST', `/v1/videos/${videoId}/reports`, stranger, { reason: 'other', details: '' })).statusCode).toBe(404);
    expect((await call('POST', `/v1/videos/${videoId}/reports`, viewer, { reason: 'other', details: '' })).statusCode).toBe(204);
  });

  it('remboursée, retire l’accès et la part du créateur', async () => {
    const paid = (await call('GET', '/v1/admin/orders', admin)).json().items.find((o: { kind: string }) => o.kind === 'custom');
    expect((await call('POST', `/v1/admin/orders/${paid.id}/refund`, admin, { reference: 'R-1' })).statusCode).toBeLessThan(300);
    expect(await earned()).toBe(0);
    expect((await call('GET', `/v1/videos/${videoId}`, viewer)).statusCode).toBe(404);
    expect((await list(viewer))[0].status).toBe('refunded');
  });
});

describe('paiements en trop sur une commande privée', () => {
  it('signale à rembourser un paiement fait à un ancien prix ou en double', async () => {
    const client = await account('cliente');
    await call('PUT', '/v1/custom-requests/settings', author, { accepts: true });
    const id = (await call('POST', '/v1/custom-requests', client, { creator: 'auteur', details: 'Une autre courte vidéo, au jardin.' })).json().id as string;
    const quote = (priceUsd: number) => call('POST', `/v1/custom-requests/${id}/quote`, author, { priceUsd, days: 5 });
    await quote(100);
    const old = (await order(client, id)).json();
    await quote(5000);
    await pay(client, old.id); // l'ancien prix ne règle pas la demande
    expect((await list(client))[0]).toMatchObject({ status: 'quoted', priceUsd: 5000 });
    const good = (await order(client, id)).json();
    const twin = (await order(client, id)).json();
    await pay(client, good.id);
    await pay(client, twin.id);
    const mine = [old.id, good.id, twin.id];
    const flags = async () => ((await call('GET', '/v1/admin/orders', admin)).json().items as { id: string; toRefund: boolean }[]).filter((o) => o.toRefund && mine.includes(o.id)).map((o) => o.id).sort();
    expect(await flags()).toEqual([old.id, twin.id].sort());
    // Rembourser les paiements en trop laisse la commande payée.
    expect((await call('POST', `/v1/admin/orders/${twin.id}/refund`, admin, { reference: 'R-DOUBLE' })).statusCode).toBe(204);
    expect((await call('POST', `/v1/admin/orders/${old.id}/refund`, admin, { reference: 'R-ANCIEN' })).statusCode).toBe(204);
    expect((await list(client))[0]).toMatchObject({ status: 'paid' });
    expect(await flags()).toEqual([]);
  });
});
