import { useLayoutEffect, useRef } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { Button, toast } from '../ui/ui';

export function CookieBanner() {
  const choice = useQuery('cookies', () => api<{ choice: unknown }>('GET', '/v1/consents/cookies'));
  const needed = !!choice.data && choice.data.choice === null;
  const box = useRef<HTMLDivElement>(null);
  // La barre du bas se place au-dessus du bandeau, qui ne doit rien cacher.
  useLayoutEffect(() => {
    if (!needed) return;
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--banner', `${box.current!.offsetHeight}px`));
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--banner');
    };
  }, [needed]);
  if (!needed) return null;
  const choose = async (all: boolean) => {
    try {
      await api('PUT', '/v1/consents/cookies', { preferences: all, analytics: all });
      invalidate('cookies');
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  return (
    <div ref={box} class="cookies" role="region" aria-label="Cookies">
      <p>{tr('Tidous utilise des cookies nécessaires à la connexion. Les autres sont facultatifs.')}</p>
      {/* Refuser et accepter ont la même importance visuelle. */}
      <Button variant="outlined" onClick={() => void choose(false)}>
        {tr('Refuser les facultatifs')}
      </Button>
      <Button variant="outlined" onClick={() => void choose(true)}>
        {tr('Tout accepter')}
      </Button>
    </div>
  );
}
