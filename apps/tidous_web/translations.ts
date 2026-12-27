// Lit les traductions de l'application Flutter : une seule liste de phrases pour le site et l'application.
import { readFileSync } from 'node:fs';

type Token = { text: string } | { sign: string };

function tokens(source: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i]!;
    if (c === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
    } else if (c === "'" || c === '"') {
      let text = '';
      for (i++; i < source.length && source[i] !== c; i++) {
        if (source[i] === '\\') {
          const next = source[++i]!;
          text += next === 'n' ? '\n' : next;
        } else text += source[i];
      }
      i++;
      // Deux chaînes qui se suivent n'en font qu'une, comme en Dart.
      const last = out.at(-1);
      if (last && 'text' in last) last.text += text;
      else out.push({ text });
    } else {
      if ('{}[]:,;'.includes(c)) out.push({ sign: c });
      i++;
    }
  }
  return out;
}

export function readTranslations(file: string): Record<string, [string, string, string]> {
  const source = readFileSync(file, 'utf8');
  const list = tokens(source.slice(source.indexOf('{', source.indexOf('const translations'))));
  const out: Record<string, [string, string, string]> = {};
  for (let i = 1; i < list.length; i++) {
    const key = list[i]!;
    if ('sign' in key) continue;
    const values: string[] = [];
    let j = i + 1;
    for (; j < list.length; j++) {
      const t = list[j]!;
      if ('text' in t) values.push(t.text);
      else if (t.sign === ']') break;
    }
    if (values.length !== 3) throw new Error(`Traduction incomplète : ${key.text}`);
    out[key.text] = values as [string, string, string];
    i = j;
  }
  return out;
}
