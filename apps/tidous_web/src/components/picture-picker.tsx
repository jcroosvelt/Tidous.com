import { useRef, useState } from 'preact/hooks';
import { api, errorMessage } from '../lib/api';
import { tr } from '../lib/i18n';
import { pictureChanged, type PictureKind } from '../lib/pictures';
import { upload } from '../pages/publish';
import { Icon, Menu, Spinner, toast } from '../ui/ui';

/** Bouton « appareil photo » posé sur la bannière ou la photo de sa propre chaîne. */
export function PicturePicker({ username, kind, onChange }: { username: string; kind: PictureKind; onChange: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const label = kind === 'avatar' ? tr('Photo de profil') : tr('Bannière');
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      pictureChanged(username);
      onChange();
    } catch (error) {
      toast(errorMessage(error));
    }
    setBusy(false);
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept=".jpg,.jpeg,.png"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (file) void run(async () => api('PUT', `/v1/profiles/me/pictures/${kind}`, { uploadId: await upload('photo', file) }));
        }}
      />
      {busy ? (
        <span class={`cover-pick of-${kind}`}>
          <Spinner height={26} />
        </span>
      ) : (
        <Menu
          class={`cover-pick of-${kind}`}
          label={label}
          trigger={<Icon name="photo_camera_outlined" size={20} />}
          items={[
            { label: tr('Choisir une photo'), onSelect: () => input.current!.click() },
            { label: tr('Retirer la photo'), onSelect: () => void run(() => api('DELETE', `/v1/profiles/me/pictures/${kind}`)) },
          ]}
        />
      )}
    </>
  );
}
