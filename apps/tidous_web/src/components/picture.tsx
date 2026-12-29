import { useState } from 'preact/hooks';
import { pictureUrl, type PictureKind } from '../lib/pictures';

/** L'image d'un compte ; rien quand il n'en a pas, et ce qui est dessous reste visible. */
export function Picture({ username, kind }: { username: string; kind: PictureKind }) {
  const src = pictureUrl(username, kind);
  const [missing, setMissing] = useState<string | null>(null);
  if (missing === src) return null;
  return <img class="picture" src={src} alt="" loading="lazy" decoding="async" onError={() => setMissing(src)} />;
}
