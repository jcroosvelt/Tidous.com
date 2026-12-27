import name from '@flutter/assets/images/nom-clair.webp';
import { tr } from '../lib/i18n';
import { Spinner } from '../ui/ui';

export function Splash() {
  return (
    <main class="splash">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="a"><stop stop-color="#7a1fe0" /><stop offset="1" stop-color="#ff0f8b" /></linearGradient>
          <linearGradient id="b"><stop stop-color="#ff0f8b" /><stop offset="1" stop-color="#7a1fe0" /></linearGradient>
          <linearGradient id="c"><stop stop-color="#1e2fd6" /><stop offset="1" stop-color="#7a1fe0" /></linearGradient>
        </defs>
        <path fill="url(#a)" d="M0 0H55C40 12 20 8 0 24Z" />
        <path fill="url(#b)" d="M100 60C70 72 85 86 35 100H100Z" />
        <path fill="url(#c)" d="M0 72C35 78 25 94 65 100H0Z" />
      </svg>
      <Spinner height={170} />
      <img class="name" src={name} alt="Tidous" />
      <p style={{ color: '#fff' }}>{tr('Regarde. Partage. Connecte-toi.')}</p>
    </main>
  );
}
