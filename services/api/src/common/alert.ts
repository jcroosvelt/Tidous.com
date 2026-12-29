import { sql } from 'kysely';
import type { Db } from '../database/db.js';

/**
 * Une erreur imprévue du serveur prévient les administrateurs, au plus une fois par heure. Le détail reste dans les journaux.
 * Si la base elle-même est en panne, c'est la surveillance de disponibilité qui prévient.
 */
export async function alertAdmins(db: Db): Promise<void> {
  await sql`INSERT INTO notifications (user_id, kind) SELECT user_id, 'server_error' FROM user_roles WHERE role_key = 'admin'
    ON CONFLICT (user_id, kind, actor_id, video_id) WHERE kind NOT IN ('comment', 'reply') DO UPDATE SET created_at = now(), read_at = NULL
    WHERE notifications.created_at < now() - interval '1 hour'`.execute(db);
}
