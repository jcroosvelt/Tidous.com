import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guard, parse } from '../src/lib/router';
import { readTranslations } from '../translations';

const root = fileURLToPath(new URL('..', import.meta.url));
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

describe('adresses', () => {
  it('lit la page et ses paramètres après « # »', () => {
    expect(parse('').path).toBe('/');
    expect(parse('#/video/abc?liste=1').path).toBe('/video/abc');
    expect(parse('#/video/abc?liste=1').query.get('liste')).toBe('1');
  });

  it('sans compte, ne montre que l’accueil, l’exploration et les aperçus', () => {
    for (const path of ['/', '/explorer', '/video/x', '/c/maria', '/connexion', '/inscription']) expect(guard(false, path), path).toBeNull();
    for (const path of ['/messages', '/parametres', '/studio', '/moderation']) expect(guard(false, path), path).toBe('/connexion');
    expect(guard(true, '/connexion')).toBe('/');
    expect(guard(true, '/messages')).toBeNull();
  });
});

describe('langues', () => {
  it('chaque texte du site existe en anglais, espagnol et portugais', () => {
    const known = readTranslations(join(root, '../tidous_flutter/lib/core/i18n/translations.dart'));
    const used = sources(join(root, 'src')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]!.replaceAll("\\'", "'").replaceAll('\\n', '\n')));
    expect(used.length).toBeGreaterThan(50);
    expect([...new Set(used)].filter((text) => !known[text])).toEqual([]);
  });
});
