import 'reflect-metadata';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { SandboxProvider, Payments } from '../src/integrations/payments/payments.js';
import { Renewals } from '../src/modules/billing/renewals.service.js';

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

const subscriptions = async (token: string) => (await call('GET', '/v1/subscriptions/mine', token)).json().items as { id: string; kind: string; status: string; amountMinor: number; renewsAt: string }[];
const cancel = async (token: string, kind: string) => {
  const found = (await subscriptions(token)).find((s) => s.kind === kind)!;
  expect((await call('POST', `/v1/subscriptions/${found.id}/cancel`, token)).statusCode).toBe(204);
};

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
    expect((await call('GET', '/v1/payments/config')).json()).toEqual({ available: true, test: true, recurring: true, methods: [], unavailable: [] });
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
    // Tant qu'il se renouvelle seul, on ne le rachète pas ; une fois arrêté, on peut prolonger.
    expect((await order(fan, { kind: 'platform', plan: 'monthly' })).json().code).toBe('already_subscribed');
    await cancel(fan, 'platform');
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
    const seen = (await items()).find((i: { period: string }) => i.period === '2025-03');
    const record = (change: object) => call('POST', '/v1/admin/payouts', admin, { username: 'vedette', period: '2025-03', method: 'moncash', reference: 'TX-1', netUsd: seen.netUsd, destination: seen.destination ?? '', ...change });
    expect((await record({ netUsd: seen.netUsd + 1 })).json().code).toBe('payout_changed');
    expect((await record({ destination: 'MonCash · Autre · 00000000' })).json().code).toBe('payout_changed');
    expect((await record({})).statusCode).toBe(204);
    // Une vente payée puis remboursée après coup : rien à rendre tant qu'il n'y a pas de nouvelle vente.
    const sold = (await sql.query("SELECT id FROM orders WHERE status = 'succeeded' AND kind = 'creator' LIMIT 1")).rows[0].id as string;
    await call('POST', `/v1/admin/orders/${sold}/refund`, admin, { reference: 'R-3' });
    expect((await items()).find((i: { period: string }) => i.period === '2025-03')).toMatchObject({ status: 'paid', netUsd: 1600 });
    const again = (await order(fan, { kind: 'call', creator: 'vedette' })).json();
    await pay(fan, again.id);
    expect((await items())[0]).toMatchObject({ grossUsd: 2000, deductedUsd: 800, netUsd: 800 });
  });
});

describe('renouvellement automatique', () => {
  const later = (iso: string) => new Date(Date.parse(iso) + 60_000);
  const mine = async (token: string) => (await subscriptions(token)).find((s) => s.kind === 'creator')!;
  const count = async (name = 'fidele') => (await sql.query("SELECT count(*)::int AS n FROM orders o JOIN user_profiles p ON p.user_id = o.buyer_user_id WHERE p.username = $1 AND o.idempotency_key LIKE 'renew:%'", [name])).rows[0].n as number;

  it('prélève à l’échéance, une seule fois, au prix accepté ou moins', async () => {
    const buyer = await account('fidele');
    await pay(buyer, (await order(buyer, { kind: 'creator', creator: 'vedette' })).json().id);
    const first = await mine(buyer);
    expect(first).toMatchObject({ status: 'active', amountMinor: 1000 });
    await app.get(Renewals).run();
    expect(await count()).toBe(0); // pas encore l'échéance
    await sql.query("UPDATE creator_accounts SET sub_price_usd = 5000");
    await app.get(Renewals).run(later(first.renewsAt));
    await app.get(Renewals).run(later(first.renewsAt));
    const second = await mine(buyer);
    expect(second.amountMinor).toBe(1000); // le prix a monté : l'abonné garde le sien
    expect(Date.parse(second.renewsAt)).toBeGreaterThan(Date.parse(first.renewsAt) + 27 * 86_400_000);
    expect(await count()).toBe(1);
    await sql.query("UPDATE creator_accounts SET sub_price_usd = 700");
    await app.get(Renewals).run(later(second.renewsAt));
    expect((await sql.query("SELECT amount_usd FROM orders o JOIN user_profiles p ON p.user_id = o.buyer_user_id WHERE p.username = 'fidele' AND idempotency_key LIKE 'renew:%' ORDER BY o.created_at DESC LIMIT 1")).rows[0].amount_usd).toBe(700);
    expect((await call('GET', '/v1/notifications', buyer)).json().items.map((n: { kind: string }) => n.kind)).toContain('renewed');
  });

  it('s’arrête quand on annule, sans retirer le temps payé', async () => {
    const buyer = await account('partante');
    await pay(buyer, (await order(buyer, { kind: 'creator', creator: 'vedette' })).json().id);
    const sub = await mine(buyer);
    expect((await call('POST', `/v1/subscriptions/${sub.id}/cancel`, other)).statusCode).toBe(404);
    await cancel(buyer, 'creator');
    await app.get(Renewals).run(later(sub.renewsAt));
    expect(await count('partante')).toBe(0);
    expect(await subscribed(buyer)).toBe(true);
  });

  it('réessaie trois fois un prélèvement refusé puis abandonne', async () => {
    const buyer = await account('fauchee');
    await pay(buyer, (await order(buyer, { kind: 'creator', creator: 'vedette' })).json().id);
    const sub = await mine(buyer);
    const provider = app.get(Payments).sandbox!;
    const refuse = vi.spyOn(provider, 'charge').mockImplementation(async (o) => provider.sign({ orderId: o.id, status: 'failed', amountMinor: o.amountMinor, currency: o.currency }));
    let at = later(sub.renewsAt);
    await app.get(Renewals).run(at);
    expect((await mine(buyer)).status).toBe('past_due');
    for (let i = 0; i < 2; i++) {
      at = new Date(at.getTime() + 86_400_000);
      await app.get(Renewals).run(at);
    }
    expect(await mine(buyer)).toBeUndefined();
    expect((await call('GET', '/v1/notifications', buyer)).json().items.map((n: { kind: string }) => n.kind)).toContain('renewal_failed');
    refuse.mockRestore();
  });
});

describe('rappel de fin d’abonnement', () => {
  it('prévient une seule fois, trois jours avant la fin, sans prélèvement en cours', async () => {
    const buyer = await account('bientot');
    const me = (await sql.query("SELECT user_id FROM user_profiles WHERE username='bientot'")).rows[0].user_id as string;
    const seen = async () => (await call('GET', '/v1/notifications', buyer)).json().items.filter((n: { kind: string }) => n.kind === 'expiring') as { actor: string | null }[];
    const grant = (kind: string, days: number) => sql.query(`INSERT INTO entitlements (user_id, kind, creator_id, ends_at, source, granted_by)
      SELECT $1, $2::text, CASE WHEN $2 = 'creator' THEN (SELECT c.id FROM creator_accounts c JOIN user_profiles p USING (user_id) WHERE p.username = 'vedette') END, now() + $3 * interval '1 day', 'admin', $1`, [me, kind, days]);
    await grant('platform', 10);
    await app.get(Renewals).run();
    expect(await seen()).toEqual([]);
    await grant('creator', 2);
    await app.get(Renewals).run();
    await app.get(Renewals).run();
    expect(await seen()).toMatchObject([{ actor: 'vedette' }]);
  });

  it('ne compte au créateur que l’argent vraiment encaissé en gourdes', async () => {
    const buyer = await account('petitprix');
    const before = await ledger();
    // 1 gourde affichée, 10 000 dollars annoncés : le registre suit la gourde.
    await sql.query("UPDATE creator_accounts SET sub_price_usd = 1000000, sub_price_htg = 100");
    const opened = (await call('POST', '/v1/orders', buyer, { kind: 'creator', creator: 'vedette', idempotencyKey: `gourde-${++keys}` }, { 'x-forwarded-for': '190.115.176.1' })).json();
    expect(opened).toMatchObject({ currency: 'HTG', amountMinor: 100 });
    await pay(buyer, opened.id);
    expect(await ledger()).toBe(before + 1);
    // Le remboursement retire ce qui avait été compté, pas le prix affiché.
    expect((await call('POST', `/v1/admin/orders/${opened.id}/refund`, admin, { reference: 'R-G' })).statusCode).toBe(204);
    expect(await ledger()).toBe(before);
    await sql.query("UPDATE creator_accounts SET sub_price_usd = 1000, sub_price_htg = NULL");
  });
});
