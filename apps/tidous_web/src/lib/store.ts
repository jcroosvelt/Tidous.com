import { useLayoutEffect, useState } from 'preact/hooks';

export type Signal<T> = { get(): T; set(next: T): void; subscribe(listener: () => void): () => void };

/** Une valeur partagée que les écrans suivent. */
export function signal<T>(initial: T): Signal<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function useSignal<T>(source: Signal<T>): T {
  const [, redraw] = useState(0);
  const seen = source.get();
  useLayoutEffect(() => {
    const unsubscribe = source.subscribe(() => redraw((n) => n + 1));
    // La valeur a pu changer entre le dessin et l'abonnement.
    if (!Object.is(seen, source.get())) redraw((n) => n + 1);
    return unsubscribe;
  }, [source]);
  return seen;
}
