import { describe, expect, it } from 'vitest';
import { withoutLocation } from '../src/lib/upload';

const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** Une boîte MP4 : taille, nom, contenu. */
function box(name: string, ...content: Uint8Array[]) {
  const size = 8 + content.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, size);
  out.set(bytes(name), 4);
  content.reduce((at, part) => (out.set(part, at), at + part.length), 8);
  return out;
}

const place = '+18.5944-072.3074/';
const picture = Uint8Array.from({ length: 300 }, (_, i) => i % 251);
const mp4 = new Blob([
  box('ftyp', bytes('isomiso2')),
  box('mdat', picture),
  box('moov', box('mvhd', new Uint8Array(20).fill(7)), box('udta', box('\u00a9xyz', bytes(place))),
    box('trak', box('tkhd', new Uint8Array(12).fill(3)), box('mdia', box('meta', bytes(`com.apple.quicktime.location.ISO6709${place}`))))),
  box('uuid', bytes(`<xmp>${place}</xmp>`)),
], { type: 'video/mp4' });
const read = async (file: Blob) => new Uint8Array(await file.arrayBuffer());
const text = (data: Uint8Array) => String.fromCharCode(...data);

describe('envoi des vidéos', () => {
  it('retire la position GPS sans rien changer d’autre', async () => {
    const [before, after] = [await read(mp4), await read(await withoutLocation(mp4))];
    expect(after.length).toBe(before.length);
    expect(text(after)).not.toContain('18.5944');
    expect(text(after)).not.toContain('location');
    expect(text(after)).toContain('tkhd');
    expect(after.slice(0, 16 + 8 + picture.length)).toEqual(before.slice(0, 16 + 8 + picture.length));
  });

  it('laisse tel quel un fichier qui n’est pas un MP4', async () => {
    const other = new Blob([bytes('\0\0\0\0abcdefgh')]);
    expect(await withoutLocation(other)).toBe(other);
  });
});
