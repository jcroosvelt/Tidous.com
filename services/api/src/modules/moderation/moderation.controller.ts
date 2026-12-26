import { createReadStream } from 'node:fs';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, StreamableFile } from '@nestjs/common';
import { sql } from 'kysely';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import { VideoQueries } from '../videos/videos.service.js';

export class DecisionDto {
  @IsBoolean() approve: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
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
    const rows = await this.videos.base().where('videos.status', '=', 'in_review').orderBy('videos.created_at').limit(50).execute();
    const videos = [];
    const open = await this.videos.unlocked(user, rows);
    for (const row of rows) {
      const people = await this.db.selectFrom('video_performers').innerJoin('performers', 'performers.id', 'video_performers.performer_id')
        .select(['legal_name as legalName', 'status']).where('video_id', '=', row.id).execute();
      if (!admin) for (const person of people) person.legalName = 'Personne déclarée';
      videos.push({ ...this.videos.view(row, open), performers: people });
    }
    const pending = await this.db.selectFrom('video_reports').select(['id', 'video_id', 'reason', 'details']).where('status', '=', 'open')
      // Les signalements les plus graves passent en premier.
      .orderBy(sql`reason IN ('minor','no_consent') DESC`).orderBy('created_at').limit(100).execute();
    const reports = [];
    for (const r of pending) {
      const row = await this.videos.base().where('videos.id', '=', r.video_id).executeTakeFirst();
      if (row) reports.push({ id: r.id, reason: r.reason, details: r.details, video: this.videos.view(row, await this.videos.unlocked(user, [row])) });
    }
    const commentReports = await this.db.selectFrom('comment_reports').innerJoin('video_comments', 'video_comments.id', 'comment_reports.comment_id').innerJoin('user_profiles', 'user_profiles.user_id', 'video_comments.user_id')
      .select(['comment_reports.id', 'comment_reports.reason', 'video_comments.body', 'video_comments.video_id as videoId', 'user_profiles.username as author'])
      .where('comment_reports.status', '=', 'open').where('video_comments.deleted_at', 'is', null)
      .orderBy(sql`reason = 'minor'`, 'desc').orderBy('comment_reports.created_at').limit(100).execute();
    return { performers: items, videos, reports, commentReports };
  }

  @Roles('admin') @Get('documents/:id')
  async document(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const upload = await this.db.selectFrom('uploads').select(['storage_key', 'mime_type']).where('id', '=', id).where('kind', '=', 'identity').executeTakeFirst();
    if (!upload) throw gone();
    // Chaque consultation d'une pièce d'identité est tracée.
    await this.db.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'document.view', target_type: 'upload', target_id: id }).execute();
    return new StreamableFile(createReadStream(this.storage.path(upload.storage_key)), { type: upload.mime_type });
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
  }

  /** approve = le signalement est fondé : la vidéo est retirée. */
  @Post('reports/:id') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    await this.db.transaction().execute(async (trx) => {
      const report = await trx.selectFrom('video_reports').innerJoin('videos', 'videos.id', 'video_reports.video_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
        .select(['video_reports.video_id', 'creator_accounts.user_id']).where('video_reports.id', '=', id).where('video_reports.status', '=', 'open').forUpdate().executeTakeFirst();
      if (!report) throw gone();
      if (report.user_id === user.id) throw ownContent();
      const done = { status: dto.approve ? ('upheld' as const) : ('dismissed' as const), handled_by: user.id, handled_at: new Date() };
      if (dto.approve) {
        await trx.updateTable('videos').set({ status: 'removed' }).where('id', '=', report.video_id).execute();
        await trx.updateTable('video_reports').set(done).where('video_id', '=', report.video_id).where('status', '=', 'open').execute();
      } else {
        await trx.updateTable('video_reports').set(done).where('id', '=', id).execute();
      }
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'report.uphold' : 'report.dismiss', target_type: 'video', target_id: report.video_id }).execute();
    });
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

  @Post('videos/:id') @HttpCode(204)
  async video(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    try {
      await this.db.transaction().execute(async (trx) => {
        const row = await trx.selectFrom('videos').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id').select('creator_accounts.user_id')
          .where('videos.id', '=', id).where('videos.status', '=', 'in_review').forUpdate().executeTakeFirst();
        if (!row) throw gone();
        if (row.user_id === user.id) throw ownContent();
        const now = new Date();
        await trx.updateTable('videos').set({ status: dto.approve ? 'published' : 'rejected', reviewed_by: user.id, reviewed_at: now, published_at: dto.approve ? now : null, rejection_reason: dto.approve ? null : (dto.reason ?? null) }).where('id', '=', id).execute();
        await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: dto.approve ? 'video.publish' : 'video.reject', target_type: 'video', target_id: id }).execute();
      });
    } catch (error) {
      if ((error as Error).message.includes('publication_needs_verified_identity')) throw new Problem(409, 'performers_not_verified', "Vérifiez d'abord la pièce du créateur et de chaque personne filmée.");
      throw error;
    }
  }
}
