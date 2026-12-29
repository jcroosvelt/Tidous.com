import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { Processor } from '../src/modules/videos/processor.service.js';

const url = process.env.TEST_DATABASE_URL!;
const dir = mkdtempSync(join(tmpdir(), 'tidous-profils-'));
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
let photo: Buffer, video: Buffer;
let author: string, viewer: string, admin: string;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (method: Method, path: string, token?: string, payload?: object | Buffer) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.9.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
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

const publish = async (token: string, extra: object = {}) =>
  call('POST', '/v1/videos', token, { uploadId: await upload(token, 'video', 'video/mp4', video), title: 'Vidéo programmée', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true, ...extra });
const processed = () => app.get(Processor).idle();
const feed = async (token: string) => (await call('GET', '/v1/videos', token)).json().items as { id: string }[];

beforeAll(async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-t', '30', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', join(dir, 'source.mp4')]);
  video = readFileSync(join(dir, 'source.mp4'));
  photo = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#c02' } }).withExif({ IFD0: { Copyright: 'secret' } }).jpeg().toBuffer();
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: join(dir, 'storage') }), { logger: false });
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

describe('photo de profil et bannière', () => {
  it('sont réservées aux créateurs vérifiés, recadrées et sans métadonnées', async () => {
    expect((await call('GET', '/v1/pictures/createur/avatar')).statusCode).toBe(204);
    // Un simple membre ne peut même pas envoyer de photo.
    expect((await call('POST', '/v1/uploads', viewer, { kind: 'photo', mime: 'image/jpeg', size: photo.length })).statusCode).toBe(403);
    for (const [kind, width, height] of [['avatar', 320, 320], ['banner', 1280, 360]] as const) {
      expect((await call('PUT', `/v1/profiles/me/pictures/${kind}`, author, { uploadId: await upload(author, 'photo', 'image/jpeg', photo) })).statusCode).toBe(204);
      const shown = await call('GET', `/v1/pictures/CREATEUR/${kind}`);
      expect(shown.headers['content-type']).toBe('image/jpeg');
      expect(shown.headers['cache-control']).toContain('public');
      const meta = await sharp(shown.rawPayload).metadata();
      expect([meta.width, meta.height, meta.exif]).toEqual([width, height, undefined]);
    }
    expect((await call('GET', '/v1/pictures/createur/autre')).statusCode).toBe(404);
  });

  it('se signalent, et l’administration les retire', async () => {
    expect((await call('POST', '/v1/profiles/membre/picture-reports', author, { reason: 'spam' })).statusCode).toBe(404);
    expect((await call('POST', '/v1/profiles/createur/picture-reports', viewer, { reason: 'no_consent' })).statusCode).toBe(204);
    const [report] = (await call('GET', '/v1/moderation/queue', admin)).json().pictureReports;
    expect(report).toMatchObject({ reason: 'no_consent', author: 'createur' });
    expect((await call('POST', `/v1/moderation/picture-reports/${report.id}`, viewer, { approve: true })).statusCode).toBe(403);
    expect((await call('POST', `/v1/moderation/picture-reports/${report.id}`, admin, { approve: true })).statusCode).toBe(204);
    for (const kind of ['avatar', 'banner']) expect((await call('GET', `/v1/pictures/createur/${kind}`)).statusCode).toBe(204);
  });
});

describe('reprise de lecture', () => {
  it('retient où le compte s’est arrêté, sauf au début et à la fin', async () => {
    const id = (await publish(author)).json().id as string;
    await processed();
    const resumeAt = async () => (await call('GET', `/v1/videos/${id}`, viewer)).json().resumeAt;
    expect(await resumeAt()).toBe(0);
    for (const [seconds, expected] of [[12, 12], [3, 0], [29, 0]]) {
      expect((await call('PUT', `/v1/videos/${id}/position`, viewer, { seconds })).statusCode).toBe(204);
      expect(await resumeAt()).toBe(expected);
    }
    // La position d'un compte ne change pas celle d'un autre.
    await call('PUT', `/v1/videos/${id}/position`, viewer, { seconds: 12 });
    expect((await call('GET', `/v1/videos/${id}`, author)).json().resumeAt).toBe(0);
  });
});

describe('publication programmée', () => {
  it('reste cachée jusqu’à son heure, puis paraît seule', async () => {
    for (const publishAt of [new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 100 * 86_400_000).toISOString()]) {
      expect((await publish(author, { publishAt })).statusCode).toBe(400);
    }
    const publishAt = new Date(Date.now() + 3_600_000).toISOString();
    const id = (await publish(author, { publishAt })).json().id as string;
    await processed();
    expect((await feed(viewer)).some((v) => v.id === id)).toBe(false);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
    expect((await call('GET', `/v1/videos/${id}`, author)).json()).toMatchObject({ status: 'in_review', publishAt });
    // L'heure passe.
    await sql.query("UPDATE videos SET publish_at = now() - interval '1 second' WHERE id = $1", [id]);
    expect((await feed(viewer)).some((v) => v.id === id)).toBe(true);
  });

  it('se publie tout de suite à la demande, et ne se reprogramme plus ensuite', async () => {
    const id = (await publish(author, { publishAt: new Date(Date.now() + 3_600_000).toISOString() })).json().id as string;
    await processed();
    const edit = { title: 'Vidéo programmée', description: '', visibility: 'public', access: 'free' };
    expect((await call('PUT', `/v1/videos/${id}`, author, { ...edit, publishAt: null })).statusCode).toBe(204);
    expect((await feed(viewer)).some((v) => v.id === id)).toBe(true);
    expect((await call('PUT', `/v1/videos/${id}`, author, { ...edit, publishAt: new Date(Date.now() + 3_600_000).toISOString() })).statusCode).toBe(409);
  });
});
