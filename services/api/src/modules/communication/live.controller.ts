import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ArrayMaxSize, ArrayUnique, Equals, IsArray, IsBoolean, IsIn, IsString, IsUUID, Length } from 'class-validator';
import { sql } from 'kysely';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { Rooms } from '../../integrations/rooms/rooms.js';
import { flaggedWords } from '../moderation/words.js';
import { requireCreator } from '../performers/creator.js';
import { VideoQueries } from '../videos/videos.service.js';
import { subscribedForLife } from '../billing/lifetime.js';

export class StartLiveDto {
  @IsString() @Length(3, 120) title: string;
  @IsIn(['free', 'subscribers']) access: 'free' | 'subscribers';
  /** Autres personnes qui apparaîtront : pièces déjà validées. */
  @IsArray() @ArrayUnique() @ArrayMaxSize(10) @IsUUID(undefined, { each: true }) performerIds: string[];
  @Equals(true) attestRights: boolean;
}

export class ChatDto {
  @IsString() @Length(1, 300) body: string;
}

export class RemoveDto {
  @IsString() @Length(1, 30) username: string;
}

export class LiveReportDto {
  @IsIn(['minor', 'no_consent', 'violence', 'spam', 'copyright', 'other']) reason: string;
}

export class LiveDecisionDto {
  @IsBoolean() approve: boolean;
}

/** L'auteur a ce délai pour entrer dans sa salle avant qu'un direct vide soit refermé. */
const GRACE_MS = 45_000;
const gone = () => new Problem(404, 'live_not_found', 'Ce direct est terminé.');
const isStaff = (user: AuthUser) => user.roles.some((r) => r === 'admin' || r === 'moderator');

@Controller({ path: 'communication/live', version: '1' })
export class LiveController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly rooms: Rooms, private readonly videos: VideoQueries) {}

  private require() {
    if (!this.config.modules.live) throw new Problem(403, 'module_disabled', 'Cette fonction n’est pas encore disponible.');
  }

  private query() {
    return this.db.selectFrom('communication_sessions as s').innerJoin('user_profiles as p', 'p.user_id', 's.created_by').innerJoin('users', 'users.id', 's.created_by')
      .select(['s.id', 's.title', 's.access', 's.created_by as ownerId', 's.started_at', 'p.username as author'])
      .where('s.type', '=', 'live').where('s.status', '=', 'active').where('users.status', '=', 'active');
  }

  private async finish(id: string) {
    await this.db.updateTable('communication_sessions').set({ status: 'ended', ended_at: new Date() }).where('id', '=', id).where('status', '=', 'active').execute();
    await this.rooms.close(id);
  }

  /** Les spectateurs présents ; ressort les exclus revenus et referme un direct dont l'auteur est parti. */
  private async audience(live: { id: string; author: string; started_at: Date | null }) {
    const present = await this.rooms.participants(live.id);
    if (present && !present.includes(live.author) && live.started_at!.getTime() < Date.now() - GRACE_MS) {
      await this.finish(live.id);
      return null;
    }
    if (present?.length) {
      // Un exclu pourrait revenir avec son ancien jeton (valable quelques minutes) : il est ressorti.
      const banned = await this.db.selectFrom('live_bans').innerJoin('user_profiles', 'user_profiles.user_id', 'live_bans.user_id').select('username')
        .where('session_id', '=', live.id).where('username', 'in', present).execute();
      for (const { username } of banned) await this.rooms.remove(live.id, username);
    }
    return present?.filter((name) => name !== live.author).length ?? 0;
  }

  private async subscribed(userId: string, creatorUserId: string) {
    if (await subscribedForLife(this.db, userId)) return true;
    const right = await this.db.selectFrom('entitlements').innerJoin('creator_accounts', 'creator_accounts.id', 'entitlements.creator_id').select('entitlements.id')
      .where('entitlements.user_id', '=', userId).where('entitlements.kind', '=', 'creator').where('creator_accounts.user_id', '=', creatorUserId).where('entitlements.ends_at', '>', new Date()).executeTakeFirst();
    return Boolean(right);
  }

  private async locked(user: AuthUser, live: { access: string; ownerId: string }) {
    return live.access === 'subscribers' && live.ownerId !== user.id && !isStaff(user) && !(await this.subscribed(user.id, live.ownerId));
  }

  /** Le direct, seulement si [user] a le droit d'y être. */
  private async watchable(user: AuthUser, id: string) {
    this.require();
    const live = await this.query().where('s.id', '=', id).executeTakeFirst();
    if (!live || (live.ownerId !== user.id && !isStaff(user) && (await this.videos.blocked(user.id, live.ownerId)))) throw gone();
    if (await this.db.selectFrom('live_bans').select('user_id').where('session_id', '=', id).where('user_id', '=', user.id).executeTakeFirst()) throw new Problem(403, 'removed_from_live', 'Vous avez été exclu de ce direct.');
    if (await this.locked(user, live)) throw new Problem(403, 'subscription_required', 'Ce direct est réservé aux abonnés du créateur.');
    return live;
  }

  private async username(id: string) {
    return (await this.db.selectFrom('user_profiles').select('username').where('user_id', '=', id).executeTakeFirstOrThrow()).username;
  }

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    if (!this.config.modules.live) return { items: [] };
    const rows = await this.query()
      .where(sql<boolean>`NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = s.created_by AND b.blocked_user_id = ${user.id}) OR (b.blocker_user_id = ${user.id} AND b.blocked_user_id = s.created_by))`)
      .orderBy('s.started_at', 'desc').limit(50).execute();
    const items = [];
    for (const live of rows) {
      const viewers = await this.audience(live);
      if (viewers !== null) items.push({ id: live.id, title: live.title, author: live.author, access: live.access, viewers, locked: await this.locked(user, live), mine: live.ownerId === user.id });
    }
    return { items };
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } }) @Post()
  async start(@CurrentUser() user: AuthUser, @Body() dto: StartLiveDto) {
    this.require();
    await requireCreator(this.db, user.id);
    const creator = await this.db.selectFrom('creator_accounts').select(['status', 'sub_price_usd']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
    if (creator.status !== 'active') throw new Problem(403, 'creator_suspended', 'Votre chaîne est suspendue.');
    if (dto.access === 'subscribers' && creator.sub_price_usd === null) throw new Problem(400, 'subscription_price_required', "Fixez d'abord le prix de votre abonnement.");
    const title = dto.title.trim();
    if (title.length < 3) throw new Problem(400, 'title_required', 'Donnez un titre au direct.');
    const words = (await this.db.selectFrom('moderation_words').select('word').execute()).map((w) => w.word);
    // Un direct ne peut pas être relu avant d'être vu : le titre signalé est refusé.
    if (flaggedWords(title, words).length) throw new Problem(400, 'title_flagged', 'Ce titre contient un mot surveillé : choisissez-en un autre.');
    if (dto.performerIds.length) {
      const known = await this.db.selectFrom('performers').select('id').where('id', 'in', dto.performerIds).where('declared_by', '=', user.id).where('status', '=', 'verified').execute();
      if (known.length !== dto.performerIds.length) throw new Problem(400, 'unknown_performer', 'Personne filmée inconnue ou refusée.');
    }
    const previous = await this.query().where('s.created_by', '=', user.id).executeTakeFirst();
    if (previous) await this.finish(previous.id);
    const { id } = await this.db.insertInto('communication_sessions').values({ type: 'live', status: 'active', created_by: user.id, title, access: dto.access, performer_ids: dto.performerIds, started_at: new Date() }).returning('id').executeTakeFirstOrThrow();
    // Les personnes qui suivent le créateur sont prévenues ; une seule notification « en direct » à la fois.
    await this.db.deleteFrom('notifications').where('kind', '=', 'live').where('actor_id', '=', user.id).execute();
    await sql`INSERT INTO notifications (user_id, kind, actor_id) SELECT follower_user_id, 'live', ${user.id} FROM follows WHERE creator_user_id = ${user.id} ON CONFLICT DO NOTHING`.execute(this.db);
    return { id, title, author: await this.username(user.id), host: true, ...(await this.rooms.token(id, await this.username(user.id), true)) };
  }

  /** L'application de l'auteur interroge son direct : c'est ce qui fait appliquer les exclusions. */
  @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get(':id')
  async watch(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const live = await this.owned(user, id);
    const viewers = await this.audience(live);
    if (viewers === null) throw gone();
    return { viewers };
  }

  @Post(':id/join')
  async join(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const live = await this.watchable(user, id);
    if ((await this.audience(live)) === null) throw gone();
    const host = live.ownerId === user.id;
    return { id, title: live.title, author: live.author, host, ...(await this.rooms.token(id, await this.username(user.id), host)) };
  }

  /** Les messages passent par le serveur : un spectateur exclu ou non abonné ne peut rien envoyer. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post(':id/chat') @HttpCode(204)
  async chat(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChatDto) {
    await this.watchable(user, id);
    const body = dto.body.trim();
    if (body) await this.rooms.send(id, { from: await this.username(user.id), body });
  }

  private async owned(user: AuthUser, id: string) {
    const live = await this.query().where('s.id', '=', id).executeTakeFirst();
    if (!live || (live.ownerId !== user.id && !isStaff(user))) throw gone();
    return live;
  }

  @Post(':id/end') @HttpCode(204)
  async end(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const live = await this.owned(user, id);
    await this.finish(id);
    if (live.ownerId !== user.id) await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'live.stop', target_type: 'live', target_id: id }).execute();
  }

  @Post(':id/remove') @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RemoveDto) {
    const live = await this.owned(user, id);
    const target = await this.db.selectFrom('user_profiles').select(['user_id', 'username']).where(sql<string>`lower(username)`, '=', dto.username.toLowerCase()).executeTakeFirst();
    if (!target || target.user_id === live.ownerId) throw new Problem(404, 'user_not_found', 'Utilisateur introuvable.');
    await this.db.insertInto('live_bans').values({ session_id: id, user_id: target.user_id }).onConflict((c) => c.doNothing()).execute();
    await this.rooms.remove(id, target.username);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post(':id/reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LiveReportDto) {
    await this.watchable(user, id);
    await this.db.insertInto('live_reports').values({ session_id: id, reporter_user_id: user.id, reason: dto.reason }).onConflict((c) => c.doNothing()).execute();
  }

  /** approve = le signalement est fondé : le direct est arrêté. */
  @Roles('moderator', 'admin') @Post('reports/:id') @HttpCode(204)
  async decide(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LiveDecisionDto) {
    const report = await this.db.selectFrom('live_reports').innerJoin('communication_sessions as s', 's.id', 'live_reports.session_id').select(['s.id as liveId', 's.created_by'])
      .where('live_reports.id', '=', id).where('live_reports.status', '=', 'open').executeTakeFirst();
    if (!report) throw new Problem(404, 'not_found', 'Élément introuvable ou déjà traité.');
    if (report.created_by === user.id) throw new Problem(403, 'own_content', 'Vous ne pouvez pas valider vos propres envois.');
    let query = this.db.updateTable('live_reports').set({ status: dto.approve ? 'upheld' : 'dismissed', handled_by: user.id, handled_at: new Date() }).where('status', '=', 'open');
    query = dto.approve ? query.where('session_id', '=', report.liveId) : query.where('id', '=', id);
    await query.execute();
    if (dto.approve) await this.finish(report.liveId);
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'live_report.uphold' : 'live_report.dismiss', target_type: 'live', target_id: report.liveId }).execute();
  }
}
