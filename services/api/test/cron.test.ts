import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../src/create-app.js';
import { loadConfig } from '../src/config/env.js';
import { migrate } from '../src/database/migrate.js';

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
});
