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

// Un faux GitHub : seulement les fichiers téléchargeables, que le robot y dépose.
const files = new Map<string, Buffer>();
const github = createServer((req, res) => {
  const file = files.get(req.url!);
  res.writeHead(file ? 200 : 404, file ? { 'content-length': file.length } : {}).end();
});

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

/** Ce que fait le robot : il reconstitue le fichier, le dépose sur GitHub et le signale. */
async function robot() {
  const { release } = (await call('GET', '/v1/app/pending')).json();
  const chunks = [];
  for (const path of release.parts) chunks.push((await call('GET', path)).rawPayload);
  files.set(new URL(release.url).pathname, Buffer.concat(chunks));
  return call('POST', `/v1/app/pending/${release.id}/done`);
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
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', GITHUB_DOWNLOAD_URL: `http://127.0.0.1:${address.port}`, APK_CERT_SHA256: createHash('sha256').update(certificate).digest('hex') }), { logger: false });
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

  it('attend le robot, ne croit que GitHub, prévient les appareils et ne garde que la dernière version', async () => {
    const admin = await account('cheffe', true);
    const phone = await account('portable');
    expect((await call('POST', '/v1/push', phone, { token: 'jeton-de-test-'.repeat(4), language: 'fr', discreet: false })).statusCode).toBe(204);
    const file = apk(3);
    const queued = (await publish(admin, file)).json();
    expect(queued).toMatchObject({ versionCode: 3, publishedAt: null, sha256: createHash('sha256').update(file).digest('hex') });
    expect(queued.url).toMatch(/\/jcroosvelt\/tidous\.com\/releases\/download\/app-v3\/Tidous-1\.3\.0\.apk$/);
    expect((await call('GET', '/v1/app/release')).json()).toEqual({ release: null });
    // Sans le fichier sur GitHub, dire « c'est fait » ne publie rien.
    expect((await call('POST', `/v1/app/pending/${queued.id}/done`)).json().code).toBe('not_on_github');
    expect((await robot()).statusCode).toBe(204);
    expect(files.get(new URL(queued.url).pathname)!.equals(file)).toBe(true);
    expect((await call('GET', '/v1/app/release')).json().release).toMatchObject({ versionCode: 3, size: file.length, notes: 'Corrections.' });
    expect((await call('GET', '/v1/app/pending')).json()).toEqual({ release: null });
    expect((await call('GET', `/v1/app/pending/${queued.id}/parts/0`)).statusCode).toBe(404);
    expect((await sql.query('SELECT count(*)::int AS n FROM app_release_parts')).rows[0].n).toBe(0);
    expect((await call('GET', '/v1/notifications', phone)).json().items.map((n: { kind: string }) => n.kind)).toContain('app_update');
    expect((await publish(admin, apk(3))).json().code).toBe('old_version');
    const next = (await publish(admin, apk(4))).json();
    // La version en attente est visible par l'administration, pas encore par les utilisateurs.
    expect((await call('GET', '/v1/admin/releases', admin)).json().items).toHaveLength(2);
    await robot();
    expect((await call('GET', '/v1/admin/releases', admin)).json().items).toHaveLength(1);
    expect((await call('DELETE', `/v1/admin/releases/${next.id}`, admin)).statusCode).toBe(204);
    expect((await call('GET', '/v1/app/release')).json()).toEqual({ release: null });
  });
});
