import { randomUUID } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsUUID } from 'class-validator';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import sharp from 'sharp';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import { requireCreator } from '../performers/creator.js';
import { claimUpload } from '../performers/performers.controller.js';

export const PICTURES = { avatar: { column: 'avatar_key', width: 320, height: 320 }, banner: { column: 'banner_key', width: 1280, height: 360 } } as const;
export type PictureKind = keyof typeof PICTURES;

export class PictureDto {
  @IsUUID() uploadId: string;
}

export class PictureReportDto {
  @IsIn(['minor', 'no_consent', 'violence', 'spam', 'other']) reason: string;
}

const notFound = () => new Problem(404, 'not_found', 'Introuvable.');

function kindOf(value: string): PictureKind {
  if (value !== 'avatar' && value !== 'banner') throw notFound();
  return value;
}

/**
 * Photo de profil et bannière. Réservées aux créateurs vérifiés, comme les publications : un compte dont
 * on ne connaît pas l'identité ne montre aucune image aux autres.
 */
@Controller({ version: '1' })
export class PicturesController {
  constructor(@Inject(DB) private readonly db: Db, private readonly storage: Storage) {}

  private owner(username: string) {
    return this.db.selectFrom('user_profiles').innerJoin('users', 'users.id', 'user_profiles.user_id')
      .select(['users.id', 'avatar_key', 'banner_key', 'visibility'])
      .where(sql<string>`lower(username)`, '=', username.toLowerCase()).where('users.status', '=', 'active').executeTakeFirst();
  }

  /** Adresse stable, sans connexion : une balise image ne peut pas en présenter une. 204 quand il n'y en a pas. */
  @Public() @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get('pictures/:username/:kind')
  async show(@Param('username') username: string, @Param('kind') kind: string, @Res() res: FastifyReply) {
    const column = PICTURES[kindOf(kind)].column;
    const row = await this.owner(username);
    const key = row && row.visibility === 'public' ? row[column] : null;
    res.header('cache-control', 'public, max-age=600').header('x-content-type-options', 'nosniff');
    if (!key) return res.status(204).send();
    const file = await this.storage.read(key);
    res.header('content-type', 'image/jpeg');
    if (file.size) res.header('content-length', file.size);
    return res.send(file.stream);
  }

  @Put('profiles/me/pictures/:kind') @HttpCode(204)
  async set(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Body() dto: PictureDto) {
    const { column, width, height } = PICTURES[kindOf(kind)];
    await requireCreator(this.db, user.id);
    const source = await this.db.transaction().execute(async (trx) => {
      await claimUpload(trx, user.id, dto.uploadId, 'photo');
      return (await trx.selectFrom('uploads').select('storage_key').where('id', '=', dto.uploadId).executeTakeFirstOrThrow()).storage_key;
    });
    const key = `media/profiles/${randomUUID()}.jpg`;
    try {
      // Redressée, recadrée au format voulu et sans métadonnées (position, appareil).
      const image = await sharp(await buffer((await this.storage.read(source)).stream), { limitInputPixels: 50_000_000 })
        .rotate().resize(width, height, { fit: 'cover' }).flatten({ background: '#000' }).jpeg({ quality: 82 }).toBuffer();
      await this.storage.save(key, image);
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem(400, 'content_mismatch', 'Le contenu du fichier ne correspond pas à son type.');
    } finally {
      await this.storage.remove(source).catch(() => {});
    }
    const old = await this.db.selectFrom('user_profiles').select(['avatar_key', 'banner_key']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
    await this.db.updateTable('user_profiles').set({ [column]: key, updated_at: new Date() }).where('user_id', '=', user.id).execute();
    if (old[column]) await this.storage.remove(old[column]).catch(() => {});
  }

  @Delete('profiles/me/pictures/:kind') @HttpCode(204)
  async clear(@CurrentUser() user: AuthUser, @Param('kind') kind: string) {
    const column = PICTURES[kindOf(kind)].column;
    const old = await this.db.selectFrom('user_profiles').select(['avatar_key', 'banner_key']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
    await this.db.updateTable('user_profiles').set({ [column]: null, updated_at: new Date() }).where('user_id', '=', user.id).execute();
    if (old[column]) await this.storage.remove(old[column]).catch(() => {});
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('profiles/:username/picture-reports') @HttpCode(204)
  async report(@CurrentUser() user: AuthUser, @Param('username') username: string, @Body() dto: PictureReportDto) {
    const row = await this.owner(username);
    if (!row || row.id === user.id || (!row.avatar_key && !row.banner_key)) throw notFound();
    await this.db.insertInto('picture_reports').values({ user_id: row.id, reporter_user_id: user.id, reason: dto.reason }).onConflict((c) => c.doNothing()).execute();
  }
}
