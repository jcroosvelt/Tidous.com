import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { decodeJwt } from 'jose';
import pg from 'pg';
import { WebSocket, WebSocketServer } from 'ws';
import { authenticate } from '../../common/auth.guard.js';
import { hostOwner } from '../addresses/hosts.js';
import { CONFIG, type Config } from '../../config/env.js';
import { DB, type Db } from '../../database/db.js';

export const REALTIME_PATH = '/v1/realtime';
/** Appareils connectés à la fois pour un même compte. */
const PER_USER = 5;
const AUTH_MS = 5_000;
const PING_MS = 30_000;

/**
 * Prévient les appareils connectés qu'un message ou une notification est arrivé. Aucun contenu ne passe ici :
 * l'application relit par l'API, qui revérifie les droits. Le jeton est donné dans le premier message, pas dans l'adresse.
 */
@Injectable()
export class Realtime implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Realtime');
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 4_096 });
  private readonly users = new Map<string, Set<WebSocket>>();
  private readonly alive = new WeakSet<WebSocket>();
  private listener?: Promise<pg.Client>;
  private timer?: NodeJS.Timeout;
  private closed = false;

  constructor(private readonly adapter: HttpAdapterHost, @Inject(DB) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}

  onApplicationBootstrap() {
    this.adapter.httpAdapter.getHttpServer().on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (request.url !== REALTIME_PATH) return socket.destroy();
      void this.allowed(request.headers.origin).then(
        (yes) => (yes ? this.server.handleUpgrade(request, socket, head, (ws) => this.accept(ws)) : socket.destroy()),
        () => socket.destroy(),
      );
    });
    this.timer = setInterval(() => {
      for (const ws of this.server.clients) {
        if (!this.alive.delete(ws)) ws.terminate();
        else ws.ping();
      }
    }, PING_MS);
    this.timer.unref();
  }

  /** Le site et les adresses des créateurs ; sans origine, ce n'est pas un navigateur. */
  private async allowed(origin?: string) {
    if (!origin || !this.config.webOrigins.length || this.config.webOrigins.includes(origin)) return true;
    const url = URL.parse(origin);
    return url?.protocol === 'https:' && Boolean(await hostOwner(this.db, this.config, url.hostname));
  }

  async onApplicationShutdown() {
    this.closed = true;
    clearInterval(this.timer);
    for (const ws of this.server.clients) ws.terminate();
    await this.listener?.then((c) => c.end()).catch(() => {});
  }

  private accept(ws: WebSocket) {
    this.alive.add(ws);
    ws.on('pong', () => this.alive.add(ws));
    ws.on('error', () => ws.terminate());
    const deadline = setTimeout(() => ws.close(4001, 'auth'), AUTH_MS);
    ws.once('message', (data) => {
      clearTimeout(deadline);
      void this.enter(ws, String(data)).catch((e) => {
        this.logger.warn(String(e));
        ws.close(1011);
      });
    });
    ws.on('close', () => clearTimeout(deadline));
  }

  private async enter(ws: WebSocket, first: string) {
    let token: unknown;
    try {
      token = (JSON.parse(first) as { token?: unknown }).token;
    } catch {
      token = undefined;
    }
    const user = typeof token === 'string' ? await authenticate(this.db, this.config.jwtSecret, `Bearer ${token}`) : undefined;
    if (!user) return ws.close(4001, 'auth');
    await this.listen();
    if (ws.readyState !== WebSocket.OPEN) return;
    const mine = this.users.get(user.id) ?? new Set<WebSocket>();
    // Le plus ancien cède sa place.
    if (mine.size >= PER_USER) mine.values().next().value?.close(4008, 'too_many');
    mine.add(ws);
    this.users.set(user.id, mine);
    // La connexion ne vit pas plus longtemps que le jeton : une session retirée ne reçoit plus rien ensuite.
    const expiry = setTimeout(() => ws.close(4001, 'expired'), Math.max(0, decodeJwt(token as string).exp! * 1000 - Date.now()));
    ws.on('close', () => {
      clearTimeout(expiry);
      mine.delete(ws);
      if (!mine.size && this.users.get(user.id) === mine) this.users.delete(user.id);
    });
    ws.send(JSON.stringify({ type: 'ready' }));
  }

  /** Une seule écoute de la base, ouverte au premier appareil ; rouverte si elle tombe. */
  private listen() {
    return (this.listener ??= (async () => {
      const client = new pg.Client({ connectionString: this.config.realtimeDatabaseUrl });
      const lost = () => {
        if (this.closed) return;
        this.listener = undefined;
        // Les appareils se reconnectent et relisent : rien n'est perdu.
        for (const ws of this.server.clients) ws.close(1012, 'restart');
      };
      client.on('error', (e) => this.logger.error(String(e)));
      client.on('end', lost);
      client.on('notification', (n) => this.deliver(n.payload ?? ''));
      await client.connect();
      await client.query('LISTEN tidous_events');
      return client;
    })().catch((e) => {
      this.listener = undefined;
      throw e;
    }));
  }

  private deliver(payload: string) {
    const { user, ...event } = JSON.parse(payload) as { user: string; type: string };
    const text = JSON.stringify(event);
    for (const ws of this.users.get(user) ?? []) if (ws.readyState === WebSocket.OPEN) ws.send(text);
  }
}
