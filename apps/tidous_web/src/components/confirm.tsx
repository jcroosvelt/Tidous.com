import { useState } from 'preact/hooks';
import { api, errorMessage, onConfirmationNeeded } from '../lib/api';
import { tr } from '../lib/i18n';
import { signal, useSignal } from '../lib/store';
import { Button, Field, Modal } from '../ui/ui';

/** La demande en cours : répond vrai quand le serveur a accepté le mot de passe. */
const asked = signal<((done: boolean) => void) | null>(null);

onConfirmationNeeded(
  () =>
    new Promise<boolean>((resolve) => {
      asked.set(resolve);
    }),
);

/** Une question oui ou non, dans une fenêtre du site plutôt que celle du navigateur. */
const question = signal<{ text: string; action: string; answer: (yes: boolean) => void } | null>(null);
export const ask = (text: string, action: string) =>
  new Promise<boolean>((answer) => {
    question.set({ text, action, answer });
  });

function Question({ text, action, answer }: { text: string; action: string; answer: (yes: boolean) => void }) {
  const finish = (yes: boolean) => {
    question.set(null);
    answer(yes);
  };
  return (
    <Modal dialog label={text} onClose={() => finish(false)}>
      <h3>{text}</h3>
      <div class="modal-actions">
        <Button variant="text" onClick={() => finish(false)}>
          {tr('Annuler')}
        </Button>
        <Button onClick={() => finish(true)}>{action}</Button>
      </div>
    </Modal>
  );
}

/** Avant une action sur l'argent, le serveur redemande le mot de passe. */
export function Confirm() {
  const answer = useSignal(asked);
  const asking = useSignal(question);
  return (
    <>
      {asking && <Question {...asking} />}
      {answer && <Dialog answer={answer} />}
    </>
  );
}

function Dialog({ answer }: { answer: (done: boolean) => void }) {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const finish = (done: boolean) => {
    asked.set(null);
    answer(done);
  };
  const submit = async () => {
    if (!password) return;
    setBusy(true);
    setMessage(null);
    try {
      await api('POST', '/v1/auth/confirm', { password });
      finish(true);
    } catch (error) {
      setMessage(errorMessage(error));
      setBusy(false);
    }
  };
  const title = tr('Confirmez avec votre mot de passe');
  return (
    <Modal dialog label={title} onClose={() => finish(false)}>
      <form
        class="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h3>{title}</h3>
        <Field label={tr('Mot de passe')} type="password" autocomplete="current-password" maxLength={128} value={password} error={message} onInput={(e) => setPassword(e.currentTarget.value)} />
        <div class="modal-actions">
          <Button variant="text" onClick={() => finish(false)}>
            {tr('Annuler')}
          </Button>
          <Button type="submit" disabled={busy || !password}>
            {tr('Confirmer')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
