import { chooseLanguage, language, languages, tr, type Language } from '../lib/i18n';
import { go } from '../lib/router';
import { signal, useSignal } from '../lib/store';
import { Brand, Button } from '../ui/ui';
import { PrivacyLink } from '../ui/ui';

/** Choix faits une fois par le visiteur, gardés tant que la page reste ouverte. */
export const adultConfirmed = signal(false);
export const previewOpened = signal(false);

export function LanguagePicker() {
  const current = useSignal(language);
  return (
    <div class="languages">
      {(Object.entries(languages) as [Language, string][]).map(([code, name]) => (
        <button type="button" key={code} class="chip" aria-pressed={code === current} onClick={() => chooseLanguage(code)}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** Un visiteur sans compte confirme sa majorité avant toute autre chose : aperçus, connexion ou inscription. */
export function AgeGate() {
  const adult = useSignal(adultConfirmed);
  return (
    <main class="content screen">
      <div class="gate">
        <h1>
          <Brand />
        </h1>
        <p>{tr('Tidous est réservé aux personnes de 18 ans et plus.')}</p>
        {/* Grisé une fois choisi ; les suites ne s'ouvrent qu'à ce moment. */}
        <Button disabled={adult} onClick={() => adultConfirmed.set(true)}>
          {tr('J’ai 18 ans ou plus')}
        </Button>
        <Button disabled={!adult} onClick={() => go('/connexion')}>
          {tr('Se connecter')}
        </Button>
        <Button variant="text" disabled={!adult} onClick={() => previewOpened.set(true)}>
          {tr('Continuer sans connexion')}
        </Button>
        <LanguagePicker />
        <PrivacyLink />
      </div>
    </main>
  );
}
