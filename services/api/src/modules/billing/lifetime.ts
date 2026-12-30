import type { Kysely } from 'kysely';
import type { Database } from '../../database/db.js';

/** Le compte administrateur est abonné d'office, et pour toujours, à chaque créateur : aucune ligne d'abonnement, aucun abonné compté en plus. */
export async function subscribedForLife(db: Kysely<Database>, userId: string) {
  return Boolean(await db.selectFrom('user_roles').select('role_key').where('user_id', '=', userId).where('role_key', '=', 'admin').executeTakeFirst());
}
