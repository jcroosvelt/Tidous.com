import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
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
    headers: { 'x-forwarded-for': `10.1.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) },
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
let author: string, viewer: string, moderator: string, admin: string, category: string;

const performer = async (token: string, dateOfBirth = '1995-05-05', self = false) =>
  call('POST', '/v1/performers', token, { legalName: 'Personne Fictive', dateOfBirth, identityUploadId: (await upload(token, 'identity', 'image/png', png)).id, self });
const submit = async (token: string, performerIds: string[], noPeople = false) =>
  call('POST', '/v1/videos', token, { uploadId: (await upload(token, 'video', 'video/mp4', video)).id, title: 'Vidéo de test', description: '', categoryId: category, visibility: 'public', performerIds, noPeople, attestRights: true });
const processed = () => app.get(Processor).idle();
const decide = (kind: 'videos' | 'performers', id: string, token: string, approve = true) => call('POST', `/v1/moderation/${kind}/${id}`, token, { approve });

beforeAll(async () => {
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-f', 'lavfi', '-i', 'sine', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'source.mp4')]);
  video = readFileSync(join(dir, 'source.mp4'));
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down'); // annule 0002 seulement
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: join(dir, 'storage') }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  author = await account('auteur');
  viewer = await account('spectateur');
  moderator = await account('controle', 'moderator');
  admin = await account('patron', 'admin');
  category = (await call('GET', '/v1/categories', author)).json().items[0].id;
});
afterAll(async () => { await app.close(); await sql.end(); rmSync(dir, { recursive: true, force: true }); });

describe('envoi de fichiers', () => {
  it('accepte un envoi par une vraie connexion HTTP', async () => {
    // app.inject n'ouvre pas de socket : seul un vrai serveur exerce la lecture du flux réseau.
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const created = (await call('POST', '/v1/uploads', author, { kind: 'video', mime: 'video/mp4', size: video.length })).json();
    const res = await fetch(base + created.uploadUrl, { method: 'PUT', headers: { authorization: `Bearer ${author}`, 'content-type': 'application/octet-stream' }, body: new Uint8Array(video) });
    expect(res.status).toBe(204);
  });
  it('refuse un contenu qui ne correspond pas au type, et un autre utilisateur', async () => {
    expect((await upload(author, 'video', 'video/mp4', png)).status).toBe(400);
    const mine = (await call('POST', '/v1/uploads', author, { kind: 'identity', mime: 'image/png', size: png.length })).json();
    expect((await call('PUT', mine.uploadUrl, viewer, png)).statusCode).toBe(404);
    expect((await call('PUT', mine.uploadUrl, author, Buffer.concat([png, png]))).statusCode).toBe(400);
  });
});

describe('publication et consentement', () => {
  it('refuse une personne mineure', async () => {
    expect((await performer(author, '2015-01-01')).statusCode).toBe(403);
  });
  it('exige des personnes filmées ou la déclaration « aucune personne »', async () => {
    expect((await submit(author, [])).json().code).toBe('performers_required');
  });
  it('exige la pièce du créateur, demandée une seule fois', async () => {
    expect((await submit(author, [], true)).json().code).toBe('identity_required');
    expect((await performer(author, '1990-01-01', true)).statusCode).toBe(201);
    expect((await performer(author, '1990-01-01', true)).json().code).toBe('identity_already_sent');
    expect((await performer(moderator, '1990-01-01', true)).statusCode).toBe(201);
  });
  it('ne publie qu’après vérification par un tiers, montre un aperçu sans compte et se retire sur signalement', async () => {
    const person = (await performer(author)).json().id;
    const { id } = (await submit(author, [person])).json();
    await processed();
    const mine = (await call('GET', `/v1/videos/${id}`, author)).json();
    expect(mine).toMatchObject({ status: 'in_review' });
    expect(mine.durationMs).toBeGreaterThan(1500);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
    expect((await decide('videos', id, author)).statusCode).toBe(403);
    expect((await decide('videos', id, moderator)).json().code).toBe('performers_not_verified');
    const own = (await call('GET', '/v1/performers', author)).json().items.find((p: { isSelf: boolean }) => p.isSelf).id;
    expect((await decide('performers', own, admin)).statusCode).toBe(204);
    expect((await decide('performers', person, moderator)).statusCode).toBe(403);
    const seen = (await call('GET', '/v1/moderation/queue', moderator)).json();
    expect(seen.performers).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain('Personne Fictive');
    const queue = (await call('GET', '/v1/moderation/queue', admin)).json();
    const document = queue.performers[0].identity.id as string;
    expect((await call('GET', `/v1/moderation/documents/${document}`, moderator)).statusCode).toBe(403);
    expect((await call('GET', `/v1/moderation/documents/${document}`, admin)).statusCode).toBe(200);
    expect((await decide('performers', person, admin)).statusCode).toBe(204);
    expect((await decide('videos', id, moderator)).statusCode).toBe(204);

    const feed = (await call('GET', '/v1/videos', viewer)).json().items;
    expect(feed.map((v: { id: string }) => v.id)).toEqual([id]);
    const watch = (await call('GET', `/v1/videos/${id}`, viewer)).json();
    const played = await app.inject({ method: 'GET', url: watch.playbackUrl, headers: { range: 'bytes=0-11' } });
    expect(played.statusCode).toBe(206);
    expect(played.rawPayload.subarray(4, 8).toString()).toBe('ftyp');
    expect((await call('GET', watch.playbackUrl.replace(/sig=.*/, 'sig=faux'))).statusCode).toBe(403);
    expect((await call('GET', '/v1/media?key=private/x&exp=9999999999&sig=x')).statusCode).toBe(403);


    // Sans compte : la liste et un aperçu court, jamais la vidéo entière.
    const visitor = (await call('GET', `/v1/videos/${id}`)).json();
    expect(visitor.playbackUrl).toBeUndefined();
    expect((await call('GET', '/v1/videos')).json().items).toHaveLength(1);
    const full = (await app.inject({ method: 'GET', url: watch.playbackUrl })).rawPayload.length;
    const preview = await app.inject({ method: 'GET', url: visitor.previewUrl });
    expect(preview.statusCode).toBe(200);
    expect(preview.rawPayload.length).toBeLessThan(full);
    expect((await call('GET', `/v1/videos/${id}`, 'jeton-perime')).statusCode).toBe(401);
    await sql.query("UPDATE videos SET category_id=(SELECT id FROM video_categories WHERE slug='adulte') WHERE id=$1", [id]);
    expect((await call('GET', '/v1/videos')).json().items).toEqual([]);
    expect((await call('GET', `/v1/videos/${id}`)).statusCode).toBe(401);

    expect((await call('POST', `/v1/videos/${id}/reports`, undefined, { reason: 'no_consent', details: 'Essai' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/moderation/queue', viewer)).statusCode).toBe(403);
    const report = (await call('GET', '/v1/moderation/queue', moderator)).json().reports[0];
    expect(report).toMatchObject({ reason: 'no_consent' });
    expect((await decide('reports' as 'videos', report.id, author)).statusCode).toBe(403);
    expect((await decide('reports' as 'videos', report.id, moderator)).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
  });
  it('empêche même en base de publier sans contrôle', async () => {
    const { id } = (await submit(author, [], true)).json();
    await processed();
    await expect(sql.query("UPDATE videos SET status='published' WHERE id=$1", [id])).rejects.toThrow(/third_party_review/);
  });
  it("un modérateur ne valide pas son propre envoi et un membre n'accède pas à la modération", async () => {
    const { id } = (await submit(moderator, [], true)).json();
    await processed();
    expect((await decide('videos', id, moderator)).statusCode).toBe(403);
    expect((await call('GET', '/v1/moderation/queue', viewer)).statusCode).toBe(403);
  });
  it('marque en échec un fichier illisible', async () => {
    const broken = Buffer.concat([Buffer.from('0000001866747970', 'hex'), Buffer.alloc(200)]);
    const up = await upload(author, 'video', 'video/mp4', broken);
    const { id } = (await call('POST', '/v1/videos', author, { uploadId: up.id, title: 'Cassée', description: '', categoryId: category, visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json();
    await processed();
    expect((await call('GET', `/v1/videos/${id}`, author)).json().status).toBe('failed');
  });
});

describe('accès, abonnements et logo', () => {
  const pixels = (file: string, crop: string) => Math.max(...execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${crop}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']));
  const publish = async (extra: object) => {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:size=800x600', '-frames:v', '1', join(dir, 'noir.png')]);
    const up = await upload(author, 'photo', 'image/png', readFileSync(join(dir, 'noir.png')));
    const res = await call('POST', '/v1/videos', author, { uploadId: up.id, kind: 'photo', title: 'Photo', description: '', categoryId: category, visibility: 'public', performerIds: [], noPeople: true, attestRights: true, ...extra });
    await processed();
    if (res.statusCode === 201) await decide('videos', res.json().id, moderator);
    return res;
  };
  const fetched = async (url: string) => {
    const file = join(dir, 'recu.jpg');
    writeFileSync(file, (await app.inject({ method: 'GET', url })).rawPayload);
    return file;
  };

  it('incruste le logo en haut à droite de chaque photo publiée', async () => {
    const { id } = (await publish({})).json();
    const photo = await fetched((await call('GET', `/v1/videos/${id}`, viewer)).json().playbackUrl);
    expect(pixels(photo, '200:80:600:0')).toBeGreaterThan(150);
    expect(pixels(photo, '200:80:0:520')).toBeLessThan(20);
  });

  it('verrouille un contenu payant et réserve le téléchargement aux abonnés', async () => {
    expect((await publish({ access: 'subscribers' })).json().code).toBe('subscription_price_required');
    expect((await publish({ access: 'paid' })).statusCode).toBe(400);
    const paid = (await publish({ access: 'paid', priceHtg: 25000, priceUsd: 200 })).json().id;
    const locked = (await call('GET', `/v1/videos/${paid}`, viewer)).json();
    expect(locked).toMatchObject({ locked: true, priceHtg: 25000, priceUsd: 200 });
    expect(locked.playbackUrl).toBeUndefined();
    expect((await call('GET', `/v1/videos/${paid}/download`, viewer)).json().code).toBe('locked');

    const free = (await publish({})).json().id;
    expect((await call('GET', `/v1/videos/${free}/download`, viewer)).json().code).toBe('subscription_required');
    expect((await call('POST', '/v1/admin/subscriptions', viewer, { username: 'spectateur', plan: 'monthly' })).statusCode).toBe(403);
    expect((await call('POST', '/v1/admin/subscriptions', admin, { username: 'spectateur', plan: 'annual' })).statusCode).toBe(204);
    const { url } = (await call('GET', `/v1/videos/${free}/download`, viewer)).json();
    expect((await app.inject({ method: 'GET', url })).headers['content-disposition']).toContain('attachment');
    expect((await call('GET', `/v1/videos/${paid}/download`, viewer)).json().code).toBe('locked');

    expect((await call('PUT', '/v1/creator/prices', author, { priceHtg: 50000, priceUsd: 400 })).statusCode).toBe(204);
    const members = (await publish({ access: 'subscribers' })).json().id;
    expect((await call('GET', `/v1/videos/${members}`, viewer)).json().locked).toBe(true);
    await sql.query("INSERT INTO entitlements (user_id, kind, creator_id, ends_at, source) SELECT u.id, 'creator', v.creator_id, now() + interval '1 day', 'admin' FROM users u, videos v WHERE u.email='spectateur@example.test' AND v.id=$1", [members]);
    expect((await call('GET', `/v1/videos/${members}`, viewer)).json().locked).toBe(false);

    expect((await call('PUT', '/v1/admin/plans/monthly', admin, { priceHtg: 30000, priceUsd: 250 })).statusCode).toBe(204);
    expect((await call('GET', '/v1/plans', viewer)).json()).toMatchObject({ paymentsAvailable: false, items: [{ code: 'monthly', priceUsd: 250 }, { code: 'annual', priceUsd: null }] });
  });
});

describe('réactions, commentaires, chaînes, recherche et Shorts', () => {
  let id: string;
  beforeAll(async () => {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=24', '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'vertical.mp4')]);
    const up = await upload(author, 'video', 'video/mp4', readFileSync(join(dir, 'vertical.mp4')));
    id = (await call('POST', '/v1/videos', author, { uploadId: up.id, title: 'Danse 100% verticale', description: '', categoryId: category, visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json().id;
    await processed();
    await decide('videos', id, moderator);
  });
  const seen = async (token?: string) => (await call('GET', `/v1/videos/${id}`, token)).json();

  it('compte les réactions et les vues une seule fois par compte', async () => {
    expect((await call('PUT', `/v1/videos/${id}/reaction`, undefined, { value: 1 })).statusCode).toBe(401);
    await call('PUT', `/v1/videos/${id}/reaction`, viewer, { value: 1 });
    await call('PUT', `/v1/videos/${id}/reaction`, viewer, { value: 1 });
    await seen(viewer);
    await seen(author);
    expect(await seen(viewer)).toMatchObject({ likes: 1, dislikes: 0, views: 1, myReaction: 1 });
    await call('PUT', `/v1/videos/${id}/reaction`, viewer, { value: -1 });
    expect(await seen(viewer)).toMatchObject({ likes: 0, dislikes: 1, myReaction: -1 });
  });

  it('gère les commentaires : visiteur en lecture seule, retrait par les personnes autorisées', async () => {
    expect((await call('POST', `/v1/videos/${id}/comments`, undefined, { body: 'x' })).statusCode).toBe(401);
    expect((await call('POST', `/v1/videos/${id}/comments`, viewer, { body: '   ' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/videos/${id}/comments`, viewer, { body: 'Bravo !' })).statusCode).toBe(204);
    const [comment] = (await call('GET', `/v1/videos/${id}/comments`)).json().items;
    expect(comment).toMatchObject({ body: 'Bravo !', author: 'spectateur', canDelete: false });
    const third = await account('troisieme');
    expect((await call('DELETE', `/v1/comments/${comment.id}`, third)).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/comments/${comment.id}`, author)).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${id}/comments`, viewer)).json().items).toEqual([]);
  });

  it('suit une chaîne et affiche ses compteurs', async () => {
    expect((await call('PUT', '/v1/creators/auteur/follow', author)).statusCode).toBe(400);
    expect((await call('PUT', '/v1/creators/auteur/follow', viewer)).statusCode).toBe(204);
    expect((await call('GET', '/v1/creators/AUTEUR', viewer)).json()).toMatchObject({ followers: 1, followed: true, self: false });
    expect((await call('DELETE', '/v1/creators/auteur/follow', viewer)).statusCode).toBe(204);
    expect((await call('GET', '/v1/creators/auteur')).json()).toMatchObject({ followers: 0, followed: false });
  });

  it('cherche sans interpréter les jokers et isole les Shorts', async () => {
    const titles = async (query: string) => (await call('GET', `/v1/videos?${query}`, viewer)).json().items.map((v: { title: string }) => v.title);
    expect(await titles('q=100%25')).toEqual(['Danse 100% verticale']);
    expect(await titles('q=%25%25')).toEqual([]);
    expect(await titles('shorts=true')).toEqual(['Danse 100% verticale']);
    expect((await titles('author=auteur')).length).toBeGreaterThan(1);
    expect((await call('GET', '/v1/creators?q=aut')).json().items).toContainEqual({ username: 'auteur', displayName: 'auteur' });
  });
});
