import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';
import { Renewals } from '../src/modules/billing/renewals.service.js';

const url = process.env.TEST_DATABASE_URL!;
const secret = 'secret-de-tache-programmee-de-test-0123';
let app: NestFastifyApplication;

beforeAll(async () => {
  await migrate(url);
  app = await createApp(loadConfig({ APP_ENV: 'test', DATABASE_URL: url, JWT_SECRET: 'x'.repeat(40), CRON_SECRET: secret }), { logger: false });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
afterAll(() => app.close());

describe('tâche programmée', () => {
  const run = (authorization?: string) => app.inject({ method: 'GET', url: '/v1/cron/daily', headers: authorization ? { authorization } : {} });

  it('refuse sans le secret et s’exécute avec', async () => {
    expect((await run()).statusCode).toBe(401);
    expect((await run('Bearer faux')).statusCode).toBe(401);
    expect((await run(`Bearer ${secret}`)).json()).toEqual({ ok: true });
  });

  it('prévient l’administration d’une erreur imprévue, une fois par heure', async () => {
    const sql = new pg.Client({ connectionString: url });
    await sql.connect();
    const admin = (await sql.query("INSERT INTO users (email, password_hash, date_of_birth) VALUES ('alerte@example.test', 'x', '1990-01-01') RETURNING id")).rows[0].id as string;
    await sql.query("INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'admin')", [admin]);
    const alerts = async () => (await sql.query("SELECT created_at FROM notifications WHERE user_id = $1 AND kind = 'server_error'", [admin])).rows;
    const failing = vi.spyOn(app.get(Renewals), 'run').mockRejectedValue(new Error('panne simulée'));
    const first = await run(`Bearer ${secret}`);
    expect(first.statusCode).toBe(500);
    expect(first.body).not.toContain('panne simulée');
    const [one] = await alerts();
    await run(`Bearer ${secret}`);
    expect(await alerts()).toEqual([one]);
    failing.mockRestore();
    await sql.query('DELETE FROM users WHERE id = $1', [admin]);
    await sql.end();
  });
});
