import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';

/** Changer son mot de passe et supprimer son compte. */
const url = process.env.TEST_DATABASE_URL!;
const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1' });
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

const call = (method: 'GET' | 'POST', path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.9.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });
const one = async (query: string, values: unknown[] = []) => (await sql.query(query, values)).rows[0]!;
const count = async (query: string, values: unknown[] = []) => Number((await one(`SELECT count(*) AS n FROM ${query}`, values)).n);
const password = 'mot-de-passe-long';
const login = (email: string, word = password) => call('POST', '/v1/auth/login', undefined, { email, password: word });

async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password, username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  return { token: res.json().accessToken as string, id: (await one('SELECT id FROM users WHERE email = $1', [`${name}@example.test`])).id as string };
}

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('mot de passe', () => {
  it('exige l’ancien et déconnecte les autres appareils', async () => {
    const { token } = await account('paul');
    const other = (await login('paul@example.test')).json().accessToken as string;
    const wrong = await call('POST', '/v1/account/password', token, { current: 'pas-le-bon-du-tout', password: 'un-nouveau-secret' });
    expect(wrong.json().code).toBe('wrong_password');
    expect((await call('POST', '/v1/account/password', token, { current: password, password: 'court' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/account/password', token, { current: password, password: 'un-nouveau-secret' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/profiles/me', token)).statusCode).toBe(200);
    expect((await call('GET', '/v1/profiles/me', other)).statusCode).toBe(401);
    expect((await login('paul@example.test')).statusCode).toBe(401);
    expect((await login('paul@example.test', 'un-nouveau-secret')).statusCode).toBe(200);
  });
});

describe('suppression du compte', () => {
  it('efface ce qui désigne la personne, garde les achats et libère l’adresse e-mail', async () => {
    const lea = await account('lea');
    const ami = await account('ami');
    const [a, b] = [lea.id, ami.id].sort();
    const conversation = (await one('INSERT INTO conversations (user_a, user_b) VALUES ($1, $2) RETURNING id', [a, b])).id as string;
    const message = async (sender: string) => (await one("INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, '{}') RETURNING id", [conversation, sender])).id as string;
    await message(lea.id);
    const reported = await message(lea.id);
    await sql.query("INSERT INTO message_reports (message_id, reporter_user_id, reason, excerpt) VALUES ($1, $2, 'harassment', 'x')", [reported, ami.id]);
    await message(ami.id);
    await sql.query('INSERT INTO key_backups (user_id, salt, box) VALUES ($1, $2, $3)', [lea.id, 'A'.repeat(24), 'B'.repeat(64)]);
    await sql.query('INSERT INTO follows (follower_user_id, creator_user_id) VALUES ($1, $2)', [lea.id, ami.id]);
    await sql.query("INSERT INTO orders (buyer_user_id, kind, months, amount_minor, currency, amount_usd, provider, idempotency_key, status) VALUES ($1, 'platform', 1, 500, 'USD', 500, 'sandbox', 'achat-garde', 'succeeded')", [lea.id]);
    await sql.query("INSERT INTO subscriptions (user_id, kind, months, amount_minor, currency, amount_usd, provider, renews_at) VALUES ($1, 'platform', 1, 500, 'USD', 500, 'sandbox', now() + interval '1 month')", [lea.id]);

    expect((await call('POST', '/v1/account/delete', lea.token, { password: 'pas-le-bon-du-tout' })).statusCode).toBe(403);
    expect((await call('POST', '/v1/account/delete', lea.token, { password })).statusCode).toBe(204);

    expect((await call('GET', '/v1/profiles/me', lea.token)).statusCode).toBe(401);
    expect((await login('lea@example.test')).statusCode).toBe(401);
    expect((await call('GET', '/v1/profiles/lea')).statusCode).toBe(404);
    const row = await one('SELECT u.email, u.status, u.deleted_at, p.username, p.display_name FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1', [lea.id]);
    expect(row).toMatchObject({ status: 'deleted', display_name: 'Compte supprimé' });
    expect(row.email).not.toContain('lea@');
    expect(row.username).toMatch(/^supprime_/);
    for (const table of ['sessions', 'user_roles', 'key_backups']) expect(await count(`${table} WHERE user_id = $1`, [lea.id]), table).toBe(0);
    expect(await count('follows WHERE follower_user_id = $1', [lea.id])).toBe(0);
    // Le message signalé reste pour la modération ; l'autre personne garde les siens.
    expect(await count('messages WHERE sender_id = $1', [lea.id])).toBe(1);
    expect(await count('messages WHERE sender_id = $1', [ami.id])).toBe(1);
    expect(await count('orders WHERE buyer_user_id = $1', [lea.id])).toBe(1);
    expect((await one('SELECT status FROM subscriptions WHERE user_id = $1', [lea.id])).status).toBe('canceled');
    expect((await call('GET', `/v1/conversations/${conversation}`, ami.token)).json()).toMatchObject({ gone: true, canWrite: false, displayName: 'Compte supprimé' });
    // La même adresse peut ouvrir un nouveau compte.
    expect((await account('lea')).token).toBeTruthy();
  });

  it('retire les publications d’un créateur et attend le paiement de ses revenus', async () => {
    const star = await account('star');
    const fan = await account('fan');
    await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'creator')", [star.id]);
    const channel = (await one('INSERT INTO creator_accounts (user_id) VALUES ($1) RETURNING id', [star.id])).id as string;
    const upload = (await one("INSERT INTO uploads (owner_user_id, kind, mime_type, size_bytes, storage_key, status) VALUES ($1, 'video', 'video/mp4', 10, 'originals/s', 'used') RETURNING id", [star.id])).id;
    const media = (await one("INSERT INTO media_assets (owner_user_id, upload_id, playback_key, preview_key, thumbnail_key, processing_status) VALUES ($1, $2, 'm', 'm', 'm', 'ready') RETURNING id", [star.id, upload])).id;
    const video = (await one("INSERT INTO videos (creator_id, media_asset_id, title, visibility, status, no_people, published_at) VALUES ($1, $2, 'Titre', 'public', 'in_review', true, now()) RETURNING id", [channel, media])).id;
    await sql.query("INSERT INTO video_comments (video_id, user_id, body) VALUES ($1, $2, 'Un avis personnel')", [video, fan.id]);
    const order = (await one("INSERT INTO orders (buyer_user_id, kind, creator_id, months, amount_minor, currency, amount_usd, commission_bps, provider, idempotency_key, status) VALUES ($1, 'creator', $2, 1, 500, 'USD', 500, 2000, 'sandbox', 'achat-star', 'succeeded') RETURNING id", [fan.id, channel])).id;
    await sql.query("INSERT INTO creator_ledger_entries (creator_id, order_id, entry_type, amount_usd) VALUES ($1, $2, 'sale', 500), ($1, $2, 'commission', -100)", [channel, order]);
    await sql.query("INSERT INTO creator_payout_accounts (creator_id, method, holder_name, account_number) VALUES ($1, 'moncash', 'Star', '37000000')", [channel]);

    expect((await call('POST', '/v1/account/delete', star.token, { password })).json().code).toBe('payout_pending');
    await sql.query("INSERT INTO creator_payouts (creator_id, period, sales, gross_usd, commission_usd, net_usd, method, reference, paid_by) SELECT $1, date_trunc('month', ((now() AT TIME ZONE 'America/Port-au-Prince')::date - 24) + interval '1 month')::date, 1, 500, 100, 400, 'moncash', 'REF-1', $2", [channel, fan.id]);
    expect((await call('POST', '/v1/account/delete', star.token, { password })).statusCode).toBe(204);

    expect(await one('SELECT status, deleted_at IS NOT NULL AS gone FROM videos WHERE id = $1', [video])).toEqual({ status: 'removed', gone: true });
    expect((await call('GET', `/v1/videos/${video}`)).statusCode).toBe(404);
    expect(await count('creator_payout_accounts WHERE creator_id = $1', [channel])).toBe(0);
    expect(await count('creator_ledger_entries WHERE creator_id = $1', [channel])).toBe(2);
    expect((await call('GET', '/v1/profiles/me', fan.token)).statusCode).toBe(200);
  });

  it('refuse un compte de l’équipe', async () => {
    const boss = await account('boss');
    await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'admin')", [boss.id]);
    expect((await call('POST', '/v1/account/delete', boss.token, { password })).json().code).toBe('cannot_delete_staff');
  });
});
