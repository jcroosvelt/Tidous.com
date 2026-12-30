import { apiUrl } from './api';
import { useQuery } from './query';

export type Release = { id: string; versionName: string; size: number; notes: string; url: string };

/** La version de l'application Android proposée par le serveur ; null tant qu'aucune n'est publiée. */
export const useRelease = () => useQuery('release', async () => {
  const response = await fetch(`${apiUrl}/v1/app/release`);
  return response.ok ? ((await response.json()) as { release: Release | null }).release : null;
}).data ?? null;

/** L'APK ne s'installe que sur Android et sur les Chromebook. */
export const canInstall = () => /Android|CrOS/.test(navigator.userAgent);

/** iPhone et iPad (ce dernier se présente comme un Mac) : pas d'APK, le site s'ajoute à l'écran d'accueil. */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export const onHomeScreen = () => (navigator as { standalone?: boolean }).standalone === true;

/** La PWA ne sert qu'à l'iPhone : ailleurs le site ne se déclare pas installable. */
export function offerHomeScreen() {
  if (!isIOS()) return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = '/manifest.json';
  document.head.append(link);
}

export const megabytes = (size: number) => `${Math.round(size / 1_000_000)} Mo`;
