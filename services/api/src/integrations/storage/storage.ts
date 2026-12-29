import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable } from '@nestjs/common';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { BunnyFiles, BunnyStream } from './bunny.js';

export type FileKind = 'video' | 'photo' | 'identity';

/**
 * En ligne : les vidéos vont à Bunny Stream, les photos et pièces d'identité à Bunny Storage.
 * En développement et dans les tests : sur le disque local. Sans l'un ni l'autre, l'envoi répond 503.
 */
@Injectable()
export class Storage {
  readonly stream?: BunnyStream;
  readonly files?: BunnyFiles;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    if (config.bunnyStream) this.stream = new BunnyStream(config.bunnyStream);
    if (config.bunnyStorage) this.files = new BunnyFiles(config.bunnyStorage);
  }

  /** Échoue si aucun stockage ne peut recevoir ce type de fichier. */
  ensure(kind: FileKind) {
    if (kind === 'video') {
      if (this.stream) return;
      // Une vidéo ne se range pas dans Bunny Storage : elle demande Bunny Stream.
      if (this.files || !this.config.storageDir) throw new Problem(503, 'storage_not_configured', "L'envoi de vidéos n'est pas encore activé.");
    } else if (this.files) return;
    void this.root;
  }

  get root(): string {
    if (!this.config.storageDir) throw new Problem(503, 'storage_not_configured', "L'envoi de fichiers n'est pas encore activé.");
    return resolve(this.config.storageDir);
  }

  path(key: string): string {
    const full = resolve(this.root, key);
    if (!full.startsWith(this.root + sep)) throw new Problem(400, 'invalid_key', 'Fichier invalide.');
    return full;
  }

  /** Écrit exactement `size` octets et renvoie les premiers, pour vérifier le type. Un envoi interrompu est effacé. */
  async write(key: string, body: Readable, size: number): Promise<Buffer> {
    let head = Buffer.alloc(0);
    let received = 0;
    const count = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        if (head.length < 12) head = Buffer.concat([head, chunk.subarray(0, 12 - head.length)]);
        received += chunk.length;
        done(null, chunk);
      },
    });
    try {
      if (this.files) {
        // Le fichier passe en flux : rien n'est écrit sur le disque de l'hébergeur.
        // Si Bunny refuse, on coupe la lecture : sinon le transfert resterait bloqué.
        const sent = this.files.put(key, count, size).catch((error: Error) => {
          count.destroy(error);
          throw error;
        });
        await Promise.all([pipeline(body, count), sent]);
      } else {
        const target = this.path(key);
        await mkdir(dirname(target), { recursive: true });
        await pipeline(body, count, createWriteStream(target, { flags: 'w' }));
      }
      if (received !== size) throw new Error('size_mismatch');
    } catch (error) {
      await this.remove(key).catch(() => {});
      if (error instanceof Problem) throw error;
      throw new Problem(400, 'upload_failed', 'Fichier incomplet.');
    }
    return head;
  }

  /** Enregistre un fichier produit par le serveur. */
  async save(key: string, data: Buffer) {
    if (this.files) return this.files.put(key, data, data.length);
    const target = this.path(key);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async read(key: string): Promise<{ stream: Readable; size?: number }> {
    return this.files ? this.files.get(key) : { stream: createReadStream(this.path(key)) };
  }

  async remove(key: string) {
    if (this.files) return this.files.remove(key);
    await rm(this.path(key), { force: true });
  }

  /**
   * Lien à durée limitée. Pour un fichier complet, il porte le compte qui l'a demandé (traçable) et,
   * pour un téléchargement, une autorisation signée qu'on ne peut pas ajouter soi-même.
   */
  signedUrl(key: string, { seconds = 6 * 3600, viewer = '', download = false } = {}): string {
    const exp = Math.floor(Date.now() / 1000) + seconds;
    // Une vidéo hébergée chez Bunny Stream : « stream/<identifiant>/<fichier> », lien direct vers son CDN.
    if (key.startsWith('stream/')) {
      const [, guid = '', file = ''] = key.split('/');
      if (!this.stream) return '';
      if (file !== 'playlist.m3u8') return this.stream.url(guid, file, seconds);
      // La liste de lecture passe par le serveur, qui la réécrit avec des jetons limités.
      return `/v1/streams/${guid}/playlist.m3u8?exp=${exp}${viewer && `&u=${viewer}`}&sig=${this.sign(key, exp, viewer, false)}`;
    }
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
