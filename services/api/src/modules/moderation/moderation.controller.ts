import { Trim } from '../../common/input.js';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, StreamableFile } from '@nestjs/common';
import { sql } from 'kysely';
import { IsBoolean, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import { normalizeWords } from './words.js';
import { suspend } from '../admin/suspension.js';
import { publishReady, VideoQueries } from '../videos/videos.service.js';

export class DecisionDto {
  @IsBoolean() approve: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class MessageDecisionDto extends DecisionDto {
  /** Suspendre aussi le compte : réservé aux administrateurs. */
  @IsOptional() @IsBoolean() suspend?: boolean;
}

export class WordDto {
  @Trim() @IsString() @Length(2, 40) word: string;
}

const gone = () => new Problem(404, 'not_found', 'Élément introuvable ou déjà traité.');
const ownContent = () => new Problem(403, 'own_content', 'Vous ne pouvez pas valider vos propres envois.');

@Roles('moderator', 'admin')
@Controller({ path: 'moderation', version: '1' })
export class ModerationController {
  constructor(@Inject(DB) private readonly db: Db, private readonly videos: VideoQueries, private readonly storage: Storage) {}

  @Get('queue')
  async queue(@CurrentUser() user: AuthUser) {
    // Âge et consentement : réservés aux administrateurs. Les modérateurs ne voient ni noms ni pièces.
    const admin = user.roles.includes('admin');
    const performers = !admin ? [] : await this.db.selectFrom('performers').select(['id', 'declared_by', 'legal_name', 'date_of_birth', 'id_document_key', 'is_self']).where('status', '=', 'pending').orderBy('created_at').limit(50).execute();
    const items = [];
    for (const p of performers) {
      const upload = async (key: string | null | undefined) => (key ? await this.db.selectFrom('uploads').select(['id', 'mime_type as mime']).where('storage_key', '=', key).executeTakeFirst() : undefined);
      // La date est lue en base comme minuit local : on la reformate sans décalage.
      const d = p.date_of_birth;
      const dateOfBirth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      items.push({ id: p.id, legalName: p.legal_name, dateOfBirth, isSelf: p.is_self, identity: await upload(p.id_document_key) });
    }
    const pending = await this.db.selectFrom('video_reports').select(['id', 'video_id', 'reason', 'details']).where('status', '=', 'open')
      // Les signalements les plus graves passent en premier.
      .orderBy(sql`reason IN ('minor','no_consent','keyword') DESC`).orderBy('created_at').limit(100).execute();
    const reports = [];
    for (const r of pending) {
      const row = await this.videos.base().where('videos.id', '=', r.video_id).executeTakeFirst();
      if (row) reports.push({ id: r.id, reason: r.reason, details: r.details, video: this.videos.view(row, await this.videos.unlocked(user, [row])) });
    }
    const commentReports = await this.db.selectFrom('comment_reports').innerJoin('video_comments', 'video_comments.id', 'comment_reports.comment_id').innerJoin('user_profiles', 'user_profiles.user_id', 'video_comments.user_id')
      .select(['comment_reports.id', 'comment_reports.reason', 'video_comments.body', 'video_comments.video_id as videoId', 'user_profiles.username as author'])
      .where('comment_reports.status', '=', 'open').where('video_comments.deleted_at', 'is', null)
      .orderBy(sql`reason = 'minor'`, 'desc').orderBy('comment_reports.created_at').limit(100).execute();
    const liveReports = await this.db.selectFrom('live_reports').innerJoin('communication_sessions as s', 's.id', 'live_reports.session_id').innerJoin('user_profiles', 'user_profiles.user_id', 's.created_by')
      .select(['live_reports.id', 'live_reports.reason', 's.id as liveId', 's.title', 'user_profiles.username as author'])
      .where('live_reports.status', '=', 'open').where('s.status', '=', 'active')
      .orderBy(sql`reason IN ('minor','no_consent')`, 'desc').orderBy('live_reports.created_at').limit(100).execute();
    const messageReports = await this.db.selectFrom('message_reports as r').innerJoin('messages as m', 'm.id', 'r.message_id').innerJoin('user_profiles as p', 'p.user_id', 'm.sender_id')
      .select(['r.id', 'r.reason', 'r.excerpt', 'p.username as author']).where('r.status', '=', 'open')
      .orderBy(sql`reason = 'minor'`, 'desc').orderBy('r.created_at').limit(100).execute();
    const pictureReports = await this.db.selectFrom('picture_reports as r').innerJoin('user_profiles as p', 'p.user_id', 'r.user_id')
      .select(['r.id', 'r.reason', 'p.username as author']).where('r.status', '=', 'open')
      .orderBy(sql`reason IN ('minor','no_consent')`, 'desc').orderBy('r.created_at').limit(100).execute();
    return { performers: items, reports, commentReports, liveReports, messageReports, pictureReports };
  }

  @Roles('admin') @Get('documents/:id')
  async document(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const upload = await this.db.selectFrom('uploads').select(['storage_key', 'mime_type']).where('id', '=', id).where('kind', '=', 'identity').executeTakeFirst();
    if (!upload) throw gone();
    // Chaque consultation d'une pièce d'identité est tracée.
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'document.view', target_type: 'upload', target_id: id }).execute();
    const { stream } = await this.storage.read(upload.storage_key);
    return new StreamableFile(stream, { type: upload.mime_type });
  }

  @Roles('admin') @Post('performers/:id') @HttpCode(204)
  async performer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('performers').select(['declared_by', 'is_self']).where('id', '=', id).where('status', '=', 'pending').forUpdate().executeTakeFirst();
      if (!row) throw gone();
      if (row.declared_by === user.id) throw ownContent();
      await trx.updateTable('performers').set(dto.approve ? { status: 'verified', verified_by: user.id, verified_at: new Date() } : { status: 'rejected' }).where('id', '=', id).execute();
      // La pièce du créateur validée : son compte devient créateur.
      if (dto.approve && row.is_self) {
        await trx.insertInto('creator_accounts').values({ user_id: row.declared_by }).onConflict((c) => c.doNothing()).execute();
        await trx.insertInto('user_roles').values({ user_id: row.declared_by, role_key: 'creator' }).onConflict((c) => c.doNothing()).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'performer.verify' : 'performer.reject', target_type: 'performer', target_id: id, metadata_json: JSON.stringify({ reason: dto.reason }) }).execute();
    });
    if (dto.approve) await publishReady(this.db);
  }

  /** approve = le signalement est fondé : la vidéo est retirée. */
  @Post('reports/:id') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    await this.db.transaction().execute(async (trx) => {
      const report = await trx.selectFrom('video_reports').innerJoin('videos', 'videos.id', 'video_reports.video_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
        .select(['video_reports.video_id', 'video_reports.reason', 'videos.group_id', 'creator_accounts.user_id']).where('video_reports.id', '=', id).where('video_reports.status', '=', 'open').forUpdate().executeTakeFirst();
      if (!report) throw gone();
      if (report.user_id === user.id) throw ownContent();
      const done = { status: dto.approve ? ('upheld' as const) : ('dismissed' as const), handled_by: user.id, handled_at: new Date() };
      // Un signalement automatique porte sur le texte, commun à tous les médias d'une publication.
      const ids = report.reason === 'keyword' && report.group_id
        ? (await trx.selectFrom('videos').select('id').where('group_id', '=', report.group_id).execute()).map((v) => v.id)
        : [report.video_id];
      if (dto.approve) {
        await trx.updateTable('videos').set({ status: 'removed' }).where('id', 'in', ids).execute();
        await trx.updateTable('video_reports').set(done).where('video_id', 'in', ids).where('status', '=', 'open').execute();
      } else {
        await trx.updateTable('video_reports').set(done).where('status', '=', 'open')
          .where((eb) => (report.reason === 'keyword' ? eb.and([eb('reason', '=', 'keyword'), eb('video_id', 'in', ids)]) : eb('id', '=', id))).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'report.uphold' : 'report.dismiss', target_type: 'video', target_id: report.video_id }).execute();
    });
    if (!dto.approve) await publishReady(this.db);
  }

  /** approve = le signalement est fondé : la photo de profil et la bannière sont retirées. */
  @Post('picture-reports/:id') @HttpCode(204)
  async pictureReport(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    const removed = await this.db.transaction().execute(async (trx) => {
      const report = await trx.selectFrom('picture_reports').select('user_id').where('id', '=', id).where('status', '=', 'open').forUpdate().executeTakeFirst();
      if (!report) throw gone();
      if (report.user_id === user.id) throw ownContent();
      const done = { status: dto.approve ? ('upheld' as const) : ('dismissed' as const), handled_by: user.id, handled_at: new Date() };
      let keys: (string | null)[] = [];
      if (dto.approve) {
        const profile = await trx.selectFrom('user_profiles').select(['avatar_key', 'banner_key']).where('user_id', '=', report.user_id).executeTakeFirstOrThrow();
        keys = [profile.avatar_key, profile.banner_key];
        await trx.updateTable('user_profiles').set({ avatar_key: null, banner_key: null }).where('user_id', '=', report.user_id).execute();
        await trx.updateTable('picture_reports').set(done).where('user_id', '=', report.user_id).where('status', '=', 'open').execute();
      } else {
        await trx.updateTable('picture_reports').set(done).where('id', '=', id).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'picture_report.uphold' : 'picture_report.dismiss', target_type: 'user', target_id: report.user_id }).execute();
      return keys;
    });
    for (const key of removed) if (key) await this.storage.remove(key).catch(() => {});
  }

  /** approve = le signalement est fondé : le commentaire et ses réponses sont retirés. */
  @Post('comment-reports/:id') @HttpCode(204)
  async commentReport(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    await this.db.transaction().execute(async (trx) => {
      const report = await trx.selectFrom('comment_reports').innerJoin('video_comments', 'video_comments.id', 'comment_reports.comment_id')
        .select(['comment_reports.comment_id', 'video_comments.user_id']).where('comment_reports.id', '=', id).where('comment_reports.status', '=', 'open').forUpdate().executeTakeFirst();
      if (!report) throw gone();
      if (report.user_id === user.id) throw ownContent();
      const done = { status: dto.approve ? ('upheld' as const) : ('dismissed' as const), handled_by: user.id, handled_at: new Date() };
      if (dto.approve) {
        await trx.updateTable('video_comments').set({ deleted_at: new Date() }).where((eb) => eb.or([eb('id', '=', report.comment_id), eb('parent_id', '=', report.comment_id)])).execute();
        await trx.updateTable('comment_reports').set(done).where('comment_id', '=', report.comment_id).where('status', '=', 'open').execute();
      } else {
        await trx.updateTable('comment_reports').set(done).where('id', '=', id).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'comment_report.uphold' : 'comment_report.dismiss', target_type: 'comment', target_id: report.comment_id }).execute();
    });
  }

  /** approve = le signalement est fondé. Le message reste chez les deux personnes : seul le compte peut être suspendu. */
  @Post('message-reports/:id') @HttpCode(204)
  async messageReport(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MessageDecisionDto) {
    if (dto.suspend && !user.roles.includes('admin')) throw new Problem(403, 'forbidden', 'Accès refusé.');
    await this.db.transaction().execute(async (trx) => {
      const report = await trx.selectFrom('message_reports').innerJoin('messages', 'messages.id', 'message_reports.message_id')
        .select(['messages.sender_id', 'message_reports.message_id']).where('message_reports.id', '=', id).where('message_reports.status', '=', 'open').forUpdate().executeTakeFirst();
      if (!report) throw gone();
      if (report.sender_id === user.id) throw ownContent();
      await trx.updateTable('message_reports').set({ status: dto.approve ? 'upheld' : 'dismissed', handled_by: user.id, handled_at: new Date() }).where('id', '=', id).execute();
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'message_report.uphold' : 'message_report.dismiss', target_type: 'message', target_id: report.message_id }).execute();
      if (dto.approve && dto.suspend) await suspend(trx, user, report.sender_id, 'message signalé');
    });
  }

  /** Mots qui déclenchent un signalement automatique. */
  @Roles('admin') @Get('words')
  async words() {
    return { items: (await this.db.selectFrom('moderation_words').select('word').orderBy('word').execute()).map((w) => w.word) };
  }

  @Roles('admin') @Post('words') @HttpCode(204)
  async addWord(@Body() dto: WordDto) {
    const word = dto.word.trim().toLowerCase();
    if (!normalizeWords(word)) throw new Problem(400, 'invalid_word', 'Ce mot ne contient ni lettre ni chiffre.');
    await this.db.insertInto('moderation_words').values({ word }).onConflict((c) => c.doNothing()).execute();
  }

  @Roles('admin') @Delete('words/:word') @HttpCode(204)
  async removeWord(@Param('word') word: string) {
    await this.db.deleteFrom('moderation_words').where('word', '=', word).execute();
  }
}
