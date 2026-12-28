import { useEffect, useRef } from 'preact/hooks';
import { language } from '../lib/i18n';
import { inCreatorSpace } from '../lib/site';
import { useSignal } from '../lib/store';
import { useSite } from '../lib/video';

type GoogleId = {
  initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
};

let script: Promise<GoogleId> | null = null;

/** Le programme de Google n'est chargé que sur les écrans qui montrent son bouton : le reste du site reste léger. */
function load(): Promise<GoogleId> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://accounts.google.com/gsi/client';
    tag.async = true;
    tag.onload = () => resolve((window as unknown as { google: { accounts: { id: GoogleId } } }).google.accounts.id);
    tag.onerror = () => {
      script = null;
      reject(new TypeError('network'));
    };
    document.head.append(tag);
  });
  return script;
}

/** Vide tant que Google n'est pas réglé sur le serveur, et dans l'espace d'un créateur (adresse inconnue de Google). */
export function useGoogleClientId(): string | null {
  const id = useSite()?.googleClientId;
  return id && !inCreatorSpace(window.location.hostname) ? id : null;
}

export function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const handler = useRef(onCredential);
  handler.current = onCredential;
  const locale = useSignal(language);
  useEffect(() => {
    let shown = true;
    load().then(
      (google) => {
        if (!shown || !box.current) return;
        google.initialize({ client_id: clientId, callback: (response) => handler.current(response.credential) });
        box.current.replaceChildren();
        google.renderButton(box.current, { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', width: Math.min(box.current.clientWidth || 320, 400), locale });
      },
      // Sans réseau vers Google, la connexion par e-mail reste là.
      () => undefined,
    );
    return () => void (shown = false);
  }, [clientId, locale]);
  return <div class="google-button" ref={box} />;
}
