import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyCookie from '@fastify/cookie';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { CleanInput } from './common/input.js';
import { alertAdmins } from './common/alert.js';
import { ProblemFilter } from './common/problem.js';
import { DB, type Db } from './database/db.js';
import type { Config } from './config/env.js';
import type { EmailSender } from './integrations/email/email.sender.js';

export async function createApp(config: Config, options: { email?: EmailSender; logger?: false } = {}) {
  if (config.storageDir) mkdirSync(config.storageDir, { recursive: true });
  const adapter = new FastifyAdapter({
    trustProxy: config.trustedProxyHops ? (_address: string, hop: number) => hop < config.trustedProxyHops : false,
    bodyLimit: 100_000,
  });
  // Seul l'envoi d'un message vocal a besoin d'un corps plus gros.
  adapter.getInstance().addHook('onRoute', (route) => {
    if (route.method === 'POST' && route.url.endsWith('/conversations/:id/audio')) route.bodyLimit = 800_000;
  });
  // En-têtes de sécurité : pas d'affichage dans la page d'un autre site, pas de type deviné, rien de gardé en cache.
  adapter.getInstance().addHook('onSend', async (request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff').header('x-frame-options', 'DENY').header('referrer-policy', 'no-referrer');
    if (!request.url.startsWith('/docs')) reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    return payload;
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.register(config, options.email), adapter, { rawBody: true, abortOnError: false, ...(options.logger === false && { logger: false as const }) });
  await app.register(fastifyCookie);
  // Sert les fichiers du stockage local. Chargé seulement là : sa dépendance ne démarre pas chez l'hébergeur.
  if (config.storageDir) {
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: resolve(config.storageDir), serve: false });
  }
  // Les fichiers envoyés sont lus en flux ; leur taille est contrôlée à l'écriture.
  adapter.getInstance().addContentTypeParser('application/octet-stream', (_request, payload, done) => done(null, payload));
  app.enableVersioning({ type: VersioningType.URI });
  app.enableCors({ origin: config.webOrigins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'], allowedHeaders: ['authorization', 'content-type', 'x-tidous-client', 'x-tidous-player'] });
  app.useGlobalPipes(new CleanInput(), new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  const db = app.get<Db>(DB);
  app.useGlobalFilters(new ProblemFilter(() => alertAdmins(db)));
  app.enableShutdownHooks();
  return app;
}
