import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import { publishReady } from './videos.service.js';
import { brandPhoto } from './photo.js';

const run = promisify(execFile);
const LOGO = fileURLToPath(new URL('../../../assets/watermark.png', import.meta.url));
const FONT = fileURLToPath(new URL('../../../assets/pseudo.ttf', import.meta.url));
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * Réduit à `max` sur le grand côté, incruste le logo Tidous en haut à droite et le pseudo du créateur à droite :
 * en bas sur une photo, au milieu sur une vidéo (le bas est couvert par les commandes du lecteur).
 */
function branded(width: number, height: number, max: number, author: string, y: 'bottom' | 'middle') {
  const ratio = Math.min(1, max / Math.max(width, height));
  const w = even(width * ratio), h = even(height * ratio);
  const logo = even(Math.min(w * 0.15, Math.max(w, h) * 0.11));
  const margin = even(w * 0.025);
  // 8 pt sur un téléphone, où l'image occupe environ 360 points de large.
  const size = Math.max(8, Math.round((w * 8) / 360));
  // Un pseudo ne contient que des lettres, chiffres et « _ » : rien à échapper dans le filtre.
  const name = author.replace(/[^a-zA-Z0-9_]/g, '');
  return `[0:v]scale=${w}:${h}[v];[1:v]scale=${logo}:-1,format=rgba,colorchannelmixer=aa=0.85[l];[v][l]overlay=W-w-${margin}:${margin},` +
    `drawtext=fontfile='${FONT}':text='@${name}':fontsize=${size}:fontcolor=white@0.9:shadowcolor=black@0.6:shadowx=1:shadowy=1:x=w-tw-${margin}:y=${y === 'bottom' ? `h-th-${margin}` : '(h-th)/2'}`;
}
// Seuls des fichiers locaux peuvent être lus : un fichier piégé ne doit pas déclencher d'accès réseau.
const SAFE = ['-protocol_whitelist', 'file'];

interface Probe {
  streams: { codec_type: string; width?: number; height?: number; side_data_list?: { rotation?: number }[] }[];
  format: { duration?: string };
}

/** Une story ne dépasse pas deux minutes (une seconde de marge pour les arrondis). */
const STORY_SECONDS = 121;
// Une seconde de marge : la durée lue dépasse souvent de quelques images.
const REEL_SECONDS = 91;
const TOO_LONG_REEL = 'Un reel dure 90 secondes au maximum.';

/**
 * En ligne : les vidéos sont encodées par Bunny Stream, dont on relève l'avancement, et les photos
 * sont préparées ici avec sharp. En développement : ffmpeg, une publication à la fois.
 */
@Injectable()
export class Processor implements OnModuleInit {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly logger = new Logger('VIDEO');

  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly storage: Storage) {}

  async onModuleInit() {
    if (!this.config.storageDir) return;
    // Reprend les traitements interrompus par un redémarrage.
    const pending = await this.db.selectFrom('videos').select('id').where('status', '=', 'processing').execute().catch(() => []);
    for (const { id } of pending) this.enqueue(id);
  }

  enqueue(videoId: string) {
    this.queue = this.queue.then(() => this.process(videoId)).catch((e) => this.logger.error(`${videoId}: ${(e as Error).message}`));
  }

  idle() {
    return this.queue;
  }

  /** Lance le traitement. Chez l'hébergeur rien ne continue après la réponse : en ligne, on attend. */
  async submit(videoId: string) {
    if (!this.storage.stream && !this.storage.files) return this.enqueue(videoId);
    await this.process(videoId).catch((e) => this.logger.error(`${videoId}: ${(e as Error).message}`));
  }

  /** Reprend un traitement en échec à partir du fichier déjà reçu, sans le renvoyer. */
  async retry(videoId: string) {
    const video = await this.db.selectFrom('videos').innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id').innerJoin('uploads', 'uploads.id', 'media_assets.upload_id')
      .select(['media_assets.id as asset', 'uploads.storage_key']).where('videos.id', '=', videoId).where('videos.status', '=', 'failed').executeTakeFirst();
    if (!video) throw new Problem(409, 'not_failed', 'Cette publication n’est pas en échec.');
    const bunny = video.storage_key.startsWith('bunny/');
    if (bunny) {
      // Bunny refuse quand le fichier n'est pas arrivé en entier : il faut alors publier de nouveau.
      const accepted = await this.storage.stream?.reencode(video.storage_key.slice(6)).catch(() => false);
      if (!accepted) throw new Problem(409, 'retry_impossible', 'La relance a échoué. Réessayez plus tard ; si cela persiste, publiez de nouveau le fichier.');
    }
    await this.db.updateTable('media_assets').set({ processing_status: 'processing' }).where('id', '=', video.asset).execute();
    await this.db.updateTable('videos').set({ status: 'processing' }).where('id', '=', videoId).where('status', '=', 'failed').execute();
    if (!bunny) await this.submit(videoId);
  }

  /** Relève chez Bunny l'état des vidéos en cours d'encodage parmi [ids] ; sans liste, les plus anciennes. */
  async refresh(ids?: string[]) {
    if (!this.storage.stream || ids?.length === 0) return;
    let query = this.db.selectFrom('videos').innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id').innerJoin('uploads', 'uploads.id', 'media_assets.upload_id')
      .select('videos.id').where('videos.status', '=', 'processing').where('uploads.storage_key', 'like', 'bunny/%').orderBy('videos.created_at').limit(20);
    if (ids) query = query.where('videos.id', 'in', ids);
    for (const { id } of await query.execute()) await this.process(id).catch((e) => this.logger.error(`${id}: ${(e as Error).message}`));
  }

  /** Bunny signale une vidéo : on ne croit pas le message, on redemande son état à Bunny. */
  async notified(guid: string) {
    const row = await this.db.selectFrom('videos').innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id').innerJoin('uploads', 'uploads.id', 'media_assets.upload_id')
      .select('videos.id').where('uploads.storage_key', '=', `bunny/${guid}`).executeTakeFirst();
    if (row) await this.refresh([row.id]);
  }

  private async encoded(videoId: string, asset: string, guid: string, story: boolean, reel: boolean) {
    // Une panne de Bunny ne condamne pas la vidéo : elle reste « en traitement ».
    const info = await this.storage.stream!.get(guid);
    if (!info || info.status === 5 || info.status === 6) return this.fail(videoId, asset);
    if (info.encodeProgress < 100 || !info.availableResolutions || !(info.length > 0)) return;
    if (story && info.length > STORY_SECONDS) return this.fail(videoId, asset, 'Une story dure 2 minutes au maximum.');
    if (reel && info.length > REEL_SECONDS) return this.fail(videoId, asset, TOO_LONG_REEL);
    const turned = Math.abs(info.rotation ?? 0) % 180 === 90;
    const [width, height] = turned ? [info.height, info.width] : [info.width, info.height];
    const file = (name: string) => `stream/${guid}/${name}`;
    await this.db.updateTable('media_assets').set({
      playback_key: file('playlist.m3u8'), preview_key: file('preview.webp'), thumbnail_key: file(info.thumbnailFileName || 'thumbnail.jpg'),
      duration_ms: info.length * 1000, width, height, processing_status: 'ready',
    }).where('id', '=', asset).execute();
    await this.ready(videoId);
  }

  private async ready(videoId: string) {
    await this.db.updateTable('videos').set({ status: 'in_review' }).where('id', '=', videoId).where('status', '=', 'processing').execute();
    await publishReady(this.db);
  }

  private async fail(videoId: string, asset: string, reason?: string) {
    await this.db.updateTable('media_assets').set({ processing_status: 'failed' }).where('id', '=', asset).execute();
    await this.db.updateTable('videos').set(reason ? { status: 'rejected', rejection_reason: reason } : { status: 'failed' }).where('id', '=', videoId).where('status', '=', 'processing').execute();
  }

  private async process(videoId: string) {
    const video = await this.db.selectFrom('videos').innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id')
      .innerJoin('uploads', 'uploads.id', 'media_assets.upload_id').innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id').innerJoin('user_profiles', 'user_profiles.user_id', 'creator_accounts.user_id')
      .select(['media_assets.id as asset', 'uploads.storage_key', 'videos.kind', 'videos.is_story', 'videos.is_reel', 'user_profiles.username as author'])
      .where('videos.id', '=', videoId).where('videos.status', '=', 'processing').executeTakeFirst();
    if (!video) return;
    if (video.storage_key.startsWith('bunny/')) {
      if (this.storage.stream) await this.encoded(videoId, video.asset, video.storage_key.slice(6), video.is_story, video.is_reel);
      return;
    }
    if (this.storage.files && video.kind === 'photo') {
      try {
        const source = await buffer((await this.storage.read(video.storage_key)).stream);
        const { width, height, ...files } = await brandPhoto(source, video.author);
        const file = (name: string) => `media/${videoId}/${name}`;
        await this.storage.save(file('photo.jpg'), files.photo);
        await this.storage.save(file('vignette.jpg'), files.thumbnail);
        await this.storage.save(file('apercu.jpg'), files.preview);
        await this.db.updateTable('media_assets').set({ playback_key: file('photo.jpg'), preview_key: file('apercu.jpg'), thumbnail_key: file('vignette.jpg'), width, height, processing_status: 'ready' }).where('id', '=', video.asset).execute();
        await this.ready(videoId);
      } catch (error) {
        await this.fail(videoId, video.asset);
        throw error;
      }
      return;
    }
    try {
      const source = this.storage.path(video.storage_key);
      const probe = JSON.parse((await run('ffprobe', ['-v', 'error', ...SAFE, '-print_format', 'json', '-show_streams', '-show_format', source])).stdout) as Probe;
      const stream = probe.streams.find((s) => s.codec_type === 'video');
      if (!stream?.width || !stream.height) throw new Error('aucune image');
      // ffmpeg redresse les vidéos tournées au téléphone : on calcule avec les dimensions redressées.
      const turned = Math.abs(stream.side_data_list?.find((d) => d.rotation)?.rotation ?? 0) % 180 === 90;
      const [width, height] = turned ? [stream.height, stream.width] : [stream.width, stream.height];
      const file = (name: string) => `media/${videoId}/${name}`;
      const out = (name: string) => this.storage.path(file(name));
      await mkdir(dirname(out('x')), { recursive: true });
      const ffmpeg = (args: string[]) => run('ffmpeg', ['-v', 'error', '-y', ...SAFE, ...args], { timeout: 3_600_000 });
      let media: { playback_key: string; preview_key: string; duration_ms: number | null };
      if (video.kind === 'photo') {
        await ffmpeg(['-i', source, '-i', LOGO, '-filter_complex', branded(width, height, 1600, video.author, 'bottom'), '-frames:v', '1', '-map_metadata', '-1', out('photo.jpg')]);
        await ffmpeg(['-i', out('photo.jpg'), '-frames:v', '1', '-vf', 'scale=640:-2', out('vignette.jpg')]);
        // Version floutée pour les contenus verrouillés.
        await ffmpeg(['-i', out('vignette.jpg'), '-frames:v', '1', '-vf', 'scale=320:-2,boxblur=14:2', out('apercu.jpg')]);
        media = { playback_key: file('photo.jpg'), preview_key: file('apercu.jpg'), duration_ms: null };
      } else {
        const seconds = Number(probe.format.duration);
        if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('durée inconnue');
        if (video.is_reel && seconds > REEL_SECONDS) return this.fail(videoId, video.asset, TOO_LONG_REEL);
        await ffmpeg(['-i', source, '-i', LOGO, '-filter_complex', branded(width, height, 1280, video.author, 'middle'), '-map', '0:a:0?', ...(video.is_story ? ['-t', '120'] : []),
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-map_metadata', '-1', '-movflags', '+faststart', out('video.mp4')]);
        // Aperçu : 10 s au plus, et jamais plus du tiers de la vidéo. Il hérite du logo.
        await ffmpeg(['-i', out('video.mp4'), '-t', String(Math.min(10, seconds / 3)), '-vf', 'scale=trunc(iw/4)*2:trunc(ih/4)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-movflags', '+faststart', out('apercu.mp4')]);
        await ffmpeg(['-ss', String(Math.min(1, seconds / 2)), '-i', out('video.mp4'), '-frames:v', '1', '-vf', 'scale=640:-2', out('vignette.jpg')]);
        media = { playback_key: file('video.mp4'), preview_key: file('apercu.mp4'), duration_ms: Math.round((video.is_story ? Math.min(seconds, 120) : seconds) * 1000) };
      }
      await this.db.updateTable('media_assets').set({ ...media, thumbnail_key: file('vignette.jpg'), width, height, processing_status: 'ready' }).where('id', '=', video.asset).execute();
      await this.ready(videoId);
    } catch (error) {
      await this.fail(videoId, video.asset);
      throw error;
    }
  }
}
