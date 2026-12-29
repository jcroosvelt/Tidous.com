import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, Headers, Inject } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { sql } from 'kysely';
import { Public } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import { PaymentChecks } from '../billing/checks.js';
import { Renewals } from '../billing/renewals.service.js';
import { CallsController } from '../communication/calls.controller.js';
import { Processor } from '../videos/processor.service.js';
import { purgeRemoved } from '../videos/purge.js';
import { publishDue } from '../videos/videos.service.js';

/** Déclenché par l'hébergeur : sur un hébergement à la demande, les minuteries ne tournent pas sans visiteurs. */
@Controller({ path: 'cron', version: '1' })
export class CronController {
  constructor(@Inject(CONFIG) private readonly config: Config, private readonly renewals: Renewals, private readonly modules: ModuleRef, @Inject(DB) private readonly db: Db, private readonly processor: Processor, private readonly storage: Storage, private readonly checks: PaymentChecks) {}

  @Public() @Get('daily')
  async daily(@Headers('authorization') authorization = '') {
    const expected = Buffer.from(`Bearer ${this.config.cronSecret ?? ''}`);
    const given = Buffer.from(authorization);
    if (!this.config.cronSecret || given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Problem(401, 'unauthenticated', 'Connexion requise.');
    await this.checks.pending();
    await this.renewals.run();
    await this.processor.refresh();
    await publishDue(this.db);
    await purgeRemoved(this.db, this.storage);
    await this.db.deleteFrom('rate_limits').where('expires_at', '<', new Date()).execute();
    // Les messages à l'équipe sont gardés un an après avoir été classés.
    await sql`DELETE FROM support_messages WHERE closed_at < now() - interval '1 year'`.execute(this.db);
    // L'instance déjà en service, pour ne pas en créer une seconde avec sa propre minuterie.
    if (this.config.modules.video) await this.modules.get(CallsController).expire();
    return { ok: true };
  }
}
