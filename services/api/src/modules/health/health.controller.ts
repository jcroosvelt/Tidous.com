import { Controller, Get, Inject, Res, VERSION_NEUTRAL } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import { Public } from '../../common/auth.guard.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';

@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  /** « ok » seulement si la base répond ET contient les tables de Tidous. */
  @Public() @Get()
  async health(@Res({ passthrough: true }) response: FastifyReply) {
    try {
      await sql`SELECT 1 FROM schema_migrations LIMIT 1`.execute(this.db);
      return { status: 'ok', ...(this.config.bunnyStatus && { bunny: this.config.bunnyStatus }), ...(this.config.bunnyReencode && { reencode: this.config.bunnyReencode }) };
    } catch (error) {
      console.error(error);
      // Le code seul (ex. 42P01 : table absente) : le message pourrait nommer le serveur.
      void response.status(503);
      return { status: 'database', detail: (error as Error & { code?: string }).code ?? 'erreur' };
    }
  }
}
