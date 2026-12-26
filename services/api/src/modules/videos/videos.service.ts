import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';

/** Lecture commune des vidéos : jointures et liens signés. */
@Injectable()
export class VideoQueries {
  constructor(@Inject(DB) private readonly db: Db, private readonly storage: Storage) {}

  base() {
    return this.db.selectFrom('videos')
      .innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id')
      .innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .innerJoin('user_profiles', 'user_profiles.user_id', 'creator_accounts.user_id')
      .innerJoin('video_categories', 'video_categories.id', 'videos.category_id')
      .select(['videos.id', 'videos.title', 'videos.description', 'videos.status', 'videos.visibility', 'videos.created_at', 'videos.published_at', 'videos.rejection_reason', 'videos.no_people',
        'creator_accounts.user_id as ownerId', 'user_profiles.username as author', 'video_categories.name as category', 'media_assets.duration_ms', 'media_assets.thumbnail_key', 'media_assets.playback_key', 'media_assets.preview_key'])
      .where('videos.deleted_at', 'is', null);
  }

  view(row: Awaited<ReturnType<ReturnType<VideoQueries['base']>['executeTakeFirstOrThrow']>>, withPlayback = false) {
    return {
      id: row.id, title: row.title, description: row.description, status: row.status, visibility: row.visibility,
      author: row.author, category: row.category, noPeople: row.no_people, rejectionReason: row.rejection_reason,
      durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
      createdAt: row.created_at, publishedAt: row.published_at,
      thumbnailUrl: row.thumbnail_key ? this.storage.signedUrl(row.thumbnail_key) : null,
      previewUrl: row.preview_key ? this.storage.signedUrl(row.preview_key) : null,
      // La vidéo entière n'est jamais liée sans connexion.
      ...(withPlayback && { playbackUrl: row.playback_key ? this.storage.signedUrl(row.playback_key) : null }),
    };
  }
}
