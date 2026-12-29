/** Photo de profil et bannière : une adresse par pseudo, que le serveur laisse garder dix minutes. */
import { apiUrl } from './api';
import { storedValue, storeValue } from './i18n';

export type PictureKind = 'avatar' | 'banner';

const key = (username: string) => `tidous.picture.${username.toLowerCase()}`;

export function pictureUrl(username: string, kind: PictureKind): string {
  const version = storedValue(key(username));
  return `${apiUrl}/v1/pictures/${encodeURIComponent(username)}/${kind}${version ? `?v=${version}` : ''}`;
}

/** Après un changement : cet appareil ne doit pas garder l'ancienne image. */
export const pictureChanged = (username: string) => storeValue(key(username), String(Date.now()));
