import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { mergeMap, type Observable } from 'rxjs';
import { Push } from './push.service.js';

/**
 * Après chaque action réussie, envoie les avis qu'elle a créés (la base les crée par des déclencheurs).
 * L'hébergeur fige le programme après la réponse : l'envoi se fait avant.
 */
@Injectable()
export class PushInterceptor implements NestInterceptor {
  constructor(private readonly push: Push) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (request.method === 'GET' && !request.url.startsWith('/v1/cron/')) return next.handle();
    return next.handle().pipe(mergeMap(async (value) => {
      await this.push.flush();
      return value;
    }));
  }
}
