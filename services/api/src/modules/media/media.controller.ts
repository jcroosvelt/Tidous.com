import { requireCreator } from '../performers/creator.js';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Body, Controller, Get, Headers, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { matchesMime, Storage } from '../../integrations/storage/storage.js';

const MB = 1024 * 1024;
const documents = ['image/jpeg', 'image/png', 'application/pdf'];
export const RULES = {
  video: { mimes: ['video/mp4', 'video/quicktime', 'video/webm'], max: 500 * MB },
  photo: { mimes: ['image/jpeg', 'image/png'], max: 15 * MB },
  identity: { mimes: documents, max: 10 * MB },
};

// En ligne, les photos et pièces passent par la fonction d'hébergement, qui refuse plus de 4,5 Mo.
// Le site et l'application réduisent les images avant l'envoi.
const HOSTED_MAX = 4 * MB;
/** Pièces d'identité qu'un compte peut envoyer sur 24 heures : tout compte le peut, sans être créateur. */
const IDENTITY_PER_DAY = 12;
const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4' };

export class CreateUploadDto {
  @IsIn(Object.keys(RULES)) kind: keyof typeof RULES;
  @IsIn([...RULES.video.mimes, ...documents]) mime: string;
  @IsInt() @Min(1) @Max(RULES.video.max) size: number;
}

@Controller({ version: '1' })
export class MediaController {
  constructor(@Inject(DB) private readonly db: Db, private readonly storage: Storage) {}

  @Post('uploads')
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateUploadDto) {
    const rule = RULES[dto.kind];
    if (!rule.mimes.includes(dto.mime)) throw new Problem(400, 'unsupported_type', "Ce type de fichier n'est pas accepté.");
    const max = dto.kind !== 'video' && this.storage.files ? HOSTED_MAX : rule.max;
    if (dto.size > max) throw new Problem(400, 'too_large', `Fichier trop volumineux (maximum ${max / MB} Mo).`);
    if (dto.kind !== 'identity') await requireCreator(this.db, user.id);
    else {
      const { n } = await this.db.selectFrom('uploads').select((eb) => eb.fn.countAll().as('n')).where('owner_user_id', '=', user.id)
        .where('kind', '=', 'identity').where('created_at', '>', new Date(Date.now() - 86_400_000)).executeTakeFirstOrThrow();
      if (Number(n) >= IDENTITY_PER_DAY) throw new Problem(429, 'too_many_documents', 'Vous avez envoyé plusieurs pièces aujourd’hui. Réessayez demain.');
    }
    this.storage.ensure(dto.kind); // échoue tout de suite si aucun stockage n'est configuré
    if (dto.kind === 'video' && this.storage.stream) {
      // La vidéo va directement chez Bunny : le serveur ne voit passer que l'autorisation.
      const guid = await this.storage.stream.create(`tidous-${randomUUID()}`);
      const { id } = await this.db.insertInto('uploads').values({ owner_user_id: user.id, kind: dto.kind, mime_type: dto.mime, size_bytes: dto.size, storage_key: `bunny/${guid}` }).returning('id').executeTakeFirstOrThrow();
      return { id, tus: this.storage.stream.upload(guid) };
    }
    const folder = dto.kind === 'identity' ? 'private' : 'originals';
    const { id } = await this.db.insertInto('uploads').values({ owner_user_id: user.id, kind: dto.kind, mime_type: dto.mime, size_bytes: dto.size, storage_key: `${folder}/${randomUUID()}` }).returning('id').executeTakeFirstOrThrow();
    return { id, uploadUrl: `/v1/uploads/${id}/content` };
  }

  @Put('uploads/:id/content') @HttpCode(204)
  async content(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Headers('content-length') length: string, @Req() request: FastifyRequest) {
    // Pas de @Body() ici : la validation globale tenterait de recopier le flux et ferait tomber le processus.
    const body = request.body as Readable;
    const upload = await this.db.selectFrom('uploads').selectAll().where('id', '=', id).where('owner_user_id', '=', user.id).where('status', '=', 'pending').executeTakeFirst();
    if (!upload || upload.storage_key.startsWith('bunny/')) throw new Problem(404, 'upload_not_found', 'Envoi introuvable.');
    if (typeof body?.pipe !== 'function') throw new Problem(415, 'binary_required', 'Le fichier doit être envoyé en binaire.');
    // La longueur annoncée borne le flux : on refuse avant de lire quoi que ce soit.
    if (Number(length) !== Number(upload.size_bytes)) throw new Problem(400, 'upload_failed', 'Fichier différent de la taille annoncée.');
    const head = await this.storage.write(upload.storage_key, body, Number(upload.size_bytes));
    if (!matchesMime(head, upload.mime_type)) {
      await this.storage.remove(upload.storage_key).catch(() => {});
      throw new Problem(400, 'content_mismatch', 'Le contenu du fichier ne correspond pas à son type.');
    }
    await this.db.updateTable('uploads').set({ status: 'received' }).where('id', '=', id).execute();
  }

  /** Fin d'un envoi direct à Bunny Stream : on vérifie que la vidéo y est bien arrivée. */
  @Post('uploads/:id/complete') @HttpCode(204)
  async complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const upload = await this.db.selectFrom('uploads').select('storage_key').where('id', '=', id).where('owner_user_id', '=', user.id).where('status', '=', 'pending').executeTakeFirst();
    if (!upload?.storage_key.startsWith('bunny/') || !this.storage.stream) throw new Problem(404, 'upload_not_found', 'Envoi introuvable.');
    const video = await this.storage.stream.get(upload.storage_key.slice(6));
    if (!video || (video.status === 0 && !video.storageSize)) throw new Problem(409, 'upload_incomplete', "Le fichier n'est pas encore arrivé. Réessayez.");
    await this.db.updateTable('uploads').set({ status: 'received' }).where('id', '=', id).execute();
  }

  /** Liste de lecture d'une vidéo hébergée. Le lecteur ne présente pas de session : le lien signé en tient lieu. */
  @Public() @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get('streams/:guid/playlist.m3u8')
  async playlist(@Param('guid', ParseUUIDPipe) guid: string, @Query('exp') exp = '', @Query('sig') sig = '', @Query('u') viewer = '', @Res() res: FastifyReply) {
    if (!this.storage.verify(`stream/${guid}/playlist.m3u8`, exp, sig, viewer)) throw new Problem(403, 'invalid_link', 'Lien expiré ou invalide.');
    if (!this.storage.stream) throw new Problem(404, 'file_not_found', 'Fichier introuvable.');
    // Les liens de chaque définition expirent en même temps que celui-ci.
    const playlist = await this.storage.stream.playlist(guid, Math.max(1, Number(exp) - Math.floor(Date.now() / 1000)));
    return res.header('content-type', 'application/vnd.apple.mpegurl').header('cache-control', 'private, no-store').send(playlist);
  }

  /** Lecture par lien signé. Les pièces d'identité ne passent jamais par ici. */
  @Public() @Throttle({ default: { limit: 600, ttl: 60_000 } }) @Get('media')
  async media(@Query('key') key = '', @Query('exp') exp = '', @Query('sig') sig = '', @Query('u') viewer = '', @Query('dl') dl: string | undefined, @Req() req: FastifyRequest, @Res() res: FastifyReply) {
    const download = dl === '1';
    if (!key.startsWith('media/') || !this.storage.verify(key, exp, sig, viewer, download)) throw new Problem(403, 'invalid_link', 'Lien expiré ou invalide.');
    const full = /\/(video\.mp4|photo\.jpg)$/.test(key);
    // Un fichier complet n'est servi qu'au lecteur de Tidous : un lien collé dans la barre d'adresse ou
    // passé à un outil de téléchargement est refusé. Un outil qui imite le lecteur reste possible : seul
    // un DRM chez l'hébergeur vidéo le bloquerait.
    if (full && !download && req.headers['x-tidous-player'] !== '1') {
      const expected = key.endsWith('.mp4') ? ['video', 'audio'] : ['image', 'empty'];
      if (!expected.includes(String(req.headers['sec-fetch-dest'] ?? ''))) throw new Problem(403, 'player_only', 'Ce contenu se lit uniquement dans Tidous.');
    }
    if (download) res.header('content-disposition', `attachment; filename="tidous.${key.split('.').pop()}"`);
    res.header('cache-control', full ? 'private, no-store' : 'private, max-age=3600').header('x-content-type-options', 'nosniff');
    if (!this.storage.files) return res.sendFile(key, this.storage.root, { cacheControl: false });
    const file = await this.storage.files.get(key);
    res.header('content-type', TYPES[key.split('.').pop()!] ?? 'application/octet-stream');
    if (file.size) res.header('content-length', file.size);
    return res.send(file.stream);
  }
}
