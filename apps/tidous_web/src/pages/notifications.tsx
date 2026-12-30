import { useEffect, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import type { IconName } from '../ui/icons';
import { AppBar, BackButton, Button, Center, Icon, IconButton, Loaded, Tile, toast } from '../ui/ui';

type Notification = { kind: string; actor: string | null; videoId: string | null; title: string | null; read: boolean; createdAt: string };
export type NoticeCategory = 'follows' | 'likes' | 'comments' | 'others';
type Inbox = { more?: boolean; items: Notification[]; unread: number | null; unreadKinds?: Record<NoticeCategory, number>; unreadMessages: number | null };

const titles: Record<NoticeCategory, string> = { follows: 'Abonnés', likes: 'J’aime', comments: 'Commentaires', others: 'Autres' };

/** Rechargée chaque minute tant qu'un écran l'affiche. */
export function useInbox(signedIn: boolean) {
  const query = useQuery(signedIn ? 'inbox' : null, () => api<Inbox>('GET', '/v1/notifications'));
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => invalidate('inbox'), 60_000);
    return () => clearInterval(timer);
  }, [signedIn]);
  return query;
}

function text({ kind, actor, title }: Notification): string {
  switch (kind) {
    case 'follow': return tr('@{0} vous suit.', [actor]);
    case 'support_reply': return tr('L’équipe Tidous a répondu à votre message.');
    case 'comment': return tr('@{0} a commenté « {1} ».', [actor, title]);
    case 'like': return tr('@{0} aime « {1} ».', [actor, title]);
    case 'published': return tr('« {0} » est publiée.', [title]);
    case 'rejected': return tr('« {0} » a été refusée.', [title]);
    case 'removed': return tr('« {0} » a été retirée.', [title]);
    case 'renewed': return actor === null ? tr('Votre abonnement Tidous a été renouvelé.') : tr('Votre abonnement à @{0} a été renouvelé.', [actor]);
    case 'renewal_failed': return actor === null ? tr('Le renouvellement de votre abonnement Tidous a échoué.') : tr('Le renouvellement de votre abonnement à @{0} a échoué.', [actor]);
    case 'app_update': return tr('Une nouvelle version de Tidous est disponible.');
    case 'server_error': return tr('Le serveur a rencontré une erreur.');
    case 'expiring': return actor === null ? tr('Votre abonnement Tidous se termine dans moins de 3 jours.') : tr('Votre abonnement à @{0} se termine dans moins de 3 jours.', [actor]);
    case 'request': return tr('@{0} vous a passé une commande privée.', [actor]);
    case 'quote': return tr('@{0} vous propose un prix pour votre commande.', [actor]);
    case 'request_paid': return tr('@{0} a payé sa commande.', [actor]);
    case 'request_declined': return tr('@{0} a refusé votre commande.', [actor]);
    case 'delivered': return tr('@{0} a livré votre commande.', [actor]);
    case 'live': return tr('@{0} est en direct.', [actor]);
    case 'new_story': return tr('@{0} a ajouté une story.', [actor]);
    default: return tr('@{0} a publié « {1} ».', [actor, title]);
  }
}

const ORDERS = ['request', 'quote', 'request_paid', 'request_declined', 'delivered'];

function iconOf(kind: string): IconName {
  if (ORDERS.includes(kind)) return 'photo_camera_outlined';
  const icons: Record<string, IconName> = { follow: 'person_add_alt', comment: 'chat_bubble_outline', like: 'favorite_border', published: 'check_circle_outline', rejected: 'block', removed: 'block', new_story: 'motion_photos_on_outlined', live: 'sensors', renewed: 'autorenew', renewal_failed: 'autorenew', expiring: 'autorenew', server_error: 'info_outline', support_reply: 'mail_outline', app_update: 'download' };
  return icons[kind] ?? 'movie_outlined';
}

function pageOf({ kind, actor, videoId }: Notification): string {
  if (kind === 'follow') return `/c/${actor}`;
  if (kind === 'support_reply') return '/contact';
  if (kind === 'app_update') return '/installer';
  if (kind === 'new_story') return `/stories/${actor}`;
  if (kind === 'live') return '/direct';
  if (kind === 'renewed' || kind === 'renewal_failed') return '/achats';
  if (kind === 'server_error') return '/moderation';
  if (kind === 'expiring') return actor === null ? '/abonnement' : `/c/${actor}`;
  if (ORDERS.includes(kind)) return '/commandes';
  return `/video/${videoId}`;
}

const when = (iso: string) => {
  const at = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(at.getDate())}/${two(at.getMonth() + 1)} ${two(at.getHours())}:${two(at.getMinutes())}`;
};

/** Toutes les notifications, ou celles d'un des raccourcis de la page Messages. */
export function NotificationsPage({ category }: { category: NoticeCategory | null }) {
  const only = category && titles[category] ? category : null;
  const filter = only ? `category=${only}` : '';
  // Sans raccourci, la même lecture que la pastille du bas.
  const inbox = useQuery(only ? `inbox:${only}` : 'inbox', () => api<Inbox>('GET', `/v1/notifications${only ? `?${filter}` : ''}`));
  // La première liste reçue est gardée pour que les nouveautés restent marquées à l'écran.
  const [shown, setShown] = useState<Inbox | undefined>();
  useEffect(() => {
    if (shown || !inbox.data || inbox.loading) return;
    setShown(inbox.data);
    // Ouvrir la page vaut lecture.
    if (only ? inbox.data.unreadKinds?.[only] : inbox.data.unread) void api('POST', `/v1/notifications/read${only ? `?${filter}` : ''}`).then(() => invalidate('inbox'), () => {});
  }, [inbox.data, inbox.loading, shown]);
  /** Ajoute les plus anciennes sans toucher à celles déjà affichées (et à leur marque de nouveauté). */
  const older = async () => {
    if (!shown) return;
    try {
      const data = await api<Inbox>('GET', `/v1/notifications?limit=${Math.min(shown.items.length + 50, 500)}${only ? `&${filter}` : ''}`);
      const oldest = shown.items.at(-1)?.createdAt ?? '';
      const added = data.items.filter((n) => n.createdAt < oldest);
      setShown({ ...shown, more: data.more && added.length > 0, items: [...shown.items, ...added] });
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr(only ? titles[only] : 'Notifications')} actions={<IconButton icon="tune" label={tr('Choix des notifications')} onClick={() => go('/reglages-notifications')} />} />
      <main class="content screen watch">
        <Loaded query={{ ...inbox, data: shown }}>
          {({ items, more }) =>
            items.length === 0 ? (
              <Center>{tr('Aucune notification.')}</Center>
            ) : (
              <>
                {items.map((n, i) => (
                  <Tile key={i} class={n.read ? 'notice' : 'notice unread'} leading={<Icon name={iconOf(n.kind)} color="var(--pink)" />} title={text(n)} subtitle={when(n.createdAt)} trailing={n.kind === 'app_update' ? <span class="btn filled small">{tr('Télécharger')}</span> : undefined} onClick={() => go(pageOf(n))} />
                ))}
                {more && (
                  <Button variant="text" onClick={() => void older()}>
                    {tr('Voir les notifications précédentes')}
                  </Button>
                )}
              </>
            )
          }
        </Loaded>
      </main>
    </div>
  );
}
