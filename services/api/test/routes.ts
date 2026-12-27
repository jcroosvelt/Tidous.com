import { RequestMethod } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import type { Config } from '../src/config/env.js';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type Dto = new (...args: never[]) => unknown;
export interface Route { method: Method; path: string; body?: Dto; query?: Dto; name: string }

/** Toutes les routes du serveur, lues dans le code : un test ne peut pas en oublier une. */
export function routes(config: Config): Route[] {
  const found: Route[] = [];
  for (const controller of AppModule.register(config).controllers ?? []) {
    const prefix = Reflect.getMetadata('path', controller) as string;
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = controller.prototype[name] as Dto;
      const verb = Reflect.getMetadata('method', handler) as RequestMethod | undefined;
      if (verb === undefined) continue;
      const args = (Reflect.getMetadata('__routeArguments__', controller, name) ?? {}) as Record<string, unknown>;
      const types = (Reflect.getMetadata('design:paramtypes', controller.prototype, name) ?? []) as Dto[];
      // Clé « nature:position » ; 3 = corps, 4 = paramètres d'adresse après « ? ».
      const dto = (kind: number) => {
        const key = Object.keys(args).find((k) => k.startsWith(`${kind}:`));
        return key ? types[Number(key.split(':')[1])] : undefined;
      };
      // Sans version déclarée (santé), la route n'a pas de « /v1 ».
      const version = typeof Reflect.getMetadata('__version__', controller) === 'string' ? '/v1' : '';
      const path = [version, prefix, Reflect.getMetadata('path', handler) as string].join('/').replace(/\/+/g, '/').replace(/\/$/, '');
      found.push({ method: RequestMethod[verb] as Method, path, body: dto(3), query: dto(4), name: `${controller.name}.${name}` });
    }
  }
  return found;
}

