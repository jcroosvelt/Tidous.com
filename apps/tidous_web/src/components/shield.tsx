import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useQuery } from '../lib/query';

/** Vrai pour un abonné Tidous. Tant qu'on ne sait pas, personne ne l'est. */
export function useSubscribed(signedIn: boolean): boolean {
  const plans = useQuery(signedIn ? 'plans' : null, () => api<{ activeUntil?: string | null }>('GET', '/v1/plans'));
  return !!plans.data?.activeUntil;
}

/**
 * Protège l'écran de qui n'est pas abonné. Aucun navigateur ne permet d'interdire une capture : la page est
 * masquée dès qu'elle perd la main (outils de capture) et à la touche Impr. écran, et le menu du clic droit
 * est retiré.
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
    const lost = () => setAway(true);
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
    window.addEventListener('blur', lost);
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
  return <div class="veil">{tr('Contenu masqué.\nLes captures d’écran sont réservées aux abonnés.')}</div>;
}
