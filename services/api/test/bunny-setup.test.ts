import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { setupBunny } from '../src/integrations/storage/bunny-setup.js';

/** Faux compte Bunny : les réponses suivent les types officiels. */
let server: Server;
let url: string;
let writes: string[];
let videos: { guid: string; dateUploaded: string; metaTags?: { property: string; value: string }[] }[];
let library: Record<string, unknown>;
let zone: Record<string, unknown>;
let storageZones: Record<string, unknown>[];
let refuse = false;

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const reply = (status: number, data?: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(data === undefined ? '' : JSON.stringify(data));
      // Les vidéos se gèrent avec la clé de la bibliothèque, le reste avec celle du compte.
      const key = req.url!.startsWith('/library/') ? 'cle-bibliotheque' : 'cle-du-compte';
      if (refuse || req.headers.accesskey !== key) return reply(401);
      const path = req.url!.split('?')[0]!;
      if (req.method !== 'GET') writes.push(`${req.method} ${path}`);
      const json = () => JSON.parse(body.toString()) as Record<string, unknown>;
      if (path === '/videolibrary') return reply(200, { Items: [{ Id: 7, Name: 'Autre' }, library] });
      if (path === '/videolibrary/42/watermark') {
        expect(req.method).toBe('DELETE');
        library.HasWatermark = false;
        return reply(204);
      }
      if (path === '/videolibrary/42') {
        if (req.method === 'POST') Object.assign(library, json());
        return reply(200, library);
      }
      if (path === '/library/42/videos') return reply(200, { items: videos });
      const video = videos.find((v) => path.startsWith(`/library/42/videos/${v.guid}`));
      if (video) {
        if (!path.endsWith('/reencode')) Object.assign(video, json());
        return reply(200, {});
      }
      if (path === '/pullzone/9') {
        if (req.method === 'POST') Object.assign(zone, json());
        return reply(200, zone);
      }
      if (path === '/storagezone' && req.method === 'GET') return reply(200, storageZones);
      if (path === '/storagezone') {
        const created = { ...json(), Password: 'mot-de-passe-neuf', StorageHostname: 'storage.bunnycdn.com', Deleted: false, PullZones: [] };
        storageZones.push(created);
        return reply(201, created);
      }
      reply(404);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((done) => server.close(() => done())));

beforeEach(() => {
  writes = [];
  videos = [];
  refuse = false;
  library = { Id: 42, Name: 'Tidous stream', ApiKey: 'cle-bibliotheque', PullZoneId: 9, HasWatermark: true, EnableMP4Fallback: false, BlockNoneReferrer: true, AllowDirectPlay: true, PlayerTokenAuthenticationEnabled: false, WebhookUrl: null };
  zone = { Hostnames: [{ Value: 'videos.exemple.com', IsSystemHostname: false }, { Value: 'vz-abc.b-cdn.net', IsSystemHostname: true }], ZoneSecurityEnabled: false, ZoneSecurityKey: 'cle-des-liens', ZoneSecurityIncludeHashRemoteIP: false, EnableAccessControlOriginHeader: false, AccessControlOriginHeaderExtensions: ['woff2'] };
  // Une zone diffusée au public ne doit jamais recevoir les pièces d'identité.
  storageZones = [{ Name: 'tidous-public', Password: 'x', StorageHostname: 'storage.bunnycdn.com', Deleted: false, PullZones: [{ Id: 1 }] }];
});

const config = (more: Record<string, string> = {}) => loadConfig({
  APP_ENV: 'test', DATABASE_URL: 'postgres://x/y', JWT_SECRET: 'x'.repeat(40), BUNNY_API_KEY: 'cle-du-compte', BUNNY_ACCOUNT_API_URL: url, BUNNY_STREAM_API_URL: url,
  VERCEL_PROJECT_PRODUCTION_URL: 'api.exemple.com', ...more,
});

describe('réglage automatique de Bunny', () => {
  it('règle tout à partir de la seule clé du compte, puis ne change plus rien', async () => {
    const first = config();
    await setupBunny(first);
    expect(first.bunnyStatus).toBe('prêt');
    expect(first.bunnyStream).toEqual({ apiUrl: url, libraryId: '42', apiKey: 'cle-bibliotheque', cdnHost: 'vz-abc.b-cdn.net', tokenKey: 'cle-des-liens' });
    expect(first.bunnyStorage!.zone).toMatch(/^tidous-files-[0-9a-f]{8}$/);
    expect(first.bunnyStorage).toMatchObject({ url: 'https://storage.bunnycdn.com', password: 'mot-de-passe-neuf' });
    expect(library).toMatchObject({ HasWatermark: false, EnableMP4Fallback: true, BlockNoneReferrer: false, AllowDirectPlay: false, PlayerTokenAuthenticationEnabled: true, WebhookUrl: 'https://api.exemple.com/v1/webhooks/bunny' });
    expect(zone).toMatchObject({ ZoneSecurityEnabled: true, EnableAccessControlOriginHeader: true });
    expect(zone.AccessControlOriginHeaderExtensions).toEqual(['woff2', 'mp4', 'm3u8', 'ts', 'm4s', 'webp', 'jpg']);

    writes = [];
    const again = config();
    await setupBunny(again);
    expect(writes).toEqual([]);
    expect(again.bunnyStorage!.zone).toBe(first.bunnyStorage!.zone);
  });

  it('refait une seule fois les vidéos encodées avec l’ancien filigrane', async () => {
    videos = [{ guid: 'ancienne', dateUploaded: '2026-12-28T21:55:32.1' }, { guid: 'nouvelle', dateUploaded: '2026-12-29T08:00:00' }];
    const first = config();
    await setupBunny(first);
    expect(first.bunnyReencode).toBe('1 demandée(s), 0 déjà faite(s)');
    const again = config();
    await setupBunny(again);
    expect(again.bunnyReencode).toBe('0 demandée(s), 1 déjà faite(s)');
    expect(writes.filter((w) => w.endsWith('/reencode'))).toEqual(['POST /library/42/videos/ancienne/reencode']);
    expect(videos[0]!.metaTags).toEqual([{ property: 'tidous', value: 'sans-filigrane' }]);
  });

  it('une clé refusée laisse Bunny éteint et le dit sans la montrer', async () => {
    refuse = true;
    const broken = config();
    await setupBunny(broken);
    expect(broken.bunnyStream).toBeUndefined();
    expect(broken.bunnyStorage).toBeUndefined();
    expect(broken.bunnyStatus).toBe('erreur : clé du compte refusée par Bunny');
  });

  it('sans liens signés, la vidéo reste éteinte', async () => {
    zone = new Proxy(zone, { set: () => true, defineProperty: () => true });
    const broken = config();
    await setupBunny(broken);
    expect(broken.bunnyStream).toBeUndefined();
    expect(broken.bunnyStatus).toBe('erreur : les liens signés ne sont pas activés');
  });

  it('ne fait rien sans clé du compte', async () => {
    const off = loadConfig({ APP_ENV: 'test', DATABASE_URL: 'postgres://x/y', JWT_SECRET: 'x'.repeat(40) });
    await setupBunny(off);
    expect(off.bunnyStatus).toBeUndefined();
  });
});
