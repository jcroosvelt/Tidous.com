import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import type { AuthUser } from '../../common/auth.guard.js';

export type VideoRow = Awaited<ReturnType<ReturnType<VideoQueries['base']>['executeTakeFirstOrThrow']>>;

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
        'creator_accounts.user_id as ownerId', 'user_profiles.username as author', 'video_categories.name as category', 'media_assets.duration_ms', 'media_assets.thumbnail_key', 'media_assets.playback_key', 'media_assets.preview_key', 'videos.kind', 'videos.access', 'videos.price_htg', 'videos.price_usd', 'videos.creator_id', 'creator_accounts.sub_price_htg', 'creator_accounts.sub_price_usd'])
      .where('videos.deleted_at', 'is', null);
  }

  /** Ce que [user] a le droit d'ouvrir parmi ces publications. */
  async unlocked(user: AuthUser | undefined, rows: { id: string; ownerId: string; access: string; creator_id: string }[]) {
    if (!user) return new Set<string>();
    const staff = user.roles.some((r) => r === 'admin' || r === 'moderator');
    const rights = await this.db.selectFrom('entitlements').select(['kind', 'creator_id', 'video_id']).where('user_id', '=', user.id)
      .where((eb) => eb.or([eb('ends_at', 'is', null), eb('ends_at', '>', new Date())])).execute();
    return new Set(rows.filter((row) => staff || row.ownerId === user.id || row.access === 'free'
      || rights.some((r) => (row.access === 'subscribers' && r.kind === 'creator' && r.creator_id === row.creator_id) || (row.access === 'paid' && r.kind === 'post' && r.video_id === row.id))).map((row) => row.id));
  }

  /** [open] : null pour un visiteur, sinon l'ensemble des publications ouvertes à l'utilisateur. */
  view(row: VideoRow, open: Set<string> | null, withPlayback = false) {
    const locked = open !== null && !open.has(row.id);
    const sign = (key: string | null) => (key ? this.storage.signedUrl(key) : null);
    const money = (value: string | null) => (value === null ? null : Number(value));
    // La vignette d'une photo la montrerait presque en entier : floutée si elle n'est pas ouverte.
    const thumbnail = row.kind === 'photo' && (open === null || locked) ? row.preview_key : row.thumbnail_key;
    return {
      id: row.id, kind: row.kind, title: row.title, description: row.description, status: row.status, visibility: row.visibility,
      author: row.author, category: row.category, noPeople: row.no_people, rejectionReason: row.rejection_reason,
      access: row.access, locked, priceHtg: money(row.price_htg), priceUsd: money(row.price_usd),
      subscriptionHtg: money(row.sub_price_htg), subscriptionUsd: money(row.sub_price_usd),
      durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
      createdAt: row.created_at, publishedAt: row.published_at,
      thumbnailUrl: sign(thumbnail),
      previewUrl: sign(row.preview_key),
      // Le fichier entier n'est lié que pour un compte connecté qui y a droit.
      ...(withPlayback && open !== null && !locked && { playbackUrl: sign(row.playback_key) }),
    };
  }
}
