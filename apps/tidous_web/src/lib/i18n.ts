import translations from 'virtual:translations';
import { onSiteDomain, siteDomain } from './site';
import { signal } from './store';

/** Langues proposées, chacune nommée dans sa propre langue. */
export const languages = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português' } as const;
export type Language = keyof typeof languages;

const KEY = 'tidous.lang';
const known = (code: string | null): code is Language => code !== null && code in languages;

/** Ces préférences suivent d'une adresse du site à l'autre, par un cookie du domaine. */
const shared = (key: string) => [KEY, 'tidous.signed', 'tidous.icon'].includes(key) && onSiteDomain(window.location.hostname);

export function storedValue(key: string): string | null {
  try {
    if (shared(key)) {
      const found = `; ${document.cookie}`.split(`; ${key}=`)[1];
      return found === undefined ? null : decodeURIComponent(found.split(';')[0]!);
    }
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storeValue(key: string, value: string | null): void {
  try {
    if (shared(key)) document.cookie = `${key}=${encodeURIComponent(value ?? '')}; domain=${siteDomain}; path=/; max-age=${value === null ? 0 : 180 * 86400}; SameSite=Lax; Secure`;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Stockage refusé (navigation privée) : le choix vaut pour cette visite.
  }
}

/** La langue choisie, sinon celle de l'appareil, sinon le français. */
function first(): Language {
  const saved = storedValue(KEY);
  if (known(saved)) return saved;
  const device = typeof navigator === 'undefined' ? null : navigator.language.slice(0, 2);
  return known(device) ? device : 'fr';
}

export const language = signal<Language>(first());

export function chooseLanguage(code: Language): void {
  storeValue(KEY, code);
  language.set(code);
}

/** Le texte dans la langue choisie. La phrase française sert de clé ; `{0}`, `{1}`… sont remplacés par `args`. */
export function tr(french: string, args: readonly unknown[] = []): string {
  const index = ['en', 'es', 'pt'].indexOf(language.get());
  const text = index < 0 ? french : (translations[french]?.[index] ?? french);
  // Espaces insécables : un guillemet ne passe jamais seul à la ligne.
  return args.reduce<string>((out, value, i) => out.replaceAll(`{${i}}`, String(value)), text.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»'));
}
