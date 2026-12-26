import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';

const run = promisify(execFile);
// Seuls des fichiers locaux peuvent être lus : un fichier piégé ne doit pas déclencher d'accès réseau.
const SAFE = ['-protocol_whitelist', 'file'];

/** Transcodage local avec ffmpeg, une vidéo à la fois. Bunny Stream le remplacera en production. */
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

  private async process(videoId: string) {
    const video = await this.db.selectFrom('videos').innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id')
      .innerJoin('uploads', 'uploads.id', 'media_assets.upload_id').select(['media_assets.id as asset', 'uploads.storage_key'])
      .where('videos.id', '=', videoId).where('videos.status', '=', 'processing').executeTakeFirst();
    if (!video) return;
    try {
      const source = this.storage.path(video.storage_key);
      const probe = JSON.parse((await run('ffprobe', ['-v', 'error', ...SAFE, '-print_format', 'json', '-show_streams', '-show_format', source])).stdout) as { streams: { codec_type: string; width?: number; height?: number }[]; format: { duration?: string } };
      const stream = probe.streams.find((s) => s.codec_type === 'video');
      const seconds = Number(probe.format.duration);
      if (!stream || !Number.isFinite(seconds) || seconds <= 0) throw new Error('aucune piste vidéo');
      const playback = `media/${videoId}/video.mp4`;
      const thumbnail = `media/${videoId}/vignette.jpg`;
      await mkdir(dirname(this.storage.path(playback)), { recursive: true });
      await run('ffmpeg', ['-v', 'error', '-y', ...SAFE, '-i', source, '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))',scale=trunc(iw/2)*2:trunc(ih/2)*2",
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-map_metadata', '-1', '-movflags', '+faststart', this.storage.path(playback)],
        { timeout: 3_600_000 });
      // Aperçu pour les visiteurs : 10 s au plus, et jamais plus du tiers de la vidéo.
      const preview = `media/${videoId}/apercu.mp4`;
      await run('ffmpeg', ['-v', 'error', '-y', ...SAFE, '-i', this.storage.path(playback), '-t', String(Math.min(10, seconds / 3)), '-vf', 'scale=trunc(iw/4)*2:trunc(ih/4)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-movflags', '+faststart', this.storage.path(preview)]);
      await run('ffmpeg', ['-v', 'error', '-y', ...SAFE, '-ss', String(Math.min(1, seconds / 2)), '-i', this.storage.path(playback), '-frames:v', '1', '-vf', 'scale=640:-2', this.storage.path(thumbnail)]);
      await this.db.updateTable('media_assets').set({ playback_key: playback, preview_key: preview, thumbnail_key: thumbnail, duration_ms: Math.round(seconds * 1000), width: stream.width ?? null, height: stream.height ?? null, processing_status: 'ready' }).where('id', '=', video.asset).execute();
      await this.db.updateTable('videos').set({ status: 'in_review' }).where('id', '=', videoId).where('status', '=', 'processing').execute();
    } catch (error) {
      await this.db.updateTable('media_assets').set({ processing_status: 'failed' }).where('id', '=', video.asset).execute();
      await this.db.updateTable('videos').set({ status: 'failed' }).where('id', '=', videoId).execute();
      throw error;
    }
  }
}
