import { DynamicModule, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './common/auth.guard.js';
import { CONFIG, type Config } from './config/env.js';
import { createDb, DB, type Db } from './database/db.js';
import { ConsoleEmailSender, EMAIL, UnconfiguredEmailSender, type EmailSender } from './integrations/email/email.sender.js';
import { AdminController } from './modules/admin/admin.controller.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { ConsentsController } from './modules/consents/consents.controller.js';
import { ContextController } from './modules/context/context.controller.js';
import { GeoService } from './modules/context/geo.service.js';
import { HealthController } from './modules/health/health.controller.js';
import { ProfilesController } from './modules/profiles/profiles.controller.js';

@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  static register(config: Config, email?: EmailSender): DynamicModule {
    return {
      module: AppModule,
      // Compteurs en mémoire : suffisant avec une seule instance, à déplacer dans Redis ensuite.
      imports: [ThrottlerModule.forRoot([{ limit: 120, ttl: 60_000 }])],
      controllers: [AuthController, ProfilesController, ConsentsController, ContextController, AdminController, HealthController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: DB, useFactory: () => createDb(config.databaseUrl) },
        { provide: EMAIL, useValue: email ?? (config.env === 'local' ? new ConsoleEmailSender() : new UnconfiguredEmailSender()) },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        AuthService,
        GeoService,
      ],
    };
  }

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
