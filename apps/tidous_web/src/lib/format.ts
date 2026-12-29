/** Les montants circulent en centimes, une valeur par devise. En Haïti (`currency` vaut HTG) on montre
 * les deux prix ; ailleurs, le prix en dollars seulement. */
export function money(htg: number | null | undefined, usd: number | null | undefined, currency: string): string {
  const units = (cents: number) => (cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2).replace('.', ','));
  const dollars = usd == null ? null : `${units(usd)} $ US`;
  if (currency !== 'HTG') return dollars ?? '—';
  const gourdes = htg == null ? null : `${units(htg)} HTG`;
  return [gourdes, dollars].filter(Boolean).join(' · ') || '—';
}

/** « 2,50 » devient 250 ; null si la saisie n'est pas un montant positif. */
export function parsePrice(input: string): number | null {
  const match = /^(\d{1,7})([.,](\d{1,2}))?$/.exec(input.trim().replaceAll(' ', ''));
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

/** 250 devient « 2.50 », pour préremplir un champ. */
export const amount = (cents: number | null | undefined) => (cents == null ? '' : cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2));

/** 22.5 donne « 22,5 % ». */
export const percentLabel = (value: number) => `${String(value).replace('.', ',')} %`;

const two = (n: number) => String(n).padStart(2, '0');

/** « 03:15 » à partir de secondes. */
/** « 05/08/2026 », à l'heure de l'appareil. */
export const dayLabel = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** « 05/08/2026 14:30 », à l'heure de l'appareil. */
export const momentLabel = (iso: string) => {
  const d = new Date(iso);
  return `${dayLabel(iso)} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

export const clock = (seconds: number) => {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};

/** Ajoute les barres pendant la frappe : le clavier à chiffres des téléphones n'en a pas. */
export const slashDate = (text: string) => text.replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{1,2}\/\d{2})(\d)/, '$1/$2');

/** Lit une date « JJ/MM/AAAA » (ou avec des points, des tirets, sans rien) ; null si elle n'existe pas. */
export function parseBirthDate(text: string): Date | null {
  const value = text.trim();
  const match = /^(\d{1,2})[/.\- ,](\d{1,2})[/.\- ,](\d{4})$/.exec(value) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(value);
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && date.getUTCDate() === day && date.getUTCMonth() === month - 1 ? date : null;
}

export const isAdult = (birth: Date, today: Date) => Date.UTC(birth.getUTCFullYear() + 18, birth.getUTCMonth(), birth.getUTCDate()) <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
