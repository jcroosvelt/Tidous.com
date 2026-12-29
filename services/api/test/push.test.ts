import 'reflect-metadata';
import { generateKeyPairSync } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { jwtVerify } from 'jose';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import type { Method } from './routes.js';

const url = process.env.TEST_DATABASE_URL!;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
type Sent = { token: string; notification: { title: string; body: string }; data: Record<string, string>; android: { notification: { tag: string; visibility: string } } };
let sent: Sent[] = [];
let gone = '';

/** Faux Google, réservé aux tests : vérifie la signature et garde ce qui aurait été envoyé. */
let google: Server;
async function fakeGoogle() {
  google = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      void (async () => {
        if (req.url === '/token') {
          await jwtVerify(new URLSearchParams(body).get('assertion')!, publicKey, { issuer: 'push@projet-test.iam.gserviceaccount.com' });
          return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ access_token: 'acces', expires_in: 3600 }));
        }
        expect(req.url).toBe('/v1/projects/projet-test/messages:send');
        expect(req.headers.authorization).toBe('Bearer acces');
        const { message } = JSON.parse(body) as { message: Sent };
        if (message.token === gone) return res.writeHead(404).end('{"error":{"status":"NOT_FOUND"}}');
        sent.push(message);
        res.writeHead(200).end('{}');
      })();
    });
  });
  await new Promise<void>((done) => google.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(google.address() as AddressInfo).port}`;
}

let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
const call = (method: Method, path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.7.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });

async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  const { id } = (await sql.query('SELECT id FROM users WHERE email = $1', [`${name}@example.test`])).rows[0] as { id: string };
  return { token: res.json().accessToken as string, refresh: res.json().refreshToken as string, id };
}
type Account = Awaited<ReturnType<typeof account>>;
let lea: Account, max: Account, nina: Account;
const phone = (name: string) => `jeton-du-telephone-de-${name}:APA91b`;
const register = (who: Account, name: string, extra: object = {}) => call('POST', '/v1/push', who.token, { token: phone(name), language: 'fr', ...extra });
const follow = (who: Account, creator: string) => call('PUT', `/v1/creators/${creator}/follow`, who.token);
const phones = async () => (await sql.query('SELECT token FROM push_tokens ORDER BY token')).rows.map((r) => (r as { token: string }).token);

beforeAll(async () => {
  const base = await fakeGoogle();
  const account_ = JSON.stringify({ project_id: 'projet-test', client_email: 'push@projet-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', FIREBASE_SERVICE_ACCOUNT: account_, FIREBASE_TOKEN_URL: `${base}/token`, FIREBASE_API_URL: base });
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  [lea, max, nina] = [await account('lea'), await account('max'), await account('nina')];
  const performer = "INSERT INTO performers (declared_by, legal_name, date_of_birth, is_self, status, id_document_key, verified_by, verified_at) VALUES ($1, 'Fictif', '1990-01-01', true, 'verified', 'piece', $2, now())";
  await sql.query(performer, [lea.id, max.id]);
  await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'creator')", [lea.id]);
  await sql.query('INSERT INTO creator_accounts (user_id) VALUES ($1)', [lea.id]);
});
afterAll(async () => {
  await app.close();
  await sql.end();
  google.close();
});
beforeEach(() => {
  sent = [];
});

describe('notifications sur le téléphone', () => {
  it('Google accepte la clé, et le projet est annoncé', async () => {
    expect((await call('GET', '/v1/push/config')).json()).toEqual({ available: true, projectId: 'projet-test' });
    expect((await call('POST', '/v1/push', undefined, { token: phone('x'), language: 'fr' })).statusCode).toBe(401);
  });

  it('un avis part une seule fois, sans rien d’autre que le nécessaire', async () => {
    expect((await register(lea, 'lea')).statusCode).toBe(204);
    expect((await follow(max, 'lea')).statusCode).toBe(204);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ token: phone('lea'), notification: { title: 'Tidous', body: '@max vous suit.' }, data: { kind: 'follow', actor: 'max' }, android: { notification: { visibility: 'PRIVATE' } } });
    await call('PATCH', '/v1/profiles/me', max.token, { bio: 'bonjour' });
    expect(sent).toHaveLength(1);
  });

  it('icône discrète : personne n’est nommé ; langue du téléphone respectée', async () => {
    await register(lea, 'lea', { discreet: true, language: 'en' });
    await follow(nina, 'lea');
    expect(sent.map((s) => s.notification.body)).toEqual(['You have a new notification.']);
  });

  it('une catégorie coupée n’est pas envoyée', async () => {
    await register(lea, 'lea');
    await call('PUT', '/v1/notifications/preferences', lea.token, { muted: ['follows'] });
    await call('DELETE', '/v1/creators/lea/follow', max.token);
    await sql.query('DELETE FROM notifications');
    await follow(max, 'lea');
    expect(sent).toEqual([]);
    await call('PUT', '/v1/notifications/preferences', lea.token, { muted: [] });
  });

  it('un téléphone passe au dernier compte connecté, et un jeton mort est oublié', async () => {
    await register(max, 'lea');
    expect((await sql.query('SELECT user_id FROM push_tokens WHERE token = $1', [phone('lea')])).rows).toEqual([{ user_id: max.id }]);
    await call('DELETE', '/v1/push', nina.token, { token: phone('lea') });
    expect(await phones()).toEqual([phone('lea')]);
    await call('DELETE', '/v1/push', max.token, { token: phone('lea') });
    expect(await phones()).toEqual([]);
    await register(lea, 'ancien');
    gone = phone('ancien');
    await sql.query('DELETE FROM notifications');
    await call('DELETE', '/v1/creators/lea/follow', max.token);
    await follow(max, 'lea');
    expect(await phones()).toEqual([]);
    gone = '';
  });

  it('après la déconnexion, plus rien ne part vers ce téléphone', async () => {
    await register(lea, 'lea');
    expect((await call('POST', '/v1/auth/logout', lea.token, { refreshToken: lea.refresh })).statusCode).toBeLessThan(300);
    await sql.query('DELETE FROM notifications');
    await call('DELETE', '/v1/creators/lea/follow', max.token);
    await follow(max, 'lea');
    expect(sent).toEqual([]);
  });
});
