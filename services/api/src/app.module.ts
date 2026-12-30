import { DynamicModule, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard } from './common/auth.guard.js';
import { SharedRateLimits } from './common/rate-limit.js';
import { CONFIG, type Config } from './config/env.js';
import { createDb, DB, type Db } from './database/db.js';
import { ConsoleEmailSender, EMAIL, UnconfiguredEmailSender, type EmailSender } from './integrations/email/email.sender.js';
import { AdminController } from './modules/admin/admin.controller.js';
import { AccountController } from './modules/account/account.controller.js';
import { AccountService } from './modules/account/account.service.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { ConsentsController } from './modules/consents/consents.controller.js';
import { ContextController } from './modules/context/context.controller.js';
import { GeoService } from './modules/context/geo.service.js';
import { HealthController } from './modules/health/health.controller.js';
import { AddressesController, Dns } from './modules/addresses/addresses.controller.js';
import { ProfilesController } from './modules/profiles/profiles.controller.js';
import { PicturesController } from './modules/profiles/pictures.controller.js';
import { Rooms } from './integrations/rooms/rooms.js';
import { CallsController } from './modules/communication/calls.controller.js';
import { CommunicationController } from './modules/communication/communication.controller.js';
import { LiveController } from './modules/communication/live.controller.js';
import { Storage } from './integrations/storage/storage.js';
import { BillingController } from './modules/billing/billing.controller.js';
import { RequestsController } from './modules/billing/requests.controller.js';
import { PaymentChecks } from './modules/billing/checks.js';
import { PaymentProcessor } from './modules/billing/processor.js';
import { Renewals } from './modules/billing/renewals.service.js';
import { PaymentsController } from './modules/billing/payments.controller.js';
import { Payments } from './integrations/payments/payments.js';
import { PayoutsController } from './modules/billing/payouts.controller.js';
import { SocialController } from './modules/social/social.controller.js';
import { SupportController } from './modules/support/support.controller.js';
import { DevicesController, KeyBackupController, MessagingController } from './modules/messaging/messaging.controller.js';
import { CronController } from './modules/cron/cron.controller.js';
import { Realtime } from './modules/realtime/realtime.service.js';
import { Fcm } from './integrations/push/fcm.js';
import { PushController } from './modules/push/push.controller.js';
import { PushInterceptor } from './modules/push/push.interceptor.js';
import { Push } from './modules/push/push.service.js';
import { WebPush } from './integrations/push/web-push.js';
import { NotificationsController } from './modules/notifications/notifications.controller.js';
import { LibraryController } from './modules/library/library.controller.js';
import { MediaController } from './modules/media/media.controller.js';
import { ReleasesController } from './modules/releases/releases.controller.js';
import { GithubReleases } from './modules/releases/github.js';
import { ModerationController } from './modules/moderation/moderation.controller.js';
import { PerformersController } from './modules/performers/performers.controller.js';
import { Processor } from './modules/videos/processor.service.js';
import { VideosController } from './modules/videos/videos.controller.js';
import { VideoQueries } from './modules/videos/videos.service.js';

@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  static register(config: Config, email?: EmailSender): DynamicModule {
    const db = createDb(config.databaseUrl);
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot({ throttlers: [{ limit: 120, ttl: 60_000 }], storage: new SharedRateLimits(db) })],
      controllers: [AuthController, AccountController, ProfilesController, PicturesController, ConsentsController, ContextController, AdminController, HealthController, MediaController, PerformersController, VideosController, ModerationController, BillingController, PayoutsController, PaymentsController, RequestsController, SocialController, LibraryController, CommunicationController, CallsController, LiveController, MessagingController, DevicesController, KeyBackupController, NotificationsController, CronController, AddressesController, SupportController, PushController, ReleasesController],
      providers: [GithubReleases, 
        AccountService,
        { provide: CONFIG, useValue: config },
        { provide: DB, useValue: db },
        Dns,
        { provide: EMAIL, useValue: email ?? (config.env === 'local' ? new ConsoleEmailSender() : new UnconfiguredEmailSender()) },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        AuthService,
        GeoService,
        Storage,
        Processor,
        VideoQueries,
        Rooms,
        Payments,
        PaymentProcessor,
        Renewals,
        Realtime,
        PaymentChecks,
        Fcm,
        WebPush,
        Push,
        { provide: APP_INTERCEPTOR, useClass: PushInterceptor },
      ],
    };
  }

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
