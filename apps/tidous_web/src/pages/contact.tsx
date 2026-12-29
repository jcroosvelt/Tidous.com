import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { dayLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { isAdmin, type Profile } from '../lib/session';
import { AppBar, BackButton, Button, Center, Chips, Field, Loaded } from '../ui/ui';

/** Mêmes sujets que dans l'application et sur le serveur. */
const subjects = { account: 'Mon compte', payment: 'Paiement ou remboursement', content: 'Une publication ou une personne', privacy: 'Mes données', other: 'Autre' } as const;
type Subject = keyof typeof subjects;
type Sent = { id: string; subject: Subject; body: string; reply: string | null; closedAt: string | null; createdAt: string };
type Received = { id: string; subject: Subject; body: string; email: string | null; username: string | null; reply: string | null; closedAt: string | null; createdAt: string };

const Text = ({ label, value, onInput, error }: { label: string; value: string; onInput: (value: string) => void; error?: string | null }) => (
  <label class={error ? 'field invalid' : 'field'}>
    <span>{label}</span>
    <textarea class="input" rows={6} maxLength={2000} value={value} onInput={(e) => onInput(e.currentTarget.value)} />
    <small>{error ?? `${value.length}/2000`}</small>
  </label>
);

/** Écrire à l'équipe, avec ou sans compte. */
export function ContactPage({ user, subject }: { user: Profile | null; subject: string | null }) {
  const [chosen, setChosen] = useState<Subject>(subject && subject in subjects ? (subject as Subject) : 'account');
  const [email, setEmail] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = useQuery(user ? 'support' : null, () => api<{ items: Sent[] }>('GET', '/v1/support/mine'));
  const send = async () => {
    if (body.trim().length < 10) return setError(tr('Écrivez au moins 10 caractères.'));
    setError(null);
    setBusy(true);
    try {
      await api('POST', '/v1/support', { subject: chosen, body: body.trim(), ...(!user && { email: email.trim() }) });
      setBody('');
      setDone(true);
      invalidate('support');
    } catch (failure) {
      setError(errorMessage(failure));
    }
    setBusy(false);
  };
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Nous contacter')} />
      <main class="content watch">
        <form
          class="form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Chips label={tr('Sujet')} value={chosen} options={Object.entries(subjects).map(([key, label]) => [key as Subject, tr(label)])} onChange={setChosen} />
          {!user && <Field label={tr('Votre adresse e-mail')} type="email" autocomplete="email" maxLength={254} value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}
          <Text
            label={tr('Votre message')}
            value={body}
            error={error}
            onInput={(value) => {
              setBody(value);
              setDone(false);
            }}
          />
          <small class="muted">{tr('N’indiquez jamais un mot de passe ni un numéro de carte.')}</small>
          {done && <p role="status">{user ? tr('Message envoyé. La réponse arrivera ici et dans vos notifications.') : tr('Message envoyé. L’équipe vous répondra à cette adresse.')}</p>}
          <Button block type="submit" disabled={busy}>
            {busy ? tr('Patientez…') : tr('Envoyer')}
          </Button>
        </form>
        {!!mine.data?.items.length && (
          <>
            <h2 class="section">{tr('Mes messages')}</h2>
            {mine.data.items.map((m) => (
              <div key={m.id} class="card request">
                <small class="muted">{`${tr(subjects[m.subject])} · ${dayLabel(m.createdAt)}`}</small>
                <span class="written">{m.body}</span>
                {m.reply ? (
                  <div class="answer">
                    <strong>{tr('Réponse de l’équipe')}</strong>
                    <span class="written">{m.reply}</span>
                  </div>
                ) : (
                  <small class="muted">{m.closedAt ? tr('Classé sans réponse écrite') : tr('En attente de réponse')}</small>
                )}
              </div>
            ))}
          </>
        )}
      </main>
    </div>
  );
}

function ReceivedMessage({ message }: { message: Received }) {
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const handle = async (body: { reply?: string }) => {
    try {
      await api('POST', `/v1/admin/support/${message.id}`, body);
      invalidate('support-inbox');
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  return (
    <div class="card request">
      <strong>{tr(subjects[message.subject])}</strong>
      <small class="muted">{`${message.username ? `@${message.username}` : message.email} · ${dayLabel(message.createdAt)}`}</small>
      <span class="written">{message.body}</span>
      {message.username ? (
        <>
          <Text label={tr('Votre réponse')} value={reply} error={error} onInput={setReply} />
          <div class="modal-actions">
            <Button variant="text" onClick={() => void handle({})}>
              {tr('Classer')}
            </Button>
            <Button disabled={!reply.trim()} onClick={() => void handle({ reply: reply.trim() })}>
              {tr('Répondre')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <small class="muted">{error ?? tr('Sans compte : répondez par e-mail, puis classez.')}</small>
          <div class="modal-actions">
            <Button variant="outlined" onClick={() => void handle({})}>
              {tr('Classer')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Réservé à l'administrateur : le serveur vérifie le rôle à chaque appel. */
export function SupportInboxPage({ user }: { user: Profile }) {
  const admin = isAdmin(user);
  const inbox = useQuery(admin ? 'support-inbox' : null, () => api<{ open: Received[]; closed: Received[] }>('GET', '/v1/admin/support'));
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Messages reçus')} />
      <main class="content watch">
        {!admin ? (
          <Center>{tr('Cette page est réservée à l’administrateur. Connectez-vous avec le compte administrateur.')}</Center>
        ) : (
          <Loaded query={inbox}>
            {({ open, closed }) => (
              <>
                {open.length === 0 && <p>{tr('Aucun message en attente.')}</p>}
                {open.map((message) => (
                  <ReceivedMessage key={message.id} message={message} />
                ))}
                {closed.length > 0 && <h2 class="section">{tr('Classés')}</h2>}
                {closed.map((m) => (
                  <div key={m.id} class="card request">
                    <small class="muted">{`${tr(subjects[m.subject])} · ${m.username ? `@${m.username}` : m.email} · ${dayLabel(m.createdAt)}`}</small>
                    <span class="written">{m.body}</span>
                    {m.reply && (
                      <div class="answer">
                        <strong>{tr('Réponse de l’équipe')}</strong>
                        <span class="written">{m.reply}</span>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </Loaded>
        )}
      </main>
    </div>
  );
}
