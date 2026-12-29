import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const dir = mkdtempSync(join(tmpdir(), 'tidous-effacement-'));
const storage = join(dir, 'storage');
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
let video: Buffer;
let author: string, viewer: string, admin: string;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (method: Method, path: string, token?: string, payload?: object | Buffer) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.10.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
  });

async function account(name: string, role?: 'admin') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}

async function upload(token: string, kind: string, mime: string, data: Buffer) {
  const created = (await call('POST', '/v1/uploads', token, { kind, mime, size: data.length })).json();
  if (created.uploadUrl) await call('PUT', created.uploadUrl, token, data);
  return created.id as string;
}

async function publish() {
  const res = await call('POST', '/v1/videos', author, { uploadId: await upload(author, 'video', 'video/mp4', video), title: 'À effacer', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true });
  await app.get(Processor).idle();
  return res.json().id as string;
}

const files = async (id: string) =>
  (await sql.query('SELECT u.storage_key, m.playback_key, m.preview_key, m.thumbnail_key FROM videos v JOIN media_assets m ON m.id = v.media_asset_id JOIN uploads u ON u.id = m.upload_id WHERE v.id = $1', [id])).rows[0] as Record<string, string | null>;
const kept = (keys: Record<string, string | null>) => Object.values(keys).filter((key) => key && existsSync(join(storage, key))).length;
const daily = () => app.inject({ method: 'GET', url: '/v1/cron/daily', headers: { authorization: `Bearer ${'tache-quotidienne-'.repeat(3)}` } });
/** Le délai passe. */
const age = () => sql.query("UPDATE videos SET purge_at = now() - interval '1 minute' WHERE purge_at IS NOT NULL");

beforeAll(async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24', '-t', '3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(dir, 'source.mp4')]);
  video = readFileSync(join(dir, 'source.mp4'));
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), CRON_SECRET: 'tache-quotidienne-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: storage }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  author = await account('createur');
  viewer = await account('membre');
  admin = await account('patron', 'admin');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
  const own = (await call('POST', '/v1/performers', author, { legalName: 'Personne Fictive', dateOfBirth: '1990-01-01', identityUploadId: await upload(author, 'identity', 'image/png', png), self: true })).json().id;
  await call('POST', `/v1/moderation/performers/${own}`, admin, { approve: true });
}, 120_000);

afterAll(async () => {
  await app?.close();
  await sql?.end();
  rmSync(dir, { recursive: true, force: true });
});

describe('effacement des fichiers', () => {
  it('attend le délai, épargne ce qui est signalé, puis efface', async () => {
    const [plain, reported] = [await publish(), await publish()];
    const [before, evidence] = [await files(plain), await files(reported)];
    expect(kept(before)).toBeGreaterThan(2);
    await call('POST', `/v1/videos/${reported}/reports`, viewer, { reason: 'no_consent', details: '' });
    for (const id of [plain, reported]) expect((await call('DELETE', `/v1/videos/${id}`, author)).statusCode).toBe(204);
    expect((await daily()).statusCode).toBe(200);
    expect(kept(before)).toBeGreaterThan(2);
    await age();
    await daily();
    expect(kept(before)).toBe(0);
    expect(kept(evidence)).toBeGreaterThan(2);
    expect((await files(plain)).playback_key).toBeNull();
    // Le signalement écarté, la publication suit la règle commune.
    await sql.query("UPDATE video_reports SET status = 'dismissed'");
    await daily();
    expect(kept(evidence)).toBe(0);
  });

  it('ne touche pas ce que l’administration a retiré, et suit la suppression du compte', async () => {
    const [removed, online] = [await publish(), await publish()];
    const [held, gone] = [await files(removed), await files(online)];
    await sql.query("UPDATE videos SET status = 'removed' WHERE id = $1", [removed]);
    expect((await call('DELETE', `/v1/videos/${removed}`, author)).statusCode).toBe(204);
    expect((await call('POST', '/v1/account/delete', author, { password: 'mot-de-passe-long' })).statusCode).toBe(204);
    await age();
    await daily();
    expect(kept(held)).toBeGreaterThan(2);
    expect(kept(gone)).toBe(0);
  });
});

describe('comptes bloqués et notifications', () => {
  it('se listent et se débloquent', async () => {
    const other = await account('autre');
    const { id } = (await call('GET', '/v1/profiles/autre', viewer)).json();
    await call('PUT', `/v1/users/${id}/block`, viewer);
    expect((await call('GET', '/v1/users/blocked', viewer)).json().items).toEqual([{ id, username: 'autre', displayName: 'autre' }]);
    expect((await call('GET', '/v1/users/blocked', other)).json().items).toEqual([]);
    await call('DELETE', `/v1/users/${id}/block`, viewer);
    expect((await call('GET', '/v1/users/blocked', viewer)).json().items).toEqual([]);
  });

  it('se coupent par famille, sans rien perdre', async () => {
    const target = await account('cible');
    await account('admirateur');
    await sql.query("INSERT INTO notifications (user_id, kind, actor_id) SELECT t.id, 'follow', f.id FROM users t, users f WHERE t.email = 'cible@example.test' AND f.email = 'admirateur@example.test'");
    const inbox = async () => (await call('GET', '/v1/notifications', target)).json() as { items: { kind: string }[]; unread: number };
    expect((await inbox()).unread).toBe(1);
    expect((await call('PUT', '/v1/notifications/preferences', target, { muted: ['follows'] })).statusCode).toBe(204);
    expect((await call('GET', '/v1/notifications/preferences', target)).json()).toEqual({ muted: ['follows'] });
    expect((await inbox()).items).toEqual([]);
    expect((await inbox()).unread).toBe(0);
    expect((await call('PUT', '/v1/notifications/preferences', target, { muted: ['paiements'] })).statusCode).toBe(400);
    await call('PUT', '/v1/notifications/preferences', target, { muted: [] });
    expect((await inbox()).items).toHaveLength(1);
  });
});

describe('profil d’un créateur', () => {
  it('compte ce que tout le monde peut voir', async () => {
    const reader = await account('curieux');
    await sql.query("UPDATE users SET status = 'active' WHERE email = 'patron@example.test'");
    const res = await call('GET', '/v1/creators/patron', reader);
    expect(res.json()).toMatchObject({ publications: 0, likes: 0, following: 0, verified: false });
    expect(new Date(res.json().joinedAt).getTime()).toBeLessThanOrEqual(Date.now());
    await call('PUT', '/v1/creators/patron/follow', reader);
    expect((await call('GET', '/v1/creators/curieux', admin)).json()).toMatchObject({ following: 1, verified: false });
  });
});
