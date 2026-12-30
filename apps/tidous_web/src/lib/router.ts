import { signal } from './store';

export type Location = { path: string; query: URLSearchParams };

/** Les adresses portent la page après « # », comme dans l'application : les liens partagés restent valables. */
export function parse(hash: string): Location {
  const raw = hash.replace(/^#/, '') || '/';
  const [path = '/', query = ''] = raw.split('?', 2);
  return { path: path.startsWith('/') ? path : `/${path}`, query: new URLSearchParams(query) };
}

export const location = signal<Location>(parse(typeof window === 'undefined' ? '' : window.location.hash));

const depth = (): number => (window.history.state as { d?: number } | null)?.d ?? 0;
const read = () => {
  location.set(parse(window.location.hash));
  window.scrollTo(0, 0);
};

export function startRouter(): void {
  window.addEventListener('popstate', read);
  window.addEventListener('hashchange', () => {
    if (window.location.hash !== `#${current()}`) read();
  });
}

const current = () => {
  const { path, query } = location.get();
  return query.size ? `${path}?${query}` : path;
};

export function go(to: string): void {
  if (to === current()) return;
  window.history.pushState({ d: depth() + 1 }, '', `#${to}`);
  read();
}

export function replace(to: string): void {
  window.history.replaceState({ d: depth() }, '', `#${to}`);
  read();
}

export function back(): void {
  if (depth() > 0) window.history.back();
  else replace('/');
}

/** Renvoie la page à afficher à la place de `path`, ou null pour la laisser. */
export function guard(signedIn: boolean, path: string): string | null {
  const account = path === '/connexion' || path === '/inscription' || path === '/mot-de-passe';
  // Sans compte : accueil, exploration, aperçus, aide et contact seulement.
  const open = path === '/' || path === '/explorer' || path === '/aide' || path === '/contact' || path === '/installer' || path.startsWith('/video/') || path.startsWith('/c/');
  if (!signedIn) return account || open ? null : '/connexion';
  return account ? '/' : null;
}

/** Les pages que voit un visiteur : la question de l'âge y est posée avant d'afficher quoi que ce soit. */
export const isAccountPage = (path: string) => path === '/connexion' || path === '/inscription' || path === '/mot-de-passe' || path === '/aide' || path === '/contact';
