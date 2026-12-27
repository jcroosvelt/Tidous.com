import { Logger } from '@nestjs/common';
import { ThrottlerStorageService, type ThrottlerStorage } from '@nestjs/throttler';
import { sql } from 'kysely';
import type { Db } from '../database/db.js';

/** Les limites basses (connexion, inscription, signalement, achat…) sont comptées dans la base. */
const SHARED_UP_TO = 20;
const logger = new Logger('RateLimit');

/** Compte un essai dans une fenêtre qui commence au premier et dure `ttl` millisecondes. */
export async function hit(db: Db, key: string, ttl: number) {
  const { rows: [row] } = await sql<{ hits: number; left: number }>`
    INSERT INTO rate_limits AS r (key, hits, expires_at) VALUES (${key}, 1, now() + make_interval(secs => ${ttl / 1000}))
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN r.expires_at <= now() THEN 1 ELSE r.hits + 1 END,
      expires_at = CASE WHEN r.expires_at <= now() THEN excluded.expires_at ELSE r.expires_at END
    RETURNING hits, greatest(1, ceil(extract(epoch FROM expires_at - now())))::int AS left`.execute(db);
  return row!;
}

export async function hits(db: Db, key: string): Promise<number> {
  const { rows: [row] } = await sql<{ hits: number }>`SELECT hits FROM rate_limits WHERE key = ${key} AND expires_at > now()`.execute(db);
  return row?.hits ?? 0;
}

export const forget = (db: Db, key: string) => sql`DELETE FROM rate_limits WHERE key = ${key}`.execute(db);

/**
 * Chez l'hébergeur, plusieurs instances se partagent les visiteurs : un compteur en mémoire ne voit
 * qu'une partie des essais. La limite générale (haute) reste en mémoire pour ne pas écrire à chaque lecture.
 */
export class SharedRateLimits implements ThrottlerStorage {
  private readonly memory = new ThrottlerStorageService();

  constructor(private readonly db: Db) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) {
    if (limit <= SHARED_UP_TO) {
      try {
        const row = await hit(this.db, `route:${key}`, ttl);
        const blocked = row.hits > limit;
        return { totalHits: row.hits, timeToExpire: row.left, isBlocked: blocked, timeToBlockExpire: blocked ? row.left : 0 };
      } catch (error) {
        // Base momentanément indisponible : on garde au moins la limite locale.
        logger.error(String(error));
      }
    }
    return this.memory.increment(key, ttl, limit, blockDuration, name);
  }
}
