/** Les montants circulent en centimes, une valeur par devise. En Haïti (`currency` vaut HTG) on montre
 * les deux prix ; ailleurs, le prix en dollars seulement. */
export function money(htg: number | null | undefined, usd: number | null | undefined, currency: string): string {
  const units = (cents: number) => (cents % 100 === 0 ? `${cents / 100}` : (cents / 100).toFixed(2).replace('.', ','));
  const dollars = usd == null ? null : `${units(usd)} $ US`;
  if (currency !== 'HTG') return dollars ?? '—';
  const gourdes = htg == null ? null : `${units(htg)} HTG`;
  return [gourdes, dollars].filter(Boolean).join(' · ') || '—';
}

const two = (n: number) => String(n).padStart(2, '0');

/** « 03:15 » à partir de secondes. */
export const clock = (seconds: number) => {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${two(Math.floor(s / 60))}:${two(s % 60)}`;
};

/** Lit une date « JJ/MM/AAAA » ; null si elle n'existe pas. */
export function parseBirthDate(text: string): Date | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && date.getUTCDate() === day && date.getUTCMonth() === month - 1 ? date : null;
}

export const isAdult = (birth: Date, today: Date) => Date.UTC(birth.getUTCFullYear() + 18, birth.getUTCMonth(), birth.getUTCDate()) <= Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
