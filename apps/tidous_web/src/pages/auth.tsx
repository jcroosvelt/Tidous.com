import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { api, ApiError, errorMessage } from '../lib/api';
import { GoogleButton, useGoogleClientId } from '../components/google';
import { isAdult, parseBirthDate, slashDate } from '../lib/format';
import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import { googleLogin, login, register } from '../lib/session';
import { Brand, Button, Field, Spinner, toast } from '../ui/ui';
import { PrivacyLink, TermsLink } from '../ui/ui';

/** Cadre commun aux formulaires : logo, validation, envoi unique et message d'erreur. */
function AuthForm({ title, action, check, onSubmit, footer, extra, children }: { title: string; action: string; check: () => boolean; onSubmit: () => Promise<void>; footer: ComponentChildren; extra?: ComponentChildren; children: ComponentChildren }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy || !check()) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit();
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };
  return (
    <main class="content screen">
      <form class="auth-box" noValidate onSubmit={(e) => void submit(e)}>
        <Brand height={56} />
        <h1>{title}</h1>
        {children}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? tr('Patientez…') : action}
        </Button>
        {extra}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>{footer}</div>
      </form>
    </main>
  );
}

/** Valeurs d'un formulaire et messages affichés après un premier envoi. */
function useFields<K extends string>(names: readonly K[], rules: Record<K, (value: string) => string | null>) {
  const [values, setValues] = useState(() => Object.fromEntries(names.map((n) => [n, ''])) as Record<K, string>);
  const [checked, setChecked] = useState(false);
  return {
    values,
    bind: (name: K, format = (v: string) => v) => ({ name, value: values[name], error: checked ? rules[name](values[name]) : null, onInput: (e: Event) => setValues((v) => ({ ...v, [name]: format((e.target as HTMLInputElement).value) })) }),
    check: () => {
      setChecked(true);
      return names.every((n) => rules[n](values[n]) === null);
    },
  };
}

const emailRule = (v: string) => (v.includes('@') ? null : tr('Entrez une adresse e-mail.'));
const passwordRule = (v: string) => (v.length >= 10 ? null : tr('10 caractères minimum.'));

const usernameRule = (v: string) => (/^[a-zA-Z0-9_]{3,30}$/.test(v.trim()) ? null : tr('3 à 30 lettres, chiffres ou _.'));
const birthRule = (v: string) => {
  const date = parseBirthDate(v);
  if (!date) return tr('Format : JJ/MM/AAAA.');
  return isAdult(date, new Date()) ? null : tr('Tidous est réservé aux 18 ans et plus.');
};
const isoDate = (v: string) => parseBirthDate(v)!.toISOString().slice(0, 10);

/** Les deux cases à cocher de l'inscription, avec les textes à lire. */
function useConsents() {
  const [terms, setTerms] = useState(false);
  const [adult, setAdult] = useState(false);
  const [asked, setAsked] = useState(false);
  const accept = (label: string, value: boolean, set: (v: boolean) => void) => (
    <label class="checkbox">
      <input type="checkbox" checked={value} onChange={(e) => set(e.currentTarget.checked)} />
      <span>
        {label}
        {asked && !value && <small>{tr('Obligatoire.')}</small>}
      </span>
    </label>
  );
  return {
    check: () => {
      setAsked(true);
      return terms && adult;
    },
    fields: (
      <>
        {accept(tr('J’accepte les conditions d’utilisation'), terms, setTerms)}
        {accept(tr('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes'), adult, setAdult)}
        <TermsLink />
        <PrivacyLink />
      </>
    ),
  };
}

const link = (label: string, onClick: () => void) => (
  <Button variant="text" onClick={onClick}>
    {label}
  </Button>
);

type Pending = { credential: string; step: 'link' | 'signup' };

/** Connexion Google : directe si le compte est connu, sinon l'écran qui complète ce qui manque. */
function useGoogle() {
  const clientId = useGoogleClientId();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (credential: string) => {
    setBusy(true);
    try {
      await googleLogin({ credential });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'google_link_required') setPending({ credential, step: 'link' });
      else if (code === 'google_signup_required') setPending({ credential, step: 'signup' });
      else toast(errorMessage(e));
    }
    setBusy(false);
  };
  const back = link(tr('Retour à la connexion'), () => setPending(null));
  return {
    step: pending && (pending.step === 'link' ? <LinkGoogle credential={pending.credential} footer={back} /> : <GoogleSignup credential={pending.credential} footer={back} />),
    button: clientId && (busy ? <Spinner /> : <GoogleButton clientId={clientId} onCredential={(credential) => void enter(credential)} />),
  };
}

/** Un compte existe déjà avec cette adresse : son mot de passe, une seule fois. */
function LinkGoogle({ credential, footer }: { credential: string; footer: ComponentChildren }) {
  const form = useFields(['password'], { password: (v) => (v ? null : tr('Entrez votre mot de passe.')) });
  return (
    <AuthForm title={tr('Relier à Google')} action={tr('Se connecter')} check={form.check} onSubmit={() => googleLogin({ credential, password: form.values.password })} footer={footer}>
      <p>{tr('Un compte existe déjà avec cette adresse. Entrez son mot de passe pour le relier à Google.')}</p>
      <Field label={tr('Mot de passe')} type="password" autoComplete="current-password" {...form.bind('password')} />
    </AuthForm>
  );
}

/** Première visite avec Google : Google ne dit ni le pseudo ni l'âge. */
function GoogleSignup({ credential, footer }: { credential: string; footer: ComponentChildren }) {
  const form = useFields(['username', 'birth'], { username: usernameRule, birth: birthRule });
  const consents = useConsents();
  return (
    <AuthForm
      title={tr('Créer un compte')}
      action={tr('S’inscrire')}
      check={() => {
        const accepted = consents.check();
        return form.check() && accepted;
      }}
      onSubmit={() => googleLogin({ credential, username: form.values.username.trim(), dateOfBirth: isoDate(form.values.birth), acceptTerms: true, acceptAdultContent: true })}
      footer={footer}
    >
      <Field label={tr('Pseudo')} helper={tr('Visible par les autres : évitez votre vrai nom.')} autoComplete="username" {...form.bind('username')} />
      <Field label={tr('Date de naissance')} helper={tr('JJ/MM/AAAA')} inputMode="numeric" autoComplete="bday" maxLength={10} {...form.bind('birth', slashDate)} />
      {consents.fields}
    </AuthForm>
  );
}

export function LoginPage() {
  const google = useGoogle();
  const form = useFields(['email', 'password'], { email: emailRule, password: (v) => (v ? null : tr('Entrez votre mot de passe.')) });
  if (google.step) return google.step;
  return (
    <AuthForm
      extra={google.button}
      title={tr('Connexion')}
      action={tr('Se connecter')}
      check={form.check}
      onSubmit={() => login(form.values.email.trim(), form.values.password)}
      footer={
        <>
          {link(tr('Mot de passe oublié ?'), () => go('/mot-de-passe'))}
          {link(tr('Créer un compte'), () => go('/inscription'))}
          {link(tr('Aide'), () => go('/aide'))}
        </>
      }
    >
      <Field label={tr('Adresse e-mail')} type="email" autoComplete="email" {...form.bind('email')} />
      <Field label={tr('Mot de passe')} type="password" autoComplete="current-password" {...form.bind('password')} />
    </AuthForm>
  );
}

export function RegisterPage() {
  const google = useGoogle();
  const form = useFields(['username', 'birth', 'email', 'password'], { username: usernameRule, birth: birthRule, email: emailRule, password: passwordRule });
  const consents = useConsents();
  if (google.step) return google.step;
  return (
    <AuthForm
      extra={google.button}
      title={tr('Créer un compte')}
      action={tr('S’inscrire')}
      check={() => {
        const accepted = consents.check();
        return form.check() && accepted;
      }}
      onSubmit={() => register({ email: form.values.email.trim(), password: form.values.password, username: form.values.username.trim(), dateOfBirth: isoDate(form.values.birth) })}
      footer={link(tr('J’ai déjà un compte'), () => go('/connexion'))}
    >
      <Field label={tr('Pseudo')} helper={tr('Visible par les autres : évitez votre vrai nom.')} autoComplete="username" {...form.bind('username')} />
      <Field label={tr('Date de naissance')} helper={tr('JJ/MM/AAAA')} inputMode="numeric" autoComplete="bday" maxLength={10} {...form.bind('birth', slashDate)} />
      <Field label={tr('Adresse e-mail')} type="email" autoComplete="email" {...form.bind('email')} />
      <Field label={tr('Mot de passe')} helper={tr('10 caractères minimum.')} type="password" autoComplete="new-password" {...form.bind('password')} />
      {consents.fields}
    </AuthForm>
  );
}

/** Deux étapes : demander un code par e-mail, puis choisir un nouveau mot de passe. */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return sent ? <NewPassword /> : <AskCode onSent={() => setSent(true)} />;
}

const toLogin = () => link(tr('Retour à la connexion'), () => go('/connexion'));

function AskCode({ onSent }: { onSent: () => void }) {
  const form = useFields(['email'], { email: emailRule });
  return (
    <AuthForm
      title={tr('Mot de passe oublié')}
      action={tr('Recevoir un code')}
      check={form.check}
      onSubmit={async () => {
        await api('POST', '/v1/auth/password/forgot', { email: form.values.email.trim() });
        onSent();
      }}
      footer={toLogin()}
    >
      <Field label={tr('Adresse e-mail')} type="email" autoComplete="email" {...form.bind('email')} />
    </AuthForm>
  );
}

function NewPassword() {
  const form = useFields(['code', 'password'], { code: (v) => (v.trim().length >= 20 ? null : tr('Collez le code reçu.')), password: passwordRule });
  return (
    <AuthForm
      title={tr('Nouveau mot de passe')}
      action={tr('Changer le mot de passe')}
      check={form.check}
      onSubmit={async () => {
        await api('POST', '/v1/auth/password/reset', { token: form.values.code.trim(), password: form.values.password });
        toast(tr('Mot de passe changé. Connectez-vous.'));
        go('/connexion');
      }}
      footer={toLogin()}
    >
      <p>{tr('Si un compte existe pour cette adresse, un code valable 30 minutes a été envoyé.')}</p>
      <Field label={tr('Code reçu')} autoComplete="one-time-code" {...form.bind('code')} />
      <Field label={tr('Nouveau mot de passe')} type="password" autoComplete="new-password" {...form.bind('password')} />
    </AuthForm>
  );
}
