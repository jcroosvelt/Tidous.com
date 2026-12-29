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

/** Les vidéos de l'hébergeur vidéo ont une adresse complète ; le reste vient de l'API. */
export const mediaUrl = (path: string | null | undefined) => (path ? (path.startsWith('https://') ? path : `${apiUrl}${path}`) : null);

async function send(method: string, path: string, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { 'x-tidous-client': 'web' };
  if (access) headers.authorization = `Bearer ${access}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${apiUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'include', signal: AbortSignal.timeout(20_000) });
}

/** La fenêtre qui redemande le mot de passe (voir components/confirm). */
let confirmation: (() => Promise<boolean>) | null = null;
export const onConfirmationNeeded = (ask: () => Promise<boolean>) => void (confirmation = ask);

export async function api<T = void>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response = await send(method, path, body);
  if (response.status === 401 && access && !path.startsWith('/v1/auth/re') && (await restore())) response = await send(method, path, body);
  let text = await response.text();
  // Action sur l'argent : le mot de passe est demandé, puis la même demande repart.
  if (response.status === 403 && problem(403, text).code === 'confirmation_required' && confirmation && (await confirmation())) {
    response = await send(method, path, body);
    text = await response.text();
  }
  if (!response.ok) throw problem(response.status, text);
  try {
    return (text ? JSON.parse(text) : undefined) as T;
  } catch {
    return undefined as T;
  }
}

/** Envoie un fichier en disant où en est le transfert. Un jeton périmé est renouvelé une fois. */
export function sendFile(path: string, file: Blob, onProgress: (part: number) => void, retried = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', `${apiUrl}${path}`);
    request.withCredentials = true;
    request.setRequestHeader('x-tidous-client', 'web');
    request.setRequestHeader('content-type', 'application/octet-stream');
    if (access) request.setRequestHeader('authorization', `Bearer ${access}`);
    request.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    request.onerror = () => reject(new TypeError('network'));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve();
      if (request.status === 401 && !retried) return void restore().then((ok) => (ok ? sendFile(path, file, onProgress, true).then(resolve, reject) : reject(problem(401, request.responseText))), reject);
      reject(problem(request.status, request.responseText));
    };
    request.send(file);
  });
}

function problem(status: number, text: string): ApiError {
  let data: { code?: unknown; detail?: unknown } = {};
  try {
    data = JSON.parse(text) ?? {};
  } catch {
    // Réponse sans détail lisible.
  }
  return new ApiError(status, typeof data.code === 'string' ? data.code : undefined, typeof data.detail === 'string' ? data.detail : undefined);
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
