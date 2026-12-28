import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';
import { Brand } from '../ui/ui';

/** Vrai pour un abonné Tidous. Tant qu'on ne sait pas, personne ne l'est. */
export function useSubscribed(signedIn: boolean): boolean {
  const plans = useQuery(signedIn ? 'plans' : null, () => api<{ activeUntil?: string | null }>('GET', '/v1/plans'));
  return !!plans.data?.activeUntil;
}

/**
 * Protège l'écran de qui n'est pas abonné. Aucun navigateur ne permet d'interdire ni de détecter une capture.
 * Sur ordinateur, la page est masquée quand elle perd la main (outils de capture) ; sur téléphone, les
 * notifications ou la barre d'adresse suffisent à la lui faire perdre sans aucune capture : rien n'est fait.
 * Le message sur les captures n'apparaît qu'à la touche Impr. écran.
 */
export function Shield({ signedIn }: { signedIn: boolean }) {
  const subscribed = useSubscribed(signedIn);
  const [away, setAway] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (subscribed) {
      setAway(false);
      setPrinting(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    // Le bouton Google est une page dans la page : y cliquer n'est pas quitter Tidous.
    const lost = () => setAway(document.activeElement?.tagName !== 'IFRAME');
    const back = () => setAway(false);
    const visibility = () => setAway(document.visibilityState !== 'visible');
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'PrintScreen') return;
      void navigator.clipboard?.writeText('').catch(() => {});
      setPrinting(true);
      clearTimeout(timer);
      timer = setTimeout(() => setPrinting(false), 2000);
    };
    const menu = (event: Event) => event.preventDefault();
    if (!touch) window.addEventListener('blur', lost);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', key);
    document.addEventListener('keyup', key);
    document.addEventListener('contextmenu', menu);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('blur', lost);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('keydown', key);
      document.removeEventListener('keyup', key);
      document.removeEventListener('contextmenu', menu);
    };
  }, [subscribed]);

  if (subscribed || !(away || printing)) return null;
  return <div class="veil">{printing ? tr('Contenu masqué.\nLes captures d’écran sont réservées aux abonnés.') : <Brand height={32} />}</div>;
}
