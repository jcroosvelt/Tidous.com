import { api } from './api';
import { language, storedValue, storeValue } from './i18n';

/** Le compte qui a activé les notifications dans ce navigateur. */
const CHOSEN = 'tidous.push';

export const pushSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Sur iPhone et iPad, un site n'a les notifications qu'une fois ajouté à l'écran d'accueil. */
export const needsHomeScreen = () => !pushSupported() && /iPad|iPhone|iPod/.test(navigator.userAgent);

export const pushChosen = (userId: string) => pushSupported() && storedValue(CHOSEN) === userId && Notification.permission === 'granted';

const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const same = (a: ArrayBuffer | null, b: Uint8Array) => a !== null && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);
const current = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

/** Le navigateur n'a pas pu s'abonner auprès de son service de notification. */
export class PushUnavailable extends Error {}

async function register(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = bytes((await api<{ key: string }>('GET', '/v1/push/web')).key);
  let subscription = await pushManager.getSubscription();
  // La clé du serveur a changé : l'ancien abonnement ne recevrait plus rien.
  if (subscription && !same(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => {
    throw new PushUnavailable();
  });
  const { endpoint, keys } = subscription.toJSON();
  await api('POST', '/v1/push/web', { endpoint, p256dh: keys!.p256dh, auth: keys!.auth, language: language.get() });
}

/** À appeler directement sur un toucher : le navigateur n'accepte la demande d'autorisation qu'alors. Faux si refusée. */
export async function enablePush(userId: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await register();
  storeValue(CHOSEN, userId);
  return true;
}

export async function disablePush(): Promise<void> {
  storeValue(CHOSEN, null);
  await forgetPush();
  await (await current())?.unsubscribe();
}

/** Retire ce navigateur du compte sans effacer le choix : il revient à la prochaine connexion. */
export async function forgetPush(): Promise<void> {
  if (!pushSupported()) return;
  const subscription = await current();
  if (subscription) await api('DELETE', '/v1/push/web', { endpoint: subscription.endpoint }).catch(() => {});
}

/** Après une connexion ou un changement de langue. */
export function syncPush(userId: string): void {
  if (pushChosen(userId)) void register().catch(() => {});
}
