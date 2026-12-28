import { parsePrice } from '../lib/format';
import { tr } from '../lib/i18n';
import { Field } from '../ui/ui';

/** Deux montants : gourdes pour Haïti, dollars pour les autres pays. */
export type Prices = { htg: string; usd: string };

/** Le dollar est obligatoire ; des gourdes vides suivent le taux. Null si la saisie est mauvaise. */
export function readPrices({ htg, usd }: Prices): { htg: number | null; usd: number } | null {
  const dollars = parsePrice(usd);
  const gourdes = parsePrice(htg);
  return dollars === null || (gourdes === null && htg.trim() !== '') ? null : { htg: gourdes, usd: dollars };
}

export function PriceFields({ value, onChange }: { value: Prices; onChange: (value: Prices) => void }) {
  return (
    <div class="prices">
      <Field label={tr('Prix en gourdes')} inputMode="decimal" placeholder={tr('Selon le taux')} helper={tr('Vide = au taux')} value={value.htg} onInput={(e) => onChange({ ...value, htg: e.currentTarget.value })} />
      <Field label={tr('Prix en dollars US')} inputMode="decimal" value={value.usd} onInput={(e) => onChange({ ...value, usd: e.currentTarget.value })} />
    </div>
  );
}
