import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { isAdult, parseBirthDate } from '../lib/format';
import { tr } from '../lib/i18n';
import { go } from '../lib/router';
import { login, register } from '../lib/session';
import { Brand, Button, Field, toast } from '../ui/ui';
import { PrivacyLink, TermsLink } from '../ui/ui';

/** Cadre commun aux formulaires : logo, validation, envoi unique et message d'erreur. */
function AuthForm({ title, action, check, onSubmit, footer, children }: { title: string; action: string; check: () => boolean; onSubmit: () => Promise<void>; footer: ComponentChildren; children: ComponentChildren }) {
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
    bind: (name: K) => ({ name, value: values[name], error: checked ? rules[name](values[name]) : null, onInput: (e: Event) => setValues((v) => ({ ...v, [name]: (e.target as HTMLInputElement).value })) }),
    check: () => {
      setChecked(true);
      return names.every((n) => rules[n](values[n]) === null);
    },
  };
}

const emailRule = (v: string) => (v.includes('@') ? null : tr('Entrez une adresse e-mail.'));
const passwordRule = (v: string) => (v.length >= 10 ? null : tr('10 caractères minimum.'));

const link = (label: string, to: string) => (
  <Button variant="text" onClick={() => go(to)}>
    {label}
  </Button>
);

export function LoginPage() {
  const form = useFields(['email', 'password'], { email: emailRule, password: (v) => (v ? null : tr('Entrez votre mot de passe.')) });
  return (
    <AuthForm
      title={tr('Connexion')}
      action={tr('Se connecter')}
      check={form.check}
      onSubmit={() => login(form.values.email.trim(), form.values.password)}
      footer={
        <>
          {link(tr('Mot de passe oublié ?'), '/mot-de-passe')}
          {link(tr('Créer un compte'), '/inscription')}
        </>
      }
    >
      <Field label={tr('Adresse e-mail')} type="email" autoComplete="email" {...form.bind('email')} />
      <Field label={tr('Mot de passe')} type="password" autoComplete="current-password" {...form.bind('password')} />
    </AuthForm>
  );
}

export function RegisterPage() {
  const form = useFields(['username', 'birth', 'email', 'password'], {
    username: (v) => (/^[a-zA-Z0-9_]{3,30}$/.test(v.trim()) ? null : tr('3 à 30 lettres, chiffres ou _.')),
    birth: (v) => {
      const date = parseBirthDate(v);
      if (!date) return tr('Format : JJ/MM/AAAA.');
      return isAdult(date, new Date()) ? null : tr('Tidous est réservé aux 18 ans et plus.');
    },
    email: emailRule,
    password: passwordRule,
  });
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
  return (
    <AuthForm
      title={tr('Créer un compte')}
      action={tr('S’inscrire')}
      check={() => {
        setAsked(true);
        const fields = form.check();
        return fields && terms && adult;
      }}
      onSubmit={() => register({ email: form.values.email.trim(), password: form.values.password, username: form.values.username.trim(), dateOfBirth: parseBirthDate(form.values.birth)!.toISOString().slice(0, 10) })}
      footer={link(tr('J’ai déjà un compte'), '/connexion')}
    >
      <Field label={tr('Pseudo')} helper={tr('Visible par les autres : évitez votre vrai nom.')} autoComplete="username" {...form.bind('username')} />
      <Field label={tr('Date de naissance')} helper={tr('JJ/MM/AAAA')} inputMode="numeric" autoComplete="bday" {...form.bind('birth')} />
      <Field label={tr('Adresse e-mail')} type="email" autoComplete="email" {...form.bind('email')} />
      <Field label={tr('Mot de passe')} helper={tr('10 caractères minimum.')} type="password" autoComplete="new-password" {...form.bind('password')} />
      {accept(tr('J’accepte les conditions d’utilisation'), terms, setTerms)}
      {accept(tr('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes'), adult, setAdult)}
      <TermsLink />
      <PrivacyLink />
    </AuthForm>
  );
}

/** Deux étapes : demander un code par e-mail, puis choisir un nouveau mot de passe. */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return sent ? <NewPassword /> : <AskCode onSent={() => setSent(true)} />;
}

const toLogin = () => link(tr('Retour à la connexion'), '/connexion');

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
