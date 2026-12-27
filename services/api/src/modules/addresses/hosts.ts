import { sql } from 'kysely';
import type { Config } from '../../config/env.js';
import type { Db } from '../../database/db.js';

export const DEFAULT_CREATOR_DOMAIN = 'tidous.com';

export const baseDomain = (config: Config) => config.creatorDomain ?? DEFAULT_CREATOR_DOMAIN;

/**
 * Domaine à donner aux cookies pour que la connexion suive d'une adresse à l'autre : « tidous.com » et ses
 * sous-domaines, qui sont le même site. Rien ailleurs : un navigateur ne partage pas entre deux domaines.
 */
export function sharedCookieDomain(config: Config, origin: string | undefined): string | undefined {
  const base = config.creatorDomain;
  const host = origin ? URL.parse(origin)?.hostname : undefined;
  return base && host && (host === base || host.endsWith(`.${base}`)) ? base : undefined;
}

/** Créateur à qui appartient cette adresse, s'il est toujours en règle. */
export async function hostOwner(db: Db, config: Config, host: string): Promise<{ username: string; handle: string | null } | undefined> {
  const name = host.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const suffix = `.${baseDomain(config)}`;
  const match = name.endsWith(suffix)
    ? sql<boolean>`a.handle = ${name.slice(0, -suffix.length)}`
    : sql<boolean>`a.domain = ${name} AND a.domain_status = 'active'`;
  const { rows: [row] } = await sql<{ username: string; handle: string | null }>`
    SELECT p.username, a.handle FROM creator_addresses a
    JOIN creator_accounts c ON c.id = a.creator_id AND c.status = 'active'
    JOIN users u ON u.id = c.user_id AND u.status = 'active'
    JOIN user_profiles p ON p.user_id = u.id AND p.visibility = 'public'
    WHERE ${match} AND EXISTS (SELECT 1 FROM performers f WHERE f.declared_by = u.id AND f.is_self AND f.status = 'verified')`.execute(db);
  return row;
}
