import { createECDH, hkdfSync } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import webpush from 'web-push';
import { CONFIG, type Config } from '../../config/env.js';
import type { PushMessage } from './fcm.js';

export type Browser = { endpoint: string; p256dh: string; auth: string };

/** Les services de notification des navigateurs. Le serveur n'écrit à aucune autre adresse. */
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function pushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * Notifications du site (Web Push). La paire de clés qui signe les envois est tirée du secret du serveur :
 * rien de plus à régler, et la partie privée n'est écrite nulle part.
 */
@Injectable()
export class WebPush {
  private readonly logger = new Logger('Notifications');
  readonly publicKey: string;
  private readonly privateKey: string;
  private readonly subject: string;

  constructor(@Inject(CONFIG) config: Config) {
    const secret = Buffer.from(hkdfSync('sha256', config.jwtSecret, '', 'tidous web push', 32));
    const keys = createECDH('prime256v1');
    keys.setPrivateKey(secret);
    this.publicKey = keys.getPublicKey().toString('base64url');
    this.privateKey = secret.toString('base64url');
    this.subject = config.webOrigins.find((o) => o.startsWith('https://')) ?? 'https://tidous-web.vercel.app';
  }

  /** « gone » : ce navigateur a retiré l'autorisation, son abonnement est à oublier. */
  async send({ endpoint, p256dh, auth }: Browser, message: PushMessage): Promise<'sent' | 'gone' | 'failed'> {
    if (!pushService(endpoint)) return 'gone';
    try {
      const request = webpush.generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
        vapidDetails: { subject: this.subject, publicKey: this.publicKey, privateKey: this.privateKey },
        TTL: 3600,
        urgency: 'high',
      });
      const res = await fetch(request.endpoint, {
        method: request.method, headers: request.headers as unknown as Record<string, string>,
        body: request.body ? new Uint8Array(request.body) : undefined, redirect: 'error', signal: AbortSignal.timeout(4000),
      });
      if (res.ok) return 'sent';
      if (res.status === 404 || res.status === 410) return 'gone';
      this.logger.warn(`Notification du site refusée (${res.status})`);
    } catch {
      this.logger.warn('Notification du site non envoyée');
    }
    return 'failed';
  }
}
