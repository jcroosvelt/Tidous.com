import { createHash, createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import { Problem } from '../../common/problem.js';
import type { Config } from '../../config/env.js';

const unavailable = () => new Problem(502, 'video_host_error', 'Le service de fichiers ne répond pas. Réessayez.');

/** Appel à Bunny : une panne ou un refus devient une erreur lisible, sans rien révéler des clés. */
async function call(url: string, init: RequestInit & { duplex?: 'half' }, timeout = 15_000): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch {
    throw unavailable();
  }
  if (!response.ok && response.status !== 404) {
    console.error(`Bunny ${init.method ?? 'GET'} ${new URL(url).pathname} : ${response.status}`);
    throw unavailable();
  }
  return response;
}

/**
 * Jeton d'accès d'un fichier du CDN Bunny (schéma HMAC-SHA256 du code officiel
 * BunnyWay/BunnyCDN.TokenAuthentication). Avec `directory`, il ouvre tout un dossier (lecture HLS).
 */
export function bunnyUrl(host: string, key: string, path: string, seconds: number, directory?: string): string {
  const expires = String(Math.floor(Date.now() / 1000) + seconds);
  const data = directory ? `token_path=${directory}` : '';
  const token = 'HS256-' + createHmac('sha256', key).update(`${directory ?? path}${expires}${data}`).digest('base64url');
  return directory
    ? `https://${host}/bcdn_token=${token}&token_path=${encodeURIComponent(directory)}&expires=${expires}${path}`
    : `https://${host}${path}?token=${token}&expires=${expires}`;
}

export interface BunnyVideo {
  status: number;
  encodeProgress: number;
  /** Secondes. */
  length: number;
  width: number;
  height: number;
  rotation?: number | null;
  availableResolutions?: string | null;
  hasMP4Fallback?: boolean;
  storageSize?: number;
  thumbnailFileName?: string | null;
}

/** Bunny Stream : héberge, encode et diffuse les vidéos. */
export class BunnyStream {
  constructor(private readonly config: NonNullable<Config['bunnyStream']>) {}

  private video(path: string, init: RequestInit = {}) {
    const headers = { AccessKey: this.config.apiKey, accept: 'application/json', ...(init.body !== undefined && { 'content-type': 'application/json' }) };
    return call(`${this.config.apiUrl}/library/${this.config.libraryId}/videos${path}`, { ...init, headers });
  }

  /** Réserve une vidéo vide, que le navigateur ou l'application remplira directement. */
  async create(title: string): Promise<string> {
    const response = await this.video('', { method: 'POST', body: JSON.stringify({ title }) });
    const { guid } = (response.ok ? await response.json() : {}) as { guid?: string };
    if (!guid || !/^[0-9a-f-]{36}$/i.test(guid)) throw unavailable();
    return guid;
  }

  async get(guid: string): Promise<BunnyVideo | null> {
    const response = await this.video(`/${encodeURIComponent(guid)}`);
    return response.ok ? ((await response.json()) as BunnyVideo) : null;
  }

  /** Reprend l'encodage depuis le fichier reçu par Bunny ; faux si la vidéo n'y est plus. */
  async reencode(guid: string): Promise<boolean> {
    return (await this.video(`/${encodeURIComponent(guid)}/reencode`, { method: 'POST' })).ok;
  }

  /** « Introuvable » vaut effacé. */
  async remove(guid: string) {
    const response = await this.video(`/${encodeURIComponent(guid)}`, { method: 'DELETE' });
    if (!response.ok && response.status !== 404) throw unavailable();
  }

  /** Autorisation d'envoi direct (protocole TUS) : la clé de la bibliothèque reste sur le serveur. */
  upload(guid: string) {
    const expire = Math.floor(Date.now() / 1000) + 6 * 3600;
    const signature = createHash('sha256').update(`${this.config.libraryId}${this.config.apiKey}${expire}${guid}`).digest('hex');
    return {
      endpoint: `${this.config.apiUrl}/tusupload`,
      headers: { AuthorizationSignature: signature, AuthorizationExpire: String(expire), LibraryId: this.config.libraryId, VideoId: guid },
    };
  }

  /** Lien signé vers un seul fichier de la vidéo : le jeton n'en ouvre aucun autre. */
  url(guid: string, file: string, seconds: number): string {
    return bunnyUrl(this.config.cdnHost, this.config.tokenKey, `/${guid}/${file}`, seconds);
  }

  /**
   * Liste de lecture HLS d'une vidéo, réécrite : chaque définition reçoit un jeton limité à son propre
   * dossier. Un jeton du dossier entier de la vidéo ouvrirait aussi ses MP4 et le fichier d'origine.
   */
  async playlist(guid: string, seconds: number): Promise<string> {
    const response = await call(this.url(guid, 'playlist.m3u8', 60), {});
    const master = response.ok ? await response.text() : '';
    if (!master.startsWith('#EXTM3U')) throw unavailable();
    const root = `/${guid}/`;
    const sign = (reference: string) => {
      const { pathname } = new URL(reference, `https://${this.config.cdnHost}${root}playlist.m3u8`);
      if (!pathname.startsWith(root)) throw unavailable();
      const folder = pathname.slice(0, pathname.lastIndexOf('/') + 1);
      return bunnyUrl(this.config.cdnHost, this.config.tokenKey, pathname, seconds, folder === root ? undefined : folder);
    };
    return master.split('\n').map((line) => {
      const text = line.trim();
      if (!text) return '';
      if (!text.startsWith('#')) return sign(text);
      return text.replace(/URI="([^"]*)"/g, (_, reference: string) => `URI="${sign(reference)}"`);
    }).join('\n');
  }
}

/** Bunny Storage : photos et pièces d'identité, dans une zone sans diffusion publique, lue par le serveur seul. */
export class BunnyFiles {
  constructor(private readonly config: NonNullable<Config['bunnyStorage']>) {}

  private url(key: string) {
    return `${this.config.url}/${this.config.zone}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  async put(key: string, body: Readable | Buffer, size: number) {
    const response = await call(this.url(key), {
      method: 'PUT',
      headers: { AccessKey: this.config.password, 'content-type': 'application/octet-stream', 'content-length': String(size) },
      body: (Buffer.isBuffer(body) ? body : Readable.toWeb(body)) as BodyInit,
      duplex: 'half',
    }, 60_000);
    if (!response.ok) throw unavailable();
  }

  async get(key: string): Promise<{ stream: Readable; size?: number }> {
    const response = await call(this.url(key), { headers: { AccessKey: this.config.password } }, 60_000);
    if (!response.ok || !response.body) throw new Problem(404, 'file_not_found', 'Fichier introuvable.');
    const length = Number(response.headers.get('content-length'));
    return { stream: Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), size: length || undefined };
  }

  async remove(key: string) {
    const response = await call(this.url(key), { method: 'DELETE', headers: { AccessKey: this.config.password } });
    if (!response.ok && response.status !== 404) throw unavailable();
  }
}
