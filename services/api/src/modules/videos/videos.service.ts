import { gourdes } from '../../database/money.js';
import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Problem } from '../../common/problem.js';
import { DB, type Db } from '../../database/db.js';
import { Storage } from '../../integrations/storage/storage.js';
import type { AuthUser } from '../../common/auth.guard.js';

export type VideoRow = Awaited<ReturnType<ReturnType<VideoQueries['base']>['executeTakeFirstOrThrow']>>;

export const STORY_MS = 24 * 3600 * 1000;

/** Lecture commune des vidéos : jointures et liens signés. */
/**
 * Met en ligne les publications traitées dont le créateur et toutes les personnes filmées ont une pièce vérifiée.
 * Personne ne les relit : l'administration intervient sur signalement. Un signalement automatique les retient.
 * Une publication programmée attend son heure.
 */
export async function publishReady(db: Db) {
  await sql`UPDATE videos v SET status = 'published', published_at = COALESCE(v.published_at, now())
    WHERE v.status = 'in_review' AND v.deleted_at IS NULL AND (v.publish_at IS NULL OR v.publish_at <= now())
      AND NOT EXISTS (SELECT 1 FROM video_performers vp JOIN performers p ON p.id = vp.performer_id WHERE vp.video_id = v.id AND p.status <> 'verified')
      AND NOT EXISTS (SELECT 1 FROM video_reports r WHERE r.video_id = v.id AND r.reason = 'keyword' AND r.status <> 'dismissed')
      AND EXISTS (SELECT 1 FROM performers p JOIN creator_accounts c ON c.user_id = p.declared_by WHERE c.id = v.creator_id AND p.is_self AND p.status = 'verified')`.execute(db);
}

/**
 * Met en ligne les publications dont l'heure est venue. Appelée à la consultation : sur un hébergement
 * à la demande, aucune minuterie ne tourne sans visiteurs.
 */
export async function publishDue(db: Db) {
  const due = await db.selectFrom('videos').select('id').where('status', '=', 'in_review').where('publish_at', '<=', new Date()).where('deleted_at', 'is', null).limit(1).executeTakeFirst();
  if (due) await publishReady(db);
}

@Injectable()
export class VideoQueries {
  constructor(@Inject(DB) private readonly db: Db, private readonly storage: Storage) {}

  base() {
    return this.db.selectFrom('videos')
      .innerJoin('media_assets', 'media_assets.id', 'videos.media_asset_id')
      .innerJoin('creator_accounts', 'creator_accounts.id', 'videos.creator_id')
      .innerJoin('user_profiles', 'user_profiles.user_id', 'creator_accounts.user_id')
      .select(['videos.id', 'videos.title', 'videos.description', 'videos.status', 'videos.visibility', 'videos.created_at', 'videos.published_at', 'videos.publish_at', 'videos.rejection_reason', 'videos.no_people',
        'creator_accounts.user_id as ownerId', 'user_profiles.username as author', 'media_assets.duration_ms', 'media_assets.width', 'media_assets.height', 'media_assets.thumbnail_key', 'media_assets.playback_key', 'media_assets.preview_key', 'videos.is_story', 'videos.group_id', 'videos.comments_enabled', 'videos.kind', 'videos.access', 'videos.price_usd', 'videos.price_htg as fixed_price_htg', 'videos.creator_id', 'creator_accounts.sub_price_usd'])
      .select([gourdes('videos.price_htg', 'videos.price_usd').as('price_htg'), gourdes('creator_accounts.sub_price_htg', 'creator_accounts.sub_price_usd').as('sub_price_htg')])
      .select([
        sql<string>`(SELECT count(*) FROM videos g WHERE g.group_id = videos.group_id AND g.status = 'published' AND g.deleted_at IS NULL)`.as('group_count'),
        sql<string>`(SELECT count(*) FROM video_reactions r WHERE r.video_id = videos.id AND r.value = 1)`.as('likes'),
        sql<string>`(SELECT count(*) FROM video_reactions r WHERE r.video_id = videos.id AND r.value = -1)`.as('dislikes'),
        sql<string>`(SELECT count(*) FROM video_views w WHERE w.video_id = videos.id)`.as('views'),
        sql<string>`(SELECT count(*) FROM video_comments c WHERE c.video_id = videos.id AND c.deleted_at IS NULL)`.as('comments'),
      ])
      .where('videos.deleted_at', 'is', null)
      // Un compte suspendu ne montre plus rien.
      .where(sql<boolean>`EXISTS (SELECT 1 FROM users u WHERE u.id = creator_accounts.user_id AND u.status = 'active')`);
  }

  async blocked(a: string, b: string) {
    const row = await this.db.selectFrom('user_blocks').select('blocker_user_id').where((eb) => eb.or([
      eb.and([eb('blocker_user_id', '=', a), eb('blocked_user_id', '=', b)]),
      eb.and([eb('blocker_user_id', '=', b), eb('blocked_user_id', '=', a)]),
    ])).executeTakeFirst();
    return Boolean(row);
  }

  /** La publication si [user] a le droit d'en voir la fiche, sinon une erreur. */
  async visible(user: AuthUser | undefined, id: string) {
    const row = await this.base().where('videos.id', '=', id).executeTakeFirst();
    const notFound = new Problem(404, 'video_not_found', 'Vidéo introuvable.');
    if (!row) throw notFound;
    const own = row.ownerId === user?.id;
    const staff = user?.roles.some((r) => r === 'admin' || r === 'moderator') ?? false;
    if (own || staff) return row;
    // Média d'une commande privée : le client seul, après la livraison.
    if (user && row.visibility === 'private' && row.status === 'published' && (await this.delivered(user.id, id))) return row;
    if (row.status !== 'published' || row.visibility !== 'public') throw notFound;
    if (row.is_story && row.published_at!.getTime() < Date.now() - STORY_MS) throw notFound;
    if (user && (await this.blocked(row.ownerId, user.id))) throw notFound;
    return row;
  }

  private async delivered(userId: string, videoId: string) {
    const row = await this.db.selectFrom('videos').innerJoin('custom_requests as r', 'r.id', 'videos.request_id').select('r.id')
      .where('videos.id', '=', videoId).where('r.client_user_id', '=', userId).where('r.status', '=', 'delivered').executeTakeFirst();
    return Boolean(row);
  }

  async myReaction(userId: string, videoId: string) {
    const row = await this.db.selectFrom('video_reactions').select('value').where('user_id', '=', userId).where('video_id', '=', videoId).executeTakeFirst();
    return row?.value ?? 0;
  }

  async addView(userId: string, videoId: string) {
    const result = await this.db.insertInto('video_views').values({ user_id: userId, video_id: videoId }).onConflict((c) => c.doNothing()).executeTakeFirst();
    return Number(result.numInsertedOrUpdatedRows ?? 0);
  }

  /** Ce que [user] a le droit d'ouvrir parmi ces publications. */
  async unlocked(user: AuthUser | undefined, rows: { id: string; ownerId: string; access: string; creator_id: string; group_id: string | null }[]) {
    if (!user) return new Set<string>();
    const staff = user.roles.some((r) => r === 'admin' || r === 'moderator');
    const rights = await this.db.selectFrom('entitlements').select(['kind', 'creator_id', 'video_id']).where('user_id', '=', user.id)
      .where((eb) => eb.or([eb('ends_at', 'is', null), eb('ends_at', '>', new Date())])).execute();
    // Acheter une publication à plusieurs médias les débloque tous.
    const bought = rights.flatMap((r) => (r.kind === 'post' && r.video_id ? [r.video_id] : []));
    const groups = new Set(bought.length ? (await this.db.selectFrom('videos').select('group_id').where('id', 'in', bought).execute()).map((v) => v.group_id).filter(Boolean) : []);
    return new Set(rows.filter((row) => staff || row.ownerId === user.id || row.access === 'free'
      || rights.some((r) => (row.access === 'subscribers' && r.kind === 'creator' && r.creator_id === row.creator_id) || (row.access === 'paid' && r.kind === 'post' && (r.video_id === row.id || (row.group_id !== null && groups.has(row.group_id)))))).map((row) => row.id));
  }

  /** Le temps de regarder, avec des pauses : deux fois la durée, dix minutes au moins. */
  private lifetime(row: VideoRow) {
    return Math.max(600, Math.ceil((Number(row.duration_ms ?? 0) / 1000) * 2));
  }

  /** Lien de téléchargement, valable deux minutes. */
  async downloadUrl(row: VideoRow, viewer: string) {
    let key = row.playback_key!;
    if (key.startsWith('stream/')) {
      // Bunny fournit un MP4 par définition, jusqu'à 720p (« MP4 fallback » à activer dans la bibliothèque).
      const guid = key.split('/')[1]!;
      const info = await this.storage.stream?.get(guid);
      const heights = (info?.availableResolutions ?? '').split(',').map((r) => Number.parseInt(r, 10)).filter((h) => h > 0 && h <= 720);
      if (!info?.hasMP4Fallback || !heights.length) throw new Problem(503, 'download_unavailable', "Le téléchargement de cette vidéo n'est pas disponible.");
      key = `stream/${guid}/play_${Math.max(...heights)}p.mp4`;
    }
    return this.storage.signedUrl(key, { viewer, download: true, seconds: 120 });
  }

  share(id: string) {
    return this.storage.shareToken(id);
  }

  readShare(token: string) {
    return this.storage.readShareToken(token);
  }

  /** [open] : null pour un visiteur, sinon l'ensemble des publications ouvertes à l'utilisateur. */
  view(row: VideoRow, open: Set<string> | null, viewer?: string) {
    const locked = open !== null && !open.has(row.id);
    const sign = (key: string | null) => (key ? this.storage.signedUrl(key) : null);
    const money = (value: string | null) => (value === null ? null : Number(value));
    // La vignette d'une photo la montrerait presque en entier : floutée si elle n'est pas ouverte.
    const thumbnail = row.kind === 'photo' && (open === null || locked) ? row.preview_key : row.thumbnail_key;
    return {
      id: row.id, groupCount: Math.max(1, Number(row.group_count)), isStory: row.is_story, commentsEnabled: row.comments_enabled, kind: row.kind, title: row.title, description: row.description, status: row.status, visibility: row.visibility,
      author: row.author, noPeople: row.no_people, rejectionReason: row.rejection_reason,
      likes: Number(row.likes), dislikes: Number(row.dislikes), views: Number(row.views), comments: Number(row.comments),
      access: row.access, locked, priceHtg: money(row.price_htg), priceUsd: money(row.price_usd), fixedPriceHtg: money(row.fixed_price_htg),
      subscriptionHtg: money(row.sub_price_htg), subscriptionUsd: money(row.sub_price_usd),
      durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
      createdAt: row.created_at, publishedAt: row.published_at,
      // Heure de mise en ligne demandée, tant qu'elle n'est pas passée.
      publishAt: row.publish_at && row.publish_at.getTime() > Date.now() ? row.publish_at : null,
      thumbnailUrl: sign(thumbnail),
      previewUrl: sign(row.preview_key),
      // Short : vidéo verticale de 90 secondes au plus, lue au format « reels ».
      short: row.kind === 'video' && (row.height ?? 0) > (row.width ?? 0) && Number(row.duration_ms ?? Infinity) <= 90_000,
      // Une vidéo de Bunny n'a ni logo ni pseudo incrustés : le lecteur les affiche.
      overlayAuthor: row.playback_key?.startsWith('stream/') ?? false,
      // Le fichier entier n'est lié que pour un compte connecté qui y a droit.
      ...(viewer && open !== null && !locked && row.playback_key && { playbackUrl: this.storage.signedUrl(row.playback_key, { viewer, seconds: this.lifetime(row) }) }),
    };
  }
}
