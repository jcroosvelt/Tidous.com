import { tr } from './i18n';

/** Vide en ligne : `/v1` est relayé à l'API par le même domaine. */
export const apiUrl = import.meta.env.VITE_API_URL ?? '';
export const realtimeUrl = import.meta.env.VITE_REALTIME_URL || apiUrl;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly detail: string | undefined,
  ) {
    super(detail ?? code ?? `HTTP ${status}`);
  }
}

/** Gardé en mémoire seulement ; le jeton de renouvellement reste dans un cookie illisible par la page. */
let access: string | null = null;
let refreshing: Promise<boolean> | null = null;

export const accessToken = () => access;
export const accept = (body: { accessToken: string }) => void (access = body.accessToken);
export const forget = () => void (access = null);

export const mediaUrl = (path: string | null | undefined) => (path ? `${apiUrl}${path}` : null);

async function send(method: string, path: string, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { 'x-tidous-client': 'web' };
  if (access) headers.authorization = `Bearer ${access}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${apiUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'include', signal: AbortSignal.timeout(20_000) });
}

export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response = await send(method, path, body);
  if (response.status === 401 && access && !path.startsWith('/v1/auth/re') && (await restore())) response = await send(method, path, body);
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const problem = (data ?? {}) as { code?: unknown; detail?: unknown };
    throw new ApiError(response.status, typeof problem.code === 'string' ? problem.code : undefined, typeof problem.detail === 'string' ? problem.detail : undefined);
  }
  return data as T;
}

/** Un seul renouvellement à la fois : le serveur ferme la session si un jeton est rejoué. */
export function restore(): Promise<boolean> {
  refreshing ??= renew().finally(() => (refreshing = null));
  return refreshing;
}

async function renew(): Promise<boolean> {
  // Deux onglets ne renouvellent pas en même temps : ils partagent le même cookie.
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request('tidous-refresh', request) : request();
}

async function request(): Promise<boolean> {
  try {
    accept(await api<{ accessToken: string }>('POST', '/v1/auth/refresh', {}));
    return true;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    forget();
    return false;
  }
}

/** Message lisible à partir d'une erreur `application/problem+json` de l'API. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'rate_limited') return tr('Trop d’essais. Réessayez dans une minute.');
    if (error.detail) return tr(error.detail);
    return tr('Une erreur est survenue.');
  }
  // `fetch` lève TypeError quand le réseau manque et TimeoutError quand l'attente dépasse le délai.
  if (error instanceof TypeError || (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError'))) return tr('Serveur injoignable. Vérifiez votre connexion.');
  return tr('Une erreur est survenue.');
}
