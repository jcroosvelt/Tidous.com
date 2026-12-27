import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { appIcon, appIcons, chooseAppIcon, iconName, type AppIcon } from '../lib/app-icon';
import { language, tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { updated, type Profile } from '../lib/session';
import { useSignal } from '../lib/store';
import { useCurrency } from '../lib/video';
import { useSubscribed } from '../components/shield';
import { AppBar, BackButton, Button, Center, Field, Icon, Loaded, Tile, toast } from '../ui/ui';
import { LanguagePicker } from './gate';
import { run } from './library';

export function EditProfilePage({ user }: { user: Profile }) {
  const [name, setName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? '');
  const [hidden, setHidden] = useState(user.visibility === 'private');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setAsked(true);
    if (!name.trim()) return;
    setBusy(true);
    try {
      updated(await api<Profile>('PATCH', '/v1/profiles/me', { displayName: name.trim(), bio: bio.trim(), visibility: hidden ? 'private' : 'public' }));
      toast(tr('Profil enregistré.'));
    } catch (error) {
      toast(errorMessage(error));
    }
    setBusy(false);
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mon profil')} />
      <main class="content">
        <form
          class="auth-box"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label={tr('Pseudo affiché')} maxLength={60} value={name} helper={`${name.length}/60`} error={asked && !name.trim() ? tr('Entrez un nom.') : null} onInput={(e) => setName(e.currentTarget.value)} />
          <label class="field">
            <span>{tr('Biographie')}</span>
            <textarea class="input" rows={4} maxLength={500} value={bio} onInput={(e) => setBio(e.currentTarget.value)} />
            <small>{`${bio.length}/500`}</small>
          </label>
          <label class="switch">
            <span>
              <strong>{tr('Profil privé')}</strong>
              <small>{tr('Les autres ne pourront pas voir votre profil.')}</small>
            </span>
            <input type="checkbox" role="switch" checked={hidden} onChange={(e) => setHidden(e.currentTarget.checked)} />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? tr('Enregistrement…') : tr('Enregistrer')}
          </Button>
        </form>
      </main>
    </div>
  );
}

export function SettingsPage({ user }: { user: Profile }) {
  const currency = useCurrency();
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Paramètres')} />
      <main class="content watch">
        <Tile leading={<Icon name="person_outline" />} title={tr('Modifier mon profil')} subtitle={user.email} onClick={() => go('/profil')} />
        <div style={{ padding: '12px 0' }}>
          <LanguagePicker />
        </div>
        <Tile leading={<Icon name="devices" />} title={tr('Mes appareils connectés')} onClick={() => go('/appareils')} />
        <Tile leading={<Icon name="privacy_tip_outlined" />} title={tr('Politique de confidentialité')} onClick={() => window.location.assign(`/confidentialite#${language.get()}`)} />
        <Tile leading={<Icon name="payments_outlined" />} title={currency === 'HTG' ? tr('Devises : gourdes (HTG) et dollars (USD)') : tr('Devise : dollars américains (USD)')} />
      </main>
    </div>
  );
}

type DeviceSession = { id: string; device_label: string | null; created_at: string; current: boolean };

/** Résumé lisible de ce que l'appareil a dit de lui. */
function deviceName(label: string): string {
  if (label.includes('Android')) return tr('Téléphone Android');
  if (label.startsWith('Dart/')) return tr('Application Tidous');
  if (label.includes('iPhone') || label.includes('iPad')) return tr('iPhone ou iPad');
  if (label.includes('Windows')) return tr('Ordinateur Windows');
  if (label.includes('Mac OS')) return tr('Ordinateur Mac');
  if (label.includes('Linux')) return tr('Ordinateur Linux');
  return tr('Appareil inconnu');
}

const when = (iso: string) => new Date(iso).toLocaleString(language.get(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function SessionsPage() {
  const sessions = useQuery('sessions', () => api<{ items: DeviceSession[] }>('GET', '/v1/auth/sessions'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Appareils connectés')} />
      <main class="content screen watch">
        <Loaded query={sessions}>
          {({ items }) =>
            items.map((s) => {
              const name = deviceName(s.device_label ?? '');
              return (
                <Tile
                  key={s.id}
                  leading={<Icon name="devices" />}
                  title={s.current ? tr('{0} (cet appareil)', [name]) : name}
                  subtitle={tr('Connecté le {0}', [when(s.created_at)])}
                  trailing={
                    !s.current && (
                      <Button variant="text" onClick={() => void run(() => api('DELETE', `/v1/auth/sessions/${s.id}`)).then(() => invalidate('sessions'))}>
                        {tr('Déconnecter')}
                      </Button>
                    )
                  }
                />
              );
            })
          }
        </Loaded>
        {!!sessions.error && !sessions.data && (
          <Center>
            <Button variant="text" onClick={() => invalidate('sessions')}>
              {tr('Réessayer')}
            </Button>
          </Center>
        )}
      </main>
    </div>
  );
}

/** Choix de l'icône, réservé aux abonnés. Revenir à Tidous reste toujours possible. */
export function IconPage() {
  const subscribed = useSubscribed(true);
  const current = useSignal(appIcon);
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Icône de l’application')} />
      <main class="content watch">
        <p class="muted">{tr('L’icône et le nom de l’onglet changent sur ce navigateur.')}</p>
        {!subscribed && (
          <Button block style={{ marginTop: '12px' }} onClick={() => go('/abonnement')}>
            {tr('Réservé aux abonnés : voir les offres')}
          </Button>
        )}
        <div style={{ height: '8px' }} />
        {(Object.keys(appIcons) as AppIcon[]).map((icon) => {
          const allowed = subscribed || icon === 'tidous';
          return (
            <Tile
              key={icon}
              leading={<img class="app-icon" src={appIcons[icon]} alt="" />}
              title={iconName(icon)}
              trailing={<Icon name={icon === current ? 'check_circle' : allowed ? 'circle_outlined' : 'lock_outline'} color={icon === current ? 'var(--pink)' : 'var(--muted)'} />}
              onClick={
                icon !== current && allowed
                  ? () => {
                      chooseAppIcon(icon);
                      toast(tr('Icône changée.'));
                    }
                  : undefined
              }
            />
          );
        })}
      </main>
    </div>
  );
}
