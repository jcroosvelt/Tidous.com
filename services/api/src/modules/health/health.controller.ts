import { Controller, Get, Inject, VERSION_NEUTRAL } from '@nestjs/common';
import { sql } from 'kysely';
import { Public } from '../../common/auth.guard.js';
import { DB, type Db } from '../../database/db.js';

@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Public() @Get()
  async health() {
    await sql`SELECT 1`.execute(this.db);
    return { status: 'ok' };
  }
}
