import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
let author: string, viewer: string, moderator: string, admin: string;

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
  it('réserve la publication aux créateurs dont la pièce, demandée une fois, a été validée', async () => {
    const fresh = await account('nouveau');
    const publish = () => call('POST', '/v1/videos', fresh, { uploadId: '00000000-0000-4000-8000-000000000009', title: 'Essai', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true });
    const send = () => call('POST', '/v1/uploads', fresh, { kind: 'video', mime: 'video/mp4', size: video.length });
    expect((await publish()).json().code).toBe('creator_required');
    expect((await send()).json().code).toBe('creator_required');
    expect((await call('PUT', '/v1/creator/prices', fresh, { priceHtg: 50000, priceUsd: 500 })).json().code).toBe('creator_required');
    const own = (await performer(fresh, '1990-01-01', true)).json().id;
    expect((await performer(fresh, '1990-01-01', true)).json().code).toBe('identity_already_sent');
    expect((await send()).statusCode).toBe(403);
    expect((await decide('performers', own, admin)).statusCode).toBe(204);
    expect((await send()).statusCode).toBe(201);
  });
  it('ne publie qu’après vérification par un tiers, montre un aperçu sans compte et se retire sur signalement', async () => {
    const person = (await performer(author)).json().id;
    const { id } = (await submit(author, [person])).json();
    await processed();
    const mine = (await call('GET', `/v1/videos/${id}`, author)).json();
    expect(mine).toMatchObject({ status: 'in_review' });
    expect(mine.durationMs).toBeGreaterThan(1500);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
    expect((await decide('performers', person, moderator)).statusCode).toBe(403);
    const seen = (await call('GET', '/v1/moderation/queue', moderator)).json();
    expect(seen.performers).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain('Personne Fictive');
    const queue = (await call('GET', '/v1/moderation/queue', admin)).json();
    const document = queue.performers[0].identity.id as string;
    expect((await call('GET', `/v1/moderation/documents/${document}`, moderator)).statusCode).toBe(403);
    expect((await call('GET', `/v1/moderation/documents/${document}`, admin)).statusCode).toBe(200);
    expect((await decide('performers', person, admin)).statusCode).toBe(204);
    // Dès que la pièce est validée, la publication sort sans autre contrôle.
    const feed = (await call('GET', '/v1/videos', viewer)).json().items;
    expect(feed.map((v: { id: string }) => v.id)).toEqual([id]);
    const watch = (await call('GET', `/v1/videos/${id}`, viewer)).json();
    const played = await app.inject({ method: 'GET', url: watch.playbackUrl, headers: { range: 'bytes=0-11', 'sec-fetch-dest': 'video' } });
    expect(played.statusCode).toBe(206);
    expect(played.rawPayload.subarray(4, 8).toString()).toBe('ftyp');
    expect((await call('GET', watch.playbackUrl.replace(/sig=.*/, 'sig=faux'))).statusCode).toBe(403);
    expect((await call('GET', '/v1/media?key=private/x&exp=9999999999&sig=x')).statusCode).toBe(403);


    // Sans compte : la liste et un aperçu court, jamais la vidéo entière.
    const visitor = (await call('GET', `/v1/videos/${id}`)).json();
    expect(visitor.playbackUrl).toBeUndefined();
    expect((await call('GET', '/v1/videos')).json().items).toHaveLength(1);
    const full = (await app.inject({ method: 'GET', url: watch.playbackUrl, headers: { 'sec-fetch-dest': 'video' } })).rawPayload.length;
    const preview = await app.inject({ method: 'GET', url: visitor.previewUrl });
    expect(preview.statusCode).toBe(200);
    expect(preview.rawPayload.length).toBeLessThan(full);
    expect((await call('GET', `/v1/videos/${id}`, 'jeton-perime')).statusCode).toBe(401);

    expect((await call('POST', `/v1/videos/${id}/reports`, undefined, { reason: 'no_consent', details: 'Essai' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/moderation/queue', viewer)).statusCode).toBe(403);
    const report = (await call('GET', '/v1/moderation/queue', moderator)).json().reports[0];
    expect(report).toMatchObject({ reason: 'no_consent' });
    expect((await decide('reports', report.id, author)).statusCode).toBe(403);
    expect((await decide('reports', report.id, moderator)).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
  });
  it('publie seule quand les identités sont vérifiées, et jamais sans elles, même en base', async () => {
    const direct = (await submit(author, [], true)).json().id;
    await processed();
    expect((await call('GET', `/v1/videos/${direct}`, viewer)).json().status).toBe('published');
    const person = (await performer(author)).json().id;
    const { id } = (await submit(author, [person])).json();
    await processed();
    await expect(sql.query("UPDATE videos SET status='published' WHERE id=$1", [id])).rejects.toThrow(/verified_identity/);
    expect((await decide('performers', person, admin, false)).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${id}`, author)).json().status).toBe('removed');
  });
  it("un membre n'accède pas à la modération", async () => {
    expect((await call('GET', '/v1/moderation/queue', viewer)).statusCode).toBe(403);
  });
  it('marque en échec un fichier illisible', async () => {
    const broken = Buffer.concat([Buffer.from('0000001866747970', 'hex'), Buffer.alloc(200)]);
    const up = await upload(author, 'video', 'video/mp4', broken);
    const { id } = (await call('POST', '/v1/videos', author, { uploadId: up.id, title: 'Cassée', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json();
    await processed();
    expect((await call('GET', `/v1/videos/${id}`, author)).json().status).toBe('failed');
  });
});

describe('accès, abonnements et logo', () => {
  const pixels = (file: string, crop: string) => Math.max(...execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `crop=${crop}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']));
  const publish = async (extra: object) => {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=black:size=800x600', '-frames:v', '1', join(dir, 'noir.png')]);
    const up = await upload(author, 'photo', 'image/png', readFileSync(join(dir, 'noir.png')));
    const res = await call('POST', '/v1/videos', author, { uploadId: up.id, kind: 'photo', title: 'Photo', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true, ...extra });
    await processed();
    return res;
  };
  const fetched = async (url: string) => {
    const file = join(dir, 'recu.jpg');
    writeFileSync(file, (await app.inject({ method: 'GET', url, headers: { 'sec-fetch-dest': 'image' } })).rawPayload);
    return file;
  };

  it('incruste le logo en haut à droite et le pseudo en bas à droite de chaque photo', async () => {
    const { id } = (await publish({})).json();
    const photo = await fetched((await call('GET', `/v1/videos/${id}`, viewer)).json().playbackUrl);
    expect(pixels(photo, '200:80:600:0')).toBeGreaterThan(150);
    expect(pixels(photo, '200:80:600:520')).toBeGreaterThan(150);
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
    // L'administrateur ouvre une publication vendue à l'unité sans l'acheter.
    expect((await call('GET', `/v1/videos/${paid}`, admin)).json()).toMatchObject({ locked: false, playbackUrl: expect.any(String) });
    expect((await call('GET', `/v1/videos/${paid}/download`, admin)).json().code).not.toBe('locked');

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
    id = (await call('POST', '/v1/videos', author, { uploadId: up.id, title: 'Danse 100% verticale', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true, reel: true /* ancienne application */ })).json().id;
    await processed();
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

  it('classe les tendances sur les vues récentes, sans page suivante', async () => {
    const feed = async (query: string) => (await call('GET', `/v1/videos?${query}`, viewer)).json();
    const all = (await feed('limit=50')).items as { id: string }[];
    const [first, second] = [all.at(-1)!.id, all[0]!.id];
    await sql.query('DELETE FROM video_views');
    for (const name of ['un', 'deux']) await call('GET', `/v1/videos/${first}`, await account(`fan_${name}`));
    await call('GET', `/v1/videos/${second}`, viewer);
    expect((await feed('trending=true')).items.map((v: { id: string }) => v.id)).toEqual([first, second]);
    expect((await feed('trending=true&limit=1')).nextBefore).toBeNull();
    // Des vues anciennes ne comptent plus.
    await sql.query("UPDATE video_views SET created_at = now() - interval '8 days' WHERE video_id = $1", [first]);
    expect((await feed('trending=true')).items.map((v: { id: string }) => v.id)).toEqual([second]);
  });

  it('applique les filtres aux publications simples comme aux groupes', async () => {
    const feed = async (query: string) => (await call('GET', `/v1/videos?limit=50&${query}`, viewer)).json().items as { id: string; publishedAt: string }[];
    const all = await feed('');
    // La page suivante ne redonne pas ce qui est déjà vu.
    const next = await feed(`before=${encodeURIComponent(all[1]!.publishedAt)}`);
    expect(next.map((v) => v.id)).toEqual(all.slice(2).map((v) => v.id));
    // Une publication à plusieurs médias suit les mêmes filtres.
    const group = '6f0c1a52-5f0e-4b6e-9a59-2f6a3d1c9b10';
    await sql.query('UPDATE videos SET group_id = $1 WHERE id = $2', [group, all[0]!.id]);
    expect((await feed('')).map((v) => v.id)).toContain(all[0]!.id);
    expect(await feed('author=spectateur')).toEqual([]);
    expect(await feed('q=introuvable')).toEqual([]);
    await sql.query('UPDATE videos SET group_id = NULL WHERE group_id = $1', [group]);
  });

  it('suit une chaîne et affiche ses compteurs', async () => {
    expect((await call('PUT', '/v1/creators/auteur/follow', author)).statusCode).toBe(400);
    expect((await call('PUT', '/v1/creators/auteur/follow', viewer)).statusCode).toBe(204);
    expect((await call('GET', '/v1/creators/AUTEUR', viewer)).json()).toMatchObject({ followers: 1, followed: true, self: false });
    expect((await call('DELETE', '/v1/creators/auteur/follow', viewer)).statusCode).toBe(204);
    expect((await call('GET', '/v1/creators/auteur')).json()).toMatchObject({ followers: 0, followed: false });
  });

  it('ne compte la vue d’un reel préchargé qu’à son passage à l’écran', async () => {
    await sql.query('DELETE FROM video_views WHERE video_id = $1', [id]);
    expect((await call('GET', `/v1/videos/${id}?peek=true`, viewer)).json().views).toBe(0);
    expect((await call('POST', `/v1/videos/${id}/view`, viewer)).statusCode).toBe(204);
    expect((await call('GET', `/v1/videos/${id}?peek=true`, viewer)).json().views).toBe(1);
    expect((await call('POST', `/v1/videos/${id}/view`)).statusCode).toBe(401);
  });

  it('met toutes les publications dans un seul fil, sans chercher les jokers', async () => {
    const titles = async (query: string, token = viewer) => (await call('GET', `/v1/videos?${query}`, token)).json().items.map((v: { title: string }) => v.title);
    expect(await titles('q=100%25')).toEqual(['Danse 100% verticale']);
    expect(await titles('q=%25%25')).toEqual([]);
    // L'ancien filtre des reels et l'ancien choix à la publication n'écartent plus rien.
    expect(await titles('shorts=true')).toEqual(await titles(''));
    expect((await call('GET', `/v1/videos?q=100%25`, viewer)).json().items[0]).not.toHaveProperty('short');
    expect((await titles('author=auteur')).length).toBeGreaterThan(1);
    expect((await call('GET', '/v1/creators?q=aut')).json().items).toContainEqual({ username: 'auteur', displayName: 'auteur' });
  });

  it('réserve l’onglet Abonnements aux créateurs suivis', async () => {
    const feed = async (token?: string) => (await call('GET', '/v1/videos?following=true&limit=50', token)).json().items as { author: string; status: string }[];
    const fresh = await account('nouveau_venu');
    expect(await feed()).toEqual([]);
    expect(await feed(fresh)).toEqual([]);
    // « auteur » a un prix d'abonnement à ce stade : le suivi est posé directement en base.
    const follow = `INSERT INTO follows (follower_user_id, creator_user_id) SELECT f.user_id, c.user_id FROM user_profiles f, user_profiles c WHERE f.username = 'nouveau_venu' AND c.username = 'auteur'`;
    await sql.query(follow);
    const items = await feed(fresh);
    expect(items.length).toBeGreaterThan(0);
    // Seulement ce créateur, et seulement ce qui est publié.
    expect(new Set(items.map((v) => `${v.author} ${v.status}`))).toEqual(new Set(['auteur published']));
    await call('DELETE', '/v1/creators/auteur/follow', fresh);
    expect(await feed(fresh)).toEqual([]);
  });
});

describe('stories, messages et notifications', () => {
  const story = async (title: string) => {
    const up = await upload(author, 'video', 'video/mp4', video);
    const { id } = (await call('POST', '/v1/videos', author, { uploadId: up.id, story: true, title, description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json();
    await processed();
    return id as string;
  };
  const notifications = async (token: string) => (await call('GET', '/v1/notifications', token)).json();

  it('montre une story 24 h, hors du fil, et prévient les abonnés', async () => {
    await call('PUT', '/v1/creators/auteur/follow', viewer);
    const id = await story('Ma story');
    expect((await call('GET', '/v1/videos', viewer)).json().items.map((v: { id: string }) => v.id)).not.toContain(id);
    expect((await call('GET', '/v1/stories')).statusCode).toBe(401);
    expect((await call('GET', '/v1/stories', viewer)).json().items[0]).toMatchObject({ id, isStory: true, seen: false });
    await call('GET', `/v1/videos/${id}`, viewer);
    expect((await call('GET', '/v1/stories', viewer)).json().items[0].seen).toBe(true);
    expect((await notifications(viewer)).items[0]).toMatchObject({ kind: 'new_story', actor: 'auteur', videoId: id });
    await sql.query("UPDATE videos SET published_at = now() - interval '25 hours' WHERE id=$1", [id]);
    expect((await call('GET', '/v1/stories', viewer)).json().items).toEqual([]);
    expect((await call('GET', `/v1/videos/${id}`, viewer)).statusCode).toBe(404);
    expect((await call('GET', `/v1/videos/${id}/download`, viewer)).statusCode).toBe(404);
  });

  it('notifie une fois par « j’aime » et les marque comme lues', async () => {
    const id = await story('Autre story');
    await call('POST', '/v1/notifications/read', author);
    for (const value of [1, -1, 1]) await call('PUT', `/v1/videos/${id}/reaction`, viewer, { value });
    await call('POST', `/v1/videos/${id}/comments`, viewer, { body: 'Super' });
    const mine = await notifications(author);
    expect(mine.unread).toBeLessThanOrEqual(2);
    expect(mine.items.filter((n: { kind: string; videoId: string }) => n.videoId === id).map((n: { kind: string }) => n.kind).sort()).toEqual(['comment', 'like', 'published']);
    // Les raccourcis de la page Messages : chaque catégorie a son compte et se lit séparément.
    const inbox = async (category: string) => (await call('GET', `/v1/notifications?category=${category}`, author)).json();
    expect((await inbox('likes')).items.map((n: { kind: string }) => n.kind)).toContain('like');
    expect((await inbox('likes')).items.every((n: { kind: string }) => n.kind === 'like')).toBe(true);
    expect((await inbox('comments')).items.every((n: { kind: string }) => n.kind === 'comment')).toBe(true);
    expect((await inbox('others')).items.map((n: { kind: string }) => n.kind)).toContain('published');
    expect((await inbox('likes')).unreadKinds).toMatchObject({ likes: 1, comments: 1 });
    await call('POST', '/v1/notifications/read?category=likes', author);
    expect((await inbox('likes')).unreadKinds).toMatchObject({ likes: 0, comments: 1 });
    expect((await call('GET', '/v1/notifications?category=autre', author)).statusCode).toBe(400);
    await call('POST', '/v1/notifications/read', author);
    expect((await notifications(author)).unread).toBe(0);
  });

  it('réserve une conversation à ses deux participants et respecte le blocage', async () => {
    expect((await call('POST', '/v1/conversations', viewer, { username: 'spectateur' })).statusCode).toBe(400);
    const { id } = (await call('POST', '/v1/conversations', viewer, { username: 'AUTEUR' })).json();
    expect((await call('POST', '/v1/conversations', author, { username: 'spectateur' })).json().id).toBe(id);
    // Le serveur ne reçoit que des enveloppes chiffrées.
    const key = (c: string) => `${c.repeat(43)}=`;
    const [mine, theirs] = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
    expect((await call('PUT', `/v1/devices/${mine}`, viewer, { publicKey: key('a') })).statusCode).toBe(204);
    expect((await call('PUT', `/v1/devices/${mine}`, viewer, { publicKey: key('b') })).statusCode).toBe(409);
    expect((await call('PUT', `/v1/devices/${theirs}`, author, { publicKey: key('c') })).statusCode).toBe(204);
    const envelope = { v: 1, from: mine, eph: key('e'), box: 'Q'.repeat(40), keys: { [mine]: 'k'.repeat(80), [theirs]: 'k'.repeat(80) } };
    expect((await call('POST', `/v1/conversations/${id}/messages`, viewer, { body: 'Bonjour' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/conversations/${id}/messages`, viewer, { envelope: { ...envelope, from: theirs } })).json().code).toBe('invalid_envelope');
    expect((await call('POST', `/v1/conversations/${id}/messages`, viewer, { envelope: { ...envelope, keys: { [mine]: 'k'.repeat(80) } } })).json().code).toBe('invalid_envelope');
    expect((await call('POST', `/v1/conversations/${id}/messages`, viewer, { envelope })).statusCode).toBe(204);
    const other = await account('quatrieme');
    // Un créateur ne reçoit que les messages de ses abonnés.
    expect((await call('POST', '/v1/conversations', other, { username: 'auteur' })).json().code).toBe('subscription_required');
    // Le compte administrateur est abonné d'office à tous les créateurs, sans être compté parmi leurs abonnés.
    expect((await call('GET', '/v1/creators/auteur', admin)).json()).toMatchObject({ subscribed: true });
    expect((await call('GET', '/v1/creators/auteur', other)).json()).toMatchObject({ subscribed: false });
    expect((await call('GET', `/v1/conversations/${id}`, viewer)).json().canWrite).toBe(true);
    expect((await call('GET', `/v1/conversations/${id}`, other)).statusCode).toBe(404);
    expect((await call('GET', `/v1/conversations/${id}`, admin)).statusCode).toBe(404);
    expect((await call('POST', `/v1/conversations/${id}/messages`, other, { envelope })).statusCode).toBe(404);
    expect((await notifications(author)).unreadMessages).toBe(1);
    expect((await call('GET', '/v1/conversations', author)).json().items[0]).toMatchObject({ username: 'spectateur', envelope: { box: 'Q'.repeat(40) }, senderKey: key('a'), unread: 1 });
    const thread = (await call('GET', `/v1/conversations/${id}`, author)).json();
    expect(thread.items[0]).toMatchObject({ mine: false, envelope: { box: 'Q'.repeat(40) }, senderKey: key('a') });
    expect(thread.devices).toHaveLength(2);
    expect((await notifications(author)).unreadMessages).toBe(0);
    expect((await call('PUT', `/v1/users/${thread.userId}/block`, author)).statusCode).toBe(204);
    expect((await call('POST', `/v1/conversations/${id}/messages`, viewer, { envelope })).statusCode).toBe(403);
  });
});

describe('options des commentaires et enregistrements', () => {
  let id: string;
  let fan: string;
  beforeAll(async () => {
    fan = await account('cinquieme');
    const up = await upload(author, 'video', 'video/mp4', video);
    id = (await call('POST', '/v1/videos', author, { uploadId: up.id, title: 'Pour les options', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json().id;
    await processed();
  });
  const list = async (token: string, sort = 'recent') => (await call('GET', `/v1/videos/${id}/comments?sort=${sort}`, token)).json();
  const post = (token: string, body: string, parentId?: string) => call('POST', `/v1/videos/${id}/comments`, token, { body, parentId });

  it('gère réponses, « j’aime », modification et tri', async () => {
    await post(fan, 'premier');
    await post(fan, 'second');
    const first = (await list(fan)).items.find((c: { body: string }) => c.body === 'premier');
    expect((await post(author, 'merci', first.id)).statusCode).toBe(204);
    expect((await call('PUT', `/v1/comments/${first.id}/like`, author, { liked: true })).statusCode).toBe(204);
    expect((await list(author, 'top')).items[0]).toMatchObject({ body: 'premier', likes: 1, liked: true, mine: false });
    expect((await call('PUT', `/v1/comments/${first.id}`, author, { body: 'pas à moi' })).statusCode).toBe(404);
    expect((await call('PUT', `/v1/comments/${first.id}`, fan, { body: 'corrigé' })).statusCode).toBe(204);
    expect((await list(fan)).items.find((c: { id: string }) => c.id === first.id)).toMatchObject({ body: 'corrigé', edited: true, mine: true });
    expect((await call('GET', '/v1/notifications', fan)).json().items[0]).toMatchObject({ kind: 'reply', actor: 'auteur' });
  });

  it('signale un commentaire, le retire avec ses réponses après décision', async () => {
    const target = (await list(author)).items.find((c: { body: string }) => c.body === 'corrigé');
    expect((await call('POST', `/v1/comments/${target.id}/reports`, author, { reason: 'harassment' })).statusCode).toBe(204);
    const [report] = (await call('GET', '/v1/moderation/queue', moderator)).json().commentReports;
    expect(report).toMatchObject({ body: 'corrigé', reason: 'harassment' });
    expect((await call('POST', `/v1/moderation/comment-reports/${report.id}`, fan, { approve: true })).statusCode).toBe(403);
    expect((await call('POST', `/v1/moderation/comment-reports/${report.id}`, moderator, { approve: true })).statusCode).toBe(204);
    expect((await list(fan)).items.map((c: { body: string }) => c.body)).toEqual(['second']);
  });

  it('laisse l’auteur fermer les commentaires', async () => {
    expect((await call('PUT', `/v1/videos/${id}/comments-enabled`, fan, { enabled: false })).statusCode).toBe(404);
    expect((await call('PUT', `/v1/videos/${id}/comments-enabled`, author, { enabled: false })).statusCode).toBe(204);
    expect((await post(fan, 'x')).json().code).toBe('comments_disabled');
    expect((await list(fan)).enabled).toBe(false);
  });

  it('enregistre une publication et la retire de la liste', async () => {
    expect((await call('PUT', `/v1/videos/${id}/saved`, fan, { saved: true })).statusCode).toBe(204);
    expect((await call('GET', '/v1/videos/saved', fan)).json().items.map((v: { id: string }) => v.id)).toEqual([id]);
    expect((await call('GET', `/v1/videos/${id}`, fan)).json()).toMatchObject({ saved: true, mine: false });
    await call('PUT', `/v1/videos/${id}/saved`, fan, { saved: false });
    expect((await call('GET', '/v1/videos/saved', fan)).json().items).toEqual([]);
  });
});

describe('protection contre le téléchargement', () => {
  const get = (url: string, headers: Record<string, string> = {}) => app.inject({ method: 'GET', url, headers });

  it('ne sert le fichier complet qu’au lecteur, et ne laisse pas fabriquer un téléchargement', async () => {
    const fan = await account('sixieme');
    const items = (await call('GET', '/v1/videos?limit=50', fan)).json().items;
    const id = items.find((v: { title: string }) => v.title === 'Pour les options').id;
    const url: string = (await call('GET', `/v1/videos/${id}`, fan)).json().playbackUrl;
    expect((await get(url, { 'sec-fetch-dest': 'video' })).statusCode).toBe(200);
    expect((await get(url, { 'x-tidous-player': '1' })).headers['cache-control']).toContain('no-store');
    for (const headers of [{}, { 'sec-fetch-dest': 'document' }, { 'sec-fetch-dest': 'empty' }] as Record<string, string>[])
      expect((await get(url, headers)).json().code).toBe('player_only');
    expect((await get(`${url}&dl=1`)).json().code).toBe('invalid_link');
    expect((await get(url.replace(/&u=[^&]+/, ''), { 'sec-fetch-dest': 'video' })).json().code).toBe('invalid_link');
  });
});

describe('commission de la plateforme', () => {
  it('est fixée par un administrateur seulement et lisible par les créateurs', async () => {
    expect((await call('GET', '/v1/commission', author)).json()).toEqual({ percent: null });
    expect((await call('PUT', '/v1/admin/commission', moderator, { percent: 20 })).statusCode).toBe(403);
    expect((await call('PUT', '/v1/admin/commission', admin, { percent: 120 })).statusCode).toBe(400);
    expect((await call('PUT', '/v1/admin/commission', admin, { percent: 22.5 })).statusCode).toBe(204);
    expect((await call('GET', '/v1/commission', author)).json()).toEqual({ percent: 22.5 });
  });
});

describe('partage', () => {
  it('donne un lien d’une heure, impossible à prolonger', async () => {
    const fan = await account('septieme');
    const items = (await call('GET', '/v1/videos?limit=50', fan)).json().items;
    const id = items.find((v: { title: string }) => v.title === 'Pour les options').id;
    expect((await call('POST', `/v1/videos/${id}/share`)).statusCode).toBe(401);
    const { token, expiresAt } = (await call('POST', `/v1/videos/${id}/share`, fan)).json();
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(3_600_000);
    expect((await call('GET', `/v1/share/${token}`)).json()).toEqual({ id });
    const [video_, exp, sig] = token.split('.');
    expect((await call('GET', `/v1/share/${video_}.${Number(exp) + 3600}.${sig}`)).statusCode).toBe(410);
    expect((await call('GET', `/v1/share/${video_}.${Number(exp) - 7200}.${sig}`)).json().code).toBe('link_expired');
  });
});

describe('taux de change', () => {
  it('calcule les gourdes laissées vides, sans toucher aux montants fixés', async () => {
    expect((await call('GET', '/v1/exchange-rate')).json()).toEqual({ htgPerUsd: null });
    expect((await call('PUT', '/v1/admin/plans/monthly', admin, { priceHtg: null, priceUsd: 500 })).json().code).toBe('htg_price_required');
    expect((await call('PUT', '/v1/admin/exchange-rate', moderator, { htgPerUsd: 132.5 })).statusCode).toBe(403);
    expect((await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 132.5 })).statusCode).toBe(204);
    expect((await call('PUT', '/v1/admin/plans/monthly', admin, { priceHtg: null, priceUsd: 500 })).statusCode).toBe(204);
    const monthly = async () => (await call('GET', '/v1/plans')).json().items.find((p: { code: string }) => p.code === 'monthly');
    expect(await monthly()).toMatchObject({ priceHtg: 66300, priceUsd: 500 });
    await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 140 });
    expect(await monthly()).toMatchObject({ priceHtg: 70000 });
    await call('PUT', '/v1/admin/plans/monthly', admin, { priceHtg: 60000, priceUsd: 500 });
    expect(await monthly()).toMatchObject({ priceHtg: 60000 });
  });
});

describe('abonnement à un créateur', () => {
  it('ouvre la messagerie une fois accordé par l’administration', async () => {
    const fan = await account('huitieme');
    const open = () => call('POST', '/v1/conversations', fan, { username: 'auteur' });
    expect((await open()).statusCode).toBe(403);
    expect((await call('POST', '/v1/admin/subscriptions', admin, { username: 'huitieme', plan: 'monthly', creator: 'personne' })).json().code).toBe('creator_not_found');
    expect((await call('POST', '/v1/admin/subscriptions', admin, { username: 'huitieme', plan: 'monthly', creator: 'Auteur' })).statusCode).toBe(204);
    expect((await open()).statusCode).toBe(201);
    // Un abonnement à un créateur n'est pas un abonnement à la plateforme.
    expect((await call('GET', '/v1/plans', fan)).json().activeUntil).toBeNull();
  });
});

describe('créateurs, messages vocaux et clé de messagerie', () => {
  it('laisse un créateur vérifié écrire à un autre créateur sans abonnement', async () => {
    expect((await call('POST', '/v1/conversations', moderator, { username: 'auteur' })).statusCode).toBe(201);
  });

  it('fait payer le suivi quand le créateur a un prix d’abonnement', async () => {
    const fan = await account('neuvieme');
    const follow = () => call('PUT', '/v1/creators/auteur/follow', fan);
    expect((await call('PUT', '/v1/creator/prices', author, { priceHtg: 100000, priceUsd: 800 })).statusCode).toBeLessThan(300);
    expect((await follow()).json().code).toBe('subscription_required');
    expect((await call('PUT', '/v1/creators/auteur/follow', admin)).statusCode).toBe(204);
    expect((await call('POST', '/v1/conversations', admin, { username: 'auteur' })).statusCode).toBeLessThan(300);
    await call('DELETE', '/v1/creators/auteur/follow', admin);
    expect((await call('POST', '/v1/admin/subscriptions', admin, { username: 'neuvieme', plan: 'monthly', creator: 'auteur' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/creators/auteur', fan)).json()).toMatchObject({ followed: true, subscribed: true });
    expect((await follow()).statusCode).toBe(204);
  });

  it('garde les messages vocaux entre les deux participants', async () => {
    const [a, b, c] = [await account('voixune'), await account('voixdeux'), await account('voixtrois')];
    const id = (await call('POST', '/v1/conversations', a, { username: 'voixdeux' })).json().id;
    const data = Buffer.alloc(200_000, 7).toString('base64');
    const audio = (await call('POST', `/v1/conversations/${id}/audio`, a, { data })).json().id;
    expect((await call('GET', `/v1/conversations/${id}/audio/${audio}`, b)).json().data).toBe(data);
    expect((await call('GET', `/v1/conversations/${id}/audio/${audio}`, c)).statusCode).toBe(404);
    expect((await call('POST', `/v1/conversations/${id}/audio`, c, { data })).statusCode).toBe(404);
  });

  it('plafonne les messages vocaux et les pièces d’identité envoyés en un jour', async () => {
    const [a, b] = [await account('bavardune'), await account('bavardeux')];
    const id = (await call('POST', '/v1/conversations', a, { username: 'bavardeux' })).json().id;
    const data = Buffer.alloc(400_000, 7).toString('base64');
    let sent = 0;
    while (sent < 100 && (await call('POST', `/v1/conversations/${id}/audio`, a, { data })).statusCode === 201) sent++;
    expect(sent).toBeLessThanOrEqual(75);
    expect((await call('POST', `/v1/conversations/${id}/audio`, a, { data })).json().code).toBe('audio_quota');
    // Le plafond est par compte : l'autre personne répond toujours.
    expect((await call('POST', `/v1/conversations/${id}/audio`, b, { data })).statusCode).toBe(201);
    const document = { kind: 'identity', mime: 'image/png', size: 100 };
    for (let i = 0; i < 12; i++) expect((await call('POST', '/v1/uploads', a, document)).statusCode).toBe(201);
    expect((await call('POST', '/v1/uploads', a, document)).json().code).toBe('too_many_documents');
  });

  it('rend la clé sauvegardée à son seul propriétaire', async () => {
    const [a, b] = [await account('cleune'), await account('cledeux')];
    expect((await call('GET', '/v1/key-backup', a)).json().backup).toBeNull();
    const backup = { salt: Buffer.alloc(16, 1).toString('base64'), box: Buffer.alloc(120, 2).toString('base64') };
    expect((await call('PUT', '/v1/key-backup', a, backup)).statusCode).toBe(204);
    expect((await call('GET', '/v1/key-backup', a)).json().backup).toEqual(backup);
    expect((await call('GET', '/v1/key-backup', b)).json().backup).toBeNull();
  });
});


describe('publication à plusieurs médias', () => {
  it('apparaît une seule fois dans le fil, avec tous ses médias sur sa page', async () => {
    const groupId = '7d0b3c1e-8a2f-4f6b-9c3d-1e2f3a4b5c6d';
    const ids: string[] = [];
    for (const title of ['Album un', 'Album deux']) {
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=navy:size=640x480', '-frames:v', '1', join(dir, 'album.png')]);
      const up = await upload(author, 'photo', 'image/png', readFileSync(join(dir, 'album.png')));
      const res = await call('POST', '/v1/videos', author, { uploadId: up.id, kind: 'photo', groupId, title, description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true });
      ids.push(res.json().id);
      await processed();
    }
    const feedOf = async (token: string) => ((await call('GET', '/v1/videos?limit=50', token)).json().items as { id: string; groupCount: number }[]).filter((v) => ids.includes(v.id));
    expect(await feedOf(await account('passante'))).toEqual([expect.objectContaining({ id: ids[0], groupCount: 2 })]);
    // « spectateur » a été bloqué par l'auteur plus haut : son fil ne montre pas ce groupe non plus.
    expect(await feedOf(viewer)).toEqual([]);
    const detail = (await call('GET', `/v1/videos/${ids[1]}`, await account('dixieme'))).json();
    expect(detail.group.map((m: { id: string }) => m.id)).toEqual(ids);
    // Personne d'autre ne peut glisser un média dans ce groupe.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:size=640x480', '-frames:v', '1', join(dir, 'intrus.png')]);
    const up = await upload(moderator, 'photo', 'image/png', readFileSync(join(dir, 'intrus.png')));
    const intrus = await call('POST', '/v1/videos', moderator, { uploadId: up.id, kind: 'photo', groupId, title: 'Intrus', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true });
    expect(intrus.json().code).toBe('invalid_group');
  });
});

describe('signalement automatique', () => {
  const publish = async (title: string, description: string) => {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=teal:size=640x480', '-frames:v', '1', join(dir, 'mot.png')]);
    const up = await upload(author, 'photo', 'image/png', readFileSync(join(dir, 'mot.png')));
    const id = (await call('POST', '/v1/videos', author, { uploadId: up.id, kind: 'photo', title, description, visibility: 'public', performerIds: [], noPeople: true, attestRights: true })).json().id as string;
    await processed();
    return id;
  };
  const status = async (id: string) => (await call('GET', `/v1/videos/${id}`, author)).json().status;

  it('retient une publication contenant un mot surveillé jusqu’à la décision de l’administration', async () => {
    const reader = await account('onzieme');
    const id = await publish('Sortie', 'Filmé à son INSU, hier.');
    expect(await status(id)).toBe('in_review');
    expect((await call('GET', `/v1/videos/${id}`, reader)).statusCode).toBe(404);
    const report = (await call('GET', '/v1/moderation/queue', admin)).json().reports.find((r: { video: { id: string } }) => r.video.id === id);
    expect(report).toMatchObject({ reason: 'keyword', details: 'Mots détectés : à son insu' });
    expect((await decide('reports', report.id, admin, false)).statusCode).toBe(204);
    expect(await status(id)).toBe('published');
  });
  it('laisse passer un mot qui en contient un autre, et suit la liste de l’administration', async () => {
    expect(await status(await publish('Violon', 'Un concert adorable.'))).toBe('published');
    expect((await call('POST', '/v1/moderation/words', moderator, { word: 'violon' })).statusCode).toBe(403);
    expect((await call('POST', '/v1/moderation/words', admin, { word: 'Violon' })).statusCode).toBe(204);
    const held = await publish('Des violons', '');
    expect(await status(held)).toBe('in_review');
    const report = (await call('GET', '/v1/moderation/queue', admin)).json().reports.find((r: { video: { id: string } }) => r.video.id === held);
    expect((await decide('reports', report.id, admin)).statusCode).toBe(204);
    expect(await status(held)).toBe('removed');
    expect((await call('DELETE', '/v1/moderation/words/violon', admin)).statusCode).toBe(204);
    expect((await call('GET', '/v1/moderation/words', admin)).json().items).not.toContain('violon');
  });
});

describe('paiement des créateurs', () => {
  it('cumule les ventes par période du 25 au 24 et enregistre un seul paiement', async () => {
    const fan = await account('payeur');
    const sell = (paid: boolean) => call('POST', '/v1/admin/subscriptions', admin, { username: 'payeur', plan: 'monthly', creator: 'auteur', paid });
    await call('PUT', '/v1/creator/prices', author, { priceHtg: 100000, priceUsd: 800 });
    await call('PUT', '/v1/admin/commission', admin, { percent: 25 });
    expect((await sell(true)).statusCode).toBe(204);
    expect((await sell(false)).statusCode).toBe(204); // offert : ne rapporte rien
    expect((await call('GET', '/v1/admin/payouts', fan)).statusCode).toBe(403);
    const items = async () => (await call('GET', '/v1/admin/payouts', admin)).json().items;
    expect(await items()).toMatchObject([{ username: 'auteur', sales: 1, grossUsd: 800, commissionUsd: 200, netUsd: 600, status: 'open' }]);

    // Le créateur voit ses revenus ; personne d'autre ne les voit.
    const earnings = async (who: typeof fan) => (await call('GET', '/v1/creator/earnings', who)).json().items;
    expect(await earnings(author)).toMatchObject([{ netUsd: 600, status: 'open' }]);
    expect(await earnings(fan)).toEqual([]);

    const setAccount = (body: object, who = author) => call('PUT', '/v1/creator/payout-account', who, body);
    expect((await setAccount({ method: 'moncash', holderName: 'Jean Test', number: '12' })).statusCode).toBe(400);
    expect((await setAccount({ method: 'natcash', holderName: 'Jean Test', number: '1234567' })).json().code).toBe('account_number_invalid');
    expect((await setAccount({ method: 'bank', holderName: 'Jean Test', number: '4111 1111 1111 1111', detail: 'Banque' })).json().code).toBe('card_refused');
    expect((await setAccount({ method: 'moncash', holderName: 'Jean Test', number: '+509 3712-3456' }, fan)).statusCode).toBe(403);
    expect((await setAccount({ method: 'moncash', holderName: 'Jean Test', number: '+509 3712-3456' })).statusCode).toBe(204);
    expect((await setAccount({ method: 'western_union', holderName: 'Jean Test', number: '+50937123456' })).statusCode).toBe(400); // ville et pays manquants
    expect((await setAccount({ method: 'western_union', holderName: 'Jean Test', number: '+50937123456', detail: 'Jacmel, Haïti' })).statusCode).toBe(204);
    expect((await setAccount({ method: 'other', holderName: 'Jean Test', number: 'jean@example.test', detail: 'Zelle' })).statusCode).toBe(204);
    expect((await setAccount({ method: 'moncash', holderName: 'Jean Test', number: '+509 3712-3456' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/creator/payout-account', author)).json().account).toMatchObject({ method: 'moncash', number: '+50937123456' });
    expect((await call('GET', '/v1/creator/payout-account', fan)).json().account).toBeNull();
    expect((await items())[0]).toMatchObject({ destination: 'MonCash · Jean Test · +50937123456' });

    const pay = async (period: string) => {
      const seen = (await items()).find((i: { period: string }) => i.period === period);
      return call('POST', '/v1/admin/payouts', admin, { username: 'auteur', period, method: 'moncash', reference: 'TX-1234', netUsd: seen.netUsd, destination: seen.destination ?? '' });
    };
    expect((await pay((await items())[0].period)).json().code).toBe('period_open');

    // La même vente faite le 24 puis le 25 juin 2025 tombe dans deux périodes différentes.
    // Le registre refuse toute modification ; seul ce test la force pour voyager dans le temps.
    const move = async (at: string) => {
      await sql.query('ALTER TABLE creator_ledger_entries DISABLE TRIGGER creator_ledger_immutable');
      await sql.query('UPDATE creator_ledger_entries SET created_at = $1', [at]);
      await sql.query('ALTER TABLE creator_ledger_entries ENABLE TRIGGER creator_ledger_immutable');
    };
    await expect(sql.query('DELETE FROM creator_ledger_entries')).rejects.toThrow('registre');
    await move('2025-06-24T12:00:00-04:00');
    expect((await items())[0]).toMatchObject({ period: '2025-06', status: 'late' });
    expect((await pay('2025-06')).statusCode).toBe(204);
    expect((await pay('2025-06')).json().code).toBe('already_paid');
    expect((await items())[0]).toMatchObject({ status: 'paid', reference: 'TX-1234', netUsd: 600 });
    await move('2025-06-25T12:00:00-04:00');
    expect((await items()).map((i: { period: string }) => i.period)).toContain('2025-07');
  });
});

describe('bibliothèque et Studio', () => {
  it('garde l’historique et laisse le créateur modifier sans échapper aux mots surveillés', async () => {
    const own = (await performer(author, '1990-01-01', true)).json();
    if (own.id) await decide('performers', own.id, admin);
    const id = (await submit(author, [], true)).json().id;
    await processed();
    const reader = await account('lectrice');
    expect((await call('GET', `/v1/videos/${id}`, author)).json().status).toBe('published');
    const history = async () => (await call('GET', '/v1/history', reader)).json().items.map((v: { id: string }) => v.id);
    await call('GET', `/v1/videos/${id}`, author);
    await call('GET', `/v1/videos/${id}`, reader);
    expect(await history()).toContain(id);
    expect((await call('DELETE', `/v1/history/${id}`, reader)).statusCode).toBe(204);
    expect(await history()).not.toContain(id);

    // Studio : réservé au créateur ; lui seul modifie.
    expect((await call('GET', '/v1/creator/studio', reader)).statusCode).toBe(403);
    expect((await call('GET', '/v1/creator/studio', author)).json().publications).toBeGreaterThan(0);
    // Statistiques : un jour par case, et la période d'avant à part.
    expect((await call('GET', '/v1/creator/analytics', reader)).statusCode).toBe(403);
    expect((await call('GET', '/v1/creator/analytics?days=5', author)).statusCode).toBe(400);
    const stats = async () => (await call('GET', '/v1/creator/analytics?days=7&offset=-300', author)).json();
    await sql.query('DELETE FROM video_views WHERE video_id = $1', [id]);
    const start = await stats();
    await call('GET', `/v1/videos/${id}`, reader);
    const after = await stats();
    expect(after.series).toHaveLength(7);
    expect(after.views).toBe(start.views + 1);
    expect(after.series.at(-1).views).toBe(start.series.at(-1).views + 1);
    expect(after.top).toContainEqual(expect.objectContaining({ id, periodViews: 1 }));
    await sql.query("UPDATE video_views SET created_at = now() - interval '10 days' WHERE video_id = $1", [id]);
    const old = await stats();
    expect(old.views).toBe(start.views);
    expect(old.previous.views).toBe(start.previous.views + 1);
    // Les chiffres d'un créateur ne montrent jamais ceux d'un autre.
    expect((await call('GET', '/v1/creator/analytics?days=7', moderator)).json()).toMatchObject({ views: 0, top: [] });
    const edit = (body: object, who = author) => call('PUT', `/v1/videos/${id}`, who, { title: 'Nouveau titre', description: '', visibility: 'public', access: 'free', ...body });
    expect((await edit({}, reader)).statusCode).toBe(403);
    expect((await edit({}, moderator)).statusCode).toBe(404);
    const state = async () => (await call('GET', `/v1/videos/${id}`, author)).json();
    const before = (await state()).publishedAt;
    expect((await edit({})).statusCode).toBe(204);
    expect(await state()).toMatchObject({ title: 'Nouveau titre', status: 'published' });
    expect((await edit({ description: 'avec un enfant' })).statusCode).toBe(204);
    expect((await state()).status).toBe('in_review');
    const report = (await call('GET', '/v1/moderation/queue', admin)).json().reports.find((r: { video: { id: string } }) => r.video.id === id);
    await decide('reports', report.id, admin, false);
    expect(await state()).toMatchObject({ status: 'published', publishedAt: before });
    expect((await call('DELETE', '/v1/history', reader)).statusCode).toBe(204);
  });
});
