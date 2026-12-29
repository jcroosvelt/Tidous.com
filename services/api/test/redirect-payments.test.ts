import 'reflect-metadata';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import { Payments, type PaymentOrder, type PaymentProvider } from '../src/integrations/payments/payments.js';
import type { Method } from './routes.js';

/** Paiement sur la page d'un fournisseur, avec un fournisseur simulé réservé aux tests. */
const url = process.env.TEST_DATABASE_URL!;
const paid = new Map<string, { amountMinor: number; currency: string }>();
let down = false;
const started: PaymentOrder[] = [];
const provider: PaymentProvider = {
  name: 'simule', test: false, recurring: false, methods: ['moncash', 'natcash', 'card'],
  currencies: (method) => (method === 'card' ? ['USD', 'HTG'] : ['HTG']),
  async start(order) {
    if (down) throw new Error('hors service');
    started.push(order);
    return `https://paiement.example.test/${order.id}`;
  },
  async check(order) {
    if (down) throw new Error('hors service');
    const seen = paid.get(order.id);
    return seen ? { eventId: `check:${order.id}`, orderId: order.id, transactionId: `t-${order.id}`, status: 'succeeded', amountMinor: seen.amountMinor, currency: seen.currency } : null;
  },
};

let app: NestFastifyApplication;
let sql: pg.Client;
let ip = 0;
let keys = 0;
const call = (method: Method, path: string, token?: string, payload?: object) =>
  app.inject({ method, url: path, payload, headers: { 'x-forwarded-for': `10.9.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }) } });
async function account(name: string) {
  const res = await call('POST', '/v1/auth/register', undefined, { email: `${name}@example.test`, password: 'mot-de-passe-long', username: name, displayName: name, dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true });
  return res.json().accessToken as string;
}
let fan: string, other: string;
const buy = (method?: string, key = `cle-redirection-${++keys}`) => call('POST', '/v1/orders', fan, { kind: 'platform', plan: 'monthly', idempotencyKey: key, ...(method && { method }) });
const check = (id: string, token = fan) => call('POST', `/v1/orders/${id}/check`, token);
/** La vérification suivante n'est pas retenue par le délai entre deux demandes. */
const later = () => sql.query('UPDATE orders SET checked_at = NULL');
const active = async () => (await call('GET', '/v1/plans', fan)).json().activeUntil as string | null;

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  await migrate(url, 'down');
  await migrate(url, 'up');
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1' }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const payments = app.get(Payments);
  vi.spyOn(payments, 'current', 'get').mockReturnValue(provider);
  vi.spyOn(payments, 'byName').mockImplementation((name) => (name === provider.name ? provider : undefined));
  fan = await account('acheteuse');
  other = await account('curieux');
  await sql.query("UPDATE platform_plans SET price_usd = 500, price_htg = NULL WHERE code = 'monthly'");
});
afterAll(async () => { await app.close(); await sql.end(); });

describe('paiement sur la page du fournisseur', () => {
  it('annonce les moyens, et en exige un', async () => {
    expect((await call('GET', '/v1/payments/config')).json()).toEqual({ available: true, test: false, recurring: false, methods: ['moncash', 'natcash', 'card'] });
    expect((await buy()).json().code).toBe('method_required');
    expect((await buy('western')).statusCode).toBe(400);
  });

  it('MonCash se paie en gourdes, et ne s’ouvre pas sans taux de change', async () => {
    expect((await buy('moncash')).json().code).toBe('price_missing');
    await sql.query('UPDATE platform_settings SET htg_per_usd = 130');
    const order = (await buy('moncash', 'meme-achat-moncash')).json();
    expect(order).toMatchObject({ status: 'pending', currency: 'HTG', amountMinor: 65000, method: 'moncash', test: false });
    expect(order.paymentUrl).toBe(`https://paiement.example.test/${order.id}`);
    expect((await buy('moncash', 'meme-achat-moncash')).json().paymentUrl).toBe(order.paymentUrl);
    expect(started.filter((s) => s.id === order.id)).toHaveLength(1);
    expect((await buy('natcash', 'meme-achat-moncash')).json().code).toBe('idempotency_conflict');
    expect((await buy('card')).json()).toMatchObject({ currency: 'USD', amountMinor: 500 });
  });

  it('seule la réponse du fournisseur ouvre l’accès', async () => {
    const order = (await buy('natcash')).json();
    expect((await check(order.id)).json().status).toBe('pending');
    expect(await active()).toBeNull();
    expect((await check(order.id, other)).statusCode).toBe(404);
    expect((await call('POST', `/v1/payments/sandbox/${order.id}`, fan, { outcome: 'succeeded' })).statusCode).toBe(404);
    paid.set(order.id, { amountMinor: order.amountMinor, currency: order.currency });
    await later();
    expect((await check(order.id)).json().status).toBe('succeeded');
    expect(await active()).not.toBeNull();
    await later();
    expect((await check(order.id)).json().status).toBe('succeeded');
    expect((await sql.query('SELECT count(*)::int AS n FROM entitlements')).rows[0].n).toBe(1);
  });

  it('ne vérifie que la commande demandée, même avec d’autres en attente', async () => {
    const [first, second] = [(await buy('moncash')).json().id as string, (await buy('natcash')).json().id as string];
    await sql.query("UPDATE orders SET checked_at = now() - interval '1 minute'");
    paid.set(second, { amountMinor: 1, currency: 'HTG' });
    const asked: string[] = [];
    const spy = vi.spyOn(provider, 'check').mockImplementation(async (order) => (asked.push(order.id), null));
    await check(first);
    spy.mockRestore();
    paid.delete(second);
    expect(asked).toEqual([first]);
    const { rows } = await sql.query("SELECT checked_at > now() - interval '10 seconds' AS fresh FROM orders WHERE id = $1", [second]);
    expect(rows[0].fresh).toBe(false);
  });

  it('un montant différent n’ouvre rien', async () => {
    const order = (await buy('moncash')).json();
    paid.set(order.id, { amountMinor: 100, currency: 'HTG' });
    await later();
    expect((await check(order.id)).json().status).toBe('pending');
    expect((await sql.query("SELECT count(*)::int AS n FROM payment_webhook_events WHERE processing_status = 'error'")).rows[0].n).toBe(1);
  });

  it('une panne du fournisseur ne fait rien perdre', async () => {
    down = true;
    const failed = await buy('card', 'achat-pendant-panne');
    expect([failed.statusCode, failed.json().code]).toEqual([502, 'payment_start_failed']);
    down = false;
    const order = (await buy('card', 'achat-pendant-panne')).json();
    expect(order.paymentUrl).toContain(order.id);
    paid.set(order.id, { amountMinor: order.amountMinor, currency: order.currency });
    await later();
    // Page fermée trop tôt : « Mes achats » vérifie les commandes en attente.
    const mine = (await call('GET', '/v1/orders/mine', fan)).json().items as { id: string; status: string }[];
    expect(mine.find((o) => o.id === order.id)!.status).toBe('succeeded');
  });
});
