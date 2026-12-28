import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const LOGO = fileURLToPath(new URL('../../../assets/watermark.png', import.meta.url));
const FONT = fileURLToPath(new URL('../../../assets/pseudo.ttf', import.meta.url));
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Le pseudo, en Poppins, à la taille voulue (un point par pixel). */
const text = (name: string, size: number, color: string, opacity: string) =>
  sharp({ text: { text: `<span foreground="${color}" alpha="${opacity}">@${name}</span>`, font: `Poppins Medium ${size}`, fontfile: FONT, rgba: true, dpi: 72 } }).png().toBuffer({ resolveWithObject: true });

/**
 * Prépare une photo en ligne, comme le fait ffmpeg en développement : 1600 px au plus, logo Tidous en haut
 * à droite, pseudo du créateur en bas à droite, métadonnées (position, appareil) retirées.
 */
export async function brandPhoto(source: Buffer, author: string) {
  const meta = await sharp(source).metadata();
  if (!meta.width || !meta.height) throw new Error('aucune image');
  // Une photo de téléphone peut être enregistrée couchée, avec l'indication de la redresser.
  const turned = (meta.orientation ?? 1) >= 5;
  const [width, height] = turned ? [meta.height, meta.width] : [meta.width, meta.height];
  const base = await sharp(source, { limitInputPixels: 50_000_000 }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#000' }).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = base.info;
  const margin = even(w * 0.025);
  const logoWidth = even(Math.min(w * 0.15, Math.max(w, h) * 0.11));
  // Le logo à 85 % d'opacité : seul le canal de transparence est réduit.
  const logo = await sharp(LOGO).resize(logoWidth).ensureAlpha().linear([1, 1, 1, 0.85], [0, 0, 0, 0]).png().toBuffer();
  // 8 pt sur un téléphone, où l'image occupe environ 360 points de large.
  const size = Math.max(8, Math.round((w * 8) / 360));
  // Un pseudo ne contient que des lettres, chiffres et « _ » : rien à échapper dans le balisage.
  const name = author.replace(/[^a-zA-Z0-9_]/g, '');
  const [shadow, label] = await Promise.all([text(name, size, 'black', '60%'), text(name, size, 'white', '90%')]);
  const left = Math.max(0, w - label.info.width - margin);
  const top = Math.max(0, h - label.info.height - margin);
  const photo = await sharp(base.data, { raw: base.info }).composite([
    { input: logo, left: w - logoWidth - margin, top: margin },
    { input: shadow.data, left: left + 1, top: top + 1 },
    { input: label.data, left, top },
  ]).jpeg({ quality: 86 }).toBuffer();
  const thumbnail = await sharp(photo).resize({ width: 640 }).jpeg({ quality: 80 }).toBuffer();
  // Version floutée pour les contenus verrouillés.
  const preview = await sharp(thumbnail).resize({ width: 320 }).blur(12).jpeg({ quality: 60 }).toBuffer();
  return { width, height, photo, thumbnail, preview };
}
