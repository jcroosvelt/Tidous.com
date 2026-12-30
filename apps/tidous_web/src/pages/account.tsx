import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { appIcon, appIcons, chooseAppIcon, iconName, type AppIcon } from '../lib/app-icon';
import { language, tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { go } from '../lib/router';
import { GoogleButton, useGoogleClientId } from '../components/google';
import { changePassword, deleteAccount, updated, type Profile } from '../lib/session';
import { useSignal } from '../lib/store';
import { useCreator, useCurrency } from '../lib/video';
import { Picture } from '../components/picture';
import { PicturePicker } from '../components/picture-picker';
import { useSubscribed } from '../components/shield';
import { AppBar, Avatar, BackButton, Button, Center, Field, Icon, Loaded, Switch, TextArea, Tile, toast } from '../ui/ui';
import { LanguagePicker } from './gate';
import { run } from './library';

export function EditProfilePage({ user }: { user: Profile }) {
  const [name, setName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio ?? '');
  const [hidden, setHidden] = useState(user.visibility === 'private');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const creator = useCreator(true);
  // Redessine après un changement de photo : son adresse a changé.
  const [, setPictured] = useState(0);
  const pictured = () => setPictured((n) => n + 1);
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
          {creator && (
            <div class="edit-pictures">
              <div class="edit-cover">
                <Picture username={user.username} kind="banner" />
                <PicturePicker username={user.username} kind="banner" onChange={pictured} />
              </div>
              <span class="edit-avatar">
                <Avatar name={user.displayName} username={user.username} radius={42} />
                <PicturePicker username={user.username} kind="avatar" onChange={pictured} />
              </span>
            </div>
          )}
          <Field label={tr('Pseudo affiché')} maxLength={60} value={name} helper={`${name.length}/60`} error={asked && !name.trim() ? tr('Entrez un nom.') : null} onInput={(e) => setName(e.currentTarget.value)} />
          <TextArea label={tr('Biographie')} rows={4} maxLength={500} value={bio} onValue={setBio} />
          <Switch title={tr('Profil privé')} subtitle={tr('Les autres ne pourront pas voir votre profil.')} checked={hidden} onChange={setHidden} />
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
        <Tile leading={<Icon name="notifications_none" />} title={tr('Choix des notifications')} onClick={() => go('/reglages-notifications')} />
        <Tile leading={<Icon name="block" />} title={tr('Comptes bloqués')} onClick={() => go('/bloques')} />
        <Tile leading={<Icon name="lock_outline" />} title={tr('Changer mon mot de passe')} onClick={() => go('/securite')} />
        <Tile leading={<Icon name="help_outline" />} title={tr('Aide')} onClick={() => go('/aide')} />
        <Tile leading={<Icon name="mail_outline" />} title={tr('Nous contacter')} onClick={() => go('/contact')} />
        <Tile leading={<Icon name="privacy_tip_outlined" />} title={tr('Politique de confidentialité')} onClick={() => window.location.assign(`/confidentialite#${language.get()}`)} />
        <Tile leading={<Icon name="gavel" />} title={tr('Conditions d’utilisation')} onClick={() => window.location.assign(`/conditions#${language.get()}`)} />
        <Tile leading={<Icon name="payments_outlined" />} title={currency === 'HTG' ? tr('Devises : gourdes (HTG) et dollars (USD)') : tr('Devise : dollars américains (USD)')} />
        <Tile leading={<Icon name="delete_outline" color="#ff5c7a" />} title={tr('Supprimer mon compte')} onClick={() => go('/supprimer-compte')} />
      </main>
    </div>
  );
}

/**
 * Preuve que c'est bien la personne : son mot de passe actuel, ou pour un compte Google qui n'en a pas,
 * une nouvelle confirmation Google.
 */
function useProof(user: Profile, label: string, asked: boolean) {
  const [password, setPassword] = useState('');
  const [google, setGoogle] = useState('');
  const clientId = useGoogleClientId();
  if (user.hasPassword !== false) {
    return {
      value: password ? { password } : null,
      field: <Field label={label} type="password" autoComplete="current-password" value={password} error={asked && !password ? tr('Entrez votre mot de passe.') : null} onInput={(e) => setPassword(e.currentTarget.value)} />,
    };
  }
  return {
    value: google ? { google } : null,
    field: (
      <>
        <p>{google ? tr('Compte Google confirmé.') : tr('Confirmez avec votre compte Google.')}</p>
        {!google && clientId && <GoogleButton clientId={clientId} onCredential={setGoogle} />}
      </>
    ),
  };
}

export function PasswordPage({ user }: { user: Profile }) {
  const [password, setPassword] = useState('');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const proof = useProof(user, tr('Mot de passe actuel'), asked);
  const save = async () => {
    setAsked(true);
    if (!proof.value || password.length < 10) return;
    setBusy(true);
    if (await run(() => changePassword(proof.value!, password))) {
      toast(tr('Mot de passe changé. Vos autres appareils ont été déconnectés.'));
      go('/parametres');
    }
    setBusy(false);
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Mot de passe')} />
      <main class="content">
        <form
          class="auth-box"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {proof.field}
          <Field label={tr('Nouveau mot de passe')} type="password" autoComplete="new-password" value={password} helper={tr('10 caractères minimum.')} error={asked && password.length < 10 ? tr('10 caractères minimum.') : null} onInput={(e) => setPassword(e.currentTarget.value)} />
          <Button type="submit" disabled={busy}>
            {busy ? tr('Patientez…') : tr('Changer le mot de passe')}
          </Button>
        </form>
      </main>
    </div>
  );
}

export function DeleteAccountPage({ user }: { user: Profile }) {
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const proof = useProof(user, tr('Mot de passe'), asked);
  const remove = async () => {
    setAsked(true);
    if (!proof.value) return;
    setBusy(true);
    if (await run(() => deleteAccount(proof.value!))) {
      toast(tr('Votre compte est supprimé.'));
      go('/connexion');
    } else setBusy(false);
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Supprimer mon compte')} />
      <main class="content watch">
        <p>
          <strong>{tr('Cette action est définitive.')}</strong>
        </p>
        <ul class="consequences">
          <li>{tr('Votre nom, votre e-mail et votre date de naissance sont effacés.')}</li>
          <li>{tr('Vos publications et commentaires disparaissent et vos messages envoyés sont effacés.')}</li>
          <li>{tr('Les fichiers de vos publications sont effacés 30 jours plus tard, sauf ceux qui ont été signalés.')}</li>
          <li>{tr('Vos abonnements s’arrêtent, sans remboursement de la période en cours.')}</li>
          {user.roles?.includes('creator') && <li>{tr('Vos abonnés n’auront plus accès à vos publications.')}</li>}
          <li>{tr('Les achats et ce que la loi oblige à garder sont conservés.')}</li>
        </ul>
        <form
          class="auth-box"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void remove();
          }}
        >
          {proof.field}
          <Button type="submit" class="danger" disabled={busy}>
            {busy ? tr('Patientez…') : tr('Supprimer mon compte')}
          </Button>
        </form>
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
