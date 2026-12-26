import { createHmac, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, open, rm, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable } from '@nestjs/common';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';

/**
 * Stockage sur disque local (développement et tests). En préproduction et production il n'est pas
 * disponible : l'envoi répond 503 tant que Bunny Storage n'est pas configuré.
 */
@Injectable()
export class Storage {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  get root(): string {
    if (!this.config.storageDir) throw new Problem(503, 'storage_not_configured', "L'envoi de fichiers n'est pas encore activé.");
    return resolve(this.config.storageDir);
  }

  path(key: string): string {
    const full = resolve(this.root, key);
    if (!full.startsWith(this.root + sep)) throw new Problem(400, 'invalid_key', 'Fichier invalide.');
    return full;
  }

  /** Écrit exactement `size` octets ; un envoi interrompu est effacé. */
  async write(key: string, body: Readable, size: number) {
    const target = this.path(key);
    await mkdir(dirname(target), { recursive: true });
    try {
      await pipeline(body, createWriteStream(target, { flags: 'w' }));
      if ((await stat(target)).size !== size) throw new Error('size_mismatch');
    } catch {
      await rm(target, { force: true });
      throw new Problem(400, 'upload_failed', 'Fichier incomplet.');
    }
  }

  async head(key: string): Promise<Buffer> {
    const file = await open(this.path(key), 'r');
    try {
      const { buffer } = await file.read(Buffer.alloc(12), 0, 12, 0);
      return buffer;
    } finally {
      await file.close();
    }
  }

  remove(key: string) {
    return rm(this.path(key), { force: true });
  }

  /**
   * Lien à durée limitée. Pour un fichier complet, il porte le compte qui l'a demandé (traçable) et,
   * pour un téléchargement, une autorisation signée qu'on ne peut pas ajouter soi-même.
   */
  signedUrl(key: string, { seconds = 6 * 3600, viewer = '', download = false } = {}): string {
    const exp = Math.floor(Date.now() / 1000) + seconds;
    const extra = `${viewer && `&u=${viewer}`}${download ? '&dl=1' : ''}`;
    return `/v1/media?key=${encodeURIComponent(key)}&exp=${exp}${extra}&sig=${this.sign(key, exp, viewer, download)}`;
  }

  verify(key: string, exp: string, sig: string, viewer = '', download = false): boolean {
    const expected = Buffer.from(this.sign(key, Number(exp), viewer, download));
    const given = Buffer.from(sig);
    return Number(exp) > Date.now() / 1000 && given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** Jeton d'un lien de partage, valable une heure. */
  shareToken(videoId: string): { token: string; expiresAt: Date } {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return { token: `${videoId}.${exp}.${this.sign(`share:${videoId}`, exp, '', false)}`, expiresAt: new Date(exp * 1000) };
  }

  /** La publication visée, ou null si le lien est faux ou expiré. */
  readShareToken(token: string): string | null {
    const [id = '', exp = '', sig = ''] = token.split('.');
    return this.verify(`share:${id}`, exp, sig) ? id : null;
  }

  private sign(key: string, exp: number, viewer: string, download: boolean) {
    return createHmac('sha256', this.config.jwtSecret).update(`media:${key}:${exp}:${viewer}:${download ? 1 : 0}`).digest('base64url');
  }
}

export function matchesMime(head: Buffer, mime: string): boolean {
  const hex = head.toString('hex');
  switch (mime) {
    case 'video/mp4':
    case 'video/quicktime':
      return head.subarray(4, 8).toString() === 'ftyp';
    case 'video/webm':
      return hex.startsWith('1a45dfa3');
    case 'image/jpeg':
      return hex.startsWith('ffd8ff');
    case 'image/png':
      return hex.startsWith('89504e470d0a1a0a');
    case 'application/pdf':
      return head.subarray(0, 4).toString() === '%PDF';
    default:
      return false;
  }
}
