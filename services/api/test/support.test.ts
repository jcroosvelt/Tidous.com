import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import type { Method } from './routes.js';

const url = process.env.TEST_DATABASE_URL!;
const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', CRON_SECRET: 'tache-planifiee-'.repeat(3) });
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;

const call = (method: Method, path: string, token?: string, payload?: object, from = `10.9.${++ip >> 8}.${ip & 255}`) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': from, ...(token && { authorization: `Bearer ${token}` }) } });

async function account(name: string, role?: 'admin' | 'moderator') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}

const write = (token: string | undefined, extra: object = {}) => call('POST', '/v1/support', token, { subject: 'payment', body: 'Ma commande a du retard, que faire ?', ...extra });
const inbox = async (token: string) => (await call('GET', '/v1/admin/support', token)).json() as { open: { id: string; username: string | null; email: string | null; body: string }[]; closed: { id: string }[] };

let admin: string, moderator: string, alice: string, bruno: string;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  [admin, moderator, alice, bruno] = [await account('chef', 'admin'), await account('modo', 'moderator'), await account('alice'), await account('bruno')];
});
afterAll(async () => {
  await app.close();
  await sql.end();
});

describe('nous contacter', () => {
  it('un membre écrit, l’équipe répond, lui seul lit la réponse', async () => {
    expect((await write(alice)).statusCode).toBe(204);
    const [message] = (await inbox(admin)).open;
    expect(message).toMatchObject({ username: 'alice', email: null, body: 'Ma commande a du retard, que faire ?' });
    expect((await call('POST', `/v1/admin/support/${message!.id}`, admin, { reply: 'Nous la remboursons.' })).statusCode).toBe(204);
    expect((await call('GET', '/v1/support/mine', alice)).json().items[0]).toMatchObject({ reply: 'Nous la remboursons.' });
    expect((await call('GET', '/v1/support/mine', bruno)).json().items).toEqual([]);
    expect((await call('GET', '/v1/notifications', alice)).json().items.map((n: { kind: string }) => n.kind)).toEqual(['support_reply']);
    expect((await call('POST', `/v1/admin/support/${message!.id}`, admin, { reply: 'Encore.' })).statusCode).toBe(409);
    // Une seconde réponse remplace le premier avis.
    await write(alice);
    await call('POST', `/v1/admin/support/${(await inbox(admin)).open[0]!.id}`, admin, { reply: 'C’est fait.' });
    expect((await call('GET', '/v1/notifications', alice)).json().items).toHaveLength(1);
  });

  it('un visiteur écrit avec son adresse ; on lui répond ailleurs, puis on classe', async () => {
    expect((await write(undefined)).statusCode).toBe(400);
    expect((await write(undefined, { email: 'pas-une-adresse' })).statusCode).toBe(400);
    expect((await write(undefined, { email: ' Visiteur@Example.test ' })).statusCode).toBe(204);
    const message = (await inbox(admin)).open.find((m) => m.email)!;
    expect(message).toMatchObject({ email: 'visiteur@example.test', username: null });
    expect((await call('POST', `/v1/admin/support/${message.id}`, admin, { reply: 'Bonjour' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/admin/support/${message.id}`, admin, {})).statusCode).toBe(204);
    expect((await inbox(admin)).closed.map((m) => m.id)).toContain(message.id);
  });

  it('l’adresse d’un membre connecté n’est pas enregistrée une seconde fois', async () => {
    await write(bruno, { email: 'autre@example.test' });
    expect((await inbox(admin)).open.find((m) => m.username === 'bruno')).toMatchObject({ email: null });
  });

  it('seul un administrateur lit la boîte', async () => {
    for (const token of [alice, moderator]) expect((await call('GET', '/v1/admin/support', token)).statusCode).toBe(403);
    expect((await call('GET', '/v1/admin/support')).statusCode).toBe(401);
  });

  it('refuse les messages vides, trop longs ou hors sujet', async () => {
    for (const payload of [{ body: '         a         ' }, { body: 'x'.repeat(2001) }, { subject: 'spam' }]) expect((await write(alice, payload)).statusCode).toBe(400);
  });

  it('limite les messages en attente et les envois répétés d’une même adresse', async () => {
    const chloe = await account('chloe');
    for (let i = 0; i < 5; i++) expect((await write(chloe)).statusCode).toBe(204);
    expect((await write(chloe)).statusCode).toBe(429);
    const robot = () => call('POST', '/v1/support', undefined, { subject: 'other', body: 'Message envoyé en boucle.', email: 'robot@example.test' }, '203.0.113.7');
    for (let i = 0; i < 5; i++) expect((await robot()).statusCode).toBe(204);
    expect((await robot()).statusCode).toBe(429);
  });

  it('la suppression du compte efface ses messages ; les messages classés partent après un an', async () => {
    await write(bruno);
    expect((await call('POST', '/v1/account/delete', bruno, { password: 'mot-de-passe-long' })).statusCode).toBe(204);
    expect((await inbox(admin)).open.filter((m) => m.username?.startsWith('supprime_'))).toEqual([]);
    await sql.query("UPDATE support_messages SET closed_at = now() - interval '13 months' WHERE closed_at IS NOT NULL");
    expect((await call('GET', '/v1/cron/daily', config.cronSecret!)).statusCode).toBe(200);
    expect((await inbox(admin)).closed).toEqual([]);
  });
});
