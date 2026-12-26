import { Problem } from '../../common/problem.js';
import type { Db } from '../../database/db.js';

/** Créateur : compte dont la pièce d'identité a été validée par l'administration. Les autres regardent et commentent. */
export async function requireCreator(db: Db, userId: string) {
  const verified = await db.selectFrom('performers').select('id').where('declared_by', '=', userId).where('is_self', '=', true).where('status', '=', 'verified').executeTakeFirst();
  if (!verified) throw new Problem(403, 'creator_required', 'Seuls les créateurs vérifiés peuvent publier.');
}
