import 'reflect-metadata';
// Vercel reconnaît le fichier de démarrage à cet import.
import '@nestjs/core';
import { createServer } from 'node:http';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { loadConfig, type Config } from './config/env.js';
import { createApp } from './create-app.js';

/** Sans réglages valides, répond en disant lequel manque au lieu de s'arrêter en silence. */
function misconfigured(detail: string) {
  console.error(detail);
  createServer((_request, response) => {
    response.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ status: 'configuration', detail }));
  }).listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}

async function start(config: Config) {
  const app = await createApp(config);
  if (config.env !== 'production') {
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Tidous API').setVersion('1').addBearerAuth().build()));
  }
  await app.listen(config.port, '0.0.0.0');
}

let config: Config | undefined;
try {
  config = loadConfig();
} catch (error) {
  // Ces messages nomment la variable en cause, jamais sa valeur.
  misconfigured((error as Error).message);
}
// Sans « await » : l'hébergeur doit pouvoir finir de charger ce fichier pendant que le serveur se prépare.
if (config) {
  start(config).catch((error: Error & { code?: string }) => {
    console.error(error);
    // Le code seul : un message d'erreur pourrait contenir une adresse de base de données.
    misconfigured(`démarrage impossible : ${error.code ?? error.name}`);
  });
}
