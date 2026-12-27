import translations from 'virtual:translations';
import { signal } from './store';

/** Langues proposées, chacune nommée dans sa propre langue. */
export const languages = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português' } as const;
export type Language = keyof typeof languages;

const KEY = 'tidous.lang';
const known = (code: string | null): code is Language => code !== null && code in languages;

export function storedValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storeValue(key: string, value: string | null): void {
  try {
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
  return args.reduce<string>((out, value, i) => out.replaceAll(`{${i}}`, String(value)), text);
}
