import { tr } from '../lib/i18n';
import { Field, Switch } from '../ui/ui';

const two = (n: number) => String(n).padStart(2, '0');

/** La valeur d'un champ « date et heure », à l'heure de l'appareil. */
export const localInput = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;

/** La date choisie si elle est à venir et à moins de 90 jours, sinon null. */
export function scheduleDate(value: string): Date | null {
  const at = new Date(value);
  const delay = at.getTime() - Date.now();
  return delay > 0 && delay <= 90 * 86_400_000 ? at : null;
}

/** Choix d'une mise en ligne plus tard. `value` null : dès que possible. */
export function ScheduleFields({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const tomorrow = () => localInput(new Date(Date.now() + 86_400_000));
  return (
    <>
      <Switch title={tr('Programmer la mise en ligne')} subtitle={tr('La publication reste cachée jusqu’à l’heure choisie.')} checked={value !== null} onChange={(on) => onChange(on ? tomorrow() : null)} />
      {value !== null && <Field label={tr('Date et heure')} type="datetime-local" min={localInput(new Date())} value={value} onInput={(e) => onChange(e.currentTarget.value)} />}
    </>
  );
}
