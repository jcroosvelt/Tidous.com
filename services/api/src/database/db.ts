import { Kysely, PostgresDialect, type ColumnType, type Generated } from 'kysely';
import pg from 'pg';

type Time = ColumnType<Date, Date | string | undefined, Date | string>;
type Nullable<T> = ColumnType<T | null, T | null | undefined, T | null>;

export interface Database {
  app_releases: { id: Generated<string>; size_bytes: ColumnType<string, number, number>; notes: Generated<string>; version_code: Nullable<number>; version_name: Nullable<string>; sha256: Nullable<string>; created_by: Nullable<string>; created_at: Time; published_at: Nullable<Date>; url: Nullable<string> };
  app_release_parts: { release_id: string; n: number; data: Buffer };
  users: { id: Generated<string>; email: string; password_hash: string; date_of_birth: ColumnType<Date, string, string>; status: Generated<'active' | 'suspended' | 'deleted'>; email_verified_at: Nullable<Date>; created_at: Time; updated_at: Time; password_set: Generated<boolean> };
  user_identities: { provider: 'google'; subject: string; user_id: string; created_at: Time };
  user_profiles: { user_id: string; username: string; display_name: string; bio: Generated<string>; country_code: Nullable<string>; language: Generated<string>; visibility: Generated<'public' | 'private'>; avatar_key: Nullable<string>; banner_key: Nullable<string>; muted_notifications: Generated<string[]>; updated_at: Time };
  user_roles: { id: Generated<string>; user_id: string; role_key: Role; granted_by: Nullable<string> };
  sessions: { id: Generated<string>; user_id: string; refresh_token_hash: string; previous_token_hash: Nullable<string>; device_label: Nullable<string>; ip_hash: Nullable<string>; expires_at: Time; revoked_at: Nullable<Date>; created_at: Time; confirmed_at: Nullable<Date> };
  one_time_tokens: { token_hash: string; user_id: string; purpose: 'verify_email' | 'reset_password'; expires_at: Time; used_at: Nullable<Date> };
  user_blocks: { blocker_user_id: string; blocked_user_id: string };
  user_consents: { id: Generated<string>; user_id: string; kind: 'terms' | 'adult_content' | 'cookies_preferences' | 'cookies_analytics'; version: string; granted: boolean; ip_hash: Nullable<string> };
  uploads: { id: Generated<string>; owner_user_id: string; kind: 'video' | 'photo' | 'identity' | 'consent'; mime_type: string; size_bytes: ColumnType<string, number, number>; storage_key: string; status: Generated<'pending' | 'received' | 'used'>; created_at: Time };
  creator_accounts: { id: Generated<string>; user_id: string; status: Generated<'active' | 'suspended'>; sub_price_htg: ColumnType<string | null, number | null | undefined, number | null>; sub_price_usd: ColumnType<string | null, number | null | undefined, number | null>; call_price_htg: Nullable<number>; call_price_usd: Nullable<number>; call_minutes: Nullable<number>; accepts_requests: Generated<boolean> };
  platform_plans: { code: 'monthly' | 'annual'; months: number; price_htg: ColumnType<string | null, number | null, number | null>; price_usd: ColumnType<string | null, number | null, number | null> };
  entitlements: { id: Generated<string>; user_id: string; kind: 'platform' | 'creator' | 'post' | 'call'; used_at: Nullable<Date>; creator_id: Nullable<string>; video_id: Nullable<string>; ends_at: Nullable<Date>; source: 'admin' | 'payment'; granted_by: Nullable<string>; amount_usd: Nullable<number>; commission_bps: Nullable<number>; created_at: Time; minutes: Nullable<number> };
  creator_payouts: { id: Generated<string>; creator_id: string; period: ColumnType<Date, string, string>; sales: number; gross_usd: number; commission_usd: number; net_usd: number; net_htg: ColumnType<string | null, number | null, number | null>; method: PayoutMethod; reference: string; destination: Generated<string>; paid_by: string; paid_at: Generated<Date> };
  creator_payout_accounts: { creator_id: string; method: PayoutMethod; holder_name: string; account_number: string; detail: Nullable<string>; updated_at: ColumnType<Date, Date | undefined, Date> };
  media_assets: { id: Generated<string>; owner_user_id: string; upload_id: string; playback_key: Nullable<string>; preview_key: Nullable<string>; thumbnail_key: Nullable<string>; duration_ms: ColumnType<string | null, number | null | undefined, number | null>; width: Nullable<number>; height: Nullable<number>; processing_status: Generated<'processing' | 'ready' | 'failed'> };
  videos: { id: Generated<string>; creator_id: string; media_asset_id: string; title: string; description: Generated<string>; visibility: 'public' | 'private'; status: Generated<VideoStatus>; no_people: boolean; is_story: Generated<boolean>; is_reel: Generated<boolean>; comments_enabled: Generated<boolean>; group_id: Nullable<string>; kind: Generated<'video' | 'photo'>; access: Generated<'free' | 'subscribers' | 'paid'>; price_htg: ColumnType<string | null, number | null | undefined, number | null>; price_usd: ColumnType<string | null, number | null | undefined, number | null>; reviewed_by: Nullable<string>; reviewed_at: Nullable<Date>; rejection_reason: Nullable<string>; published_at: Nullable<Date>; created_at: Time; deleted_at: Nullable<Date>; request_id: Nullable<string>; publish_at: Nullable<Date>; purge_at: Nullable<Date> };
  video_performers: { video_id: string; performer_id: string };
  performers: { id: Generated<string>; declared_by: string; legal_name: string; date_of_birth: ColumnType<Date, string, string>; id_document_key: Nullable<string>; status: Generated<'pending' | 'verified' | 'rejected'>; verified_by: Nullable<string>; verified_at: Nullable<Date>; created_at: Time; is_self: Generated<boolean> };
  moderation_words: { word: string };
  video_reports: { id: Generated<string>; video_id: string; reporter_user_id: Nullable<string>; reason: string; details: Generated<string>; status: Generated<'open' | 'upheld' | 'dismissed'>; handled_by: Nullable<string>; handled_at: Nullable<Date>; created_at: Time };
  performer_consents: { id: Generated<string>; performer_id: string; document_key: string; scope: string; signed_at: Time; revoked_at: Nullable<Date> };
  video_reactions: { video_id: string; user_id: string; value: number };
  video_views: { video_id: string; user_id: string; created_at: Generated<Date> };
  video_comments: { id: Generated<string>; video_id: string; user_id: string; body: string; created_at: Generated<Date>; deleted_at: Nullable<Date>; parent_id: Nullable<string>; edited_at: Nullable<Date> };
  comment_likes: { comment_id: string; user_id: string };
  comment_reports: { id: Generated<string>; comment_id: string; reporter_user_id: string; reason: string; status: Generated<'open' | 'upheld' | 'dismissed'>; handled_by: Nullable<string>; handled_at: Nullable<Date>; created_at: Time };
  watch_history: { user_id: string; video_id: string; watched_at: Generated<Date>; position_s: Generated<number> };
  picture_reports: { id: Generated<string>; user_id: string; reporter_user_id: string; reason: string; status: Generated<'open' | 'upheld' | 'dismissed'>; handled_by: Nullable<string>; handled_at: Nullable<Date>; created_at: Generated<Date> };
  playlists: { id: Generated<string>; user_id: string; title: string; public: Generated<boolean>; created_at: Generated<Date> };
  playlist_items: { playlist_id: string; video_id: string; added_at: Generated<Date> };
  communication_sessions: { id: Generated<string>; type: 'video' | 'live'; entitlement_id: Nullable<string>; status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed'; created_by: string; peer_id: Nullable<string>; title: Nullable<string>; access: Generated<'free' | 'subscribers'>; performer_ids: Generated<string[]>; created_at: Generated<Date>; started_at: Nullable<Date>; ended_at: Nullable<Date> };
  live_bans: { session_id: string; user_id: string };
  live_reports: { id: Generated<string>; session_id: string; reporter_user_id: string; reason: string; status: Generated<'open' | 'upheld' | 'dismissed'>; handled_by: Nullable<string>; handled_at: Nullable<Date>; created_at: Generated<Date> };
  saved_videos: { user_id: string; video_id: string; created_at: Generated<Date> };
  follows: { follower_user_id: string; creator_user_id: string; created_at: Generated<Date> };
  conversations: { id: Generated<string>; user_a: string; user_b: string; updated_at: Time };
  device_keys: { user_id: string; device_id: string; public_key: string; created_at: Generated<Date> };
  key_backups: { user_id: string; salt: string; box: string; updated_at: Generated<Date> };
  message_audio: { id: Generated<string>; conversation_id: string; sender_id: string; data: string; created_at: Generated<Date> };
  messages: { id: Generated<string>; conversation_id: string; sender_id: string; body: string; created_at: Generated<Date>; read_at: Nullable<Date> };
  notifications: { id: Generated<string>; user_id: string; kind: string; actor_id: Nullable<string>; video_id: Nullable<string>; created_at: Generated<Date>; read_at: Nullable<Date>; pushed_at: Nullable<Date> };
  push_tokens: { token: string; user_id: string; session_id: string; language: string; discreet: Generated<boolean>; updated_at: ColumnType<Date, Date | undefined, Date> };
  web_push_subscriptions: { endpoint: string; p256dh: string; auth: string; user_id: string; session_id: string; language: string; updated_at: ColumnType<Date, Date | undefined, Date> };
  orders: { id: Generated<string>; buyer_user_id: string; kind: OrderKind; creator_id: Nullable<string>; video_id: Nullable<string>; months: Nullable<number>; amount_minor: ColumnType<string, number, number>; currency: 'USD' | 'HTG'; amount_usd: number; commission_bps: Nullable<number>; status: Generated<'pending' | 'succeeded' | 'failed' | 'canceled' | 'refunded' | 'disputed'>; provider: string; idempotency_key: string; entitlement_id: Nullable<string>; created_at: Generated<Date>; paid_at: Nullable<Date>; refunded_at: Nullable<Date>; subscription_id: Nullable<string>; minutes: Nullable<number>; request_id: Nullable<string>; method: Nullable<'moncash' | 'natcash' | 'card'>; payment_url: Nullable<string>; checked_at: Nullable<Date> };
  custom_requests: { id: Generated<string>; client_user_id: string; creator_id: string; details: string; status: Generated<'requested' | 'quoted' | 'declined' | 'canceled' | 'paid' | 'delivered' | 'refunded'>; price_usd: Nullable<number>; price_htg: Nullable<number>; due_days: Nullable<number>; paid_at: Nullable<Date>; delivered_at: Nullable<Date>; created_at: Generated<Date>; updated_at: Generated<Date> };
  message_reports: { id: Generated<string>; message_id: string; reporter_user_id: string; reason: string; excerpt: string; status: Generated<'open' | 'upheld' | 'dismissed'>; handled_by: Nullable<string>; handled_at: Nullable<Date>; created_at: Generated<Date> };
  subscriptions: { id: Generated<string>; user_id: string; kind: 'platform' | 'creator'; creator_id: Nullable<string>; months: number; amount_minor: ColumnType<string, number, number>; currency: 'USD' | 'HTG'; amount_usd: number; provider: string; status: Generated<'active' | 'past_due' | 'canceled' | 'ended'>; renews_at: Date; failures: Generated<number>; next_attempt_at: Nullable<Date>; created_at: Generated<Date> };
  payment_transactions: { id: Generated<string>; order_id: string; provider: string; provider_transaction_id: string; amount_minor: number; currency: string; status: 'succeeded' | 'failed' | 'refunded' | 'disputed'; created_at: Generated<Date>; updated_at: ColumnType<Date, Date | undefined, Date> };
  payment_webhook_events: { id: Generated<string>; provider: string; event_id: string; signature_valid: boolean; processing_status: Generated<'processed' | 'ignored' | 'error' | 'rejected'>; error_message: Nullable<string>; received_at: Generated<Date>; processed_at: Nullable<Date> };
  creator_ledger_entries: { id: Generated<string>; creator_id: string; order_id: Nullable<string>; entry_type: 'sale' | 'commission' | 'refund' | 'commission_refund'; amount_usd: number; created_at: Generated<Date> };
  platform_settings: { id: Generated<boolean>; commission_bps: Nullable<number>; htg_per_usd: Nullable<string> };
  creator_addresses: { creator_id: string; handle: Nullable<string>; domain: Nullable<string>; domain_token: Nullable<string>; domain_status: Generated<'none' | 'pending' | 'verified' | 'active'>; updated_at: Generated<Date> };
  rate_limits: { key: string; hits: number; expires_at: Date };
  support_messages: { id: Generated<string>; user_id: Nullable<string>; email: Nullable<string>; subject: 'account' | 'payment' | 'content' | 'privacy' | 'other'; body: string; reply: Nullable<string>; replied_at: Nullable<Date>; handled_by: Nullable<string>; closed_at: Nullable<Date>; created_at: Generated<Date> };
  audit_logs: { id: Generated<string>; actor_user_id: Nullable<string>; action: string; target_type: string; target_id: Nullable<string>; metadata_json: Generated<unknown>; ip_hash: Nullable<string>; created_at: Time };
}

export type VideoStatus = 'processing' | 'failed' | 'in_review' | 'published' | 'rejected' | 'removed';
export type Role = 'member' | 'creator' | 'moderator' | 'admin';
export type Db = Kysely<Database>;
export type OrderKind = 'custom' | 'platform' | 'creator' | 'post' | 'call';
export type PayoutMethod = 'moncash' | 'natcash' | 'bank' | 'western_union' | 'other';
export const DB = Symbol('DB');

export function createDb(connectionString: string): Db {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max: 10 }) }) });
}
