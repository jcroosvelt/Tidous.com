import calculatrice from '@flutter/assets/icons/calculatrice.png';
import boussole from '@flutter/assets/icons/boussole.png';
import meteo from '@flutter/assets/icons/meteo.png';
import notes from '@flutter/assets/icons/notes.png';
import tidous from '@flutter/assets/icons/tidous.png';
import { storedValue, storeValue, tr } from './i18n';
import { signal } from './store';

/** Icônes proposées aux abonnés, les mêmes que dans l'application. */
export const appIcons = { tidous, calculatrice, meteo, notes, boussole };
export type AppIcon = keyof typeof appIcons;

export const iconName = (icon: AppIcon) => ({ tidous: 'Tidous', calculatrice: tr('Calculatrice'), meteo: tr('Météo'), notes: tr('Notes'), boussole: tr('Boussole') })[icon];

const KEY = 'tidous.icon';
const saved = storedValue(KEY);
export const appIcon = signal<AppIcon>(saved !== null && saved in appIcons ? (saved as AppIcon) : 'tidous');

/** L'icône et le nom de l'onglet suivent le choix. */
export function showAppIcon(): void {
  const icon = appIcon.get();
  document.title = iconName(icon);
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (link) link.href = icon === 'tidous' ? '/favicon.png' : appIcons[icon];
}

export function chooseAppIcon(icon: AppIcon): void {
  storeValue(KEY, icon);
  appIcon.set(icon);
  showAppIcon();
}
