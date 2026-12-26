import { Logger } from '@nestjs/common';

export interface EmailSender {
  readonly configured: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
}
export const EMAIL = Symbol('EMAIL');

/** Développement local : le message est écrit dans le journal, rien n'est envoyé. */
export class ConsoleEmailSender implements EmailSender {
  readonly configured = true;
  async send(to: string, subject: string, text: string) {
    new Logger('EMAIL (local, non envoyé)').log(`${to} | ${subject} | ${text}`);
  }
}

/** Aucun fournisseur configuré : les fonctions dépendantes répondent 503. */
export class UnconfiguredEmailSender implements EmailSender {
  readonly configured = false;
  async send(): Promise<void> {
    throw new Error('Aucun fournisseur e-mail configuré');
  }
}
