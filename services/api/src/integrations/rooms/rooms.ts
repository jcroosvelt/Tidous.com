import { Inject, Injectable, Logger } from '@nestjs/common';
import { AccessToken, DataPacket_Kind, RoomServiceClient, TwirpError } from 'livekit-server-sdk';
import { CONFIG, type Config } from '../../config/env.js';
import { Problem } from '../../common/problem.js';

/**
 * Passerelle vers LiveKit (Cloud ou serveur propre, selon la seule configuration). Les clés restent ici ;
 * les clients reçoivent un jeton court, limité à une salle et à un rôle.
 */
@Injectable()
export class Rooms {
  private readonly logger = new Logger('LiveKit');
  private service?: RoomServiceClient;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  private get settings() {
    const settings = this.config.livekit;
    if (!settings) throw new Problem(403, 'module_disabled', 'Cette fonction n’est pas encore disponible.');
    return settings;
  }

  private get api() {
    const { url, key, secret } = this.settings;
    return (this.service ??= new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret, { requestTimeout: 5 }));
  }

  /** Jeton pour entrer dans [room] sous le nom [identity]. Il ne sert qu'à la connexion : cinq minutes. */
  async token(room: string, identity: string, publish: boolean) {
    const { url, key, secret } = this.settings;
    const token = new AccessToken(key, secret, { identity, ttl: 300 });
    token.addGrant({ roomJoin: true, room, canPublish: publish, canSubscribe: true, canPublishData: false });
    return { url, token: await token.toJwt() };
  }

  /** Les noms présents dans la salle ; null si le serveur ne répond pas. */
  async participants(room: string): Promise<string[] | null> {
    try {
      return (await this.api.listParticipants(room)).map((p) => p.identity);
    } catch (e) {
      if (e instanceof TwirpError && e.code === 'not_found') return [];
      this.logger.warn(`Salle illisible : ${String(e)}`);
      return null;
    }
  }

  /** Message envoyé à toute la salle par le serveur, après ses contrôles. */
  async send(room: string, message: object) {
    try {
      await this.api.sendData(room, new TextEncoder().encode(JSON.stringify(message)), DataPacket_Kind.RELIABLE);
    } catch (e) {
      this.logger.warn(`Message non transmis : ${String(e)}`);
      throw new Problem(503, 'communication_unavailable', 'Le service de direct ne répond pas. Réessayez.');
    }
  }

  async remove(room: string, identity: string) {
    // La révocation du jeton n'existe que sur certains déploiements (Cloud, grappe) : voir LiveController.audience.
    await this.api.removeParticipant(room, identity, { revokeTokenTs: BigInt(Math.floor(Date.now() / 1000)) }).catch((e: unknown) => this.logger.warn(`Exclusion : ${String(e)}`));
  }

  async close(room: string) {
    await this.api.deleteRoom(room).catch((e: unknown) => this.logger.warn(`Fermeture : ${String(e)}`));
  }
}
