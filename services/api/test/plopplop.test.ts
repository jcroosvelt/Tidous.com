import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { Payments, type PaymentOrder } from '../src/integrations/payments/payments.js';

/** Branchement Pay'm face à un faux serveur qui répond comme leur documentation. */
let server: Server;
let base: string;
let received: { path: string; body: Record<string, unknown> }[] = [];
let answer: object = {};
let status = 200;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      received.push({ path: req.url!, body: JSON.parse(body) as Record<string, unknown> });
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  received = [];
  status = 200;
});

const env = { APP_ENV: 'test', DATABASE_URL: 'postgres://inutile', JWT_SECRET: 'test-only-secret-'.repeat(3) };
const provider = () => new Payments(loadConfig({ ...env, PLOPPLOP_CLIENT_ID: ' pp_marchand ', PLOPPLOP_API_URL: base })).current!;
const order: PaymentOrder = { id: '6f1c2b9a-1111-4222-8333-944455556666', amountMinor: 65050, currency: 'HTG', method: 'card' };
const confirmed = { status: true, message: 'success', montant: 650.5, trans_status: 'ok', transaction_id: '173763124912345', refference_id: `TD-${order.id}`, method: 'carte' };

describe('Pay’m (PlopPlop)', () => {
  it('reste fermé sans identifiant, et ne change pas d’adresse en production', () => {
    expect(new Payments(loadConfig(env)).current).toBeUndefined();
    const production = loadConfig({ ...env, APP_ENV: 'production', PLOPPLOP_CLIENT_ID: 'pp', PLOPPLOP_API_URL: base });
    expect(production.plopplop!.apiUrl).toBe('https://plopplop.solutionip.app');
  });

  it('ouvre la page avec notre référence et le montant en gourdes', async () => {
    answer = { status: true, message: 'success', url: 'https://plopplop.solutionip.app/square/payment?id_transaction=1', transaction_id: '1' };
    expect(await provider().start!(order)).toContain('/square/payment');
    expect(received).toEqual([{ path: '/api/paiement-marchand', body: { client_id: 'pp_marchand', refference_id: `TD-${order.id}`, montant: 650.5, payment_method: 'carte' } }]);
  });

  it('un refus ou une panne est une erreur, sans page', async () => {
    answer = { status: false, message: 'Client introuvable' };
    await expect(provider().start!(order)).rejects.toThrow('introuvable');
    status = 503;
    await expect(provider().check!(order)).rejects.toThrow('503');
  });

  it('ne confirme que « ok » pour notre référence, avec le montant annoncé', async () => {
    answer = confirmed;
    expect(await provider().check!(order)).toEqual({ eventId: '173763124912345:ok', orderId: order.id, transactionId: '173763124912345', status: 'succeeded', amountMinor: 65050, currency: 'HTG' });
    expect(received[0]).toEqual({ path: '/api/paiement-verify', body: { client_id: 'pp_marchand', refference_id: `TD-${order.id}` } });
    answer = { ...confirmed, trans_status: 'no' };
    expect(await provider().check!(order)).toBeNull();
    answer = { ...confirmed, refference_id: 'CMD-autre-site' };
    await expect(provider().check!(order)).rejects.toThrow('incohérente');
  });
});

describe('carte bancaire', () => {
  it('reste indisponible tant que le compte marchand ne l’a pas', () => {
    expect(provider().closed).toEqual(['card']);
    expect(new Payments(loadConfig({ ...env, PLOPPLOP_CLIENT_ID: 'pp', PLOPPLOP_CARD: 'active' })).current!.closed).toEqual([]);
  });
});
