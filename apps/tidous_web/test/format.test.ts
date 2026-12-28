import { describe, expect, it } from 'vitest';
import { money, parseBirthDate, parsePrice, slashDate } from '../src/lib/format';

describe('prix', () => {
  it('lit une saisie avec virgule ou point, et refuse ce qui n’est pas un montant', () => {
    expect([parsePrice('2,50'), parsePrice('49'), parsePrice('0.5'), parsePrice('1 320')]).toEqual([250, 4900, 50, 132000]);
    expect([parsePrice(''), parsePrice('0'), parsePrice('-3'), parsePrice('2,555'), parsePrice('abc'), parsePrice('99999999')]).toEqual([null, null, null, null, null, null]);
  });

  it('montre les deux devises en Haïti, le dollar ailleurs', () => {
    expect(money(39600, 300, 'HTG')).toBe('396 HTG · 3 $ US');
    expect(money(39600, 300, 'USD')).toBe('3 $ US');
    expect(money(null, null, 'USD')).toBe('—');
  });
});

describe('date de naissance au clavier à chiffres', () => {
  it('ajoute les barres pendant la frappe et accepte une date sans barres', () => {
    const typed = [...'05031990'].reduce((text, key) => slashDate(text + key), '');
    expect(typed).toBe('05/03/1990');
    expect(slashDate('05/')).toBe('05/');
    for (const text of ['05031990', '5.3.1990', '05-03-1990', typed]) expect(parseBirthDate(text)).toEqual(new Date(Date.UTC(1990, 2, 5)));
    expect(parseBirthDate('31022000')).toBeNull();
  });
});
