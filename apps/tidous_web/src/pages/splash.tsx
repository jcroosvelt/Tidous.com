import name from '@flutter/assets/images/nom-clair.webp';
import { Spinner } from '../ui/ui';

export function Splash() {
  return (
    <main class="splash">
      <Spinner height={170} />
      <img class="name" src={name} alt="Tidous" />
    </main>
  );
}
