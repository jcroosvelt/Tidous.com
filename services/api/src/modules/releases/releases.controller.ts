import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { FastifyRequest } from 'fastify';
import { sql } from 'kysely';
import { CurrentUser, Public, Roles, Sensitive, type AuthUser } from '../../common/auth.guard.js';
import { Trim } from '../../common/input.js';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { Push } from '../push/push.service.js';
import { inspectApk } from './apk.js';
import { GithubReleases } from './github.js';

/** L'hébergeur refuse plus de 4,5 Mo par demande : l'APK arrive en morceaux, puis part en entier sur GitHub. */
export const PART = 4 * 1024 * 1024;
const MAX_SIZE = 200 * 1024 * 1024;
const APP_ID = 'com.tidous.app';

const parts = (size: number) => Math.ceil(size / PART);

export class CreateReleaseDto {
  @IsInt() @Min(1) @Max(MAX_SIZE) size: number;
  @IsOptional() @Trim() @IsString() @MaxLength(500) notes?: string;
}

@Controller({ version: '1' })
export class ReleasesController {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly github: GithubReleases, private readonly push: Push) {}

  private published() {
    return this.db.selectFrom('app_releases').select(['id', 'version_code', 'version_name', 'size_bytes', 'sha256', 'url', 'notes', 'published_at']).where('published_at', 'is not', null).orderBy('version_code', 'desc');
  }

  private view(r: { id: string; version_code: number | null; version_name: string | null; size_bytes: string | number; sha256: string | null; url: string | null; notes: string; published_at: Date | null }) {
    const size = Number(r.size_bytes);
    return { id: r.id, versionCode: r.version_code, versionName: r.version_name, size, sha256: r.sha256, notes: r.notes, publishedAt: r.published_at, url: r.url };
  }

  /** La version à installer : lue par le site et par l'application, avec ou sans compte. */
  @Public() @Get('app/release')
  async latest() {
    const release = await this.published().limit(1).executeTakeFirst();
    return { release: release ? this.view(release) : null };
  }

  @Roles('admin') @Get('admin/releases')
  async list() {
    return { items: (await this.published().limit(20).execute()).map((r) => this.view(r)) };
  }

  @Roles('admin') @Post('admin/releases')
  async create(@CurrentUser() admin: AuthUser, @Body() dto: CreateReleaseDto) {
    this.github.ensure(); // inutile d'envoyer un fichier qui ne pourrait pas être publié
    // Un envoi abandonné ne garde rien.
    await this.db.deleteFrom('app_releases').where('published_at', 'is', null).execute();
    const { id } = await this.db.insertInto('app_releases').values({ size_bytes: dto.size, notes: dto.notes ?? '', created_by: admin.id }).returning('id').executeTakeFirstOrThrow();
    return { id, parts: parts(dto.size), partSize: PART };
  }

  @Roles('admin') @Put('admin/releases/:id/parts/:n') @HttpCode(204)
  async send(@Param('id', ParseUUIDPipe) id: string, @Param('n', ParseIntPipe) n: number, @Headers('content-length') length: string, @Req() request: FastifyRequest) {
    const body = request.body as Readable;
    const release = await this.pending(id);
    const size = Number(release.size_bytes);
    if (n < 0 || n >= parts(size)) throw new Problem(404, 'file_not_found', 'Fichier introuvable.');
    if (typeof body?.pipe !== 'function') throw new Problem(415, 'binary_required', 'Le fichier doit être envoyé en binaire.');
    const expected = Math.min(PART, size - n * PART);
    const chunks: Buffer[] = [];
    let received = 0;
    if (Number(length) === expected) {
      for await (const chunk of body) {
        if ((received += (chunk as Buffer).length) > expected) break;
        chunks.push(chunk as Buffer);
      }
    }
    if (received !== expected) throw new Problem(400, 'upload_failed', 'Fichier différent de la taille annoncée.');
    const data = Buffer.concat(chunks);
    await this.db.insertInto('app_release_parts').values({ release_id: id, n, data }).onConflict((c) => c.columns(['release_id', 'n']).doUpdateSet({ data })).execute();
  }

  /** Vérifie le fichier reçu, le publie et prévient les utilisateurs de l'application. */
  @Roles('admin') @Sensitive() @Post('admin/releases/:id/publish')
  async publish(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const release = await this.pending(id);
    const size = Number(release.size_bytes);
    const apk = await this.assemble(id, size);
    const info = apk && inspectApk(apk);
    if (!apk || !info) throw new Problem(400, 'invalid_apk', 'Ce fichier n’est pas un APK complet et signé.');
    if (info.packageName !== APP_ID) throw new Problem(400, 'wrong_app', 'Cet APK n’est pas celui de Tidous.');
    if (info.certSha256 !== this.config.apkCertSha256) throw new Problem(400, 'wrong_signature', 'Cet APK n’est pas signé avec la clé de Tidous.');
    const last = await this.published().limit(1).executeTakeFirst();
    if (last && info.versionCode <= last.version_code!) throw new Problem(409, 'old_version', 'Une version égale ou plus récente est déjà publiée.');
    const url = await this.github.publish(info.versionCode, info.versionName, apk, release.notes);
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('app_release_parts').where('release_id', '=', id).execute();
      await trx.updateTable('app_releases').set({ version_code: info.versionCode, version_name: info.versionName, sha256: createHash('sha256').update(apk).digest('hex'), url, published_at: new Date() }).where('id', '=', id).execute();
      // Un seul avis de mise à jour par personne : le nouveau remplace l'ancien.
      await trx.deleteFrom('notifications').where('kind', '=', 'app_update').execute();
      await sql`INSERT INTO notifications (user_id, kind) SELECT DISTINCT user_id, 'app_update' FROM push_tokens`.execute(trx);
      await trx.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'release.publish', target_type: 'app_release', target_id: id, metadata_json: JSON.stringify({ version: info.versionName, code: info.versionCode }) }).execute();
    });
    // Une seule version reste en ligne : les précédentes sont supprimées.
    await this.db.deleteFrom('app_releases').where('id', '<>', id).where('published_at', 'is not', null).execute();
    await this.github.keepOnly(info.versionCode).catch((error) => console.error('ancienne version non supprimée de GitHub', error));
    await this.push.flush();
    return this.view(await this.published().where('id', '=', id).executeTakeFirstOrThrow());
  }

  /** Retire la version proposée (un mauvais fichier, par exemple). */
  @Roles('admin') @Sensitive() @Delete('admin/releases/:id') @HttpCode(204)
  async remove(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const release = await this.db.selectFrom('app_releases').select(['id', 'version_code']).where('id', '=', id).executeTakeFirst();
    if (!release) throw new Problem(404, 'file_not_found', 'Fichier introuvable.');
    if (release.version_code !== null) await this.github.remove(release.version_code);
    await this.db.deleteFrom('app_releases').where('id', '=', id).execute();
    await this.db.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'release.remove', target_type: 'app_release', target_id: id }).execute();
  }

  private async pending(id: string) {
    const release = await this.db.selectFrom('app_releases').select(['id', 'size_bytes', 'notes']).where('id', '=', id).where('published_at', 'is', null).executeTakeFirst();
    if (!release) throw new Problem(404, 'upload_not_found', 'Envoi introuvable.');
    return release;
  }

  /** Null s'il manque un morceau. */
  private async assemble(id: string, size: number): Promise<Buffer | null> {
    const rows = await this.db.selectFrom('app_release_parts').select('data').where('release_id', '=', id).orderBy('n').execute();
    const apk = Buffer.concat(rows.map((r) => r.data));
    return rows.length === parts(size) && apk.length === size ? apk : null;
  }
}
