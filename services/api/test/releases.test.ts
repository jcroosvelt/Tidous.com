import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { inspectApk } from '../src/modules/releases/apk.js';
import { fakeApk } from './fake-apk.js';

const url = process.env.TEST_DATABASE_URL!;

// Un faux GitHub : les « Releases » du dépôt, gardées en mémoire.
const releases = new Map<number, { id: number; tag_name: string; draft: boolean; asset?: Buffer }>();
let nextId = 1;
const github = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const path = req.url!.replace('/repos/jcroosvelt/tidous.com', '');
    const reply = (status: number, data?: unknown) => res.writeHead(status).end(data === undefined ? '' : JSON.stringify(data));
    if (req.headers.authorization !== 'Bearer jeton-github') return reply(401, {});
    const id = Number(path.split('/')[2]?.split('?')[0]);
    if (req.method === 'GET') return reply(200, [...releases.values()]);
    if (req.method === 'POST' && path === '/releases') {
      const release = { id: nextId++, ...JSON.parse(body.toString()) };
      releases.set(release.id, release);
      return reply(201, release);
    }
    if (req.method === 'POST') return reply(201, releases.get(id) && (releases.get(id)!.asset = body) && {});
    if (req.method === 'PATCH') return reply(200, Object.assign(releases.get(id)!, JSON.parse(body.toString())));
    if (path.startsWith('/releases/')) releases.delete(id);
    reply(204);
  });
});
const tags = () => [...releases.values()].map((r) => r.tag_name);
const certificate = Buffer.from('certificat de test');
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const call = (method: Method, path: string, token?: string, payload?: object | Buffer) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.9.0.${++ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }) } });

async function account(name: string, admin = false) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (admin) await sql.query("INSERT INTO user_roles (user_id, role_key) SELECT id, 'admin' FROM users WHERE email=$1", [`${name}@example.test`]);
  return res.json().accessToken as string;
}

/** Envoie un fichier en morceaux puis demande sa publication. */
async function publish(token: string, apk: Buffer) {
  const created = (await call('POST', '/v1/admin/releases', token, { size: apk.length, notes: 'Corrections.' })).json();
  for (let n = 0; n < created.parts; n++) expect((await call('PUT', `/v1/admin/releases/${created.id}/parts/${n}`, token, apk.subarray(n * created.partSize, (n + 1) * created.partSize))).statusCode).toBe(204);
  return call('POST', `/v1/admin/releases/${created.id}/publish`, token);
}

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down');
  await migrate(url, 'up');
  await new Promise<void>((done) => github.listen(0, '127.0.0.1', done));
  const address = github.address() as { port: number };
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', GITHUB_RELEASES_TOKEN: 'jeton-github', GITHUB_API_URL: `http://127.0.0.1:${address.port}`, APK_CERT_SHA256: createHash('sha256').update(certificate).digest('hex') }), { logger: false });
  await app.init();
});
afterAll(async () => {
  await app.close();
  await sql.end();
  github.close();
});

describe('versions de l’application', () => {
  const apk = (versionCode: number, extra: Partial<Parameters<typeof fakeApk>[0]> = {}) => fakeApk({ packageName: 'com.tidous.app', versionCode, versionName: `1.${versionCode}.0`, certificate, padding: 5 * 1024 * 1024, ...extra });

  it('lit le paquet, la version et la signature', () => {
    expect(inspectApk(apk(7, { padding: 0 }))).toEqual({ packageName: 'com.tidous.app', versionCode: 7, versionName: '1.7.0', certSha256: createHash('sha256').update(certificate).digest('hex') });
    expect(inspectApk(Buffer.from('pas un apk'.repeat(10)))).toBeNull();
  });

  it('réserve la publication à l’administration et refuse un mauvais fichier', async () => {
    const admin = await account('chef', true);
    const user = await account('client');
    expect((await call('POST', '/v1/admin/releases', user, { size: 10 })).statusCode).toBe(403);
    expect((await call('POST', '/v1/admin/releases', undefined, { size: 10 })).statusCode).toBe(401);
    expect((await publish(admin, Buffer.alloc(100))).json().code).toBe('invalid_apk');
    expect((await publish(admin, apk(2, { certificate: Buffer.from('autre clé') }))).json().code).toBe('wrong_signature');
    expect((await publish(admin, apk(2, { packageName: 'com.autre.app' }))).json().code).toBe('wrong_app');
    expect((await call('GET', '/v1/app/release')).json()).toEqual({ release: null });
  });

  it('publie sur GitHub, prévient les appareils et ne garde que la dernière version', async () => {
    const admin = await account('cheffe', true);
    const phone = await account('portable');
    expect((await call('POST', '/v1/push', phone, { token: 'jeton-de-test-'.repeat(4), language: 'fr', discreet: false })).statusCode).toBe(204);
    const file = apk(3);
    const published = await publish(admin, file);
    expect(published.statusCode).toBe(201);
    expect(published.json()).toMatchObject({ versionCode: 3, versionName: '1.3.0', size: file.length, notes: 'Corrections.', sha256: createHash('sha256').update(file).digest('hex'), url: 'https://github.com/jcroosvelt/tidous.com/releases/download/app-v3/Tidous-1.3.0.apk' });
    expect([...releases.values()][0]).toMatchObject({ tag_name: 'app-v3', draft: false });
    expect([...releases.values()][0]!.asset!.equals(file)).toBe(true);
    // Le fichier ne reste pas dans la base.
    expect((await sql.query('SELECT count(*)::int AS n FROM app_release_parts')).rows[0].n).toBe(0);
    expect((await call('GET', '/v1/notifications', phone)).json().items.map((n: { kind: string }) => n.kind)).toContain('app_update');
    expect((await publish(admin, apk(3))).json().code).toBe('old_version');
    const next = (await publish(admin, apk(4))).json();
    expect(tags()).toEqual(['app-v4']);
    expect((await call('GET', '/v1/admin/releases', admin)).json().items).toHaveLength(1);
    expect((await call('GET', '/v1/app/release')).json().release.versionCode).toBe(4);
    expect((await call('DELETE', `/v1/admin/releases/${next.id}`, admin)).statusCode).toBe(204);
    expect((await call('GET', '/v1/app/release')).json()).toEqual({ release: null });
    expect(tags()).toEqual([]);
  });
});
