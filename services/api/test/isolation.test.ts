import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import { routes, type Method } from './routes.js';

/** Un compte ne lit ni ne modifie jamais les données d'un autre. */
const url = process.env.TEST_DATABASE_URL!;
const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', PAYMENT_SANDBOX_SECRET: 'bac-a-sable-'.repeat(4) });
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

const call = (method: Method, path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.8.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });
const one = async (query: string, values: unknown[] = []) => (await sql.query(query, values)).rows[0]!;
const id = async (query: string, values: unknown[] = []) => (await one(query, values)).id as string;

async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  return { token: res.json().accessToken as string, id: await id('SELECT id FROM users WHERE email = $1', [`${name}@example.test`]) };
}

async function creator(userId: string) {
  await sql.query("INSERT INTO performers (declared_by, legal_name, date_of_birth, is_self, status, id_document_key, verified_by, verified_at) VALUES ($1, 'Fictif', '1990-01-01', true, 'verified', 'private/x', $2, now())", [userId, checker]);
  await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'creator')", [userId]);
  return id('INSERT INTO creator_accounts (user_id, sub_price_usd) VALUES ($1, 500) RETURNING id', [userId]);
}

let checker: string;
let alice: Awaited<ReturnType<typeof account>>, client: typeof alice, intrus: typeof alice, rival: typeof alice;
const ids = {} as Record<string, string>;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  checker = (await account('controle')).id;
  [alice, client, intrus, rival] = [await account('alice'), await account('client'), await account('intrus'), await account('rival')];
  const channel = await creator(alice.id);
  await creator(rival.id);

  ids.session = await id('SELECT id FROM sessions WHERE user_id = $1', [alice.id]);
  ids.upload = await id("INSERT INTO uploads (owner_user_id, kind, mime_type, size_bytes, storage_key) VALUES ($1, 'video', 'video/mp4', 10, 'originals/x') RETURNING id", [alice.id]);
  ids.request = await id("INSERT INTO custom_requests (client_user_id, creator_id, details, status, price_usd, price_htg, due_days, paid_at) VALUES ($1, $2, 'Une demande privée et personnelle', 'delivered', 900, 100000, 3, now()) RETURNING id", [client.id, channel]);
  const media = async (key: string) => id("INSERT INTO media_assets (owner_user_id, upload_id, playback_key, preview_key, thumbnail_key, processing_status) VALUES ($1, $2, $3, $3, $3, 'ready') RETURNING id",
    [alice.id, await id("INSERT INTO uploads (owner_user_id, kind, mime_type, size_bytes, storage_key, status) VALUES ($1, 'video', 'video/mp4', 10, $2, 'used') RETURNING id", [alice.id, `originals/${key}`]), `media/${key}.mp4`]);
  const video = async (key: string, visibility: string, request: string | null = null) => id(
    "INSERT INTO videos (creator_id, media_asset_id, title, visibility, status, no_people, published_at, request_id) VALUES ($1, $2, $3, $4, 'in_review', true, now(), $5) RETURNING id",
    [channel, await media(key), `Titre ${key}`, visibility, request]);
  ids.privateVideo = await video('prive', 'private');
  ids.delivered = await video('livre', 'private', ids.request);
  ids.publicVideo = await video('public', 'public');
  await sql.query("UPDATE videos SET status = 'published', reviewed_by = $1, reviewed_at = now()", [checker]);
  ids.comment = await id("INSERT INTO video_comments (video_id, user_id, body) VALUES ($1, $2, 'Commentaire du client') RETURNING id", [ids.publicVideo, client.id]);
  const [a, b] = [alice.id, client.id].sort();
  ids.conversation = await id('INSERT INTO conversations (user_a, user_b) VALUES ($1, $2) RETURNING id', [a, b]);
  ids.message = await id('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3) RETURNING id', [ids.conversation, client.id, JSON.stringify({ v: 1, from: ids.session, eph: 'x', box: 'secret-chiffre', keys: {} })]);
  ids.audio = await id('INSERT INTO message_audio (conversation_id, sender_id, data) VALUES ($1, $2, $3) RETURNING id', [ids.conversation, client.id, 'A'.repeat(64)]);
  await sql.query('INSERT INTO key_backups (user_id, salt, box) VALUES ($1, $2, $3)', [client.id, 'A'.repeat(24), 'B'.repeat(64)]);
  ids.playlist = await id("INSERT INTO playlists (user_id, title, public) VALUES ($1, 'Liste secrète', false) RETURNING id", [client.id]);
  await sql.query('INSERT INTO watch_history (user_id, video_id) VALUES ($1, $2)', [client.id, ids.publicVideo]);
  await sql.query('INSERT INTO saved_videos (user_id, video_id) VALUES ($1, $2)', [client.id, ids.publicVideo]);
  ids.order = await id("INSERT INTO orders (buyer_user_id, kind, creator_id, months, amount_minor, currency, amount_usd, commission_bps, provider, idempotency_key) VALUES ($1, 'creator', $2, 1, 500, 'USD', 500, 2000, 'sandbox', 'cle-du-client') RETURNING id", [client.id, channel]);
  ids.subscription = await id("INSERT INTO subscriptions (user_id, kind, creator_id, months, amount_minor, currency, amount_usd, provider, renews_at) VALUES ($1, 'creator', $2, 1, 500, 'USD', 500, 'sandbox', now() + interval '1 month') RETURNING id", [client.id, channel]);
  await sql.query("INSERT INTO creator_payout_accounts (creator_id, method, holder_name, account_number) VALUES ($1, 'moncash', 'Alice Secrète', '37000000')", [channel]);
  await sql.query("INSERT INTO notifications (user_id, kind, actor_id) VALUES ($1, 'follow', $2)", [alice.id, client.id]);
  ids.call = await id("INSERT INTO communication_sessions (type, status, created_by, peer_id) VALUES ('video', 'ringing', $1, $2) RETURNING id", [client.id, alice.id]);
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('isolation des comptes', () => {
  it('refuse tout sans connexion, sauf les routes publiques prévues', async () => {
    const open: string[] = [];
    for (const route of routes(config)) {
      const path = route.path.replace(/:\w+/g, '00000000-0000-4000-8000-000000000000');
      const res = await call(route.method, path, undefined, route.body ? {} : undefined);
      if (!(res.statusCode === 401 && res.json().code === 'unauthenticated')) open.push(`${route.method} ${route.path}`);
    }
    // Toute nouvelle route ouverte doit être ajoutée ici en connaissance de cause.
    expect(open.sort()).toEqual([
      'GET /health', 'GET /v1/addresses/resolve', 'GET /v1/communication/config', 'GET /v1/consents/cookies', 'GET /v1/context', 'GET /v1/creators', 'GET /v1/creators/:username', 'GET /v1/creators/:username/playlists', 'GET /v1/exchange-rate', 'GET /v1/media', 'GET /v1/payments/config', 'GET /v1/pictures/:username/:kind', 'GET /v1/plans', 'GET /v1/playlists/:id', 'GET /v1/profiles/:username',
      'GET /v1/share/:token', 'GET /v1/videos', 'GET /v1/videos/:id', 'GET /v1/videos/:id/comments', 'POST /v1/auth/google', 'POST /v1/auth/login', 'POST /v1/auth/password/forgot', 'POST /v1/auth/password/reset',
      'POST /v1/auth/refresh', 'POST /v1/auth/register', 'POST /v1/auth/verify-email/confirm', 'POST /v1/auth/verify-email/request', 'POST /v1/payments/webhooks/:provider', 'POST /v1/videos/:id/reports', 'POST /v1/webhooks/bunny', 'PUT /v1/consents/cookies',
    ]);
  });

  it('ne laisse pas un autre compte lire les données privées', async () => {
    const refused: [Method, string][] = [
      ['GET', `/v1/conversations/${ids.conversation}`],
      ['GET', `/v1/conversations/${ids.conversation}/audio/${ids.audio}`],
      ['GET', `/v1/playlists/${ids.playlist}`],
      ['GET', `/v1/videos/${ids.privateVideo}`],
      ['GET', `/v1/videos/${ids.delivered}`],
      ['GET', `/v1/videos/${ids.privateVideo}/comments`],
      ['GET', `/v1/videos/${ids.privateVideo}/download`],
      ['GET', `/v1/communication/calls/${ids.call}`],
    ];
    for (const who of [intrus, rival]) {
      for (const [method, path] of refused) {
        const res = await call(method, path, who.token);
        expect(res.statusCode, `${path} → ${res.body}`).toBeGreaterThanOrEqual(403);
        expect(res.statusCode).toBeLessThan(500);
      }
      // Les listes ne contiennent que les données du compte connecté.
      for (const path of ['/v1/conversations', '/v1/history', '/v1/videos/saved', '/v1/playlists', '/v1/orders/mine', '/v1/subscriptions/mine', '/v1/custom-requests', '/v1/notifications', '/v1/videos/mine', '/v1/communication/calls']) {
        const res = await call('GET', path, who.token);
        expect(res.statusCode, `${path} → ${res.body}`).toBe(200);
        expect(res.json().items, path).toEqual([]);
      }
      expect((await call('GET', '/v1/key-backup', who.token)).json()).toEqual({ backup: null });
      const profile = (await call('GET', '/v1/profiles/client', who.token)).json();
      expect(Object.keys(profile).sort()).toEqual(['bio', 'displayName', 'id', 'username']);
      const sessions = (await call('GET', '/v1/auth/sessions', who.token)).json().items;
      expect(sessions.map((s: { id: string }) => s.id)).not.toContain(ids.session);
    }
    // Le rival, créateur lui aussi, ne voit ni le numéro de paiement ni les revenus d'alice.
    expect((await call('GET', '/v1/creator/payout-account', rival.token)).json()).toEqual({ account: null });
    expect((await call('GET', '/v1/creator/earnings', rival.token)).json().items).toEqual([]);
    // Les pages réservées à l'équipe.
    for (const path of ['/v1/admin/orders', '/v1/admin/finance', '/v1/admin/payouts', '/v1/admin/audit-logs', '/v1/admin/suspended', '/v1/moderation/queue', `/v1/moderation/documents/${ids.upload}`, '/v1/moderation/words']) {
      expect((await call('GET', path, rival.token)).statusCode, path).toBe(403);
    }
  });

  it('ne laisse pas un autre compte modifier ou supprimer', async () => {
    const unreadBefore = (await one('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [alice.id])).n;
    const attempts: [Method, string, object?][] = [
      ['DELETE', `/v1/auth/sessions/${ids.session}`],
      ['PUT', `/v1/uploads/${ids.upload}/content`],
      ['PUT', `/v1/videos/${ids.publicVideo}`, { title: 'Volée', description: '', visibility: 'public', access: 'free' }],
      ['DELETE', `/v1/videos/${ids.publicVideo}`],
      ['PUT', `/v1/videos/${ids.publicVideo}/comments-enabled`, { enabled: false }],
      ['PUT', `/v1/videos/${ids.privateVideo}/saved`, { saved: true }],
      ['POST', `/v1/videos/${ids.privateVideo}/share`],
      ['PUT', `/v1/videos/${ids.privateVideo}/reaction`, { value: 1 }],
      ['POST', `/v1/videos/${ids.privateVideo}/comments`, { body: 'coucou' }],
      ['PUT', `/v1/comments/${ids.comment}`, { body: 'réécrit' }],
      ['DELETE', `/v1/comments/${ids.comment}`],
      ['PUT', `/v1/playlists/${ids.playlist}`, { title: 'Volée', public: false }],
      ['DELETE', `/v1/playlists/${ids.playlist}`],
      ['PUT', `/v1/playlists/${ids.playlist}/videos/${ids.publicVideo}`, { present: true }],
      ['POST', `/v1/subscriptions/${ids.subscription}/cancel`],
      ['POST', `/v1/payments/sandbox/${ids.order}`, { outcome: 'succeeded' }],
      ['POST', `/v1/custom-requests/${ids.request}/quote`, { priceUsd: 100, priceHtg: 1000, days: 1 }],
      ['POST', `/v1/custom-requests/${ids.request}/decline`],
      ['POST', `/v1/custom-requests/${ids.request}/cancel`],
      ['POST', `/v1/custom-requests/${ids.request}/deliver`],
      ['POST', `/v1/conversations/${ids.conversation}/audio`, { data: 'A'.repeat(64) }],
      ['POST', `/v1/conversations/${ids.conversation}/messages/${ids.message}/reports`, { reason: 'spam', excerpt: 'x' }],
      ['POST', `/v1/communication/calls/${ids.call}/end`],
      ['POST', `/v1/communication/calls/${ids.call}/answer`],
    ];
    for (const who of [intrus, rival]) {
      for (const [method, path, body] of attempts) {
        const res = await call(method, path, who.token, body);
        expect(res.statusCode, `${method} ${path} → ${res.body}`).toBeGreaterThanOrEqual(400);
        expect(res.statusCode, `${method} ${path} → ${res.body}`).toBeLessThan(500);
      }
      // Annuler la commande d'un autre répond « fait » sans rien toucher ; marquer lu ne touche que ses notifications.
      await call('POST', `/v1/orders/${ids.order}/cancel`, who.token);
      await call('POST', '/v1/notifications/read', who.token);
      await call('DELETE', `/v1/history/${ids.publicVideo}`, who.token);
      await call('DELETE', '/v1/history', who.token);
    }
    expect(await one(`SELECT
      (SELECT revoked_at FROM sessions WHERE id = $1) AS revoked,
      (SELECT title FROM videos WHERE id = $2) AS title,
      (SELECT deleted_at FROM videos WHERE id = $2) AS deleted,
      (SELECT comments_enabled FROM videos WHERE id = $2) AS comments_enabled,
      (SELECT body FROM video_comments WHERE id = $3 AND deleted_at IS NULL) AS comment,
      (SELECT title FROM playlists WHERE id = $4) AS playlist,
      (SELECT status FROM orders WHERE id = $5) AS "order",
      (SELECT status FROM subscriptions WHERE id = $6) AS subscription,
      (SELECT status FROM custom_requests WHERE id = $7) AS request,
      (SELECT status FROM communication_sessions WHERE id = $8) AS call,
      (SELECT count(*)::int FROM watch_history WHERE user_id = $9) AS history,
      (SELECT count(*)::int FROM notifications WHERE user_id = $10 AND read_at IS NULL) AS unread,
      (SELECT count(*)::int FROM message_audio) AS audios`,
    [ids.session, ids.publicVideo, ids.comment, ids.playlist, ids.order, ids.subscription, ids.request, ids.call, client.id, alice.id])).toEqual({
      revoked: null, title: 'Titre public', deleted: null, comments_enabled: true, comment: 'Commentaire du client', playlist: 'Liste secrète', order: 'pending',
      subscription: 'active', request: 'delivered', call: 'ringing', history: 1, unread: unreadBefore, audios: 1,
    });
  });

  it('laisse les personnes concernées accéder à leurs propres données', async () => {
    expect((await call('GET', `/v1/conversations/${ids.conversation}`, client.token)).statusCode).toBe(200);
    expect((await call('GET', `/v1/videos/${ids.delivered}`, client.token)).statusCode).toBe(200);
    expect((await call('GET', `/v1/videos/${ids.privateVideo}`, alice.token)).statusCode).toBe(200);
    expect((await call('GET', `/v1/playlists/${ids.playlist}`, client.token)).statusCode).toBe(200);
  });
});

describe('robots et attaques', () => {
  it('bloque la création de comptes en série et les essais de mots de passe, même d’adresses différentes', async () => {
    const guess = (password: string) => call('POST', '/v1/auth/login', undefined, { email: 'client@example.test', password });
    for (let i = 0; i < 20; i++) expect((await guess(`faux-mot-de-passe-${i}`)).statusCode).toBe(401);
    const blocked = await guess('mot-de-passe-long');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().code).toBe('too_many_attempts');
    // La limite par adresse est comptée dans la base : la même adresse est refusée à la onzième fois.
    const from = { 'x-forwarded-for': '10.99.0.1' };
    const login = () => app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'personne@example.test', password: 'x' }, headers: from });
    for (let i = 0; i < 10; i++) expect((await login()).statusCode).toBe(401);
    expect((await login()).statusCode).toBe(429);
    expect((await one("SELECT count(*)::int AS n FROM rate_limits WHERE key LIKE 'route:%'")).n).toBeGreaterThan(0);
  });

  it('envoie les en-têtes de sécurité', async () => {
    const { headers } = await call('GET', '/v1/profiles/me', alice.token);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['cache-control']).toBe('no-store');
  });

  it('refuse un nom fait d’espaces et n’empile pas les signalements sans compte', async () => {
    expect((await call('PATCH', '/v1/profiles/me', alice.token, { displayName: '    ' })).statusCode).toBe(400);
    for (let i = 0; i < 3; i++) expect((await call('POST', `/v1/videos/${ids.publicVideo}/reports`, undefined, { reason: 'spam' })).statusCode).toBe(204);
    expect((await one('SELECT count(*)::int AS n FROM video_reports WHERE video_id = $1', [ids.publicVideo])).n).toBe(1);
  });
});
