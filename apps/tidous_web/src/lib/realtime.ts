import { accessToken, realtimeUrl, restore } from './api';
import { invalidate } from './query';

/** Écoute le serveur et relit ce qui a changé. Aucun contenu ne passe par cette connexion.
 *  Coupée, le site continue d'interroger à intervalles espacés. Rend de quoi la fermer. */
export function listen(): () => void {
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout>;
  let failures = 0;
  let closed = false;

  const later = () => void (retry = setTimeout(connect, 1000 * 2 ** Math.min(failures++, 5)));

  function connect(): void {
    const token = accessToken();
    if (closed) return;
    if (!token) return later();
    const url = new URL('/v1/realtime', realtimeUrl || window.location.href);
    url.protocol = url.protocol.replace('http', 'ws');
    const ws = (socket = new WebSocket(url));
    ws.onopen = () => ws.send(JSON.stringify({ token }));
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data as string) as { type?: string; conversation?: string };
      if (data.type === 'ready') failures = 0;
      // « ready » : relire ce qui est arrivé pendant la coupure.
      if (data.type === 'ready' || data.type === 'message') {
        invalidate(data.conversation ? `thread:${data.conversation}` : 'thread:');
        invalidate('conversations:');
        invalidate('inbox');
      }
      if (data.type === 'notification') {
        invalidate('inbox');
        invalidate('requests');
      }
    };
    ws.onclose = (event) => {
      if (closed) return;
      // Jeton périmé : on le renouvelle avant de revenir.
      if (event.code === 4001) void restore().catch(() => {}).finally(later);
      else later();
    };
  }

  connect();
  return () => {
    closed = true;
    clearTimeout(retry);
    socket?.close();
  };
}
