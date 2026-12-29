import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { DB, type Db } from '../../database/db.js';
import { Fcm, type PushMessage } from '../../integrations/push/fcm.js';
import { WebPush } from '../../integrations/push/web-push.js';
import { MUTABLE } from '../notifications/notifications.controller.js';
import { pushText, type Language } from './push.texts.js';

type Event = { userId: string; kind: string; actorId: string | null; videoId: string | null };
const BATCH = 100;

/** Prévient les téléphones et les navigateurs. Un envoi qui échoue ne fait jamais échouer l'action qui l'a provoqué. */
@Injectable()
export class Push {
  private readonly logger = new Logger('Notifications');

  constructor(@Inject(DB) private readonly db: Db, private readonly fcm: Fcm, private readonly web: WebPush) {}

  /**
   * Envoie les avis récents pas encore partis. Ils sont réservés avant l'envoi : deux demandes en même temps
   * ne préviennent pas deux fois. Un avis renouvelé (nouveau « J'aime ») ne repart qu'après une heure.
   */
  async flush() {
    await this.safely(async () => {
      const { rows } = await sql<Event>`UPDATE notifications SET pushed_at = now() WHERE id IN (
          SELECT n.id FROM notifications n
          WHERE n.created_at > now() - interval '1 hour' AND n.read_at IS NULL
            AND (n.pushed_at IS NULL OR (n.pushed_at < n.created_at AND n.pushed_at < now() - interval '1 hour'))
            AND (EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = n.user_id) OR EXISTS (SELECT 1 FROM web_push_subscriptions w WHERE w.user_id = n.user_id))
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
    await this.safely(() => this.deliver([event]));
  }

  private async deliver(events: Event[]) {
    const users = [...new Set(events.map((e) => e.userId))];
    // Seuls les appareils d'une session encore ouverte, d'un compte actif, sont prévenus.
    const [phones, browsers] = await Promise.all([
      this.fcm.projectId
        ? this.db.selectFrom('push_tokens').innerJoin('sessions', 'sessions.id', 'push_tokens.session_id').innerJoin('users', 'users.id', 'push_tokens.user_id')
          .innerJoin('user_profiles', 'user_profiles.user_id', 'push_tokens.user_id')
          .select(['push_tokens.token', 'push_tokens.user_id as userId', 'push_tokens.language', 'push_tokens.discreet', 'user_profiles.muted_notifications as muted'])
          .where('push_tokens.user_id', 'in', users).where('sessions.revoked_at', 'is', null).where('sessions.expires_at', '>', new Date()).where('users.status', '=', 'active').execute()
        : [],
      this.db.selectFrom('web_push_subscriptions as w').innerJoin('sessions', 'sessions.id', 'w.session_id').innerJoin('users', 'users.id', 'w.user_id')
        .innerJoin('user_profiles', 'user_profiles.user_id', 'w.user_id')
        .select(['w.endpoint', 'w.p256dh', 'w.auth', 'w.user_id as userId', 'w.language', 'user_profiles.muted_notifications as muted'])
        .where('w.user_id', 'in', users).where('sessions.revoked_at', 'is', null).where('sessions.expires_at', '>', new Date()).where('users.status', '=', 'active').execute(),
    ]);
    if (!phones.length && !browsers.length) return;
    const actorIds = [...new Set(events.flatMap((e) => e.actorId ?? []))];
    const names = actorIds.length ? await this.db.selectFrom('user_profiles').select(['user_id', 'username']).where('user_id', 'in', actorIds).execute() : [];
    const actors = new Map(names.map((n) => [n.user_id, n.username]));
    const gone = { phones: new Set<string>(), browsers: new Set<string>() };
    const sends = events.flatMap((event) => {
      const actor = (event.actorId && actors.get(event.actorId)) || null;
      const data: Record<string, string> = { kind: event.kind, ...(actor && { actor }), ...(event.videoId && { videoId: event.videoId }) };
      // La même sorte d'avis de la même personne remplace le précédent au lieu de s'empiler.
      const tag = `${event.kind}:${actor ?? ''}:${event.videoId ?? ''}`;
      const wanted = (device: { userId: string; muted: string[] }) => device.userId === event.userId && !hidden(device.muted, event.kind);
      const message = (language: string, discreet: boolean): PushMessage => ({ body: pushText(event.kind, language as Language, actor, discreet), data, tag });
      return [
        ...phones.filter(wanted).map((phone) => async () => {
          if ((await this.fcm.send(phone.token, message(phone.language, phone.discreet))) === 'gone') gone.phones.add(phone.token);
        }),
        ...browsers.filter(wanted).map((browser) => async () => {
          if ((await this.web.send(browser, message(browser.language, false))) === 'gone') gone.browsers.add(browser.endpoint);
        }),
      ];
    });
    for (let i = 0; i < sends.length; i += 20) await Promise.all(sends.slice(i, i + 20).map((send) => send()));
    if (gone.phones.size) await this.db.deleteFrom('push_tokens').where('token', 'in', [...gone.phones]).execute();
    if (gone.browsers.size) await this.db.deleteFrom('web_push_subscriptions').where('endpoint', 'in', [...gone.browsers]).execute();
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
