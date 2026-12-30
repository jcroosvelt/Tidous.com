import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

/** Ce qu'on lit dans un APK avant de le proposer aux utilisateurs. */
export interface ApkInfo { packageName: string; versionCode: number; versionName: string; certSha256: string }

const EOCD = 0x06054b50;
const ENTRY = 0x02014b50;
const SIGNATURE_IDS = [0x7109871a, 0xf05368c0]; // schémas v2 et v3

/** Null si le fichier n'est pas un APK signé lisible. Android vérifie lui-même la signature à l'installation. */
export function inspectApk(apk: Buffer): ApkInfo | null {
  try {
    let end = apk.length - 22;
    while (end >= 0 && apk.readUInt32LE(end) !== EOCD) end--;
    const directory = apk.readUInt32LE(end + 16);
    const manifest = entry(apk, directory, apk.readUInt16LE(end + 10), 'AndroidManifest.xml');
    const certSha256 = certificate(apk, directory);
    const info = manifest && readManifest(manifest);
    return info && certSha256 ? { ...info, certSha256 } : null;
  } catch {
    return null; // tailles incohérentes : lecture hors du fichier
  }
}

function entry(apk: Buffer, at: number, count: number, wanted: string): Buffer | null {
  for (let i = 0; i < count && apk.readUInt32LE(at) === ENTRY; i++) {
    const [name, extra, comment] = [apk.readUInt16LE(at + 28), apk.readUInt16LE(at + 30), apk.readUInt16LE(at + 32)];
    if (apk.toString('utf8', at + 46, at + 46 + name) === wanted) {
      const local = apk.readUInt32LE(at + 42);
      const start = local + 30 + apk.readUInt16LE(local + 26) + apk.readUInt16LE(local + 28);
      const data = apk.subarray(start, start + apk.readUInt32LE(at + 20));
      return apk.readUInt16LE(at + 10) === 0 ? data : inflateRawSync(data, { maxOutputLength: 4_000_000 });
    }
    at += 46 + name + extra + comment;
  }
  return null;
}

/** Empreinte du certificat de signature, dans le bloc placé juste avant le répertoire du ZIP. */
function certificate(apk: Buffer, directory: number): string | null {
  if (apk.toString('latin1', directory - 16, directory) !== 'APK Sig Block 42') return null;
  let at = directory - Number(apk.readBigUInt64LE(directory - 24));
  while (at < directory - 24) {
    const length = Number(apk.readBigUInt64LE(at));
    if (length < 4) return null;
    if (SIGNATURE_IDS.includes(apk.readUInt32LE(at + 8))) {
      const signedData = at + 12 + 4 + 4; // liste des signataires, premier signataire
      const digests = signedData + 4;
      const certificates = digests + 4 + apk.readUInt32LE(digests);
      const size = apk.readUInt32LE(certificates + 4);
      return createHash('sha256').update(apk.subarray(certificates + 8, certificates + 8 + size)).digest('hex');
    }
    at += 8 + length;
  }
  return null;
}

/** Manifeste binaire d'Android : la table des chaînes puis le premier élément, « manifest ». */
function readManifest(xml: Buffer): Omit<ApkInfo, 'certSha256'> | null {
  let strings: (index: number) => string = () => '';
  for (let at = 8; at + 8 <= xml.length; ) {
    const [type, size] = [xml.readUInt16LE(at), xml.readUInt32LE(at + 4)];
    if (size < 8) return null;
    if (type === 0x0001) strings = pool(xml.subarray(at, at + size));
    if (type === 0x0102) {
      const attributes = new Map<string, { type: number; data: number }>();
      let attribute = at + 16 + xml.readUInt16LE(at + 24);
      for (let i = 0; i < xml.readUInt16LE(at + 28); i++, attribute += xml.readUInt16LE(at + 26)) {
        attributes.set(strings(xml.readUInt32LE(attribute + 4)), { type: xml.readUInt8(attribute + 15), data: xml.readUInt32LE(attribute + 16) });
      }
      const text = (key: string) => (attributes.get(key)?.type === 3 ? strings(attributes.get(key)!.data) : '');
      const [packageName, versionName, versionCode] = [text('package'), text('versionName'), attributes.get('versionCode')?.data ?? 0];
      return packageName && versionName && versionCode > 0 ? { packageName, versionCode, versionName } : null;
    }
    at += size;
  }
  return null;
}

function pool(chunk: Buffer): (index: number) => string {
  const utf8 = (chunk.readUInt32LE(16) & 0x100) !== 0;
  const start = chunk.readUInt32LE(20);
  return (index) => {
    if (index >= chunk.readUInt32LE(8)) return '';
    let at = start + chunk.readUInt32LE(28 + index * 4);
    if (!utf8) {
      let length = chunk.readUInt16LE(at);
      if (length & 0x8000) length = ((length & 0x7fff) << 16) | chunk.readUInt16LE((at += 2));
      return chunk.toString('utf16le', at + 2, at + 2 + length * 2);
    }
    at += chunk.readUInt8(at) & 0x80 ? 2 : 1; // longueur en caractères, inutile ici
    let length = chunk.readUInt8(at);
    if (length & 0x80) length = ((length & 0x7f) << 8) | chunk.readUInt8(++at);
    return chunk.toString('utf8', at + 1, at + 1 + length);
  };
}
