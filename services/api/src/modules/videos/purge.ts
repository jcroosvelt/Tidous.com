import { sql } from 'kysely';
import type { Db } from '../../database/db.js';
import type { Storage } from '../../integrations/storage/storage.js';

/** Délai entre la suppression d'une publication par son auteur et l'effacement de ses fichiers. */
export const PURGE_DAYS = 30;

export const purgeDate = () => new Date(Date.now() + PURGE_DAYS * 86_400_000);

/**
 * Efface les fichiers des publications supprimées depuis PURGE_DAYS jours. Une publication signalée est gardée,
 * sauf si le signalement a été écarté. Les retraits par l'administration n'ont pas de date d'effacement.
 */
export async function purgeRemoved(db: Db, storage: Storage, limit = 25) {
  const due = await db.selectFrom('videos')
    .innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id').innerJoin('uploads', 'uploads.id', 'media_assets.upload_id')
    .select(['videos.id', 'media_assets.id as asset', 'uploads.storage_key', 'playback_key', 'preview_key', 'thumbnail_key'])
    .where('videos.purge_at', '<=', new Date()).where('videos.status', '=', 'removed')
    .where(sql<boolean>`NOT EXISTS (SELECT 1 FROM video_reports r WHERE r.video_id = videos.id AND r.status <> 'dismissed')`)
    .orderBy('videos.purge_at').limit(limit).execute();
  let purged = 0;
  for (const video of due) {
    try {
      if (video.storage_key.startsWith('bunny/')) {
        if (!storage.stream) continue;
        await storage.stream.remove(video.storage_key.slice(6));
      } else {
        for (const key of [video.storage_key, video.playback_key, video.preview_key, video.thumbnail_key]) if (key) await storage.remove(key);
      }
    } catch (error) {
      // Le stockage n'a pas répondu : la date reste, on réessaiera le lendemain.
      console.error('purge', video.id, error);
      continue;
    }
    await db.updateTable('media_assets').set({ playback_key: null, preview_key: null, thumbnail_key: null }).where('id', '=', video.asset).execute();
    await db.updateTable('videos').set({ purge_at: null }).where('id', '=', video.id).execute();
    purged++;
  }
  return purged;
}
