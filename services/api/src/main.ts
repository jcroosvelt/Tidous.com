import 'reflect-metadata';
// Vercel reconnaît le fichier de démarrage à cet import.
import '@nestjs/core';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';

/**
 * L'application est chargée à la première demande : si quelque chose échoue
 * (réglage manquant, fichier absent, base injoignable), l'adresse dit quoi
 * au lieu de s'arrêter en silence.
 */
async function boot(): Promise<Server> {
  const { loadConfig } = await import('./config/env.js');
  const config = loadConfig();
  const { assertTidousDatabase } = await import('./database/check.js');
  await assertTidousDatabase(config.databaseUrl);
  const { setupBunny } = await import('./integrations/storage/bunny-setup.js');
  await setupBunny(config);
  const { createApp } = await import('./create-app.js');
  const app = await createApp(config);
  // La description complète de l'API n'est montrée que sur la machine de développement.
  if (config.env === 'local') {
    const { DocumentBuilder, SwaggerModule } = await import('@nestjs/swagger');
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Tidous API').setVersion('1').addBearerAuth().build()));
  }
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app.getHttpServer();
}

let ready: Promise<Server> | undefined;
function application(): Promise<Server> {
  // Après un échec, la demande suivante réessaie.
  ready ??= boot().catch((error: unknown) => {
    ready = undefined;
    console.error(error);
    throw error;
  });
  return ready;
}

/** Ne renvoie que ce qui ne peut contenir ni secret ni adresse de base de données. */
function reason(error: unknown): string {
  const { message, code, name } = error as Error & { code?: string };
  // Nos messages de réglage commencent par le nom de la variable ; ceux d'un fichier absent donnent son chemin.
  if (code === 'ERR_MODULE_NOT_FOUND' || code === 'ERR_REQUIRE_ESM' || /^[A-Z][A-Z_]{4,}\b/.test(message ?? '')) return message;
  return code ?? name;
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  try {
    (await application()).emit('request', request, response);
  } catch (error) {
    response.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ status: 'startup', detail: reason(error) }));
  }
}

async function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
  try {
    (await application()).emit('upgrade', request, socket, head);
  } catch {
    socket.destroy();
  }
}

const server = createServer((request, response) => void handle(request, response));
server.on('upgrade', (request, socket, head) => void upgrade(request, socket, head));

// Vercel prend le serveur exporté ; ailleurs, il écoute lui-même.
if (!process.env.VERCEL) {
  server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
  // En local, on prépare tout de suite l'application (et ses tâches de fond).
  application().catch(() => undefined);
}

export default server;
