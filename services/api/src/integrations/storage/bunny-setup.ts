import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Config } from '../../config/env.js';

/**
 * Réglage automatique de Bunny à partir de la seule clé du compte : la bibliothèque vidéo, sa sécurité,
 * son filigrane et la zone de fichiers privée. Rejouable sans effet : seuls les écarts sont corrigés.
 * Les champs suivent les types officiels « @bunny.net/openapi-client ».
 */

const WATERMARK = fileURLToPath(new URL('../../../assets/watermark.png', import.meta.url));
/** Extensions que le site lit ou télécharge depuis un autre domaine. */
const CORS = ['mp4', 'm3u8', 'ts', 'm4s', 'webp', 'jpg'];

interface Library {
  Id: number;
  Name: string | null;
  ApiKey: string | null;
  PullZoneId: number;
  HasWatermark: boolean;
  EnableMP4Fallback: boolean;
  BlockNoneReferrer: boolean;
  AllowDirectPlay: boolean;
  PlayerTokenAuthenticationEnabled: boolean;
  WebhookUrl: string | null;
}
interface PullZone {
  Hostnames: { Value: string | null; IsSystemHostname: boolean }[] | null;
  ZoneSecurityEnabled: boolean;
  ZoneSecurityKey: string | null;
  ZoneSecurityIncludeHashRemoteIP: boolean;
  BlockNoneReferrer?: boolean;
  EnableAccessControlOriginHeader: boolean;
  AccessControlOriginHeaderExtensions: string[] | null;
}
interface Zone {
  Name: string | null;
  Password: string | null;
  StorageHostname: string | null;
  Deleted: boolean;
  PullZones: unknown[] | null;
}
type Page<T> = T[] | { Items?: T[] | null };
const items = <T>(page: Page<T>): T[] => (Array.isArray(page) ? page : (page.Items ?? []));

/** Une étape en échec, décrite sans rien révéler des clés. */
class Step extends Error {}

function client(account: NonNullable<Config['bunnyAccount']>) {
  return async <T>(step: string, path: string, init: { method?: string; json?: unknown; body?: Uint8Array<ArrayBuffer>; type?: string } = {}): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(`${account.apiUrl}${path}`, {
        method: init.method ?? 'GET',
        headers: { AccessKey: account.apiKey, accept: 'application/json', ...(init.json !== undefined && { 'content-type': 'application/json' }), ...(init.type && { 'content-type': init.type }) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new Step(`${step} : Bunny injoignable`);
    }
    if (!response.ok) throw new Step(response.status === 401 ? 'clé du compte refusée par Bunny' : `${step} : refus ${response.status}`);
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };
}

async function stream(account: NonNullable<Config['bunnyAccount']>): Promise<NonNullable<Config['bunnyStream']>> {
  const call = client(account);
  const all = items(await call<Page<Library>>('liste des bibliothèques', '/videolibrary?page=1&perPage=100'));
  let found = account.libraryId
    ? all.find((l) => String(l.Id) === account.libraryId)
    : (all.find((l) => /tidous/i.test(l.Name ?? '')) ?? (all.length === 1 ? all[0] : undefined));
  if (!found && account.libraryId) throw new Step('BUNNY_STREAM_LIBRARY_ID ne correspond à aucune bibliothèque');
  found ??= await call<Library>('création de la bibliothèque', '/videolibrary', { method: 'POST', json: { Name: 'Tidous stream' } });
  let library = await call<Library>('lecture de la bibliothèque', `/videolibrary/${found.Id}`);

  if (!library.HasWatermark) {
    await call('filigrane', `/videolibrary/${library.Id}/watermark`, { method: 'PUT', body: new Uint8Array(await readFile(WATERMARK)), type: 'image/png' });
    // En haut à droite, 20 % de la largeur, comme sur les photos.
    await call('position du filigrane', `/videolibrary/${library.Id}`, { method: 'POST', json: { WatermarkPositionLeft: 77, WatermarkPositionTop: 3, WatermarkWidth: 20 } });
  }
  const webhook = account.webhookUrl ?? library.WebhookUrl;
  // Sans jeton de lecteur et sans lecture directe désactivée, n'importe qui regarderait par la page de Bunny.
  if (!library.EnableMP4Fallback || library.BlockNoneReferrer || library.AllowDirectPlay || !library.PlayerTokenAuthenticationEnabled || library.WebhookUrl !== webhook) {
    await call('réglages de la bibliothèque', `/videolibrary/${library.Id}`, {
      method: 'POST',
      json: { EnableMP4Fallback: true, BlockNoneReferrer: false, AllowDirectPlay: false, EnableTokenAuthentication: true, PlayerTokenAuthenticationEnabled: true, ...(webhook && { WebhookUrl: webhook }) },
    });
    library = await call<Library>('lecture de la bibliothèque', `/videolibrary/${library.Id}`);
  }

  const zonePath = `/pullzone/${library.PullZoneId}`;
  let zone = await call<PullZone>('lecture de la diffusion', zonePath);
  const extensions = zone.AccessControlOriginHeaderExtensions ?? [];
  if (!zone.ZoneSecurityEnabled || zone.ZoneSecurityIncludeHashRemoteIP || zone.BlockNoneReferrer || !zone.EnableAccessControlOriginHeader || CORS.some((e) => !extensions.includes(e))) {
    await call('sécurité de la diffusion', zonePath, {
      method: 'POST',
      json: { ZoneSecurityEnabled: true, ZoneSecurityIncludeHashRemoteIP: false, BlockNoneReferrer: false, EnableAccessControlOriginHeader: true, AccessControlOriginHeaderExtensions: [...new Set([...extensions, ...CORS])] },
    });
    zone = await call<PullZone>('lecture de la diffusion', zonePath);
  }
  // Sans liens signés, les vidéos seraient publiques : on préfère ne pas activer la vidéo.
  if (!zone.ZoneSecurityEnabled || !zone.ZoneSecurityKey) throw new Step('les liens signés ne sont pas activés');
  const hosts = zone.Hostnames ?? [];
  const cdnHost = (hosts.find((h) => h.IsSystemHostname) ?? hosts[0])?.Value;
  if (!cdnHost || !library.ApiKey) throw new Step('adresse ou clé de la bibliothèque absente');
  return { apiUrl: account.streamUrl, libraryId: String(library.Id), apiKey: library.ApiKey, cdnHost, tokenKey: zone.ZoneSecurityKey };
}

async function storage(account: NonNullable<Config['bunnyAccount']>): Promise<NonNullable<Config['bunnyStorage']>> {
  const call = client(account);
  const all = items(await call<Page<Zone>>('liste des zones de fichiers', '/storagezone'));
  // Seule une zone sans diffusion publique peut garder les pièces d'identité.
  const zone = all.find((z) => !z.Deleted && /^tidous/i.test(z.Name ?? '') && !z.PullZones?.length)
    ?? (await call<Zone>('création de la zone de fichiers', '/storagezone', { method: 'POST', json: { Name: `tidous-files-${randomBytes(4).toString('hex')}`, Region: 'DE' } }));
  const host = zone.StorageHostname || 'storage.bunnycdn.com';
  if (!zone.Name || !zone.Password || !/^([a-z]{2,3}\.)?storage\.bunnycdn\.com$/.test(host)) throw new Step('zone de fichiers incomplète');
  return { url: account.storageUrl ?? `https://${host}`, zone: zone.Name, password: zone.Password };
}

/** Complète les réglages absents. Un échec laisse la fonction éteinte et dit où il s'est produit. */
export async function setupBunny(config: Config): Promise<void> {
  const account = config.bunnyAccount;
  if (!account) return;
  const failures: string[] = [];
  const attempt = async <T>(run: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch (error) {
      const reason = error instanceof Step ? error.message : 'réponse inattendue de Bunny';
      console.error(`Réglage de Bunny : ${reason}`, error instanceof Step ? '' : error);
      failures.push(reason);
    }
  };
  config.bunnyStream ??= await attempt(() => stream(account));
  config.bunnyStorage ??= await attempt(() => storage(account));
  config.bunnyStatus = failures.length ? `erreur : ${[...new Set(failures)].join(' ; ')}` : 'prêt';
}
