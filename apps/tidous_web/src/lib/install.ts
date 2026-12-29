import { signal } from './store';

type InstallOffer = Event & { prompt(): Promise<unknown> };

/** Le navigateur propose d'installer le site comme application (Windows, Mac, Linux, Chromebook, Android). */
export const installOffer = signal<InstallOffer | null>(null);

export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installOffer.set(event as InstallOffer);
  });
  window.addEventListener('appinstalled', () => installOffer.set(null));
}

/** Une proposition du navigateur ne sert qu'une fois. */
export async function install() {
  const offer = installOffer.get();
  installOffer.set(null);
  await offer?.prompt();
}
