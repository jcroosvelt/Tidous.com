import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { getMetadataStorage } from 'class-validator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';
import { migrate } from '../src/database/migrate.js';
import { routes, type Dto, type Method } from './routes.js';

/**
 * Envoie à chaque formulaire des réponses vides, trop longues ou du mauvais type : le serveur doit
 * répondre par un refus clair, jamais par une panne. Les routes sont lues dans le code, aucune n'est oubliée.
 */
const url = process.env.TEST_DATABASE_URL!;
const dir = mkdtempSync(join(tmpdir(), 'tidous-forms-'));
const config = loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'test-only-secret-'.repeat(3), TRUSTED_PROXY_HOPS: '1', PAYMENT_SANDBOX_SECRET: 'bac-a-sable-'.repeat(4), STORAGE_DIR: join(dir, 'storage'), CRON_SECRET: 'cron' });
let app: NestFastifyApplication;
let sql: pg.Client;
let token = '';
let ip = 0;
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

const call = (method: Method, path: string, payload?: string, headers: Record<string, string> = {}) =>
  app.inject({
    method, url: path, payload,
    headers: { 'x-forwarded-for': `10.9.${++ip >> 8}.${ip & 255}`, ...(token && { authorization: `Bearer ${token}` }), ...(payload !== undefined && { 'content-type': 'application/json' }), ...headers },
  });

const fields = (dto: Dto) => [...new Set(getMetadataStorage().getTargetValidationMetadatas(dto, '', false, false).map((m) => m.propertyName))];

const bad: [string, unknown][] = [
  ['vide', ''], ['espaces', '    '], ['nul', null], ['très long', 'a'.repeat(50_000)], ['nombre', 12345], ['immense', 1e300], ['négatif', -1],
  ['objet', { a: 1 }], ['liste', [null]], ['booléen', true], ['caractère nul', 'a\u0000b'], ['longue liste', Array(5000).fill(UNKNOWN)],
];

/** Une valeur acceptable par champ, pour que les autres champs soient réellement examinés. */
const good: Record<string, unknown> = {
  email: 'x@example.test', password: 'mot-de-passe-long', username: 'quelquun', displayName: 'Nom', dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true,
  token: 'a'.repeat(40), title: 'Un titre', description: '', visibility: 'public', performerIds: [], noPeople: true, attestRights: true, uploadId: UNKNOWN,
  body: 'Bonjour', reason: 'other', details: 'Une demande assez longue.', creator: 'patron', idempotencyKey: 'cle-de-test-1', kind: 'video', mime: 'video/mp4', size: 10,
  value: 1, liked: true, enabled: true, saved: true, present: true, public: false, approve: true, accepts: true, priceUsd: 500, priceHtg: 60000, days: 3, minutes: 10,
  percent: 10, htgPerUsd: 130, plan: 'monthly', access: 'free', word: 'essai', role: 'moderator', period: '2026-01', method: 'moncash', reference: 'ref-123',
  holderName: 'Nom', number: '37123456', preferences: true, analytics: false, outcome: 'failed', legalName: 'Nom Fictif', identityUploadId: UNKNOWN,
  salt: 'A'.repeat(24), box: 'A'.repeat(64), publicKey: `${'A'.repeat(43)}=`, data: 'A'.repeat(64), excerpt: 'texte',
};

beforeAll(async () => {
  sql = new pg.Client({ connectionString: url });
  await sql.connect();
  await sql.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(url, 'up');
  app = await createApp(config, { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const res = await call('POST', '/v1/auth/register', JSON.stringify({ email: 'patron@example.test', password: 'mot-de-passe-long', username: 'patron', displayName: 'Patron', dateOfBirth: '1990-01-01', acceptTerms: true, acceptAdultContent: true }));
  token = res.json().accessToken;
  // Un compte qui a tous les droits, pour que chaque formulaire soit atteint.
  const { rows: [{ id }] } = await sql.query("SELECT id FROM users WHERE email = 'patron@example.test'");
  await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'admin'), ($1, 'creator')", [id]);
  await sql.query("INSERT INTO creator_accounts (user_id) VALUES ($1)", [id]);
  await sql.query("INSERT INTO performers (declared_by, legal_name, date_of_birth, is_self) VALUES ($1, 'Fictif', '1990-01-01', true)", [id]);
});
afterAll(async () => { await app.close(); await sql.end(); rmSync(dir, { recursive: true, force: true }); });

describe('formulaires : réponses vides, trop longues ou du mauvais type', () => {
  it('ne provoquent jamais de panne du serveur', async () => {
    const failures: string[] = [];
    const check = async (label: string, method: Method, path: string, payload?: string) => {
      // La déconnexion fermerait la session utilisée par le test.
      if (path.endsWith('/auth/logout')) return;
      const res = await call(method, path, payload);
      // 503 « pas encore activé » est un refus voulu.
      if (res.statusCode >= 500 && !(res.statusCode === 503 && /_(not_configured|unavailable)/.test(res.body))) failures.push(`${res.statusCode} ${label}`);
    };
    const all = routes(config);
    expect(all.length).toBeGreaterThan(100);
    for (const route of all) {
      const params = route.path.match(/:\w+/g) ?? [];
      const fill = (value: string) => params.reduce((path, p) => path.replace(p, value), route.path);
      for (const [label, value] of [['inconnu', UNKNOWN], ['très long', 'a'.repeat(3000)], ['bizarre', '%00%27%22']] as const) {
        if (params.length || label === 'inconnu') await check(`${route.name} adresse ${label}`, route.method, fill(value), route.body ? '{}' : undefined);
      }
      const path = fill(UNKNOWN);
      if (route.query) {
        for (const name of fields(route.query)) {
          for (const raw of ['', 'a'.repeat(5000), '%00', '-1', '1e300', 'true&' + name + '=false']) await check(`${route.name} ?${name}=${raw.slice(0, 10)}`, route.method, `${path}?${name}=${raw}`);
        }
      }
      if (route.body) {
        for (const payload of ['', 'null', '[]', '"a"', '{', 'x'.repeat(200_000)]) await check(`${route.name} corps ${payload.slice(0, 8)}`, route.method, path, payload);
        const names = fields(route.body);
        const valid = Object.fromEntries(names.filter((n) => n in good).map((n) => [n, good[n]]));
        for (const name of names) {
          for (const [label, value] of bad) await check(`${route.name} ${name} ${label}`, route.method, path, JSON.stringify({ ...valid, [name]: value }));
        }
      }
    }
    expect(failures).toEqual([]);
  }, 240_000);
});
