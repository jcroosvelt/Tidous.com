import { useState } from 'preact/hooks';
import { tr } from '../lib/i18n';
import { canInstall, megabytes, useRelease } from '../lib/release';
import { go } from '../lib/router';
import { AppBar, BackButton, Button, Icon, IconButton } from '../ui/ui';

export function InstallPage() {
  const release = useRelease();
  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Installer l’application')} />
      <main class="content screen watch">
        {!release ? (
          <p class="muted">{tr('L’application Android n’est pas encore disponible au téléchargement.')}</p>
        ) : (
          <>
            <p>{`Tidous ${release.versionName} · Android · ${megabytes(release.size)}`}</p>
            {release.notes && <p class="muted">{release.notes}</p>}
            {!canInstall() && <p class="muted">{tr('Ouvrez cette page sur un téléphone Android pour installer l’application.')}</p>}
            <a class="btn filled" href={release.url}>
              <Icon name="download" size={18} />
              {tr('Télécharger l’application')}
            </a>
            <ol class="steps">
              <li>{tr('Ouvrez le fichier téléchargé.')}</li>
              <li>{tr('Si Android le demande, autorisez l’installation depuis ce navigateur.')}</li>
              <li>{tr('Touchez « Installer ».')}</li>
            </ol>
          </>
        )}
      </main>
    </div>
  );
}

const KEY = 'tidous.install.closed';

/** Bandeau de l'accueil, sur Android seulement, quand une version est disponible. */
export function InstallBanner() {
  const release = useRelease();
  const [closed, setClosed] = useState(() => sessionStorage.getItem(KEY) === '1');
  if (!release || closed || !canInstall()) return null;
  return (
    <div class="install-banner">
      <Icon name="download" />
      <strong>{tr('Installer l’application')}</strong>
      <Button small onClick={() => go('/installer')}>{tr('Installer')}</Button>
      <IconButton icon="close" label={tr('Fermer')} onClick={() => {
        sessionStorage.setItem(KEY, '1');
        setClosed(true);
      }} />
    </div>
  );
}
