import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Equals, IsDateString, IsString, IsUUID, Length, Matches } from 'class-validator';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { isAdult } from '../auth/age.js';

export class CreatePerformerDto {
  @IsString() @Length(2, 120) legalName: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dateOfBirth: string;
  @IsUUID() identityUploadId: string;
  @IsUUID() consentUploadId: string;
  /** La personne a signé le formulaire joint. */
  @Equals(true) consentSigned: boolean;
}

export async function claimUpload(trx: Db, userId: string, uploadId: string, kind: 'video' | 'identity' | 'consent') {
  const row = await trx.updateTable('uploads').set({ status: 'used' }).where('id', '=', uploadId).where('owner_user_id', '=', userId)
    .where('kind', '=', kind).where('status', '=', 'received').returning('storage_key').executeTakeFirst();
  if (!row) throw new Problem(400, 'upload_missing', 'Un fichier demandé est absent ou déjà utilisé.');
  return row.storage_key;
}

@Controller({ path: 'performers', version: '1' })
export class PerformersController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreatePerformerDto) {
    if (!isAdult(dto.dateOfBirth)) throw new Problem(403, 'underage_performer', 'Interdit : cette personne a moins de 18 ans.');
    return this.db.transaction().execute(async (trx) => {
      const identity = await claimUpload(trx, user.id, dto.identityUploadId, 'identity');
      const consent = await claimUpload(trx, user.id, dto.consentUploadId, 'consent');
      const performer = await trx.insertInto('performers').values({ declared_by: user.id, legal_name: dto.legalName.trim(), date_of_birth: dto.dateOfBirth, id_document_key: identity }).returning(['id', 'status']).executeTakeFirstOrThrow();
      await trx.insertInto('performer_consents').values({ performer_id: performer.id, document_key: consent, scope: 'publication sur Tidous', signed_at: new Date() }).execute();
      return performer;
    });
  }

  /** Seules les personnes déclarées par l'utilisateur lui-même sont visibles. */
  @Get()
  async mine(@CurrentUser() user: AuthUser) {
    const items = await this.db.selectFrom('performers').select(['id', 'legal_name as legalName', 'status']).where('declared_by', '=', user.id).orderBy('created_at').limit(200).execute();
    return { items };
  }

  /** Retrait du consentement : les vidéos concernées cessent d'être diffusées (déclencheur en base). */
  @Post(':id/revoke-consent') @HttpCode(204)
  async revoke(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const staff = user.roles.some((r) => r === 'admin' || r === 'moderator');
    const performer = await this.db.selectFrom('performers').select(['id', 'declared_by']).where('id', '=', id).executeTakeFirst();
    if (!performer || (!staff && performer.declared_by !== user.id)) throw new Problem(404, 'performer_not_found', 'Personne introuvable.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('performer_consents').set({ revoked_at: new Date() }).where('performer_id', '=', id).where('revoked_at', 'is', null).execute();
      await trx.insertInto('audit_logs').values({ actor_user_id: user.id, action: 'consent.revoke', target_type: 'performer', target_id: id }).execute();
    });
  }
}
