import { Controller, Get, Header, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { Public } from '../../common/auth.guard.js';
import { currencyFor, GeoService } from './geo.service.js';

@Controller({ path: 'context', version: '1' })
export class ContextController {
  constructor(private readonly geo: GeoService) {}

  @Public() @Get() @Header('cache-control', 'private, no-store')
  context(@Req() req: FastifyRequest) {
    const country = this.geo.country(req.ip);
    return { country, currency: currencyFor(country) };
  }
}
