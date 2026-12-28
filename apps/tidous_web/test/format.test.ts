import { describe, expect, it } from 'vitest';
import { money, parsePrice } from '../src/lib/format';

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
