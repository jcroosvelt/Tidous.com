import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import { Dns } from '../src/modules/addresses/addresses.controller.js';

/** « pseudo.tidous.com » et le nom de domaine d'un créateur. */
const url = process.env.TEST_DATABASE_URL!;
const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', CREATOR_DOMAIN: 'tidous.com' });
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.7.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });
const one = async (query: string, values: unknown[] = []) => (await sql.query(query, values)).rows[0]!;

async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  return { token: res.json().accessToken as string, id: (await one('SELECT id FROM users WHERE email = $1', [`${name}@example.test`])).id as string };
}
const verify = (userId: string) =>
  sql.query("INSERT INTO performers (declared_by, legal_name, date_of_birth, is_self, status, id_document_key, verified_by, verified_at) VALUES ($1, 'Fictif', '1990-01-01', true, 'verified', 'private/x', $2, now())", [userId, admin.id]);
/** Abonnés fictifs ajoutés d'un coup. */
const followers = (creatorUserId: string, from: number, to: number) =>
  sql.query(`WITH f AS (INSERT INTO users (email, password_hash, date_of_birth) SELECT 'f' || n || '-' || $1::text || '@example.test', 'x', '1990-01-01' FROM generate_series($2::int, $3::int) n RETURNING id)
    INSERT INTO follows (follower_user_id, creator_user_id) SELECT id, $1::uuid FROM f`, [creatorUserId, from, to]);

let admin: Awaited<ReturnType<typeof account>>, maria: typeof admin, nadia: typeof admin, simple: typeof admin;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  [admin, maria, nadia, simple] = [await account('controle'), await account('maria'), await account('nadia'), await account('simple')];
  await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'admin')", [admin.id]);
  await verify(maria.id);
  await verify(nadia.id);
  await followers(maria.id, 1, 999);
  await followers(nadia.id, 1, 1000);
  await followers(simple.id, 1, 1000);
});

afterAll(async () => {
  await app.close();
  await sql.end();
});

describe('adresses des créateurs', () => {
  it('demande une identité vérifiée et mille abonnés', async () => {
    const mine = (await call('GET', '/v1/addresses/me', maria.token)).json();
    expect(mine).toMatchObject({ verified: true, followers: 999, required: 1000, eligible: false, baseDomain: 'tidous.com', live: true, handle: null });
    expect((await call('PUT', '/v1/addresses/me/handle', maria.token, { handle: 'maria' })).json().code).toBe('followers_required');
    expect((await call('PUT', '/v1/addresses/me/handle', simple.token, { handle: 'simple' })).json().code).toBe('creator_required');
    await followers(maria.id, 1000, 1000);
    expect((await call('PUT', '/v1/addresses/me/handle', maria.token, { handle: 'Maria' })).statusCode).toBe(204);
  });

  it('donne « maria.tidous.com » à une seule personne et refuse les noms trompeurs', async () => {
    expect((await call('PUT', '/v1/addresses/me/handle', nadia.token, { handle: 'maria' })).json().code).toBe('handle_taken');
    expect((await call('PUT', '/v1/addresses/me/handle', nadia.token, { handle: 'admin' })).json().code).toBe('handle_reserved');
    for (const handle of ['a', '-nadia', 'na.dia', 'na dia', 'x'.repeat(31)]) expect((await call('PUT', '/v1/addresses/me/handle', nadia.token, { handle })).statusCode).toBe(400);
    expect((await call('GET', '/v1/addresses/resolve?host=MARIA.tidous.com')).json()).toEqual({ username: 'maria', url: 'https://maria.tidous.com/' });
    expect((await call('GET', '/v1/addresses/resolve?host=inconnu.tidous.com')).statusCode).toBe(404);
    expect((await call('GET', '/v1/addresses/resolve?host=a.maria.tidous.com')).statusCode).toBe(404);
  });

  it('ne relie un domaine qu’après la preuve DNS et l’activation par l’administration', async () => {
    expect((await call('PUT', '/v1/addresses/me/domain', maria.token, { domain: 'https://maria.example' })).statusCode).toBe(400);
    expect((await call('PUT', '/v1/addresses/me/domain', maria.token, { domain: 'autre.tidous.com' })).json().code).toBe('domain_not_allowed');
    expect((await call('PUT', '/v1/addresses/me/domain', maria.token, { domain: 'Maria-Officiel.com' })).statusCode).toBe(204);
    // Une autre personne qui demande le même domaine ne le bloque pas.
    expect((await call('PUT', '/v1/addresses/me/domain', nadia.token, { domain: 'maria-officiel.com' })).statusCode).toBe(204);
    const { record } = (await call('GET', '/v1/addresses/me', maria.token)).json();
    expect(record.name).toBe('_tidous.maria-officiel.com');
    const dns = vi.spyOn(Dns.prototype, 'txt').mockResolvedValue([]);
    expect((await call('POST', '/v1/addresses/me/domain/check', maria.token)).json()).toEqual({ domainStatus: 'pending' });
    dns.mockResolvedValue(['autre', record.value]);
    expect((await call('POST', '/v1/addresses/me/domain/check', maria.token)).json()).toEqual({ domainStatus: 'verified' });
    // La preuve de Maria ne sert pas à Nadia, dont le jeton est différent.
    expect((await call('POST', '/v1/addresses/me/domain/check', nadia.token)).json()).toEqual({ domainStatus: 'pending' });
    dns.mockRestore();

    expect((await call('GET', '/v1/addresses/resolve?host=maria-officiel.com')).statusCode).toBe(404);
    expect((await call('GET', '/v1/addresses/domains', maria.token)).statusCode).toBe(403);
    const [waiting] = (await call('GET', '/v1/addresses/domains', admin.token)).json().items;
    expect(waiting).toMatchObject({ username: 'maria', domain: 'maria-officiel.com', status: 'verified' });
    expect((await call('POST', `/v1/addresses/domains/${waiting.creatorId}/activate`, admin.token)).statusCode).toBe(204);
    expect((await call('GET', '/v1/addresses/resolve?host=maria-officiel.com')).json()).toEqual({ username: 'maria', url: 'https://maria.tidous.com/' });
    expect((await call('DELETE', '/v1/addresses/me/domain', maria.token)).statusCode).toBe(204);
    expect((await call('GET', '/v1/addresses/resolve?host=maria-officiel.com')).statusCode).toBe(404);
  });

  it('garde la connexion d’une adresse à l’autre du site, pas ailleurs', async () => {
    const signIn = (origin: string) => app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'simple@example.test', password: 'mot-de-passe-long' }, headers: { origin, 'x-tidous-client': 'web', 'x-forwarded-for': `10.6.0.${++ip & 255}` } });
    const cookie = async (origin: string) => String((await signIn(origin)).headers['set-cookie']);
    expect(await cookie('https://tidous.com')).toContain('Domain=tidous.com');
    expect(await cookie('https://maria.tidous.com')).toContain('Domain=tidous.com');
    for (const origin of ['https://tidous-web.vercel.app', 'https://faux-tidous.com', 'https://tidous.com.example']) expect(await cookie(origin)).not.toContain('Domain=');
    const session = await signIn('https://maria.tidous.com');
    const out = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { origin: 'https://maria.tidous.com', authorization: `Bearer ${session.json().accessToken}` } });
    expect(String(out.headers['set-cookie'])).toContain('Domain=tidous.com');
    const consent = await app.inject({ method: 'PUT', url: '/v1/consents/cookies', payload: { preferences: true, analytics: false }, headers: { origin: 'https://maria.tidous.com' } });
    expect(String(consent.headers['set-cookie'])).toContain('Domain=tidous.com');
  });

  it('cesse de répondre pour un compte suspendu', async () => {
    await sql.query("UPDATE users SET status = 'suspended' WHERE id = $1", [maria.id]);
    expect((await call('GET', '/v1/addresses/resolve?host=maria.tidous.com')).statusCode).toBe(404);
  });
});
