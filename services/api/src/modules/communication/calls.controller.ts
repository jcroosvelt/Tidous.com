import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Logger, OnApplicationShutdown, OnModuleInit, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsInt, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import { sql, type ExpressionBuilder } from 'kysely';
import { CurrentUser, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Database, type Db } from '../../database/db.js';
import { gourdes } from '../../database/money.js';
import { Rooms } from '../../integrations/rooms/rooms.js';
import { PricesDto } from '../billing/billing.controller.js';
import { requireCreator } from '../performers/creator.js';
import { Push } from '../push/push.service.js';
import { VideoQueries } from '../videos/videos.service.js';
import { fulfil, openOrder, type Sale } from '../billing/sales.js';
import { subscribedForLife } from '../billing/lifetime.js';

/** Le prix d'un appel va toujours avec sa durée. */
export class CallPriceDto extends PricesDto {
  @ValidateIf((o) => o.priceUsd !== null) @IsInt() @Min(1) @Max(180) minutes: number | null;
}

export class CallDto {
  /** La personne à appeler : le créateur dont on a payé l'appel, ou celle qui a payé le vôtre. */
  @IsString() @Length(1, 30) username: string;
}

export class SellCallDto {
  @IsString() username: string;
  @IsString() creator: string;
  /** Payé : la vente compte dans les revenus du créateur. Sinon l'appel est offert. */
  @IsBoolean() paid: boolean;
}

/** Temps de sonnerie. */
export const RING_MS = 45_000;
/** Laisse aux deux appareils le temps d'entrer avant de juger un appel abandonné. */
const GRACE_MS = 45_000;

/** Si le créateur raccroche avant, l'appel reste dû à la personne qui l'a payé. */
const SERVICE_MS = 30_000;

const gone = () => new Problem(404, 'call_not_found', 'Appel introuvable ou terminé.');

@Controller({ path: 'communication/calls', version: '1' })
export class CallsController implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Calls');
  private timer?: NodeJS.Timeout;

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly rooms: Rooms, private readonly videos: VideoQueries, private readonly push: Push) {}

  onModuleInit() {
    // La durée achetée s'applique même si les appareils ne demandent plus rien. Les tests appellent expire().
    if (this.config.env === 'test' || !this.config.modules.video) return;
    this.timer = setInterval(() => void this.expire().catch((e) => this.logger.error(String(e))), 10_000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  /** Met fin aux appels dont le temps acheté est écoulé, et referme une salle rouverte après coup. */
  async expire(userIds?: string[]) {
    const active = await this.db.selectFrom('communication_sessions as s').innerJoin('entitlements as e', 'e.id', 's.entitlement_id')
      .select(['s.id', 's.entitlement_id', 's.status']).where('s.type', '<>', 'live').where('s.status', '=', 'active')
      .where(sql<boolean>`s.started_at + make_interval(mins => e.minutes) <= now()`)
      .$if(Boolean(userIds), (q) => q.where((eb) => eb.or([eb('s.created_by', 'in', userIds!), eb('s.peer_id', 'in', userIds!)]))).execute();
    for (const call of active) {
      await this.consume(call);
      await this.finish(call.id, 'ended');
    }
    if (userIds) return;
    const ended = await this.db.selectFrom('communication_sessions').select('id').where('type', '<>', 'live').where('status', '=', 'ended')
      .where('ended_at', '>', new Date(Date.now() - 10 * 60_000)).execute();
    for (const { id } of ended) if ((await this.rooms.participants(id))?.length) await this.rooms.close(id);
  }

  private require() {
    if (!this.config.modules.video) throw new Problem(403, 'module_disabled', 'Cette fonction n’est pas encore disponible.');
  }

  /** L'appel payé est consommé seulement quand les deux sont vraiment dans la salle. */
  private async consume(call: { id: string; status: string; entitlement_id: string | null }) {
    if (call.status !== 'active' || !call.entitlement_id) return;
    const present = await this.rooms.participants(call.id);
    if (present && present.length >= 2) await this.db.updateTable('entitlements').set({ used_at: new Date() }).where('id', '=', call.entitlement_id).where('used_at', 'is', null).execute();
  }

  /** Un créateur vérifié, actif, qui a fixé le prix de son appel. */
  private seller(username: string) {
    return this.db.selectFrom('creator_accounts as c').innerJoin('user_profiles as p', 'p.user_id', 'c.user_id')
      .innerJoin('performers', 'performers.declared_by', 'c.user_id').innerJoin('users', 'users.id', 'c.user_id')
      .select(['c.id', 'c.user_id', 'c.call_price_usd', 'c.call_minutes', 'p.username']).select(gourdes('c.call_price_htg', 'c.call_price_usd').as('call_price_htg'))
      .where('p.username', '=', username.toLowerCase()).where('users.status', '=', 'active').where('c.status', '=', 'active')
      .where('performers.is_self', '=', true).where('performers.status', '=', 'verified').executeTakeFirst();
  }

  /** L'appel payé et pas encore fait, entre cet acheteur et ce créateur. */
  private credit(buyer: string, creatorUser: string) {
    return this.db.selectFrom('entitlements as e').innerJoin('creator_accounts as c', 'c.id', 'e.creator_id').select(['e.id', 'e.minutes'])
      .where('e.kind', '=', 'call').where('e.user_id', '=', buyer).where('c.user_id', '=', creatorUser).where('e.used_at', 'is', null).where('e.ends_at', '>', new Date())
      .orderBy('e.created_at').executeTakeFirst();
  }

  /** Sonneries expirées et appels que les deux ont quittés. */
  private async sweep(userIds: string[]) {
    await this.expire(userIds);
    const mine = (eb: ExpressionBuilder<Database, 'communication_sessions'>) => eb.or([eb('created_by', 'in', userIds), eb('peer_id', 'in', userIds)]);
    await this.db.updateTable('communication_sessions').set({ status: 'missed', ended_at: new Date() })
      .where('type', '<>', 'live').where('status', '=', 'ringing').where('created_at', '<', new Date(Date.now() - RING_MS)).where(mine).execute();
    const active = await this.db.selectFrom('communication_sessions').select('id')
      .where('type', '<>', 'live').where('status', '=', 'active').where('started_at', '<', new Date(Date.now() - GRACE_MS)).where(mine).execute();
    for (const { id } of active) {
      const present = await this.rooms.participants(id);
      if (present && present.length < 2) await this.finish(id, 'ended');
    }
  }

  private async finish(id: string, status: 'ended' | 'declined' | 'missed') {
    await this.db.updateTable('communication_sessions').set({ status, ended_at: new Date() }).where('id', '=', id).where('status', 'in', ['ringing', 'active']).execute();
    await this.rooms.close(id);
  }

  private async username(id: string) {
    return (await this.db.selectFrom('user_profiles').select('username').where('user_id', '=', id).executeTakeFirstOrThrow()).username;
  }

  @Get('price')
  async price(@CurrentUser() user: AuthUser) {
    const row = await this.db.selectFrom('creator_accounts').select(['call_price_htg', 'call_price_usd', 'call_minutes']).where('user_id', '=', user.id).executeTakeFirst();
    return { priceHtg: row?.call_price_htg ?? null, priceUsd: row?.call_price_usd ?? null, minutes: row?.call_minutes ?? null };
  }

  @Put('price') @HttpCode(204)
  async setPrice(@CurrentUser() user: AuthUser, @Body() dto: CallPriceDto) {
    this.require();
    await requireCreator(this.db, user.id);
    if (dto.priceHtg !== null && dto.priceUsd === null) throw new Problem(400, 'usd_price_required', 'Indiquez aussi le prix en dollars.');
    if (dto.priceUsd !== null && dto.priceHtg === null && (await this.db.selectFrom('platform_settings').select('htg_per_usd').executeTakeFirstOrThrow()).htg_per_usd === null) throw new Problem(400, 'htg_price_required', 'Indiquez le prix en gourdes : le taux de change n’est pas encore fixé.');
    const values = { call_price_htg: dto.priceHtg, call_price_usd: dto.priceUsd, call_minutes: dto.priceUsd === null ? null : dto.minutes };
    await this.db.insertInto('creator_accounts').values({ user_id: user.id, ...values }).onConflict((c) => c.column('user_id').doUpdateSet(values)).execute();
  }

  /** Ce que coûte un appel avec ce créateur, et s'il m'en reste un à faire. */
  @Get('offer/:username')
  async offer(@CurrentUser() user: AuthUser, @Param('username') username: string) {
    const seller = this.config.modules.video ? await this.seller(username) : undefined;
    if (!seller || seller.user_id === user.id || (await this.videos.blocked(user.id, seller.user_id))) return { available: false, priceHtg: null, priceUsd: null, minutes: null, paid: false };
    const credit = await this.credit(user.id, seller.user_id);
    // Le compte administrateur appelle sans acheter : aucun prix à lui montrer.
    const free = !credit && seller.call_price_usd !== null && (await subscribedForLife(this.db, user.id));
    const paid = free || Boolean(credit);
    const price = free ? { priceHtg: null, priceUsd: null } : { priceHtg: seller.call_price_htg === null ? null : Number(seller.call_price_htg), priceUsd: seller.call_price_usd };
    return { available: paid || seller.call_price_usd !== null, ...price, minutes: credit ? credit.minutes : seller.call_minutes, paid };
  }

  /** Tant qu'aucun paiement n'est relié, l'équipe enregistre les appels payés (ou offerts). */
  @Sensitive() @Roles('admin') @Post('sales') @HttpCode(204)
  async sell(@CurrentUser() user: AuthUser, @Body() dto: SellCallDto) {
    this.require();
    const buyer = await this.db.selectFrom('user_profiles').select('user_id').where('username', '=', dto.username.toLowerCase()).executeTakeFirst();
    if (!buyer) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    const seller = await this.seller(dto.creator);
    if (!seller) throw new Problem(404, 'creator_not_found', 'Créateur introuvable.');
    if (seller.user_id === buyer.user_id) throw new Problem(400, 'cannot_call_self', 'Vous ne pouvez pas vous appeler.');
    if (dto.paid) {
      if (seller.call_price_usd === null) throw new Problem(409, 'call_price_missing', 'Ce créateur n’a pas fixé le prix de son appel vidéo.');
      const { commission_bps } = await this.db.selectFrom('platform_settings').select('commission_bps').executeTakeFirstOrThrow();
      if (commission_bps === null) throw new Problem(409, 'commission_missing', 'Fixez d’abord la part de Tidous.');
      const sale: Sale = { buyer: buyer.user_id, kind: 'call', creatorId: seller.id, months: null, minutes: seller.call_minutes, amountUsd: seller.call_price_usd, commissionBps: commission_bps, provider: 'manual', idempotencyKey: randomUUID() };
      await this.db.transaction().execute(async (trx) => fulfil(trx, await openOrder(trx, sale), user.id));
    } else {
      const ends = new Date();
      ends.setFullYear(ends.getFullYear() + 1);
      await this.db.insertInto('entitlements').values({ user_id: buyer.user_id, kind: 'call', creator_id: seller.id, ends_at: ends, minutes: seller.call_minutes ?? 10, source: 'admin', granted_by: user.id }).execute();
    }
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'call.grant', target_type: 'user', target_id: buyer.user_id, metadata_json: JSON.stringify({ creator: dto.creator, paid: Boolean(dto.paid) }) }).execute();
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post()
  async start(@CurrentUser() user: AuthUser, @Body() dto: CallDto) {
    this.require();
    const target = await this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id').select(['users.id', 'username'])
      .where('username', '=', dto.username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
    if (!target || target.id === user.id) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    if (await this.videos.blocked(user.id, target.id)) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    // Dans les deux sens : la personne qui a payé appelle le créateur, ou le créateur honore l'appel.
    const credit = (await this.credit(user.id, target.id)) ?? (await this.credit(target.id, user.id));
    const gift = !credit && (await subscribedForLife(this.db, user.id)) ? await this.seller(target.username) : undefined;
    const free = gift && gift.call_price_usd !== null ? gift : undefined;
    if (!credit && !free) throw new Problem(402, 'call_payment_required', 'Cet appel vidéo est payant : il faut d’abord l’acheter.');
    await this.sweep([user.id, target.id]);
    const id = await this.db.transaction().execute(async (trx) => {
      // Verrou sur les deux comptes : pas deux appels simultanés pour la même personne.
      for (const key of [user.id, target.id].sort()) await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(trx);
      const busy = await trx.selectFrom('communication_sessions').select('id').where('type', '<>', 'live').where('status', 'in', ['ringing', 'active'])
        .where((eb) => eb.or([eb('created_by', 'in', [user.id, target.id]), eb('peer_id', 'in', [user.id, target.id])])).executeTakeFirst();
      if (busy) throw new Problem(409, 'busy', 'Une des deux personnes est déjà en appel.');
      // Appel offert au compte administrateur : un droit d'une heure, sans commande ni revenu pour personne.
      const right = credit?.id ?? (await trx.insertInto('entitlements').values({ user_id: user.id, kind: 'call', creator_id: free!.id, ends_at: new Date(Date.now() + 3_600_000), minutes: free!.call_minutes ?? 10, source: 'admin', granted_by: user.id }).returning('id').executeTakeFirstOrThrow()).id;
      return (await trx.insertInto('communication_sessions').values({ type: 'video', status: 'ringing', created_by: user.id, peer_id: target.id, entitlement_id: right }).returning('id').executeTakeFirstOrThrow()).id;
    });
    await this.push.call(target.id, user.id);
    return { id, with: target.username, ...(await this.rooms.token(id, await this.username(user.id), true)) };
  }

  /** L'appel qui sonne pour moi. */
  // Interrogé en boucle, parfois par plusieurs appareils derrière la même adresse.
  @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get('incoming')
  async incoming(@CurrentUser() user: AuthUser) {
    const call = await this.db.selectFrom('communication_sessions').innerJoin('user_profiles', 'user_profiles.user_id', 'communication_sessions.created_by')
      .select(['communication_sessions.id', 'username', 'created_by']).where('peer_id', '=', user.id).where('status', '=', 'ringing')
      .where('communication_sessions.created_at', '>', new Date(Date.now() - RING_MS)).orderBy('communication_sessions.created_at', 'desc').executeTakeFirst();
    if (!call || (await this.videos.blocked(user.id, call.created_by))) return { call: null };
    return { call: { id: call.id, from: call.username } };
  }

  @Get()
  async history(@CurrentUser() user: AuthUser) {
    await this.sweep([user.id]);
    const rows = await this.db.selectFrom('communication_sessions as s')
      .innerJoin('user_profiles as p', (join) => join.on(sql<boolean>`p.user_id = CASE WHEN s.created_by = ${user.id} THEN s.peer_id ELSE s.created_by END`))
      .select(['s.id', 's.status', 's.created_by', 's.created_at', 's.started_at', 's.ended_at', 'p.username'])
      .where('s.type', '<>', 'live').where((eb) => eb.or([eb('s.created_by', '=', user.id), eb('s.peer_id', '=', user.id)])).orderBy('s.created_at', 'desc').limit(50).execute();
    // Appels payés qui restent à faire : ceux que j'ai achetés et ceux qu'on m'a achetés.
    const due = await this.db.selectFrom('entitlements as e').innerJoin('creator_accounts as c', 'c.id', 'e.creator_id')
      .innerJoin('user_profiles as p', (join) => join.on(sql<boolean>`p.user_id = CASE WHEN e.user_id = ${user.id} THEN c.user_id ELSE e.user_id END`))
      .select(['p.username', 'e.user_id']).where('e.kind', '=', 'call').where('e.used_at', 'is', null).where('e.ends_at', '>', new Date())
      // Un appel offert à soi-même (compte administrateur) n'est pas un appel que le créateur doit.
      .where(sql<boolean>`e.granted_by IS DISTINCT FROM e.user_id`)
      .where((eb) => eb.or([eb('e.user_id', '=', user.id), eb('c.user_id', '=', user.id)])).orderBy('e.created_at').limit(50).execute();
    return {
      due: due.map((d) => ({ with: d.username, bought: d.user_id === user.id })),
      items: rows.map((r) => ({
        id: r.id, status: r.status, outgoing: r.created_by === user.id, with: r.username, at: r.created_at,
        seconds: r.started_at && r.ended_at ? Math.round((r.ended_at.getTime() - r.started_at.getTime()) / 1000) : null,
      })),
    };
  }

  private async mine(user: AuthUser, id: string) {
    const call = await this.db.selectFrom('communication_sessions').selectAll().where('id', '=', id).where('type', '<>', 'live').executeTakeFirst();
    if (!call || (call.created_by !== user.id && call.peer_id !== user.id)) throw gone();
    return call;
  }

  /** Les deux appareils suivent l'appel : sonnerie, puis durée. */
  @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get(':id')
  async status(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.consume(await this.mine(user, id));
    await this.sweep([user.id]);
    const call = await this.mine(user, id);
    const right = call.entitlement_id ? await this.db.selectFrom('entitlements').select('minutes').where('id', '=', call.entitlement_id).executeTakeFirst() : undefined;
    // Temps restant compté par le serveur : l'horloge de l'appareil ne change rien.
    const left = call.status === 'active' && right?.minutes ? Math.max(0, Math.round((call.started_at!.getTime() + right.minutes * 60_000 - Date.now()) / 1000)) : null;
    return { status: call.status, secondsLeft: left };
  }

  @Post(':id/answer')
  async answer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const call = await this.mine(user, id);
    this.require();
    if (call.peer_id !== user.id) throw gone();
    if (await this.videos.blocked(user.id, call.created_by)) throw gone();
    const result = await this.db.updateTable('communication_sessions').set({ status: 'active', started_at: new Date() })
      .where('id', '=', id).where('status', '=', 'ringing').where('created_at', '>', new Date(Date.now() - RING_MS)).executeTakeFirst();
    if (!result.numUpdatedRows) throw gone();
    return { id, with: await this.username(call.created_by), ...(await this.rooms.token(id, await this.username(user.id), true)) };
  }

  /** Raccrocher, refuser ou abandonner la sonnerie. */
  @Post(':id/end') @HttpCode(204)
  async end(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const call = await this.mine(user, id);
    await this.consume(call);
    if (call.status === 'active' && call.entitlement_id && call.started_at!.getTime() > Date.now() - SERVICE_MS) {
      const creator = await this.db.selectFrom('entitlements').innerJoin('creator_accounts', 'creator_accounts.id', 'entitlements.creator_id').select('creator_accounts.user_id').where('entitlements.id', '=', call.entitlement_id).executeTakeFirst();
      if (creator?.user_id === user.id) await this.db.updateTable('entitlements').set({ used_at: null }).where('id', '=', call.entitlement_id).execute();
    }
    await this.finish(id, call.status === 'ringing' ? (call.peer_id === user.id ? 'declined' : 'missed') : 'ended');
  }
}
