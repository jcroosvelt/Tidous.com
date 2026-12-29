import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { gourdes } from '../../database/money.js';
import { flaggedWords } from '../moderation/words.js';
import { requireCreator } from '../performers/creator.js';
import { VideoQueries } from '../videos/videos.service.js';
import { MAX_PRICE } from './billing.controller.js';
import { bookSale, notifyRequest } from './sales.js';

export class RequestDto {
  @IsString() @Length(1, 30) creator: string;
  @IsString() @Length(10, 2000) details: string;
}

export class QuoteDto {
  @IsInt() @Min(50) @Max(MAX_PRICE) priceUsd: number;
  /** Vide : suit le taux de change. */
  @IsOptional() @IsInt() @Min(100) @Max(MAX_PRICE) priceHtg?: number;
  @IsInt() @Min(1) @Max(90) days: number;
}

export class AcceptDto {
  @IsBoolean() accepts: boolean;
}

const notFound = () => new Problem(404, 'request_not_found', 'Commande introuvable.');
const moved = () => new Problem(409, 'request_moved', 'Cette commande a changé entre-temps. Actualisez.');

/** Commandes privées de vidéos et photos. */
@Controller({ path: 'custom-requests', version: '1' })
export class RequestsController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries) {}

  @Get('settings')
  async settings(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('creator_accounts').select('accepts_requests').where('user_id', '=', user.id).executeTakeFirst();
    return { accepts: row?.accepts_requests ?? false };
  }

  @Put('settings') @HttpCode(204)
  async accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptDto) {
    await requireCreator(this.db, user.id);
    await this.db.insertInto('creator_accounts').values({ user_id: user.id, accepts_requests: dto.accepts }).onConflict((c) => c.column('user_id').doUpdateSet({ accepts_requests: dto.accepts })).execute();
  }

  /** Ce créateur prend-il des commandes ? */
  @Get('offer/:username')
  async offer(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const creator = await this.creator(username);
    return { available: Boolean(creator && creator.user_id !== user.id && !(await this.videos.blocked(user.id, creator.user_id))) };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: RequestDto) {
    const creator = await this.creator(dto.creator);
    if (!creator || creator.user_id === user.id || (await this.videos.blocked(user.id, creator.user_id))) throw new Problem(404, 'creator_not_found', 'Créateur introuvable.');
    const details = dto.details.trim();
    const words = (await this.db.selectFrom('moderation_words').select('word').execute()).map((w) => w.word);
    if (details.length < 10) throw new Problem(400, 'request_too_short', 'Décrivez votre demande en quelques mots.');
    if (flaggedWords(details, words).length) throw new Problem(400, 'request_flagged', 'Cette demande contient des mots interdits sur Tidous.');
    const open = await this.db.selectFrom('custom_requests').select((eb) => eb.fn.countAll().as('n')).where('client_user_id', '=', user.id)
      .where('creator_id', '=', creator.id).where('status', 'in', ['requested', 'quoted']).executeTakeFirstOrThrow();
    if (Number(open.n) >= 3) throw new Problem(409, 'too_many_requests', 'Attendez la réponse à vos demandes en cours.');
    const { id } = await this.db.insertInto('custom_requests').values({ client_user_id: user.id, creator_id: creator.id, details }).returning('id').executeTakeFirstOrThrow();
    await notifyRequest(this.db, id, 'request');
    return { id };
  }

  /** Mes commandes : celles que j'ai passées et celles qu'on m'a passées. */
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.db.selectFrom('custom_requests as r').innerJoin('creator_accounts as c', 'c.id', 'r.creator_id')
      .innerJoin('user_profiles as cp', 'cp.user_id', 'c.user_id').innerJoin('user_profiles as bp', 'bp.user_id', 'r.client_user_id')
      .select(['r.id', 'r.status', 'r.details', 'r.price_usd', 'r.due_days', 'r.created_at', 'r.paid_at', 'r.delivered_at', 'r.client_user_id', 'cp.username as creator', 'bp.username as client'])
      .select(gourdes('r.price_htg', 'r.price_usd').as('price_htg'))
      .where((eb) => eb.or([eb('r.client_user_id', '=', user.id), eb('c.user_id', '=', user.id)])).orderBy('r.created_at', 'desc').limit(100).execute();
    const ids = rows.map((r) => r.id);
    const media = ids.length ? await this.videos.base().select('videos.request_id as requestId').where('videos.request_id', 'in', ids).orderBy('videos.created_at').execute() : [];
    const open = await this.videos.unlocked(user, media);
    return {
      items: rows.map((r) => {
        const mine = r.client_user_id === user.id;
        // Le client ne voit les médias qu'une fois la commande livrée.
        const shown = media.filter((m) => m.requestId === r.id && (!mine || (r.status === 'delivered' && m.status === 'published')));
        return {
          id: r.id, status: r.status, details: r.details, outgoing: mine, creator: r.creator, client: r.client,
          priceUsd: r.price_usd, priceHtg: r.price_htg === null ? null : Number(r.price_htg), days: r.due_days,
          createdAt: r.created_at, dueAt: r.paid_at && r.due_days ? new Date(r.paid_at.getTime() + r.due_days * 86_400_000) : null,
          media: shown.map((m) => this.videos.view(m, open)).map(({ id, kind, status, thumbnailUrl }) => ({ id, kind, status, thumbnailUrl })),
        };
      }),
    };
  }

  @Post(':id/quote') @HttpCode(204)
  async quote(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: QuoteDto) {
    await this.asCreator(user, id);
    await requireCreator(this.db, user.id);
    const settings = await this.db.selectFrom('platform_settings').select(['htg_per_usd', 'commission_bps']).executeTakeFirstOrThrow();
    if (dto.priceHtg === undefined && settings.htg_per_usd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
    const done = await this.db.updateTable('custom_requests').set({ status: 'quoted', price_usd: dto.priceUsd, price_htg: dto.priceHtg ?? null, due_days: dto.days, updated_at: new Date() })
      .where('id', '=', id).where('status', 'in', ['requested', 'quoted']).executeTakeFirst();
    if (!done.numUpdatedRows) throw moved();
    await notifyRequest(this.db, id, 'quote');
  }

  @Post(':id/decline') @HttpCode(204)
  async decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.asCreator(user, id);
    const done = await this.db.updateTable('custom_requests').set({ status: 'declined', updated_at: new Date() }).where('id', '=', id).where('status', 'in', ['requested', 'quoted']).executeTakeFirst();
    if (!done.numUpdatedRows) throw moved();
    await notifyRequest(this.db, id, 'request_declined');
  }

  @Post(':id/cancel') @HttpCode(204)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const done = await this.db.updateTable('custom_requests').set({ status: 'canceled', updated_at: new Date() })
      .where('id', '=', id).where('client_user_id', '=', user.id).where('status', 'in', ['requested', 'quoted']).executeTakeFirst();
    if (!done.numUpdatedRows) throw moved();
  }

  /** Les médias prêts sont remis au client ; la vente entre alors dans les revenus. */
  @Post(':id/deliver') @HttpCode(204)
  async deliver(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.asCreator(user, id);
    await requireCreator(this.db, user.id);
    await this.db.transaction().execute(async (trx) => {
      const request = await trx.selectFrom('custom_requests').select(['status', 'price_usd']).where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      if (request.status !== 'paid') throw moved();
      const media = await trx.selectFrom('videos').select('status').where('request_id', '=', id).where('deleted_at', 'is', null).execute();
      if (!media.length || media.some((m) => m.status !== 'published')) throw new Problem(409, 'media_not_ready', 'Ajoutez les médias et attendez qu’ils soient tous prêts.');
      await trx.updateTable('custom_requests').set({ status: 'delivered', delivered_at: new Date(), updated_at: new Date() }).where('id', '=', id).execute();
      // Le paiement qui a réglé la demande : le premier au bon prix.
      const order = await trx.selectFrom('orders').selectAll().where('request_id', '=', id).where('status', '=', 'succeeded').where('amount_usd', '=', request.price_usd!)
        .orderBy('paid_at').limit(1).executeTakeFirstOrThrow();
      await bookSale(trx, order);
      await notifyRequest(trx, id, 'delivered');
    });
  }

  private async asCreator(user: AuthUser, id: string) {
    const row = await this.db.selectFrom('custom_requests as r').innerJoin('creator_accounts as c', 'c.id', 'r.creator_id').select('c.user_id').where('r.id', '=', id).executeTakeFirst();
    if (!row || row.user_id !== user.id) throw notFound();
  }

  private creator(username: string) {
    return this.db.selectFrom('creator_accounts as c').innerJoin('user_profiles as p', 'p.user_id', 'c.user_id').innerJoin('users', 'users.id', 'c.user_id')
      .innerJoin('performers', 'performers.declared_by', 'c.user_id').select(['c.id', 'c.user_id'])
      .where(sql<string>`lower(p.username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').where('c.status', '=', 'active').where('c.accepts_requests', '=', true)
      .where('performers.is_self', '=', true).where('performers.status', '=', 'verified').executeTakeFirst();
  }
}
