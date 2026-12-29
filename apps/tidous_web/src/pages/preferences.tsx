import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { disablePush, enablePush, needsHomeScreen, pushChosen, pushSupported, PushUnavailable } from '../lib/push';
import { invalidate, useQuery } from '../lib/query';
import { session } from '../lib/session';
import { useSignal } from '../lib/store';
import { AppBar, Avatar, BackButton, Button, Center, Icon, Loaded, Switch, Tile, toast } from '../ui/ui';
import { run } from './library';

type Blocked = { id: string; username: string; displayName: string };

/** Les comptes que l'on a bloqués : leur chaîne étant cachée, on les débloque d'ici. */
export function BlockedPage() {
  const query = useQuery('blocked', () => api<{ items: Blocked[] }>('GET', '/v1/users/blocked'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Comptes bloqués')} />
      <main class="content screen">
        <Loaded query={query}>
          {({ items }) =>
            items.length === 0 ? (
              <Center>{tr('Vous n’avez bloqué personne.')}</Center>
            ) : (
              items.map((account) => (
                <Tile
                  key={account.id}
                  leading={<Avatar name={account.displayName} username={account.username} />}
                  title={account.displayName}
                  subtitle={`@${account.username}`}
                  trailing={
                    <Button variant="outlined" small onClick={() => void run(() => api('DELETE', `/v1/users/${account.id}/block`)).then(() => invalidate('blocked'))}>
                      {tr('Débloquer')}
                    </Button>
                  }
                />
              ))
            )
          }
        </Loaded>
      </main>
    </div>
  );
}

const families: [string, string, string][] = [
  ['publications', 'Nouveautés des chaînes suivies', 'Publications, stories et directs.'],
  ['comments', 'Commentaires et réponses', 'Sur vos publications et vos commentaires.'],
  ['likes', 'Mentions J’aime', 'Quand on aime vos publications.'],
  ['follows', 'Nouveaux fans', 'Quand un compte vous suit.'],
];

/** Les notifications reçues par ce navigateur, même quand le site est fermé. */
function ThisDevice() {
  const id = useSignal(session).user?.id ?? '';
  const [on, setOn] = useState(() => pushChosen(id));
  const [busy, setBusy] = useState(false);
  const title = tr('Notifications sur cet appareil');
  if (!pushSupported())
    return <Tile leading={<Icon name="notifications_none" />} title={title} subtitle={needsHomeScreen() ? tr('Sur iPhone, ajoutez d’abord Tidous à l’écran d’accueil.') : tr('Ce navigateur ne permet pas les notifications.')} />;
  const set = async (wanted: boolean) => {
    if (busy) return;
    setBusy(true);
    setOn(wanted);
    try {
      if (!wanted) await disablePush();
      else if (!(await enablePush(id))) {
        setOn(false);
        toast(tr('Les notifications sont bloquées. Autorisez-les dans les réglages du navigateur.'));
      }
    } catch (error) {
      setOn(!wanted);
      toast(error instanceof PushUnavailable ? tr('Ce navigateur ne permet pas les notifications.') : errorMessage(error));
    }
    setBusy(false);
  };
  return <Switch title={title} subtitle={tr('Même quand le site est fermé.')} checked={on} onChange={(wanted) => void set(wanted)} />;
}

function Choices({ saved }: { saved: string[] }) {
  const [muted, setMuted] = useState(saved);
  const set = async (family: string, on: boolean) => {
    const before = muted;
    const next = on ? muted.filter((f) => f !== family) : [...muted, family];
    setMuted(next);
    try {
      await api('PUT', '/v1/notifications/preferences', { muted: next });
      invalidate('inbox');
      invalidate('notification-choices');
    } catch (error) {
      setMuted(before);
      toast(errorMessage(error));
    }
  };
  return (
    <>
      {families.map(([family, title, subtitle]) => (
        <Switch key={family} title={tr(title)} subtitle={tr(subtitle)} checked={!muted.includes(family)} onChange={(on) => void set(family, on)} />
      ))}
      <p class="muted">{tr('Les avis sur vos paiements, vos commandes et la modération arrivent toujours.')}</p>
    </>
  );
}

export function NotificationChoicesPage() {
  const query = useQuery('notification-choices', () => api<{ muted: string[] }>('GET', '/v1/notifications/preferences'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Choix des notifications')} />
      <main class="content">
        <ThisDevice />
        <Loaded query={query}>{({ muted }) => <Choices saved={muted} />}</Loaded>
      </main>
    </div>
  );
}
