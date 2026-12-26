import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { SandboxProvider } from '../src/integrations/payments/payments.js';

/** Achats, confirmations signées, registre, remboursements et chiffres, avec le paiement de test. */
const url = process.env.TEST_DATABASE_URL!;
const env = { APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', STORAGE_DIR: mkdtempSync(join(tmpdir(), 'tidous-pay-')) };
const secret = 'secret-de-paiement-de-test-'.repeat(2);
const sandbox = new SandboxProvider(secret);
let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
let keys = 0;

const call = (method: 'GET' | 'POST' | 'PUT', path: string, token?: string, payload?: object | Buffer, headers: Record<string, string> = {}) =>
  app.inject({ method, url: path, payload, headers: { ...(Buffer.isBuffer(payload) && { 'content-type': 'application/octet-stream' }), 'x-forwarded-for': `10.3.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...headers } });

async function account(name: string, role?: 'admin') {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  if (role) await sql.query('INSERT INTO user_roles (user_id, role_key) SELECT id, $2 FROM users WHERE email=$1', [`${name}@example.test`, role]);
  return res.json().accessToken as string;
}
const order = (token: string, body: object, key = `cle-de-test-${++keys}`) => call('POST', '/v1/orders', token, { idempotencyKey: key, ...body });
const pay = (token: string, id: string, outcome = 'succeeded') => call('POST', `/v1/payments/sandbox/${id}`, token, { outcome });
const webhook = (body: Buffer, signature: string) => call('POST', '/v1/payments/webhooks/sandbox', undefined, body, { 'content-type': 'application/json', 'x-tidous-signature': signature });
const ledger = async () => (await sql.query('SELECT coalesce(sum(amount_usd), 0)::int AS total FROM creator_ledger_entries')).rows[0].total as number;
const subscribed = async (token: string) => (await call('GET', '/v1/creators/vedette', token)).json().subscribed as boolean;
const activeUntil = async (token: string) => (await call('GET', '/v1/plans', token)).json().activeUntil as string | null;

let creator: string, fan: string, other: string, admin: string;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ ...env, PAYMENT_SANDBOX_SECRET: secret }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  admin = await account('patron', 'admin');
  creator = await account('vedette');
  fan = await account('acheteuse');
  other = await account('curieux');
  await sql.query("INSERT INTO creator_accounts (user_id, sub_price_usd, call_price_usd) SELECT user_id, 1000, 2000 FROM user_profiles WHERE username='vedette'");
  await call('PUT', '/v1/admin/exchange-rate', admin, { htgPerUsd: 130 });
  await call('PUT', '/v1/admin/plans/monthly', admin, { priceHtg: null, priceUsd: 500 });
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('paiement', () => {
  it('reste fermé sans configuration et interdit le test en production', async () => {
    expect(loadConfig(env).paymentSandboxSecret).toBeUndefined();
    expect(() => loadConfig({ ...env, APP_ENV: 'production', PAYMENT_SANDBOX_SECRET: secret })).toThrow('production');
    expect((await call('GET', '/v1/payments/config')).json()).toEqual({ available: true, test: true });
  });

  it('ne débloque rien avant la confirmation, puis une seule fois', async () => {
    expect((await order(fan, { kind: 'creator', creator: 'vedette' })).json().code).toBe('price_missing'); // part de Tidous pas encore fixée
    await call('PUT', '/v1/admin/commission', admin, { percent: 20 });
    expect((await order(creator, { kind: 'creator', creator: 'vedette' })).statusCode).toBe(404);
    const first = (await order(fan, { kind: 'creator', creator: 'vedette' }, 'meme-demande-1')).json();
    expect(first).toMatchObject({ status: 'pending', amountMinor: 1000, currency: 'USD', test: true });
    expect((await order(fan, { kind: 'creator', creator: 'vedette' }, 'meme-demande-1')).json().id).toBe(first.id);
    expect((await order(fan, { kind: 'platform', plan: 'monthly' }, 'meme-demande-1')).json().code).toBe('idempotency_conflict');
    expect(await subscribed(fan)).toBe(false);
    expect((await pay(other, first.id)).statusCode).toBe(404);
    expect((await pay(fan, first.id)).json().status).toBe('succeeded');
    expect((await pay(fan, first.id)).json().status).toBe('succeeded');
    expect(await subscribed(fan)).toBe(true);
    expect(await ledger()).toBe(800);
  });

  it('rejette une signature fausse ou périmée, un autre montant et une répétition', async () => {
    const opened = (await order(other, { kind: 'creator', creator: 'vedette' })).json();
    const event = { orderId: opened.id, status: 'succeeded' as const, amountMinor: 1000, currency: 'USD' };
    const forged = new SandboxProvider('un-autre-secret-'.repeat(3)).sign(event);
    expect((await webhook(forged.body, forged.signature)).statusCode).toBe(401);
    const old = sandbox.sign(event, Math.floor(Date.now() / 1000) - 3600);
    expect((await webhook(old.body, old.signature)).statusCode).toBe(401);
    const cheap = sandbox.sign({ ...event, amountMinor: 1 });
    expect((await webhook(cheap.body, cheap.signature)).statusCode).toBe(200);
    expect(await subscribed(other)).toBe(false);
    const good = sandbox.sign(event);
    expect((await webhook(good.body, good.signature)).statusCode).toBe(200);
    expect((await webhook(good.body, good.signature)).statusCode).toBe(200);
    expect(await subscribed(other)).toBe(true);
    expect(await ledger()).toBe(1600);
    expect((await call('GET', '/v1/admin/finance', admin)).json().errors).toBe(1);
  });

  it('facture en gourdes en Haïti et prolonge un abonnement racheté', async () => {
    const buy = async () => {
      const res = (await call('POST', '/v1/orders', fan, { kind: 'platform', plan: 'monthly', idempotencyKey: `plateforme-${++keys}` }, { 'x-forwarded-for': '190.115.176.1' })).json();
      expect(res).toMatchObject({ currency: 'HTG', amountMinor: 65000 });
      await pay(fan, res.id);
      return res.id as string;
    };
    const first = await buy();
    const one = Date.parse((await activeUntil(fan))!);
    await buy();
    const two = Date.parse((await activeUntil(fan))!);
    expect(two - one).toBeGreaterThan(27 * 86_400_000);
    // Rembourser le premier mois avance le second : il reste un mois, pas deux.
    expect((await call('POST', `/v1/admin/orders/${first}/refund`, fan, { reference: 'R-1' })).statusCode).toBe(403);
    expect((await call('POST', `/v1/admin/orders/${first}/refund`, admin, { reference: 'R-1' })).statusCode).toBe(204);
    expect(Math.abs(Date.parse((await activeUntil(fan))!) - one)).toBeLessThan(4 * 86_400_000);
    expect((await call('POST', `/v1/admin/orders/${first}/refund`, admin, { reference: 'R-1' })).json().code).toBe('not_refundable');
  });

  it('retire l’accès remboursé et le retient sur les revenus du créateur', async () => {
    const bought = (await order(fan, { kind: 'call', creator: 'vedette' })).json();
    await pay(fan, bought.id);
    expect((await order(fan, { kind: 'call', creator: 'vedette' })).json().code).toBe('already_bought');
    const earnings = async () => (await call('GET', '/v1/creator/earnings', creator)).json().items;
    expect((await earnings())[0]).toMatchObject({ sales: 3, grossUsd: 4000, netUsd: 3200 });
    await call('POST', `/v1/admin/orders/${bought.id}/refund`, admin, { reference: 'R-2' });
    expect((await order(fan, { kind: 'call', creator: 'vedette' })).statusCode).toBe(201);
    expect((await earnings())[0]).toMatchObject({ deductedUsd: 1600, netUsd: 1600 });
    expect(await ledger()).toBe(1600);
    expect((await call('GET', '/v1/admin/finance', admin)).json()).toMatchObject({ salesUsd: 2500, platformUsd: 900, refundedUsd: 2500, owedUsd: 1600, paidUsd: 0 });
  });

  it('ne fait jamais changer une période déjà payée', async () => {
    const move = async (at: string, where = '') => {
      await sql.query('ALTER TABLE creator_ledger_entries DISABLE TRIGGER creator_ledger_immutable');
      await sql.query(`UPDATE creator_ledger_entries SET created_at = $1 ${where}`, [at]);
      await sql.query('ALTER TABLE creator_ledger_entries ENABLE TRIGGER creator_ledger_immutable');
    };
    await move('2025-03-10T12:00:00-04:00');
    const items = async () => (await call('GET', '/v1/admin/payouts', admin)).json().items;
    expect((await call('POST', '/v1/admin/payouts', admin, { username: 'vedette', period: '2025-03', method: 'moncash', reference: 'TX-1' })).statusCode).toBe(204);
    // Une vente payée puis remboursée après coup : rien à rendre tant qu'il n'y a pas de nouvelle vente.
    const sold = (await sql.query("SELECT id FROM orders WHERE status = 'succeeded' AND kind = 'creator' LIMIT 1")).rows[0].id as string;
    await call('POST', `/v1/admin/orders/${sold}/refund`, admin, { reference: 'R-3' });
    expect((await items()).find((i: { period: string }) => i.period === '2025-03')).toMatchObject({ status: 'paid', netUsd: 1600 });
    const again = (await order(fan, { kind: 'call', creator: 'vedette' })).json();
    await pay(fan, again.id);
    expect((await items())[0]).toMatchObject({ grossUsd: 2000, deductedUsd: 800, netUsd: 800 });
  });
});
