import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { Processor } from '../src/modules/videos/processor.service.js';

/**
 * Parcours complet, par les seules routes publiques de l'API : un créateur publie, un client regarde,
 * s'abonne et commente, l'administration vérifie et modère. Seul le rôle admin est donné en base.
 */
const url = process.env.TEST_DATABASE_URL!;
const dir = mkdtempSync(join(tmpdir(), 'tidous-scenario-'));
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

const call = (method: 'GET' | 'POST' | 'PUT', path: string, token?: string, payload?: object | Buffer) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.9.0.${++ip}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
  });

async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  expect(res.statusCode).toBeLessThan(300);
  return res.json().accessToken as string;
}

async function upload(token: string, kind: string, mime: string, data: Buffer) {
  const created = (await call('POST', '/v1/uploads', token, { kind, mime, size: data.length })).json();
  expect((await call('PUT', created.uploadUrl, token, data)).statusCode).toBeLessThan(300);
  return created.id as string;
}

beforeAll(async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'source.mp4')]);
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: join(dir, 'storage'), PAYMENT_SANDBOX_SECRET: 'secret-de-paiement-de-test-'.repeat(2) }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('parcours complet', () => {
  it('publie, vérifie, vend, commente, paie le créateur et modère', async () => {
    const admin = await account('patronne');
    await sql.query("INSERT INTO user_roles (user_id, role_key) SELECT id, 'admin' FROM users WHERE email = 'patronne@example.test'");
    const creator = await account('creatrice');
    const viewer = await account('spectateur');
    expect((await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 138 })).statusCode).toBe(204);
    expect((await call('PUT', '/v1/admin/commission', admin, { percent: 20 })).statusCode).toBe(204);

    // La pièce d'identité, vérifiée une fois : le compte devient créateur.
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
    const performer = (await call('POST', '/v1/performers', creator, { legalName: 'Personne Fictive', dateOfBirth: '1995-05-05', identityUploadId: await upload(creator, 'identity', 'image/png', png), self: true })).json();
    expect((await call('POST', `/v1/moderation/performers/${performer.id}`, admin, { approve: true })).statusCode).toBe(204);
    expect((await call('PUT', '/v1/creator/prices', creator, { priceHtg: null, priceUsd: 500 })).statusCode).toBe(204);

    const uploadId = await upload(creator, 'video', 'video/mp4', readFileSync(join(dir, 'source.mp4')));
    const published = await call('POST', '/v1/videos', creator, { uploadId, title: 'Première vidéo', description: '', visibility: 'public', access: 'subscribers', performerIds: [performer.id], noPeople: false, attestRights: true });
    expect(published.statusCode).toBeLessThan(300);
    const video = published.json().id as string;
    await app.get(Processor).idle();

    // Le client voit la publication, verrouillée : ni fichier ni commentaire sans abonnement.
    const seen = async () => (await call('GET', `/v1/videos/${video}`, viewer)).json();
    expect(await seen()).toMatchObject({ status: 'published', locked: true });
    expect((await seen()).playbackUrl ?? null).toBeNull();
    expect((await call('POST', `/v1/videos/${video}/comments`, viewer, { body: 'Bravo' })).statusCode).toBe(403);

    // Il s'abonne ; l'accès n'ouvre qu'après la confirmation signée du paiement.
    const order = (await call('POST', '/v1/orders', viewer, { kind: 'creator', creator: 'creatrice', idempotencyKey: 'scenario-abonnement' })).json();
    expect(order.status).toBe('pending');
    expect((await seen()).locked).toBe(true);
    expect((await call('POST', `/v1/payments/sandbox/${order.id}`, viewer, { outcome: 'succeeded' })).json().status).toBe('succeeded');
    expect(await seen()).toMatchObject({ locked: false });
    expect((await seen()).playbackUrl).toBeTruthy();
    expect((await call('POST', `/v1/videos/${video}/comments`, viewer, { body: 'Bravo' })).statusCode).toBe(204);

    // Le créateur est prévenu et voit sa part (80 %).
    const notices = (await call('GET', '/v1/notifications', creator)).json().items.map((n: { kind: string }) => n.kind);
    expect(notices).toContain('comment');
    const earnings = (await call('GET', '/v1/creator/earnings', creator)).json().items;
    expect(earnings).toMatchObject([{ sales: 1, grossUsd: 500, commissionUsd: 100, netUsd: 400 }]);

    // Un signalement fondé retire la vidéo pour tout le monde.
    expect((await call('POST', `/v1/videos/${video}/reports`, viewer, { reason: 'spam' })).statusCode).toBe(204);
    const [report] = (await call('GET', '/v1/moderation/queue', admin)).json().reports;
    expect((await call('POST', `/v1/moderation/reports/${report.id}`, admin, { approve: true })).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${video}`, viewer)).statusCode).toBe(404);
  });
});
