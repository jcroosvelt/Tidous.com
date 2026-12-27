import { useLayoutEffect, useState } from 'preact/hooks';

type Entry = { data?: unknown; error?: unknown; loading: boolean; version: number; fetch: () => Promise<unknown>; listeners: Set<() => void> };

const cache = new Map<string, Entry>();

function run(entry: Entry): void {
  const version = ++entry.version;
  entry.loading = true;
  const done = () => {
    entry.loading = false;
    for (const listener of [...entry.listeners]) listener();
  };
  entry.fetch().then(
    (data) => {
      // Une relecture plus récente a pu partir entre-temps.
      if (version !== entry.version) return;
      entry.data = data;
      entry.error = undefined;
      done();
    },
    (error: unknown) => {
      if (version !== entry.version) return;
      entry.error = error;
      done();
    },
  );
}

export type Query<T> = { data: T | undefined; error: unknown; loading: boolean };

/** Lit une donnée et la partage entre les écrans qui demandent la même clé. */
export function useQuery<T>(key: string | null, fetch: () => Promise<T>): Query<T> {
  const [, redraw] = useState(0);
  let entry = key === null ? undefined : cache.get(key);
  if (key !== null && !entry) {
    entry = { loading: true, version: 0, fetch, listeners: new Set() };
    cache.set(key, entry);
    run(entry);
  }
  useLayoutEffect(() => {
    if (!entry || key === null) return;
    const current = entry;
    const listener = () => redraw((n) => n + 1);
    current.listeners.add(listener);
    // La réponse a pu arriver avant l'abonnement.
    if (!current.loading) listener();
    return () => {
      current.listeners.delete(listener);
      // Plus personne ne regarde : la prochaine visite relira le serveur.
      queueMicrotask(() => {
        if (current.listeners.size === 0 && cache.get(key) === current) cache.delete(key);
      });
    };
  }, [entry, key]);
  return { data: entry?.data as T | undefined, error: entry?.error, loading: entry?.loading ?? false };
}

/** Relit ce qui commence par `prefix` ; l'ancienne valeur reste affichée pendant la relecture. */
export function invalidate(prefix: string): void {
  for (const [key, entry] of cache) if (key.startsWith(prefix)) run(entry);
}

/** Changement de compte : rien de ce qui a été lu avant ne doit rester. */
export function resetQueries(): void {
  for (const entry of cache.values()) {
    entry.data = undefined;
    entry.error = undefined;
    run(entry);
    for (const listener of [...entry.listeners]) listener();
  }
}
