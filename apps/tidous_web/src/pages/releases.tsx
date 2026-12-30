import { useState } from 'preact/hooks';
import { ask } from '../components/confirm';
import { api, errorMessage, sendFile } from '../lib/api';
import { dayLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { invalidate, useQuery } from '../lib/query';
import { megabytes, type Release } from '../lib/release';
import { isAdmin, type Profile } from '../lib/session';
import { AppBar, BackButton, Button, Center, Field, IconButton, Loaded, Tile, toast } from '../ui/ui';

/** Administration : dépôt de chaque nouvelle version de l'application Android. */
export function ReleasesPage({ user }: { user: Profile }) {
  const admin = isAdmin(user);
  const releases = useQuery(admin ? 'releases' : null, () => api<{ items: (Release & { publishedAt: string | null })[] }>('GET', '/v1/admin/releases'));
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const refresh = () => {
    invalidate('releases');
    invalidate('release');
  };

  const publish = async () => {
    setProgress(0);
    try {
      const upload = await api<{ id: string; parts: number; partSize: number }>('POST', '/v1/admin/releases', { size: file!.size, notes });
      for (let n = 0; n < upload.parts; n++) {
        await sendFile(`/v1/admin/releases/${upload.id}/parts/${n}`, file!.slice(n * upload.partSize, (n + 1) * upload.partSize), (part) => setProgress((n + part) / upload.parts));
      }
      await api('POST', `/v1/admin/releases/${upload.id}/publish`);
      toast(tr('Publication en cours. Elle prend environ 30 minutes.'));
      setFile(null);
      setNotes('');
      refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
    setProgress(null);
  };
  const remove = async (id: string) => {
    if (!(await ask(tr('Retirer cette version ?'), tr('Retirer')))) return;
    try {
      await api('DELETE', `/v1/admin/releases/${id}`);
      refresh();
    } catch (error) {
      toast(errorMessage(error));
    }
  };

  return (
    <div class="screen">
      <AppBar leading={<BackButton />} title={tr('Versions de l’application')} />
      {!admin ? (
        <Center>{tr('Accès refusé.')}</Center>
      ) : (
        <main class="content screen watch">
          <div class="form">
            <label class="field">
              <span>{tr('Fichier APK signé')}</span>
              <input type="file" accept=".apk,application/vnd.android.package-archive" disabled={progress !== null} onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)} />
            </label>
            <Field label={tr('Nouveautés (facultatif)')} value={notes} maxLength={500} onInput={(e) => setNotes(e.currentTarget.value)} />
            <Button icon="download" disabled={!file || progress !== null} onClick={() => void publish()}>
              {progress === null ? tr('Publier la version') : `${Math.round(progress * 100)} %`}
            </Button>
          </div>
          <Loaded query={releases}>
            {({ items }) =>
              items.length === 0 ? (
                <Center>{tr('Aucune version publiée.')}</Center>
              ) : (
                <>
                  {items.map((r) => (
                    <Tile key={r.id} title={`Tidous ${r.versionName}`} subtitle={`${megabytes(r.size)} · ${r.publishedAt ? dayLabel(r.publishedAt) : tr('Publication en cours')}`} trailing={<IconButton icon="delete_outline" label={tr('Retirer')} onClick={() => void remove(r.id)} />} />
                  ))}
                </>
              )
            }
          </Loaded>
        </main>
      )}
    </div>
  );
}
