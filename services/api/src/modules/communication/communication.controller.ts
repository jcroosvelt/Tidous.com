import { Controller, Get, Inject } from '@nestjs/common';
import { Public } from '../../common/auth.guard.js';
import { CONFIG, type Config } from '../../config/env.js';

/** Ce qui est activé sur ce serveur : l'application n'affiche que ces fonctions. */
@Controller({ path: 'communication', version: '1' })
export class CommunicationController {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  @Public() @Get('config')
  modules() {
    return this.config.modules;
  }
}
