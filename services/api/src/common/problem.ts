import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

/** Erreur métier : `code` est stable, `detail` est lisible par l'utilisateur. */
export class Problem extends HttpException {
  constructor(status: number, readonly code: string, detail: string) {
    super({ code, detail }, status);
  }
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  /** `alert` : appelé sur une erreur imprévue, avant de répondre (l'hébergeur fige ensuite le programme). */
  constructor(private readonly alert: () => Promise<unknown> = async () => {}) {}

  async catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    let status = 500;
    let code = 'internal_error';
    let detail = 'Une erreur est survenue.';
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      if (error instanceof Problem) ({ code, detail } = error.getResponse() as { code: string; detail: string });
      else {
        code = status === 429 ? 'rate_limited' : status === 400 ? 'invalid_request' : `http_${status}`;
        const message = typeof body === 'string' ? body : (body as { message?: string | string[] }).message;
        detail = Array.isArray(message) ? message.join(' ; ') : (message ?? detail);
        // Une adresse mal écrite ne doit pas montrer le message technique du contrôle des identifiants.
        if (detail.includes('uuid is expected')) detail = 'Cette page n’existe pas';
      }
    } else {
      this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
      await this.alert().catch((e) => this.logger.error(`alerte : ${String(e)}`));
    }
    // Un code technique (ex. 42703, ERR_…) aide au diagnostic sans rien révéler ; le message reste dans les journaux.
    const raw = status >= 500 && !(error instanceof HttpException) ? (error as { code?: unknown } | null)?.code : undefined;
    const cause = typeof raw === 'string' && /^[A-Za-z0-9_]{2,40}$/.test(raw) ? raw : undefined;
    void reply.status(status).header('content-type', 'application/problem+json').send({ status, code, detail, ...(cause && { cause }) });
  }
}
