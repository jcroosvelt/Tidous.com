/** Minuscules, sans accents ni ponctuation, mots séparés par une espace. */
export function normalizeWords(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Les mots de [words] présents en entier dans [text], au singulier ou au pluriel. */
export function flaggedWords(text: string, words: string[]): string[] {
  const haystack = ` ${normalizeWords(text)} `;
  return words.filter((word) => {
    const needle = normalizeWords(word);
    return needle !== '' && (haystack.includes(` ${needle} `) || haystack.includes(` ${needle}s `));
  });
}
