import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';

/** Connexion Google, avec de fausses clés Google servies en local. */
const url = process.env.TEST_DATABASE_URL!;
const clientId = 'essai.apps.googleusercontent.com';
const password = 'mot-de-passe-long';
let app: NestFastifyApplication;
let sql: pg.Client;
let certs: Server;
let sign: (claims: Record<string, unknown>, options?: { audience?: string; issuedAt?: number; key?: CryptoKey }) => Promise<string>;
let otherKey: CryptoKey;
let ip = 0;

const call = (method: 'GET' | 'POST', path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.8.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });
const google = (credential: string, rest: object = {}) => call('POST', '/v1/auth/google', undefined, { credential, ...rest });
const profile = { username: 'marie_g', dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true };
const me = async (token: string) => (await call('GET', '/v1/profiles/me', token)).json();

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  certs = createServer((_, res) => res.setHeader('content-type', 'application/json').end(JSON.stringify({ keys: [jwk] })));
  await new Promise<void>((done) => certs.listen(0, '127.0.0.1', done));
  sign = (claims, options = {}) => {
    const issuedAt = options.issuedAt ?? Math.floor(Date.now() / 1000);
    return new SignJWT({ email_verified: true, ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer('https://accounts.google.com')
      .setAudience(options.audience ?? clientId).setIssuedAt(issuedAt).setExpirationTime(issuedAt + 3600).sign(options.key ?? pair.privateKey);
  };
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(loadConfig({
    APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1',
    GOOGLE_CLIENT_ID: clientId, GOOGLE_CERTS_URL: `http://127.0.0.1:${(certs.address() as AddressInfo).port}/certs`,
  }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(async () => { await app.close(); await sql.end(); certs.close(); });

describe('connexion Google', () => {
  it('donne l’identifiant client public au site', async () => {
    expect((await call('GET', '/v1/context')).json().googleClientId).toBe(clientId);
  });

  it('refuse les jetons d’un autre site, mal signés ou à l’adresse non confirmée', async () => {
    const who = { sub: 'x', email: 'x@example.test' };
    for (const token of [await sign(who, { audience: 'autre' }), await sign(who, { key: otherKey }), await sign({ ...who, email_verified: false }), await sign(who, { issuedAt: 1_000_000 }), 'pas-un-jeton-du-tout-mais-long']) {
      expect((await google(token, profile)).json().code).toBe('google_refused');
    }
  });

  it('demande pseudo et âge à la première visite, puis reconnaît le compte', async () => {
    const token = await sign({ sub: 'g-marie', email: 'Marie@example.test' });
    expect((await google(token)).json().code).toBe('google_signup_required');
    expect((await google(token, { ...profile, dateOfBirth: '2015-01-01' })).json().code).toBe('underage');
    const created = await google(token, profile);
    expect(created.statusCode).toBe(200);
    expect(await me(created.json().accessToken)).toMatchObject({ email: 'marie@example.test', username: 'marie_g', hasPassword: false });
    const again = await google(token);
    expect((await me(again.json().accessToken)).username).toBe('marie_g');
  });

  it('ne relie un compte existant qu’avec son mot de passe', async () => {
    await call('POST', '/v1/auth/register', undefined, { email: 'paul@example.test', password, username: 'paul', displayName: 'Paul', dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
    const token = await sign({ sub: 'g-paul', email: 'paul@example.test' });
    expect((await google(token)).json().code).toBe('google_link_required');
    expect((await google(token, profile)).json().code).toBe('google_link_required');
    expect((await google(token, { password: 'pas-le-bon-du-tout' })).json().code).toBe('invalid_credentials');
    const linked = await google(token, { password });
    expect(await me(linked.json().accessToken)).toMatchObject({ username: 'paul', hasPassword: true, emailVerified: true });
    expect((await google(token)).statusCode).toBe(200);
  });

  it('sans mot de passe, exige Google pour en définir un ou supprimer le compte', async () => {
    const marie = { sub: 'g-marie', email: 'marie@example.test' };
    const session = (await google(await sign(marie))).json().accessToken as string;
    const refused = await call('POST', '/v1/account/delete', session, { password: 'nimporte-quoi-long' });
    expect(refused.json().code).toBe('google_required');
    const stale = await sign(marie, { issuedAt: Math.floor(Date.now() / 1000) - 900 });
    expect((await call('POST', '/v1/account/password', session, { google: stale, password: 'un-nouveau-secret' })).json().code).toBe('google_refused');
    const someone = await sign({ sub: 'g-paul', email: 'paul@example.test' });
    expect((await call('POST', '/v1/account/password', session, { google: someone, password: 'un-nouveau-secret' })).json().code).toBe('google_required');
    expect((await call('POST', '/v1/account/password', session, { google: await sign(marie), password: 'un-nouveau-secret' })).statusCode).toBe(204);
    expect((await me(session)).hasPassword).toBe(true);
    expect((await call('POST', '/v1/auth/login', undefined, { email: marie.email, password: 'un-nouveau-secret' })).statusCode).toBe(200);
    expect((await call('POST', '/v1/account/delete', session, { password: 'un-nouveau-secret' })).statusCode).toBe(204);
    expect((await sql.query("SELECT 1 FROM user_identities WHERE subject = 'g-marie'")).rowCount).toBe(0);
  });
});
