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

/** Protocole TUS : un envoi coupé par le réseau reprend là où il s'est arrêté. */
export async function tusUpload(target: Tus, file: File, mime: string, onProgress: (part: number) => void) {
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
