import { render } from 'preact';
import { App } from './app';
import { api } from './lib/api';
import { showAppIcon } from './lib/app-icon';
import { replace, startRouter } from './lib/router';
import { startSession } from './lib/session';
import { inCreatorSpace, isOwnDomain } from './lib/site';
import './styles.css';
import { offerHomeScreen } from './lib/release';

/** À l'adresse d'un créateur, on demande d'abord au serveur de qui il s'agit. Faux si on part ailleurs. */
async function arrive(): Promise<boolean> {
  const { hostname, hash } = window.location;
  const own = isOwnDomain(hostname);
  if (!own && !(inCreatorSpace(hostname) && (hash === '' || hash === '#/'))) return true;
  const found = await api<{ username: string; url: string }>('GET', `/v1/addresses/resolve?host=${encodeURIComponent(hostname)}`).catch(() => null);
  if (!found) return true;
  if (!own) {
    replace(`/c/${encodeURIComponent(found.username)}`);
    return true;
  }
  window.location.replace(found.url);
  return false;
}

startRouter();
void arrive().then((stay) => {
  if (!stay) return;
  showAppIcon();
  void startSession();
  const root = document.getElementById('app')!;
  // La silhouette qui tournait depuis le HTML laisse la place au site.
  root.textContent = '';
  render(<App />, root);
});

offerHomeScreen();
