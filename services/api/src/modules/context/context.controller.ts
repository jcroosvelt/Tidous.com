import { Controller, Get, Header, Inject, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Public } from '../../common/auth.guard.js';
import { CONFIG, type Config } from '../../config/env.js';
import { currencyFor, GeoService } from './geo.service.js';

@Controller({ path: 'context', version: '1' })
export class ContextController {
  constructor(private readonly geo: GeoService, @Inject(CONFIG) private readonly config: Config) {}

  @Public() @Get() @Header('cache-control', 'private, no-store')
  context(@Req() req: FastifyRequest) {
    const country = this.geo.country(req.ip);
    return { country, currency: currencyFor(country), ...(this.config.google && { googleClientId: this.config.google.clientId }) };
  }
}
