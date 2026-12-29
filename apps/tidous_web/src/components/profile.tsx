import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { language, tr } from '../lib/i18n';
import { go } from '../lib/router';
import { durationLabel, statusLabel, useStories, type Video } from '../lib/video';
import type { IconName } from '../ui/icons';
import { Avatar, Button, Center, Icon, toast } from '../ui/ui';
import type { Channel } from './follow';
import { Picture } from './picture';
import { Thumbnail } from './video-tile';

/** 1 234 → « 1,2 k » : les compteurs tiennent sur une ligne de téléphone. */
export const compact = (n: number) => new Intl.NumberFormat(language.get(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/** Envoie le lien du profil : feuille de partage du téléphone, sinon copie. */
export async function shareProfile(username: string) {
  const url = `${window.location.origin}/#/c/${encodeURIComponent(username)}`;
  try {
    if (navigator.share) await navigator.share({ title: `@${username} • Tidous`, url });
    else {
      await navigator.clipboard.writeText(url);
      toast(tr('Lien copié.'));
    }
  } catch {
    // Partage refermé sans choisir : rien à signaler.
  }
}

type Top = { signedIn: boolean; user: { username: string; displayName: string; bio?: string | null }; channel: Channel | undefined; publications: number; left: ComponentChildren; right?: ComponentChildren; coverPicker?: ComponentChildren; avatarPicker?: ComponentChildren; children: ComponentChildren };

/** Couverture, photo, nom, compteurs et boutons : le haut d'un profil. */
export function ProfileTop({ signedIn, user, channel, publications, left, right, coverPicker, avatarPicker, children }: Top) {
  const { username, displayName } = user;
  const story = useStories(signedIn).data?.has(username) ?? false;
  const stat = (value: number | undefined, label: string) => (
    <span>
      <strong>{value === undefined ? '–' : compact(value)}</strong>
      <small>{label}</small>
    </span>
  );
  const picture = <Avatar name={displayName} username={username} radius={46} />;
  return (
    <>
      <div class="profile-cover">
        <Picture username={username} kind="banner" />
        <span class="cover-left">{left}</span>
        <span class="cover-right">{right}</span>
        {coverPicker}
      </div>
      <div class="profile-id">
        <span class={story ? 'profile-avatar story' : 'profile-avatar'}>
          {story ? (
            <button type="button" aria-label={tr('Voir la story')} onClick={() => go(`/stories/${username}`)}>
              {picture}
            </button>
          ) : (
            picture
          )}
          {avatarPicker}
        </span>
        <h2>
          {displayName}
          {channel?.verified && <Icon name="verified" size={18} label={tr('Identité vérifiée')} color="var(--pink)" />}
        </h2>
        <p class="muted">{`@${username}`}</p>
        {user.bio && <p class="profile-bio">{user.bio}</p>}
        {channel && (
          <p class="profile-meta">
            <Icon name="calendar_today_outlined" size={14} />
            {tr('Membre depuis {0}', [new Intl.DateTimeFormat(language.get(), { month: 'long', year: 'numeric' }).format(new Date(channel.joinedAt))])}
          </p>
        )}
        <div class="profile-stats">
          {stat(publications, tr('Publications'))}
          {stat(channel?.followers, tr('Fans'))}
          {stat(channel?.likes, tr('J’aime reçus'))}
          {stat(channel?.following, tr('Suivis'))}
        </div>
        <div class="profile-actions">{children}</div>
      </div>
    </>
  );
}

export type ProfileTab = { key: string; icon: IconName; label: string };

export function ProfileTabs({ tabs, current, onSelect }: { tabs: ProfileTab[]; current: string; onSelect: (key: string) => void }) {
  return (
    <div class="tabs profile-tabs" role="tablist">
      {tabs.map((tab) => (
        <button type="button" role="tab" key={tab.key} title={tab.label} aria-label={tab.label} aria-selected={current === tab.key} onClick={() => onSelect(tab.key)}>
          <Icon name={tab.icon} />
        </button>
      ))}
    </div>
  );
}

/** Vignettes serrées, comme sur un réseau social : la vue, le verrou et le nombre de photos sur l'image. */
export function ProfileGrid({ videos, mine, empty }: { videos: Video[]; mine?: boolean; empty?: ComponentChildren }) {
  if (!videos.length)
    return (
      <Center>
        <Icon name="photo_camera_outlined" size={40} color="var(--muted)" />
        <p>{tr('Aucune publication pour le moment.')}</p>
        {empty}
      </Center>
    );
  return (
    <div class="profile-grid">
      {videos.map((video) => {
        const photo = video.kind === 'photo';
        return (
          <button type="button" key={video.id} aria-label={video.title} title={video.title} onClick={() => go(`/video/${video.id}`)}>
            <Thumbnail url={video.thumbnailUrl} />
            <span class="corner">
              {video.groupCount > 1 ? <Icon name="collections" size={16} /> : null}
              {video.locked ? <Icon name="lock_outline" size={16} color="var(--pink)" /> : null}
            </span>
            <span class="count">
              <Icon name={photo ? 'visibility' : 'play_arrow'} size={14} />
              {photo ? compact(video.views) : `${compact(video.views)} • ${durationLabel(video)}`}
            </span>
            {mine && video.status !== 'published' && <span class="state">{statusLabel(video)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** « À propos » : la présentation et les informations publiques. */
export function ProfileAbout({ user, channel, price }: { user: { bio?: string | null }; channel: Channel | undefined; price?: string | null }) {
  const row = (icon: IconName, text: string) => (
    <p class="about-row">
      <Icon name={icon} size={20} color="var(--pink)" />
      <span>{text}</span>
    </p>
  );
  return (
    <div class="card about">
      {user.bio && <p>{user.bio}</p>}
      {channel?.verified && row('verified', tr('Identité vérifiée'))}
      {channel && row('calendar_today_outlined', tr('Membre depuis {0}', [new Intl.DateTimeFormat(language.get(), { month: 'long', year: 'numeric' }).format(new Date(channel.joinedAt))]))}
      {channel && row('visibility', tr(channel.views > 1 ? '{0} vues' : '{0} vue', [channel.views]))}
      {price && row('sell_outlined', tr('Abonnement : {0} / mois', [price]))}
    </div>
  );
}

/** Charge la suite d'une longue liste de publications. */
export function More({ onMore }: { onMore: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '12px' }}>
      <Button
        variant="outlined"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onMore().finally(() => setBusy(false));
        }}
      >
        {tr('Voir plus')}
      </Button>
    </div>
  );
}
