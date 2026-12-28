import { tr } from '../lib/i18n';

/** Stickers Tidous : dessinés par le site, les mêmes que dans l'application. */
export const stickers: Record<string, { emoji: string; word: string; colors: [string, string] }> = {
  bonjou: { emoji: '👋', word: 'Bonjou !', colors: ['#7B1FE0', '#2F9BFF'] },
  mesi: { emoji: '🙏', word: 'Mèsi', colors: ['#00897B', '#7B1FE0'] },
  tibo: { emoji: '😘', word: 'Ti bo', colors: ['#F2148C', '#FF7043'] },
  renmen: { emoji: '😍', word: 'Mwen renmen sa', colors: ['#F2148C', '#7B1FE0'] },
  waw: { emoji: '🤩', word: 'Waw !', colors: ['#FF9800', '#F2148C'] },
  mdr: { emoji: '😂', word: 'Mdr', colors: ['#FFB300', '#FF7043'] },
  dako: { emoji: '👍', word: 'Dakò', colors: ['#2F9BFF', '#00897B'] },
  bonnwit: { emoji: '🌙', word: 'Bòn nwit', colors: ['#1A237E', '#7B1FE0'] },
  fet: { emoji: '🎉', word: 'Fèt !', colors: ['#7B1FE0', '#F2148C'] },
  cho: { emoji: '🔥', word: 'Cho !', colors: ['#D50000', '#FF9800'] },
  dezole: { emoji: '🥺', word: 'Dezole', colors: ['#455A64', '#2F9BFF'] },
  poumwen: { emoji: '🌹', word: 'Pou ou', colors: ['#C2185B', '#4A148C'] },
};

export const emoticons = [
  '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😉', '😎', '🤩', '🥳', '😏',
  '😅', '😇', '🙂', '🤔', '😴', '🥺', '😢', '😭', '😡', '😱', '🙄', '🤗',
  '👍', '👎', '👏', '🙏', '💪', '👋', '✌️', '🤝', '❤️', '💔', '💋', '🌹',
  '🔥', '✨', '🎉', '🎁', '☀️', '🌙', '🇭🇹', '💯',
];

export function Sticker({ id, size = 110 }: { id: string; size?: number }) {
  const sticker = stickers[id] ?? { emoji: '❔', word: 'Sticker', colors: ['#666', '#000'] };
  return (
    <span class="sticker" role="img" aria-label={tr('Sticker {0}', [sticker.word])} style={{ width: `${size}px`, height: `${size}px`, borderRadius: `${size / 4}px`, background: `linear-gradient(135deg, ${sticker.colors[0]}, ${sticker.colors[1]})` }}>
      <span style={{ fontSize: `${size * 0.38}px` }}>{sticker.emoji}</span>
      {/* Un mot long rétrécit pour tenir dans le carré. */}
      <strong style={{ fontSize: `${Math.min(size * 0.15, (size * 1.5) / sticker.word.length)}px` }}>{sticker.word}</strong>
    </span>
  );
}
