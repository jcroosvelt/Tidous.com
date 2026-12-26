import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../../config/env.js';

/** Ce qu'un fournisseur confirme au serveur, une fois sa signature vérifiée. */
export interface PaymentEvent {
  eventId: string;
  orderId: string;
  transactionId: string;
  status: 'succeeded' | 'failed' | 'refunded' | 'disputed';
  amountMinor: number;
  currency: string;
}

/** Contrat d'un moyen de paiement. MonCash, NatCash et la carte s'ajouteront avec leurs comptes marchands. */
export interface PaymentProvider {
  name: string;
  /** Vrai : aucun argent réel ; l'application doit le dire. */
  test: boolean;
  /** Vrai : le fournisseur peut prélever à nouveau sans la présence de l'acheteur. */
  recurring: boolean;
  /** Prélèvement d'un renouvellement, sa réponse signée comme un webhook. */
  charge(order: { id: string; amountMinor: number; currency: string }): Promise<{ body: Buffer; signature: string }>;
  /** Rend l'événement si le corps brut est bien signé par le fournisseur, sinon null. */
  verify(body: Buffer, signature: string | undefined): PaymentEvent | null;
}

const TOLERANCE_S = 300;

/** Paiement de test, jamais en production : même chemin signé qu'un vrai fournisseur. */
export class SandboxProvider implements PaymentProvider {
  readonly name = 'sandbox';
  readonly test = true;
  readonly recurring = true;

  async charge(order: { id: string; amountMinor: number; currency: string }) {
    return this.sign({ orderId: order.id, status: 'succeeded', amountMinor: order.amountMinor, currency: order.currency });
  }

  constructor(private readonly secret: string) {}

  private mac(time: number, body: Buffer) {
    return createHmac('sha256', this.secret).update(`${time}.`).update(body).digest();
  }

  sign(event: Omit<PaymentEvent, 'eventId' | 'transactionId'> & Partial<PaymentEvent>, time = Math.floor(Date.now() / 1000)) {
    const body = Buffer.from(JSON.stringify({ eventId: randomUUID(), transactionId: `test-${event.orderId}`, ...event }));
    return { body, signature: `t=${time},v1=${this.mac(time, body).toString('hex')}` };
  }

  verify(body: Buffer, signature: string | undefined): PaymentEvent | null {
    const [, time, mac] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(signature ?? '') ?? [];
    if (!time || !mac || Math.abs(Date.now() / 1000 - Number(time)) > TOLERANCE_S) return null;
    if (!timingSafeEqual(Buffer.from(mac, 'hex'), this.mac(Number(time), body))) return null;
    return JSON.parse(body.toString()) as PaymentEvent;
  }
}

@Injectable()
export class Payments {
  readonly sandbox?: SandboxProvider;

  constructor(@Inject(CONFIG) config: Config) {
    if (config.paymentSandboxSecret) this.sandbox = new SandboxProvider(config.paymentSandboxSecret);
  }

  /** Le moyen proposé aux acheteurs ; aucun tant que rien n'est configuré. */
  get current(): PaymentProvider | undefined {
    return this.sandbox;
  }

  byName(name: string): PaymentProvider | undefined {
    return name === 'sandbox' ? this.sandbox : undefined;
  }
}
