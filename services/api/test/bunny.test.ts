/**
 * Parcours complet avec un faux Bunny (aucun appel à l'extérieur) : ce que le serveur envoie, signe et lit.
 * Il ne remplace pas un essai avec un vrai compte Bunny.
 */
import 'reflect-metadata';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';

const url = process.env.TEST_DATABASE_URL!;
const settings = { libraryId: '4242', apiKey: 'cle-bibliotheque', tokenKey: 'cle-des-liens', zone: 'tidous-test', password: 'mot-de-passe-zone' };

/** Le faux Bunny : une bibliothèque vidéo et une zone de fichiers, en mémoire. */
const videos = new Map<string, Record<string, unknown>>();
const files = new Map<string, Buffer>();
let down = false;
let bunny: Server;

function fakeBunny() {
  return createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      const reply = (status: number, data?: unknown) => {
        if (Buffer.isBuffer(data)) response.writeHead(status, { 'content-length': data.length }).end(data);
        else response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data ?? {}));
      };
      if (down) return reply(500);
      const library = `/library/${settings.libraryId}/videos`;
      if (request.url!.startsWith(library)) {
        if (request.headers.accesskey !== settings.apiKey) return reply(401);
        if (request.method === 'POST') {
          const guid = randomUUID();
          videos.set(guid, { guid, status: 0, encodeProgress: 0, length: 0, width: 0, height: 0, storageSize: 0 });
          return reply(200, { guid });
        }
        const video = videos.get(request.url!.slice(library.length + 1));
        return video ? reply(200, video) : reply(404);
      }
      if (request.url!.startsWith(`/${settings.zone}/`)) {
        if (request.headers.accesskey !== settings.password) return reply(401);
        const key = request.url!.slice(settings.zone.length + 2);
        if (request.method === 'PUT') {
          files.set(key, body);
          return reply(201);
        }
        if (request.method === 'DELETE') {
          files.delete(key);
          return reply(200);
        }
        return files.has(key) ? reply(200, files.get(key)) : reply(404);
      }
      reply(404);
    });
  });
}

let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
let author: string, viewer: string, admin: string;
let jpeg: Buffer;

type Method = 'GET' | 'POST' | 'PUT';
const call = (method: Method, path: string, token?: string, payload?: object | Buffer, extra: Record<string, string> = {}) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.7.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }), ...extra },
  });

async function account(name: string, role?: 'admin') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}

const reserve = (token: string, kind: string, mime: string, size: number) => call('POST', '/v1/uploads', token, { kind, mime, size });

async function sendFile(token: string, kind: string, data: Buffer, mime = 'image/jpeg') {
  const created = (await reserve(token, kind, mime, data.length)).json();
  expect((await call('PUT', created.uploadUrl, token, data)).statusCode).toBe(204);
  return created.id as string;
}

/** Ce que fait le navigateur : réserver, envoyer à Bunny (simulé), puis dire que c'est fini. */
async function sendVideo(token: string) {
  const created = (await reserve(token, 'video', 'video/mp4', 1000)).json();
  const guid = created.tus.headers.VideoId as string;
  Object.assign(videos.get(guid)!, { status: 1, storageSize: 1000 });
  expect((await call('POST', `/v1/uploads/${created.id}/complete`, token)).statusCode).toBe(204);
  return { uploadId: created.id as string, guid };
}

const publish = (token: string, uploadId: string, kind: 'video' | 'photo', more: object = {}) =>
  call('POST', '/v1/videos', token, { uploadId, kind, title: 'Publication de test', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true, ...more });

const encoded = (guid: string, more: object = {}) =>
  Object.assign(videos.get(guid)!, { status: 4, encodeProgress: 100, length: 30, width: 1280, height: 720, availableResolutions: '240p,360p,720p,1080p', hasMP4Fallback: true, thumbnailFileName: 'thumbnail.jpg', ...more });
const notify = (guid: string) => call('POST', '/v1/webhooks/bunny', undefined, { VideoLibraryId: 4242, VideoGuid: guid, Status: 3 });
const status = async (token: string, id: string) => (await call('GET', `/v1/videos/${id}`, token)).json();

const realFetch = globalThis.fetch;

beforeAll(async () => {
  bunny = fakeBunny();
  await new Promise<void>((done) => bunny.listen(0, '127.0.0.1', done));
  const fake = `http://127.0.0.1:${(bunny.address() as AddressInfo).port}`;
  // La diffusion (CDN) du faux Bunny : la liste de lecture principale, lue par le serveur avec un lien signé.
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const address = String(input instanceof Request ? input.url : input);
    if (!address.startsWith('https://vz-test.b-cdn.net/')) return realFetch(input, init);
    const signed = /^https:\/\/vz-test\.b-cdn\.net\/[0-9a-f-]{36}\/playlist\.m3u8\?token=HS256-[\w-]+&expires=\d+$/.test(address);
    return Promise.resolve(new Response(signed ? '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n360p/video.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720\n720p/video.m3u8\n' : 'refusé', { status: signed ? 200 : 403 }));
  });
  jpeg = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#7B2CBF' } }).jpeg().toBuffer();
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(loadConfig({
    APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1',
    BUNNY_STREAM_LIBRARY_ID: settings.libraryId, BUNNY_STREAM_API_KEY: settings.apiKey, BUNNY_STREAM_CDN_HOSTNAME: 'https://vz-test.b-cdn.net/', BUNNY_STREAM_TOKEN_KEY: settings.tokenKey, BUNNY_STREAM_API_URL: fake,
    BUNNY_STORAGE_ZONE: settings.zone, BUNNY_STORAGE_PASSWORD: settings.password, BUNNY_STORAGE_URL: fake,
  }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  [author, viewer, admin] = [await account('auteur'), await account('spectateur'), await account('chef', 'admin')];
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await app.close();
  await sql.end();
  bunny.close();
});

describe('Bunny', () => {
  it("range la pièce d'identité dans la zone privée et la montre à l'administration seule", async () => {
    const identity = await sendFile(author, 'identity', jpeg.subarray(0, 4000));
    expect([...files.keys()].some((k) => k.startsWith('private/'))).toBe(true);
    const declared = await call('POST', '/v1/performers', author, { legalName: 'Personne Fictive', dateOfBirth: '1995-05-05', identityUploadId: identity, self: true });
    expect(declared.statusCode).toBe(201);
    const shown = await call('GET', `/v1/moderation/documents/${identity}`, admin);
    expect(shown.statusCode).toBe(200);
    expect(shown.rawPayload.equals(jpeg.subarray(0, 4000))).toBe(true);
    expect((await call('GET', `/v1/moderation/documents/${identity}`, author)).statusCode).toBe(403);
    expect((await call('POST', `/v1/moderation/performers/${declared.json().id}`, admin, { approve: true })).statusCode).toBe(204);
  });

  it('autorise un envoi direct de la vidéo sans donner la clé', async () => {
    const created = (await reserve(author, 'video', 'video/mp4', 1000)).json();
    const { endpoint, headers } = created.tus;
    expect(endpoint).toMatch(/\/tusupload$/);
    expect(headers.LibraryId).toBe(settings.libraryId);
    expect(headers.AuthorizationSignature).toBe(createHash('sha256').update(`${settings.libraryId}${settings.apiKey}${headers.AuthorizationExpire}${headers.VideoId}`).digest('hex'));
    expect(JSON.stringify(created)).not.toContain(settings.apiKey);
    // Rien n'est arrivé chez Bunny : l'envoi n'est pas validé.
    expect((await call('POST', `/v1/uploads/${created.id}/complete`, author)).json().code).toBe('upload_incomplete');
    expect((await publish(author, created.id, 'video')).json().code).toBe('upload_missing');
    // Le serveur ne reçoit pas lui-même le contenu d'une vidéo.
    expect((await call('PUT', `/v1/uploads/${created.id}/content`, author, Buffer.alloc(1000))).statusCode).toBe(404);
    expect((await call('POST', `/v1/uploads/${created.id}/complete`, viewer)).statusCode).toBe(404);
  });

  it("publie la vidéo quand Bunny a fini d'encoder, avec des liens signés", async () => {
    const { uploadId, guid } = await sendVideo(author);
    const { id } = (await publish(author, uploadId, 'video')).json();
    expect((await status(author, id)).status).toBe('processing');
    Object.assign(videos.get(guid)!, { status: 3, encodeProgress: 50, length: 30 });
    expect((await notify(guid)).statusCode).toBe(204);
    expect((await status(author, id)).status).toBe('processing');
    encoded(guid);
    await notify(guid);
    const shown = await status(viewer, id);
    expect(shown.status).toBe('published');
    expect(shown.durationMs).toBe(30_000);
    expect(shown.overlayAuthor).toBe(true);
    // La lecture passe par la liste réécrite par le serveur : aucun jeton n'ouvre le dossier entier de la vidéo.
    const playback = shown.playbackUrl as string;
    expect(playback).toMatch(new RegExp(`^/v1/streams/${guid}/playlist\\.m3u8\\?exp=\\d+&u=[0-9a-f-]{36}&sig=[\\w-]+$`));
    const master = await call('GET', playback);
    expect(master.statusCode).toBe(200);
    expect(master.headers['content-type']).toBe('application/vnd.apple.mpegurl');
    const variants = master.body.split('\n').filter((line) => line && !line.startsWith('#'));
    expect(variants).toHaveLength(2);
    for (const [i, folder] of [`/${guid}/360p/`, `/${guid}/720p/`].entries()) {
      const [, token, expires] = variants[i]!.match(/^https:\/\/vz-test\.b-cdn\.net\/bcdn_token=(HS256-[\w-]+)&token_path=[^&]+&expires=(\d+)\//)!;
      expect(variants[i]!.endsWith(`${folder}video.m3u8`)).toBe(true);
      expect(token).toBe('HS256-' + createHmac('sha256', settings.tokenKey).update(`${folder}${expires}token_path=${folder}`).digest('base64url'));
    }
    expect(master.body).not.toContain(`token_path=${encodeURIComponent(`/${guid}/`)}&`);
    // Lien modifié ou expiré : rien.
    expect((await call('GET', playback.replace(/sig=.*/, 'sig=faux'))).statusCode).toBe(403);
    expect((await call('GET', playback.replace(/exp=\d+/, 'exp=1'))).statusCode).toBe(403);
    expect((await call('GET', playback.replace(guid, randomUUID()))).statusCode).toBe(403);
    // Le jeton d'aperçu n'ouvre que l'image animée, pas le dossier de la vidéo.
    expect(shown.previewUrl).toContain(`/${guid}/preview.webp?token=`);
    expect(shown.previewUrl).not.toContain('token_path');
    const visitor = (await call('GET', `/v1/videos/${id}`)).json();
    expect(visitor.playbackUrl).toBeUndefined();

    // Téléchargement : abonnés Tidous seulement, en MP4 720p au plus.
    expect((await call('GET', `/v1/videos/${id}/download`, viewer)).json().code).toBe('subscription_required');
    await sql.query("INSERT INTO entitlements (user_id, kind, source, ends_at) SELECT id, 'platform', 'admin', now() + interval '1 day' FROM users WHERE email = 'spectateur@example.test'");
    expect((await call('GET', `/v1/videos/${id}/download`, viewer)).json().url).toContain(`/${guid}/play_720p.mp4?token=`);
    encoded(guid, { hasMP4Fallback: false });
    expect((await call('GET', `/v1/videos/${id}/download`, viewer)).json().code).toBe('download_unavailable');
  });

  it('relève seul les vidéos finies quand Bunny ne prévient pas', async () => {
    const { uploadId, guid } = await sendVideo(author);
    const { id } = (await publish(author, uploadId, 'video')).json();
    encoded(guid);
    const mine = (await call('GET', '/v1/videos/mine', author)).json().items as { id: string; status: string }[];
    expect(mine.find((v) => v.id === id)!.status).toBe('published');
  });

  it('garde la vidéo en attente pendant une panne, et la refuse si Bunny échoue ou si la story est trop longue', async () => {
    const first = await sendVideo(author);
    const { id } = (await publish(author, first.uploadId, 'video')).json();
    down = true;
    await notify(first.guid);
    expect((await status(author, id)).status).toBe('processing');
    expect((await reserve(author, 'video', 'video/mp4', 1000)).statusCode).toBe(502);
    down = false;
    Object.assign(videos.get(first.guid)!, { status: 5 });
    await notify(first.guid);
    expect((await status(author, id)).status).toBe('failed');

    const long = await sendVideo(author);
    const story = (await publish(author, long.uploadId, 'video', { story: true })).json();
    encoded(long.guid, { length: 150 });
    await notify(long.guid);
    const refused = await status(author, story.id);
    expect(refused.status).toBe('rejected');
    expect(refused.rejectionReason).toBe('Une story dure 2 minutes au maximum.');
  });

  it('prépare la photo sur le serveur, avec le logo et le pseudo, et la sert depuis la zone privée', async () => {
    expect((await reserve(author, 'photo', 'image/jpeg', 5 * 1024 * 1024)).json().code).toBe('too_large');
    const uploadId = await sendFile(author, 'photo', jpeg);
    const { id } = (await publish(author, uploadId, 'photo')).json();
    const shown = await status(viewer, id);
    expect(shown.status).toBe('published');
    expect(shown.overlayAuthor).toBe(false);
    const full = await call('GET', shown.playbackUrl, undefined, undefined, { 'x-tidous-player': '1' });
    expect(full.statusCode).toBe(200);
    expect(full.headers['content-type']).toBe('image/jpeg');
    const meta = await sharp(full.rawPayload).metadata();
    expect([meta.width, meta.height]).toEqual([1600, 1200]);
    // Le logo est incrusté : le coin en haut à droite n'est plus uni.
    const corner = await sharp(full.rawPayload).extract({ left: 1300, top: 20, width: 260, height: 110 }).stats();
    expect(corner.channels[1]!.max).toBeGreaterThan(180);
    // Et le pseudo, en bas à droite.
    const signature = await sharp(full.rawPayload).extract({ left: 1400, top: 1120, width: 180, height: 60 }).stats();
    expect(signature.channels[1]!.max).toBeGreaterThan(180);
    expect((await call('GET', shown.playbackUrl)).json().code).toBe('player_only');
  });

  it('ignore les messages de webhook inventés', async () => {
    expect((await call('POST', '/v1/webhooks/bunny', undefined, { VideoGuid: 'pas-un-identifiant' })).statusCode).toBe(204);
    expect((await call('POST', '/v1/webhooks/bunny', undefined, { VideoGuid: randomUUID(), Status: 3 })).statusCode).toBe(204);
  });
});

describe('Réglages Bunny', () => {
  const base = { APP_ENV: 'production', DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(40) };
  it('les ignore tant qu’ils sont incomplets, et refuse les adresses de test en ligne', () => {
    expect(loadConfig({ ...base, BUNNY_STREAM_LIBRARY_ID: '1' }).bunnyStream).toBeUndefined();
    const config = loadConfig({ ...base, BUNNY_STREAM_LIBRARY_ID: '1', BUNNY_STREAM_API_KEY: 'a', BUNNY_STREAM_CDN_HOSTNAME: 'vz.b-cdn.net', BUNNY_STREAM_TOKEN_KEY: 'b', BUNNY_STREAM_API_URL: 'http://ailleurs', BUNNY_STORAGE_ZONE: 'z', BUNNY_STORAGE_PASSWORD: 'p', BUNNY_STORAGE_URL: 'http://ailleurs' });
    expect(config.bunnyStream!.apiUrl).toBe('https://video.bunnycdn.com');
    expect(config.bunnyStorage!.url).toBe('https://storage.bunnycdn.com');
    expect(() => loadConfig({ ...base, BUNNY_STORAGE_HOSTNAME: 'exemple.com' })).toThrow();
  });
});
