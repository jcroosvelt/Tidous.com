import { Kysely, PostgresDialect, type ColumnType, type Generated } from 'kysely';
import pg from 'pg';

type Time = ColumnType<Date, Date | string | undefined, Date | string>;
type Nullable<T> = ColumnType<T | null, T | null | undefined, T | null>;

export interface Database {
  users: { id: Generated<string>; email: string; password_hash: string; date_of_birth: ColumnType<Date, string, string>; status: Generated<'active' | 'suspended' | 'deleted'>; email_verified_at: Nullable<Date>; created_at: Time; updated_at: Time };
  user_profiles: { user_id: string; username: string; display_name: string; bio: Generated<string>; country_code: Nullable<string>; language: Generated<string>; visibility: Generated<'public' | 'private'>; updated_at: Time };
  user_roles: { id: Generated<string>; user_id: string; role_key: Role; granted_by: Nullable<string> };
  sessions: { id: Generated<string>; user_id: string; refresh_token_hash: string; previous_token_hash: Nullable<string>; device_label: Nullable<string>; ip_hash: Nullable<string>; expires_at: Time; revoked_at: Nullable<Date>; created_at: Time };
  one_time_tokens: { token_hash: string; user_id: string; purpose: 'verify_email' | 'reset_password'; expires_at: Time; used_at: Nullable<Date> };
  user_blocks: { blocker_user_id: string; blocked_user_id: string };
  user_consents: { id: Generated<string>; user_id: string; kind: 'terms' | 'adult_content' | 'cookies_preferences' | 'cookies_analytics'; version: string; granted: boolean; ip_hash: Nullable<string> };
  audit_logs: { id: Generated<string>; actor_user_id: Nullable<string>; action: string; target_type: string; target_id: Nullable<string>; metadata_json: Generated<unknown>; ip_hash: Nullable<string>; created_at: Time };
}

export type Role = 'member' | 'creator' | 'moderator' | 'admin';
export type Db = Kysely<Database>;
export const DB = Symbol('DB');

export function createDb(connectionString: string): Db {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString, max: 10 }) }) });
}
