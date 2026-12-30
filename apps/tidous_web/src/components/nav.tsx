import { useState } from 'preact/hooks';
import { language, tr } from '../lib/i18n';
import { install, installOffer } from '../lib/install';
import { go, location } from '../lib/router';
import { isAdmin, isModerator, logout, type Profile } from '../lib/session';
import { useSignal } from '../lib/store';
import { useCreator } from '../lib/video';
import { useInbox } from '../pages/notifications';
import type { IconName } from '../ui/icons';
import { ReelIcon, type ReelIconName } from '../ui/reel-icons';
import { Avatar, Button, Icon, Modal, Tile } from '../ui/ui';
import { shareProfile } from './profile';

/** Barre du bas : Accueil, Explorer, créer, Messages, Profil. */
export function NavBar({ current, signedIn }: { current?: string; signedIn: boolean }) {
  const creator = useCreator(signedIn);
  const inbox = useInbox(signedIn).data;
  // Messages et notifications se lisent au même endroit : la pastille compte les deux.
  const unread = (inbox?.unreadMessages ?? 0) + (inbox?.unread ?? 0);
  const tab = (path: string, label: string, icon: ReelIconName, count = 0) => (
    <button type="button" class={current === path ? 'active' : ''} aria-current={current === path ? 'page' : undefined} onClick={() => go(path)}>
      <span class="nav-icon">
        <ReelIcon name={icon} size={26} />
        {count > 0 && <span class="badge">{count > 99 ? '99+' : count}</span>}
      </span>
      {label}
    </button>
  );
  return (
    <nav class="navbar">
      {tab('/', tr('Accueil'), 'home')}
      {tab('/explorer', tr('Explorer'), 'explore')}
      {/* Seuls les créateurs publient. */}
      {creator && (
        <span style={{ display: 'flex' }}>
          <button type="button" class="publish" title={tr('Publier')} aria-label={tr('Publier')} onClick={() => go('/publier')}>
            <ReelIcon name="plus" size={22} />
          </button>
        </span>
      )}
      {tab('/messages', tr('Messages'), 'mail', unread)}
      {tab('/chaine', tr('Profil'), 'user')}
    </nav>
  );
}

/** Bouton « Menu » et volet latéral d'une personne connectée. */
export function Drawer({ user }: { user: Profile }) {
  const [open, setOpen] = useState(false);
  const creator = useCreator(true);
  const path = useSignal(location).path;
  const offer = useSignal(installOffer);
  const items: [string, IconName, string | null][] = [
    [tr('Accueil'), 'home_rounded', '/'],
    [tr('Explorer'), 'search', '/explorer'],
    [tr('En direct'), 'sensors', '/direct'],
    [tr('Messages'), 'mail_outline', '/messages'],
    [tr('Appels'), 'videocam_outlined', '/appels'],
    [tr('Notifications'), 'notifications_none', '/notifications'],
    [tr('Enregistrés'), 'bookmark_border', '/enregistres'],
    [tr('Historique'), 'history', '/historique'],
    [tr('Ma chaîne'), 'video_camera_front_outlined', '/chaine'],
    [tr('Abonnements'), 'subscriptions_outlined', '/abonnement'],
    [tr('Commandes privées'), 'photo_camera_outlined', '/commandes'],
    [tr('Mes achats'), 'receipt_long_outlined', '/achats'],
    [tr('Icône de l’app'), 'apps', '/icone'],
    [tr('Paramètres'), 'settings_outlined', '/parametres'],
    [tr('Aide'), 'help_outline', '/aide'],
    [tr('Politique de confidentialité'), 'privacy_tip_outlined', null],
    ...(creator
      ? ([
          [tr('Mes tarifs'), 'sell_outlined', '/tarifs'],
          ['Studio', 'dashboard_outlined', '/studio'],
          [tr('Mes revenus'), 'account_balance_wallet_outlined', '/revenus'],
          [tr('Nouvelle story'), 'motion_photos_on_outlined', '/publier?story=1'],
        ] as [string, IconName, string][])
      : ([[tr('Devenir créateur'), 'badge_outlined', '/publier']] as [string, IconName, string][])),
    ...(isModerator(user) ? ([[isAdmin(user) ? tr('Administration') : tr('Modération'), 'verified_user_outlined', '/moderation']] as [string, IconName, string][]) : []),
  ];
  return (
    <>
      <button type="button" class="icon-btn" title={tr('Menu')} aria-label={tr('Menu')} onClick={() => setOpen(true)}>
        <ReelIcon name="menu" size={26} />
      </button>
      {open && (
        <Drawn onClose={() => setOpen(false)}>
          <div class="drawer-head">
            <Avatar name={user.displayName} username={user.username} radius={34} />
            <span>
              <strong>{user.displayName}</strong>
              <span class="muted">{`@${user.username}`}</span>
            </span>
          </div>
          <nav>
            {items.map(([label, icon, to]) => (
              <Tile
                key={label}
                class={to === path ? 'active' : ''}
                leading={<Icon name={icon} />}
                title={label}
                onClick={() => {
                  setOpen(false);
                  // La confidentialité est une page simple, hors de l'application.
                  if (to === null) window.location.assign(`/confidentialite#${language.get()}`);
                  else go(to);
                }}
              />
            ))}
            <Tile
              leading={<Icon name="share" />}
              title={tr('Partager le profil')}
              onClick={() => {
                setOpen(false);
                void shareProfile(user.username);
              }}
            />
            {offer && <Tile leading={<Icon name="download" />} title={tr('Installer l’application')} onClick={() => {
              setOpen(false);
              void install();
            }} />}
          </nav>
          <Button variant="tonal" icon="logout" onClick={() => void logout()}>
            {tr('Se déconnecter')}
          </Button>
        </Drawn>
      )}
    </>
  );
}

function Drawn({ onClose, children }: { onClose: () => void; children: preact.ComponentChildren }) {
  return (
    <div class="drawer-host">
      <Modal label={tr('Menu')} onClose={onClose}>
        {children}
      </Modal>
    </div>
  );
}
