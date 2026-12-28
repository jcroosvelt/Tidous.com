import { useEffect, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { tr } from '../lib/i18n';
import { useModules } from '../lib/rooms';
import { answerCall, endCall } from '../pages/calls';
import { RoundButton } from './room';

/** Guette les appels tant que le site est ouvert et affiche celui qui sonne par-dessus l'écran.
 *  Sans notification « push », un site fermé ne sonne pas : l'appel reste dans l'historique. */
export function IncomingCall({ signedIn }: { signedIn: boolean }) {
  const video = useModules()?.video;
  const wanted = signedIn && !!video;
  const [call, setCall] = useState<{ id: string; from: string } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const timer = setInterval(() => void api<{ call: { id: string; from: string } | null }>('GET', '/v1/communication/calls/incoming').then((d) => setCall(d.call), () => {}), 4000);
    return () => {
      clearInterval(timer);
      setCall(null);
    };
  }, [wanted]);
  if (!call) return null;
  const answer = (accept: boolean) => {
    setCall(null);
    // L'appel a pu être abandonné entre-temps.
    void (accept ? answerCall(call.id) : endCall(call.id)).catch(() => {});
  };
  return (
    <div class="incoming" role="alertdialog" aria-label={tr('@{0} vous appelle en vidéo', [call.from])}>
      <strong class="grow">{tr('@{0} vous appelle en vidéo', [call.from])}</strong>
      <RoundButton icon="call_end" label={tr('Refuser')} color="#C1121F" onClick={() => answer(false)} />
      <RoundButton icon="videocam" label={tr('Décrocher')} color="#2A9D4E" onClick={() => answer(true)} />
    </div>
  );
}
