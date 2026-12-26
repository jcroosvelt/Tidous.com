import type { Transaction } from 'kysely';
import type { AuthUser } from '../../common/auth.guard.js';
import { Problem } from '../../common/problem.js';
import type { Database } from '../../database/db.js';

/** Le compte ne peut plus se connecter et ses publications ne sont plus montrées. Rien n'est effacé. */
export async function suspend(trx: Transaction<Database>, admin: AuthUser, userId: string, reason: string) {
  const staff = await trx.selectFrom('user_roles').select('role_key').where('user_id', '=', userId).where('role_key', 'in', ['admin', 'moderator']).executeTakeFirst();
  if (staff || userId === admin.id) throw new Problem(403, 'cannot_suspend', 'Un compte de l’équipe ne se suspend pas.');
  await trx.updateTable('users').set({ status: 'suspended' }).where('id', '=', userId).where('status', '=', 'active').execute();
  await trx.updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
  await trx.insertInto('audit_logs').values({ actor_user_id: admin.id, action: 'account.suspend', target_type: 'user', target_id: userId, metadata_json: JSON.stringify({ reason }) }).execute();
}
