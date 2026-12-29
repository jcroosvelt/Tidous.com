import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, type Db } from '../../database/db.js';
import { Fcm } from '../../integrations/push/fcm.js';
import { MUTABLE } from '../notifications/notifications.controller.js';
import { pushText, type Language } from './push.texts.js';

type Event = { userId: string; kind: string; actorId: string | null; videoId: string | null };
const BATCH = 100;

/** Prévient les téléphones. Un envoi qui échoue ne fait jamais échouer l'action qui l'a provoqué. */
@Injectable()
export class Push {
  private readonly logger = new Logger('Notifications');

  constructor(@Inject(DB) private readonly db: Db, private readonly fcm: Fcm) {}

  /**
   * Envoie les avis récents pas encore partis. Ils sont réservés avant l'envoi : deux demandes en même temps
   * ne préviennent pas deux fois. Un avis renouvelé (nouveau « J'aime ») ne repart qu'après une heure.
   */
  async flush() {
    if (!this.fcm.projectId) return;
    await this.safely(async () => {
      const { rows } = await sql<Event>`UPDATE notifications SET pushed_at = now() WHERE id IN (
          SELECT n.id FROM notifications n
          WHERE n.created_at > now() - interval '1 hour' AND n.read_at IS NULL
            AND (n.pushed_at IS NULL OR (n.pushed_at < n.created_at AND n.pushed_at < now() - interval '1 hour'))
            AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = n.user_id)
            AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_user_id = n.user_id AND b.blocked_user_id = n.actor_id) OR (b.blocker_user_id = n.actor_id AND b.blocked_user_id = n.user_id))
          ORDER BY n.created_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
        RETURNING user_id AS "userId", kind, actor_id AS "actorId", video_id AS "videoId"`.execute(this.db);
      if (rows.length) await this.deliver(rows);
    });
  }

  async message(userId: string, actorId: string) {
    await this.now({ userId, kind: 'message', actorId, videoId: null });
  }

  async call(userId: string, actorId: string) {
    await this.now({ userId, kind: 'call', actorId, videoId: null });
  }

  private async now(event: Event) {
    if (this.fcm.projectId) await this.safely(() => this.deliver([event]));
  }

  private async deliver(events: Event[]) {
    const users = [...new Set(events.map((e) => e.userId))];
    const phones = await this.db.selectFrom('push_tokens').innerJoin('sessions', 'sessions.id', 'push_tokens.session_id').innerJoin('users', 'users.id', 'push_tokens.user_id')
      .innerJoin('user_profiles', 'user_profiles.user_id', 'push_tokens.user_id')
      .select(['push_tokens.token', 'push_tokens.user_id as userId', 'push_tokens.language', 'push_tokens.discreet', 'user_profiles.muted_notifications as muted'])
      .where('push_tokens.user_id', 'in', users).where('sessions.revoked_at', 'is', null).where('sessions.expires_at', '>', new Date()).where('users.status', '=', 'active').execute();
    if (!phones.length) return;
    const actorIds = [...new Set(events.flatMap((e) => e.actorId ?? []))];
    const names = actorIds.length ? await this.db.selectFrom('user_profiles').select(['user_id', 'username']).where('user_id', 'in', actorIds).execute() : [];
    const actors = new Map(names.map((n) => [n.user_id, n.username]));
    const gone = new Set<string>();
    const sends = events.flatMap((event) => phones.filter((p) => p.userId === event.userId && !hidden(p.muted, event.kind)).map((phone) => {
      const actor = (event.actorId && actors.get(event.actorId)) || null;
      const data: Record<string, string> = { kind: event.kind, ...(actor && { actor }), ...(event.videoId && { videoId: event.videoId }) };
      return async () => {
        const body = pushText(event.kind, phone.language as Language, actor, phone.discreet);
        // La même sorte d'avis de la même personne remplace le précédent au lieu de s'empiler.
        if ((await this.fcm.send(phone.token, { body, data, tag: `${event.kind}:${actor ?? ''}:${event.videoId ?? ''}` })) === 'gone') gone.add(phone.token);
      };
    }));
    for (let i = 0; i < sends.length; i += 20) await Promise.all(sends.slice(i, i + 20).map((send) => send()));
    if (gone.size) await this.db.deleteFrom('push_tokens').where('token', 'in', [...gone]).execute();
  }

  private async safely(work: () => Promise<void>) {
    try {
      await work();
    } catch (e) {
      this.logger.warn(`Envoi abandonné : ${e instanceof Error ? e.message : 'erreur'}`);
    }
  }
}

const hidden = (muted: string[], kind: string) => muted.some((category) => MUTABLE[category as keyof typeof MUTABLE]?.includes(kind));
