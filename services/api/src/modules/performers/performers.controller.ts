import { Omittable, Trim } from '../../common/input.js';
import { Body, Controller, Get, Inject, Post } from '@nestjs/common';
import { IsBoolean, IsDateString, IsString, IsUUID, Length, Matches } from 'class-validator';
import { CurrentUser, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { isAdult } from '../auth/age.js';

export class CreatePerformerDto {
  @Trim() @IsString() @Length(2, 120) legalName: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dateOfBirth: string;
  @IsUUID() identityUploadId: string;
  /** La pièce du créateur lui-même : elle n'est demandée qu'une fois. */
  @Omittable() @IsBoolean() self?: boolean;
}

export async function claimUpload(trx: Db, userId: string, uploadId: string, kind: 'video' | 'photo' | 'identity') {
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
      if (dto.self) {
        const existing = await trx.selectFrom('performers').select('id').where('declared_by', '=', user.id).where('is_self', '=', true).where('status', '<>', 'rejected').executeTakeFirst();
        if (existing) throw new Problem(409, 'identity_already_sent', 'Votre pièce a déjà été envoyée.');
      }
      const identity = await claimUpload(trx, user.id, dto.identityUploadId, 'identity');
      return trx.insertInto('performers').values({ declared_by: user.id, legal_name: dto.legalName.trim(), date_of_birth: dto.dateOfBirth, id_document_key: identity, is_self: dto.self ?? false }).returning(['id', 'status']).executeTakeFirstOrThrow();
    });
  }

  /** Seules les personnes déclarées par l'utilisateur lui-même sont visibles. */
  @Get()
  async mine(@CurrentUser() user: AuthUser) {
    const items = await this.db.selectFrom('performers').select(['id', 'legal_name as legalName', 'status', 'is_self as isSelf']).where('declared_by', '=', user.id).orderBy('created_at').limit(200).execute();
    return { items };
  }
}
