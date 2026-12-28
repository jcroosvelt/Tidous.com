import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guard, parse } from '../src/lib/router';
import { inCreatorSpace, isOwnDomain, onSiteDomain } from '../src/lib/site';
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

describe('adresses des créateurs', () => {
  it('distingue le site, l’espace d’un créateur et son propre nom de domaine', () => {
    for (const host of ['tidous.com', 'www.tidous.com', 'localhost', 'tidous-web.vercel.app']) expect([inCreatorSpace(host), isOwnDomain(host)], host).toEqual([false, false]);
    expect([onSiteDomain('maria.tidous.com'), inCreatorSpace('maria.tidous.com'), isOwnDomain('maria.tidous.com')]).toEqual([true, true, false]);
    for (const host of ['maria.example', 'eviltidous.com', 'tidous.com.example']) expect([onSiteDomain(host), isOwnDomain(host)], host).toEqual([false, true]);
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
