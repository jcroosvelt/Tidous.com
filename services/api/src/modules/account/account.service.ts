import { Storage } from '../../integrations/storage/storage.js';
import { Inject, Injectable } from '@nestjs/common';
import { hash, verify } from 'argon2';
import { sql, type Transaction } from 'kysely';
import type { AuthUser } from '../../common/auth.guard.js';
import { randomToken } from '../../common/crypto.js';
import { Problem } from '../../common/problem.js';
import { forget, hit, hits } from '../../common/rate-limit.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Database, type Db } from '../../database/db.js';
import { verifyGoogle } from '../auth/google.js';
import { payoutLines } from '../billing/payouts.controller.js';
import { purgeDate } from '../videos/purge.js';

/** Mots de passe faux acceptés pour un compte en 15 minutes. */
const TRIES = 10;

/** Ce que la personne présente pour prouver que c'est bien elle. */
export type Proof = { password?: string; google?: string };

@Injectable()
export class AccountService {
  constructor(@Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, private readonly storage: Storage) {}

  async changePassword(user: AuthUser, proof: Proof, password: string) {
    await this.check(user.id, proof);
    const passwordHash = await hash(password);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ password_hash: passwordHash, password_set: true, updated_at: new Date() }).where('id', '=', user.id).execute();
      // Les autres appareils doivent se reconnecter ; celui-ci reste ouvert.
      await trx.updateTable('sessions').set({ revoked_at: new Date() }).where('user_id', '=', user.id).where('id', '<>', user.sessionId).where('revoked_at', 'is', null).execute();
    });
  }

  /**
   * Efface ce qui désigne la personne et retire ses contenus. Restent : les achats et le registre
   * (comptabilité), les pièces d'identité des créateurs et les fichiers publiés (obligations légales),
   * les messages signalés (modération). Voir la politique de confidentialité.
   */
  async delete(user: AuthUser, proof: Proof) {
    await this.check(user.id, proof);
    if (user.roles.some((r) => r === 'admin' || r === 'moderator')) throw new Problem(403, 'cannot_delete_staff', 'Un compte de l’équipe ne se supprime pas. Faites d’abord retirer son rôle.');
    const owed = (await payoutLines(this.db, user.id)).some((l) => l.status !== 'paid' && l.netUsd > 0);
    if (owed) throw new Problem(409, 'payout_pending', 'Il vous reste des revenus à toucher. Supprimez le compte après leur paiement.');
    // Mot de passe que personne ne connaît : le compte ne s'ouvre plus.
    const unusable = await hash(randomToken());
    const pictures = await this.db.selectFrom('user_profiles').select(['avatar_key', 'banner_key']).where('user_id', '=', user.id).executeTakeFirstOrThrow();
    await this.db.transaction().execute((trx) => this.erase(trx, user.id, unusable));
    for (const key of [pictures.avatar_key, pictures.banner_key]) if (key) await this.storage.remove(key).catch(() => {});
  }

  private async erase(trx: Transaction<Database>, id: string, passwordHash: string) {
    const now = new Date();
    const creator = sql`(SELECT id FROM creator_accounts WHERE user_id = ${id})`;
    const { rows: [waiting] } = await sql`SELECT 1 FROM custom_requests WHERE status = 'paid' AND (client_user_id = ${id} OR creator_id IN ${creator}) LIMIT 1`.execute(trx);
    if (waiting) throw new Problem(409, 'order_pending', 'Une commande privée payée n’est pas encore livrée. Attendez la livraison ou le remboursement.');

    // Plus aucun prélèvement, ni les siens ni ceux de ses abonnés.
    await sql`UPDATE subscriptions SET status = 'canceled' WHERE status IN ('active','past_due') AND (user_id = ${id} OR creator_id IN ${creator})`.execute(trx);
    await sql`UPDATE orders SET status = 'canceled' WHERE status = 'pending' AND (buyer_user_id = ${id} OR creator_id IN ${creator})`.execute(trx);
    await sql`UPDATE custom_requests SET status = CASE WHEN client_user_id = ${id} THEN 'canceled' ELSE 'declined' END, updated_at = ${now}
      WHERE status IN ('requested','quoted') AND (client_user_id = ${id} OR creator_id IN ${creator})`.execute(trx);
    await sql`UPDATE custom_requests SET details = 'Demande supprimée.' WHERE client_user_id = ${id} AND status IN ('requested','quoted','declined','canceled')`.execute(trx);
    await sql`UPDATE communication_sessions SET status = 'ended', ended_at = now() WHERE status IN ('ringing','active') AND (created_by = ${id} OR peer_id = ${id})`.execute(trx);

    // Publications et commentaires ne sont plus montrés ; le texte des commentaires est effacé.
    await sql`UPDATE videos SET purge_at = CASE WHEN status = 'removed' THEN NULL ELSE ${purgeDate()}::timestamptz END, status = 'removed', deleted_at = ${now}
      WHERE creator_id IN ${creator} AND deleted_at IS NULL`.execute(trx);
    await sql`UPDATE video_comments SET deleted_at = ${now} WHERE deleted_at IS NULL AND (user_id = ${id} OR parent_id IN (SELECT id FROM video_comments WHERE user_id = ${id}))`.execute(trx);
    await sql`UPDATE video_comments SET body = '—' WHERE user_id = ${id} AND id NOT IN (SELECT comment_id FROM comment_reports)`.execute(trx);

    // Messages envoyés, sauf ceux qu'une personne a signalés.
    await sql`DELETE FROM messages WHERE sender_id = ${id} AND id NOT IN (SELECT message_id FROM message_reports)`.execute(trx);
    for (const table of ['message_audio'] as const) await trx.deleteFrom(table).where('sender_id', '=', id).execute();
    for (const table of ['device_keys', 'key_backups', 'notifications', 'saved_videos', 'watch_history', 'playlists', 'video_reactions', 'comment_likes', 'one_time_tokens', 'sessions', 'user_roles', 'user_identities', 'support_messages'] as const) {
      await trx.deleteFrom(table).where('user_id', '=', id).execute();
    }
    await trx.deleteFrom('notifications').where('actor_id', '=', id).execute();
    await trx.deleteFrom('follows').where((eb) => eb.or([eb('follower_user_id', '=', id), eb('creator_user_id', '=', id)])).execute();
    await trx.deleteFrom('user_blocks').where((eb) => eb.or([eb('blocker_user_id', '=', id), eb('blocked_user_id', '=', id)])).execute();
    await sql`DELETE FROM creator_addresses WHERE creator_id IN ${creator}`.execute(trx);
    await sql`DELETE FROM creator_payout_accounts WHERE creator_id IN ${creator}`.execute(trx);
    await trx.updateTable('creator_accounts').set({ status: 'suspended' }).where('user_id', '=', id).execute();
    await trx.updateTable('user_consents').set({ ip_hash: null }).where('user_id', '=', id).execute();

    await trx.updateTable('user_profiles').set({ username: `supprime_${randomToken().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16).toLowerCase()}`, display_name: 'Compte supprimé', bio: '', visibility: 'private', country_code: null, avatar_key: null, banner_key: null, muted_notifications: [], updated_at: now }).where('user_id', '=', id).execute();
    // La date de naissance est obligatoire dans la table : on la remplace par une date sans signification.
    await sql`UPDATE users SET email = ${`supprime+${id}@compte.invalid`}, phone = NULL, password_hash = ${passwordHash}, date_of_birth = '1900-01-01',
      email_verified_at = NULL, status = 'deleted', deleted_at = ${now}, updated_at = ${now} WHERE id = ${id}`.execute(trx);
    await trx.insertInto('audit_logs').values({ actor_user_id: id, action: 'account.delete', target_type: 'user', target_id: id }).execute();
  }

  private async check(userId: string, proof: Proof) {
    const key = `password:${userId}`;
    if ((await hits(this.db, key)) >= TRIES) throw new Problem(429, 'too_many_attempts', 'Trop d’essais pour ce compte. Réessayez dans 15 minutes.');
    const { password_hash: stored, password_set: hasPassword } = await this.db.selectFrom('users').select(['password_hash', 'password_set']).where('id', '=', userId).executeTakeFirstOrThrow();
    if (!hasPassword) {
      // Pas de mot de passe à redemander : une connexion Google de moins de cinq minutes en tient lieu.
      if (!proof.google) throw new Problem(403, 'google_required', 'Confirmez avec votre compte Google.');
      const { subject } = await verifyGoogle(this.config, proof.google, '5 min');
      const linked = await this.db.selectFrom('user_identities').select('user_id').where('provider', '=', 'google').where('subject', '=', subject).executeTakeFirst();
      if (linked?.user_id !== userId) throw new Problem(403, 'google_required', 'Confirmez avec votre compte Google.');
      return;
    }
    if (!proof.password || !(await verify(stored, proof.password))) {
      await hit(this.db, key, 15 * 60_000);
      // 403 et non 401 : la session, elle, reste valable.
      throw new Problem(403, 'wrong_password', 'Mot de passe incorrect.');
    }
    await forget(this.db, key);
  }
}
