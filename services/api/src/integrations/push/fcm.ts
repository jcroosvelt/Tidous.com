import { Inject, Injectable, Logger } from '@nestjs/common';
import { importPKCS8, SignJWT } from 'jose';
import { CONFIG, type Config } from '../../config/env.js';

export type PushMessage = { body: string; tag: string; data: Record<string, string> };

/** Envoi par Firebase Cloud Messaging. La clé du compte de service reste sur le serveur. */
@Injectable()
export class Fcm {
  private readonly logger = new Logger('Notifications');
  private access?: { token: string; until: number };

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  get projectId() {
    return this.config.firebase?.projectId;
  }

  /** Jeton d'accès Google, gardé jusqu'à son expiration ; null si le service n'est pas réglé ou refuse la clé. */
  async accessToken(): Promise<string | null> {
    const settings = this.config.firebase;
    if (!settings) return null;
    if (this.access && this.access.until > Date.now()) return this.access.token;
    try {
      const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
        .setProtectedHeader({ alg: 'RS256' }).setIssuer(settings.clientEmail).setAudience(settings.tokenUrl).setIssuedAt().setExpirationTime('1h')
        .sign(await importPKCS8(settings.privateKey, 'RS256'));
      const res = await fetch(settings.tokenUrl, {
        method: 'POST', signal: AbortSignal.timeout(4000),
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      });
      if (!res.ok) throw new Error(`jeton refusé (${res.status})`);
      const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
      this.access = { token: access_token, until: Date.now() + (expires_in - 60) * 1000 };
      return access_token;
    } catch (e) {
      this.logger.warn(`Clé Firebase inutilisable : ${e instanceof Error ? e.message : 'erreur'}`);
      return null;
    }
  }

  /** « gone » : ce téléphone n'a plus l'application, son jeton est à oublier. */
  async send(token: string, message: PushMessage): Promise<'sent' | 'gone' | 'failed'> {
    const access = await this.accessToken();
    if (!access) return 'failed';
    const { apiUrl, projectId } = this.config.firebase!;
    try {
      const res = await fetch(`${apiUrl}/v1/projects/${projectId}/messages:send`, {
        method: 'POST', signal: AbortSignal.timeout(4000),
        headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: {
          token,
          notification: { title: 'Tidous', body: message.body },
          data: message.data,
          android: { priority: 'HIGH', notification: { channel_id: 'tidous', tag: message.tag, visibility: 'PRIVATE' } },
        } }),
      });
      if (res.ok) return 'sent';
      const problem = await res.text();
      if (res.status === 404 || problem.includes('SENDER_ID_MISMATCH')) return 'gone';
      this.logger.warn(`Notification refusée (${res.status})`);
    } catch {
      this.logger.warn('Notification non envoyée');
    }
    return 'failed';
  }
}
