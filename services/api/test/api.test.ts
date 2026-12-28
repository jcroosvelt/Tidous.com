import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { isAdult } from '../src/modules/auth/age.js';

const url = process.env.TEST_DATABASE_URL!;
const sent: { to: string; text: string }[] = [];
let app: NestFastifyApplication;
let sql: pg.Client;

const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), WEB_ORIGINS: 'http://localhost:8080', TRUSTED_PROXY_HOPS: '1' });
let ipCounter = 0;
/** Une IP différente par appel évite que la limite de débit fausse les autres tests. */
const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: object, headers: Record<string, string> = {}) =>
  app.inject({ method, url: path, payload: body, headers: { 'x-forwarded-for': `10.0.${++ipCounter >> 8}.${ipCounter & 255}`, ...headers } });
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const account = (name: string, extra: object = {}) => ({ email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-05-01', acceptTerms: true, acceptAdultContent: true, ...extra });
const register = async (name: string) => (await call('POST', '/v1/auth/register', account(name))).json() as { accessToken: string; refreshToken: string };
const me = async (token: string) => (await call('GET', '/v1/profiles/me', undefined, bearer(token))).json();

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false, email: { configured: true, send: async (to, _s, text) => void sent.push({ to, text }) } });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('âge', () => {
  it('compte le jour des 18 ans', () => {
    const today = new Date('2026-12-26T12:00:00Z');
    expect(isAdult('2008-12-26', today)).toBe(true);
    expect(isAdult('2008-12-27', today)).toBe(false);
  });
  it("refuse un mineur et ne crée aucun compte", async () => {
    const res = await call('POST', '/v1/auth/register', account('enfant', { dateOfBirth: '2015-01-01' }));
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('underage');
    expect((await sql.query("SELECT 1 FROM users WHERE email='enfant@example.test'")).rowCount).toBe(0);
  });
  it('exige les deux acceptations', async () => {
    expect((await call('POST', '/v1/auth/register', account('refus', { acceptAdultContent: false }))).statusCode).toBe(400);
  });
});

describe('personnes filmées (contraintes de la base)', () => {
  const insert = (declarer: string, extra: Record<string, unknown>) => {
    const row: Record<string, unknown> = { declared_by: declarer, legal_name: 'Personne fictive', date_of_birth: '1995-01-01', ...extra };
    return sql.query(`INSERT INTO performers (${Object.keys(row)}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`)})`, Object.values(row));
  };
  it('refuse un mineur et une validation sans preuve ou par le déclarant', async () => {
    const a = (await me((await register('declarant')).accessToken)).id;
    const b = (await me((await register('controleur')).accessToken)).id;
    await expect(insert(a, { date_of_birth: '2015-01-01' })).rejects.toThrow(/performers_adult/);
    await expect(insert(a, { status: 'verified' })).rejects.toThrow(/performers_verified_proof/);
    const proof = { status: 'verified', id_document_key: 'doc/fictif', verified_at: new Date() };
    await expect(insert(a, { ...proof, verified_by: a })).rejects.toThrow(/performers_verified_proof/);
    await expect(insert(a, { ...proof, verified_by: b })).resolves.toBeDefined();
  });
});

describe('authentification', () => {
  it('inscrit, enregistre les consentements et refuse les doublons', async () => {
    const { accessToken } = await register('alice');
    expect((await me(accessToken)).roles).toEqual(['member']);
    const consents = await sql.query("SELECT kind FROM user_consents c JOIN users u ON u.id=c.user_id WHERE u.email='alice@example.test' ORDER BY kind");
    expect(consents.rows.map((r) => r.kind)).toEqual(['adult_content', 'terms']);
    expect((await call('POST', '/v1/auth/register', account('alice2', { email: 'ALICE@example.test' }))).json().code).toBe('email_taken');
    expect((await call('POST', '/v1/auth/register', account('Alice', { email: 'autre@example.test' }))).json().code).toBe('username_taken');
  });
  it('donne la même erreur pour un mauvais mot de passe et un compte inconnu', async () => {
    const a = await call('POST', '/v1/auth/login', { email: 'alice@example.test', password: 'faux' });
    const b = await call('POST', '/v1/auth/login', { email: 'personne@example.test', password: 'faux' });
    expect([a.statusCode, a.json()]).toEqual([b.statusCode, b.json()]);
    expect(a.statusCode).toBe(401);
  });
  it('fait tourner le jeton et ferme la session si un ancien jeton revient', async () => {
    const first = await register('rotation');
    const second = (await call('POST', '/v1/auth/refresh', { refreshToken: first.refreshToken })).json();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await call('POST', '/v1/auth/refresh', { refreshToken: first.refreshToken })).statusCode).toBe(401);
    expect((await call('POST', '/v1/auth/refresh', { refreshToken: second.refreshToken })).statusCode).toBe(401);
    expect((await call('GET', '/v1/profiles/me', undefined, bearer(second.accessToken))).statusCode).toBe(401);
  });
  it('sur le Web, garde le jeton de renouvellement dans un cookie protégé', async () => {
    const web = { 'x-tidous-client': 'web' };
    const res = await call('POST', '/v1/auth/register', account('webuser'), web);
    expect(res.json().refreshToken).toBeUndefined();
    const cookie = res.cookies.find((c) => c.name === 'tidous_rt')!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/v1/auth' });
    const jar = { cookie: `tidous_rt=${cookie.value}` };
    expect((await call('POST', '/v1/auth/refresh', {}, jar)).statusCode).toBe(401); // sans l'en-tête : refusé
    expect((await call('POST', '/v1/auth/refresh', {}, { ...web, ...jar })).statusCode).toBe(200);
  });
  it('ferme la session à la déconnexion', async () => {
    const { accessToken } = await register('sortie');
    expect((await call('POST', '/v1/auth/logout', undefined, bearer(accessToken))).statusCode).toBe(204);
    expect((await call('GET', '/v1/profiles/me', undefined, bearer(accessToken))).statusCode).toBe(401);
  });
  it('réinitialise le mot de passe une seule fois et ferme les sessions', async () => {
    const { accessToken } = await register('oubli');
    await call('POST', '/v1/auth/password/forgot', { email: 'oubli@example.test' });
    const token = sent.at(-1)!.text.split(' : ')[1];
    const body = { token, password: 'un-nouveau-mot-de-passe' };
    expect((await call('POST', '/v1/auth/password/reset', body)).statusCode).toBe(204);
    expect((await call('POST', '/v1/auth/password/reset', body)).statusCode).toBe(400);
    expect((await call('GET', '/v1/profiles/me', undefined, bearer(accessToken))).statusCode).toBe(401);
    expect((await call('POST', '/v1/auth/login', { email: 'oubli@example.test', password: body.password })).statusCode).toBe(200);
  });
  it('limite les essais de connexion depuis une même adresse', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await call('POST', '/v1/auth/login', { email: 'x@example.test', password: 'x' }, { 'x-forwarded-for': '10.9.9.9' })).statusCode);
    expect(codes.at(-1)).toBe(429);
  });
});

describe('accès croisés', () => {
  it('un utilisateur ne peut pas révoquer la session d’un autre', async () => {
    const a = await register('victime');
    const b = await register('intrus');
    const sessions = (await call('GET', '/v1/auth/sessions', undefined, bearer(a.accessToken))).json();
    expect((await call('DELETE', `/v1/auth/sessions/${sessions.items[0].id}`, undefined, bearer(b.accessToken))).statusCode).toBe(404);
    expect((await call('GET', '/v1/profiles/me', undefined, bearer(a.accessToken))).statusCode).toBe(200);
  });
  it('masque les profils privés et bloqués', async () => {
    const a = await register('bloqueur');
    const b = await register('bloque');
    const bId = (await me(b.accessToken)).id;
    await call('PUT', `/v1/users/${bId}/block`, undefined, bearer(a.accessToken));
    expect((await call('GET', '/v1/profiles/bloqueur', undefined, bearer(b.accessToken))).statusCode).toBe(404);
    expect((await call('GET', '/v1/profiles/bloqueur')).statusCode).toBe(200);
    await call('PATCH', '/v1/profiles/me', { visibility: 'private' }, bearer(a.accessToken));
    expect((await call('GET', '/v1/profiles/bloqueur')).statusCode).toBe(404);
  });
  it("réserve l'administration aux admins et journalise", async () => {
    const admin = await register('chef');
    const member = await register('membre');
    const memberId = (await me(member.accessToken)).id;
    const grant = (token: string) => call('POST', `/v1/admin/users/${memberId}/roles`, { role: 'creator' }, bearer(token));
    expect((await grant(member.accessToken)).statusCode).toBe(403);
    await sql.query("INSERT INTO user_roles (user_id, role_key) SELECT id, 'admin' FROM users WHERE email='chef@example.test'");
    expect((await grant(admin.accessToken)).statusCode).toBe(204);
    const logs = (await call('GET', '/v1/admin/audit-logs', undefined, bearer(admin.accessToken))).json();
    expect(logs.items[0]).toMatchObject({ action: 'role.grant', target_id: memberId, actor: 'chef', person: 'membre', video: null, metadata_json: { role: 'creator' } });
  });
});

describe('pays, devise et cookies', () => {
  const currency = async (ip: string) => (await call('GET', '/v1/context', undefined, { 'x-forwarded-for': ip })).json();
  it('choisit la devise selon le pays de l’adresse IP', async () => {
    // Adresse attribuée en Haïti (plage d'un opérateur haïtien) et adresse américaine.
    expect(await currency('190.115.128.1')).toEqual({ country: 'HT', currency: 'HTG' });
    expect(await currency('8.8.8.8')).toEqual({ country: 'US', currency: 'USD' });
    expect(await currency('10.0.0.1')).toEqual({ country: null, currency: 'USD' });
  });
  it('n’enregistre aucun choix de cookies avant que le visiteur décide', async () => {
    expect((await call('GET', '/v1/consents/cookies')).json().choice).toBeNull();
    const saved = await call('PUT', '/v1/consents/cookies', { preferences: true, analytics: false });
    const cookie = saved.cookies.find((c) => c.name === 'tidous_consent')!;
    expect((await call('GET', '/v1/consents/cookies', undefined, { cookie: `tidous_consent=${cookie.value}` })).json().choice)
      .toEqual({ essential: true, preferences: true, analytics: false });
  });
});
