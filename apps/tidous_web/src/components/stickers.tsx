import { tr } from '../lib/i18n';

/** Stickers Tidous : dessinés par le site, les mêmes que dans l'application. */
export const stickers: Record<string, { emoji: string; word: string; color: string }> = {
  bonjou: { emoji: '👋', word: 'Bonjou !', color: '#7B1FE0' },
  mesi: { emoji: '🙏', word: 'Mèsi', color: '#00897B' },
  tibo: { emoji: '😘', word: 'Ti bo', color: '#F2148C' },
  renmen: { emoji: '😍', word: 'Mwen renmen sa', color: '#F2148C' },
  waw: { emoji: '🤩', word: 'Waw !', color: '#FF9800' },
  mdr: { emoji: '😂', word: 'Mdr', color: '#FFB300' },
  dako: { emoji: '👍', word: 'Dakò', color: '#2F9BFF' },
  bonnwit: { emoji: '🌙', word: 'Bòn nwit', color: '#1A237E' },
  fet: { emoji: '🎉', word: 'Fèt !', color: '#7B1FE0' },
  cho: { emoji: '🔥', word: 'Cho !', color: '#D50000' },
  dezole: { emoji: '🥺', word: 'Dezole', color: '#455A64' },
  poumwen: { emoji: '🌹', word: 'Pou ou', color: '#C2185B' },
};

export const emoticons = [
  '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😉', '😎', '🤩', '🥳', '😏',
  '😅', '😇', '🙂', '🤔', '😴', '🥺', '😢', '😭', '😡', '😱', '🙄', '🤗',
  '👍', '👎', '👏', '🙏', '💪', '👋', '✌️', '🤝', '❤️', '💔', '💋', '🌹',
  '🔥', '✨', '🎉', '🎁', '☀️', '🌙', '🇭🇹', '💯',
];

export function Sticker({ id, size = 110 }: { id: string; size?: number }) {
  const sticker = stickers[id] ?? { emoji: '❔', word: 'Sticker', color: '#666' };
  return (
    <span class="sticker" role="img" aria-label={tr('Sticker {0}', [sticker.word])} style={{ width: `${size}px`, height: `${size}px`, borderRadius: `${size / 4}px`, background: sticker.color }}>
      <span style={{ fontSize: `${size * 0.38}px` }}>{sticker.emoji}</span>
      {/* Un mot long rétrécit pour tenir dans le carré. */}
      <strong style={{ fontSize: `${Math.min(size * 0.15, (size * 1.5) / sticker.word.length)}px` }}>{sticker.word}</strong>
    </span>
  );
}
