import { Inject, Injectable } from '@nestjs/common';
import { Problem } from '../../common/problem.js';
import { CONFIG, type Config } from '../../config/env.js';

const TAG = 'app-v';
type GithubRelease = { id: number; tag_name: string };

/** Les fichiers de l'application sont gardés dans les « Releases » du dépôt, une seule à la fois. */
@Injectable()
export class GithubReleases {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  ensure() {
    if (!this.config.releases.token) throw new Problem(503, 'github_not_configured', 'Le jeton GitHub n’est pas encore ajouté au serveur.');
  }

  /** Publie le fichier et rend son adresse de téléchargement. */
  async publish(code: number, name: string, apk: Buffer, notes: string): Promise<string> {
    const tag = `${TAG}${code}`;
    const file = `Tidous-${name.replace(/[^A-Za-z0-9.-]/g, '-')}.apk`;
    await this.remove(code); // reste d'un essai interrompu
    const draft = await this.call<GithubRelease>('POST', '/releases', { tag_name: tag, name: `Tidous ${name}`, body: notes, draft: true });
    const uploaded = await this.request(`${this.config.releases.uploadUrl}/repos/${this.config.releases.repo}/releases/${draft.id}/assets?name=${file}`, {
      method: 'POST',
      headers: { 'content-type': 'application/vnd.android.package-archive' },
      body: new Uint8Array(apk),
    });
    if (!uploaded.ok) throw failed(uploaded.status);
    await this.call('PATCH', `/releases/${draft.id}`, { draft: false, make_latest: 'true' });
    return `https://github.com/${this.config.releases.repo}/releases/download/${tag}/${file}`;
  }

  /** Supprime toutes les autres versions de l'application, et elles seules. */
  async keepOnly(code: number) {
    for (const r of await this.list()) if (r.tag_name.startsWith(TAG) && r.tag_name !== `${TAG}${code}`) await this.drop(r);
  }

  async remove(code: number) {
    for (const r of await this.list()) if (r.tag_name === `${TAG}${code}`) await this.drop(r);
  }

  private list = () => this.call<GithubRelease[]>('GET', '/releases?per_page=100');

  private async drop(release: GithubRelease) {
    await this.call('DELETE', `/releases/${release.id}`);
    // Le repère de version reste après la suppression ; 422 : une version restée en brouillon n'en a pas.
    await this.call('DELETE', `/git/refs/tags/${release.tag_name}`, undefined, [404, 422]);
  }

  private async call<T>(method: string, path: string, body?: object, ignore: number[] = []): Promise<T> {
    this.ensure();
    const response = await this.request(`${this.config.releases.apiUrl}/repos/${this.config.releases.repo}${path}`, { method, body: body && JSON.stringify(body) });
    if (!response.ok && !ignore.includes(response.status)) throw failed(response.status);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  private request(url: string, init: RequestInit) {
    const headers = { authorization: `Bearer ${this.config.releases.token}`, accept: 'application/vnd.github+json', 'user-agent': 'tidous', ...(init.headers as Record<string, string>) };
    return fetch(url, { ...init, headers, signal: AbortSignal.timeout(240_000) }).catch(() => {
      throw failed(0);
    });
  }
}

const failed = (status: number) => new Problem(502, 'github_failed', status === 401 || status === 403 ? 'GitHub refuse le jeton du serveur.' : 'GitHub n’a pas accepté la demande. Réessayez.');
