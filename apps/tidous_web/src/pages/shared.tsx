import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { go, replace } from '../lib/router';
import { Button, Center, Spinner } from '../ui/ui';

/** Arrivée par un lien partagé : valable une heure, puis refusé. */
export function SharedPage({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ id: string }>('GET', `/v1/share/${encodeURIComponent(token)}`).then(
      ({ id }) => replace(`/video/${id}`),
      (e: unknown) => setError(errorMessage(e)),
    );
  }, [token]);
  return (
    <div class="screen">
      <Center>
        {error === null ? (
          <Spinner />
        ) : (
          <>
            <p>{error}</p>
            <Button onClick={() => go('/')}>{tr('Accueil')}</Button>
          </>
        )}
      </Center>
    </div>
  );
}
