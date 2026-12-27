import { useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { Button, Field, Modal, toast } from '../ui/ui';

export const reportReasons = {
  minor: 'Une personne semble mineure',
  no_consent: 'Publié sans l’accord de la personne filmée',
  violence: 'Violence ou contenu illégal',
  spam: 'Arnaque ou publicité abusive',
  copyright: 'Vidéo volée (droits d’auteur)',
  other: 'Autre problème',
};

export function ReportSheet({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!reason) return setError(tr('Choisissez un motif.'));
    setBusy(true);
    try {
      await api('POST', `/v1/videos/${videoId}/reports`, { reason, details: details.trim() });
      onClose();
      toast(tr('Signalement envoyé. Merci.'));
    } catch (e) {
      setBusy(false);
      setError(errorMessage(e));
    }
  };
  return (
    <Modal label={tr('Signaler cette vidéo')} onClose={onClose}>
      <h3 style={{ fontSize: '20px', fontWeight: 800 }}>{tr('Signaler cette vidéo')}</h3>
      <div role="radiogroup">
        {Object.entries(reportReasons).map(([key, label]) => (
          <label key={key} class="radio">
            <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} />
            {tr(label)}
          </label>
        ))}
      </div>
      <Field label={tr('Précisions (facultatif)')} maxLength={1000} value={details} onInput={(e) => setDetails(e.currentTarget.value)} />
      {error && <p class="error">{error}</p>}
      <Button disabled={busy} onClick={() => void send()}>
        {tr('Envoyer le signalement')}
      </Button>
    </Modal>
  );
}
