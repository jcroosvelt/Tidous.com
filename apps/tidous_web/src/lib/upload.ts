/** Envoi direct au service vidéo, et réduction des images avant l'envoi. */

export type Tus = { endpoint: string; headers: Record<string, string> };

const CHUNK = 8 * 1024 * 1024;
const base64 = (value: string) => btoa(String.fromCharCode(...new TextEncoder().encode(value)));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Envoie un morceau ; renvoie ce que le serveur a désormais reçu. */
function patch(url: string, headers: Record<string, string>, file: Blob, offset: number, onProgress: (part: number) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PATCH', url);
    for (const [name, value] of Object.entries({ ...headers, 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' })) request.setRequestHeader(name, value);
    request.upload.onprogress = (e) => e.lengthComputable && onProgress((offset + e.loaded) / file.size);
    request.onerror = () => reject(new TypeError('network'));
    request.onload = () => {
      const next = Number(request.getResponseHeader('Upload-Offset'));
      if (request.status >= 200 && request.status < 300 && next > offset) resolve(next);
      else reject(new TypeError('network'));
    };
    request.send(file.slice(offset, offset + CHUNK));
  });
}

/** Boîtes d'un MP4 qui décrivent le fichier sans servir à le lire : position GPS, modèle du téléphone. */
const PRIVATE = new Set(['udta', 'meta', 'uuid']);
const boxName = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at + 4, at + 8));

/** Tailles d'une boîte et de son en-tête ; null si elle est illisible. `end` : fin de ce qui la contient. */
function box(b: Uint8Array, at: number, end: number) {
  if (at + 8 > b.length) return null;
  const view = new DataView(b.buffer, b.byteOffset + at);
  let size = view.getUint32(0);
  let head = 8;
  if (size === 1) {
    if (at + 16 > b.length) return null;
    size = view.getUint32(8) * 2 ** 32 + view.getUint32(12);
    head = 16;
  } else if (size === 0) size = end - at;
  return size >= head && at + size <= end ? { size, head } : null;
}

/** Vide une boîte sur place : même taille, rien ne se décale dans le fichier. */
function blank(b: Uint8Array, at: number, size: number, head: number) {
  b.set([0x66, 0x72, 0x65, 0x65], at + 4); // « free »
  b.fill(0, at + head, at + size);
}

function clean(b: Uint8Array, from: number, end: number) {
  for (let at = from; at < end; ) {
    const found = box(b, at, end);
    if (!found) return;
    const name = boxName(b, at);
    if (PRIVATE.has(name)) blank(b, at, found.size, found.head);
    else if (name === 'trak' || name === 'mdia') clean(b, at + found.head, at + found.size);
    at += found.size;
  }
}

/** La même vidéo MP4 ou MOV, sans le lieu du tournage. Seules les descriptions sont lues et réécrites. */
export async function withoutLocation(file: Blob): Promise<Blob> {
  const parts: BlobPart[] = [];
  let kept = 0;
  for (let at = 0; at + 8 <= file.size; ) {
    const header = new Uint8Array(await file.slice(at, at + 16).arrayBuffer());
    const found = box(header, 0, file.size - at);
    if (!found) break;
    const name = boxName(header, 0);
    if (name === 'moov' || PRIVATE.has(name)) {
      const bytes = new Uint8Array(await file.slice(at, at + found.size).arrayBuffer());
      if (name === 'moov') clean(bytes, found.head, bytes.length);
      else blank(bytes, 0, found.size, found.head);
      parts.push(file.slice(kept, at), bytes);
      kept = at + found.size;
    }
    at += found.size;
  }
  if (!parts.length) return file;
  parts.push(file.slice(kept));
  return new Blob(parts, { type: file.type });
}

/** Protocole TUS : un envoi coupé par le réseau reprend là où il s'est arrêté. */
export async function tusUpload(target: Tus, source: File, mime: string, onProgress: (part: number) => void) {
  const file = mime === 'video/webm' ? source : await withoutLocation(source);
  const headers = { ...target.headers, 'Tus-Resumable': '1.0.0' };
  const created = await fetch(target.endpoint, {
    method: 'POST',
    headers: { ...headers, 'Upload-Length': String(file.size), 'Upload-Metadata': `filetype ${base64(mime)},title ${base64('tidous')}` },
  });
  const location = created.headers.get('location');
  if (!created.ok || !location) throw new TypeError('network');
  const url = new URL(location, target.endpoint).href;
  let offset = 0;
  let failures = 0;
  while (offset < file.size) {
    try {
      offset = await patch(url, headers, file, offset, onProgress);
      failures = 0;
    } catch (error) {
      if (++failures > 5) throw error;
      await wait(failures * 2000);
      const known = await fetch(url, { method: 'HEAD', headers }).catch(() => null);
      offset = Number(known?.headers.get('Upload-Offset') ?? offset);
    }
  }
}

/** Réduit une photo à `max` pixels et la convertit en JPEG ; en cas d'échec, le fichier part tel quel. */
export async function shrink(file: File, max: number): Promise<File> {
  try {
    const image = await createImageBitmap(file);
    const ratio = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * ratio);
    canvas.height = Math.round(image.height * ratio);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
    return blob ? new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

/** Durée d'une vidéo choisie, en secondes ; 0 si le navigateur ne sait pas la lire. */
export function videoSeconds(file: File): Promise<number> {
  return new Promise((done) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const end = (seconds: number) => {
      URL.revokeObjectURL(url);
      done(Number.isFinite(seconds) ? seconds : 0);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => end(video.duration);
    video.onerror = () => end(0);
    setTimeout(() => end(0), 5000);
    video.src = url;
  });
}
