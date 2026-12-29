import 'package:material_ui/material_ui.dart';

/// Stickers Tidous : dessinés par l'application, rien à télécharger.
const stickers = <String, ({String emoji, String word, Color color})>{
  'bonjou': (emoji: '👋', word: 'Bonjou !', color: Color(0xFF7B1FE0)),
  'mesi': (emoji: '🙏', word: 'Mèsi', color: Color(0xFF00897B)),
  'tibo': (emoji: '😘', word: 'Ti bo', color: Color(0xFFF2148C)),
  'renmen': (emoji: '😍', word: 'Mwen renmen sa', color: Color(0xFFF2148C)),
  'waw': (emoji: '🤩', word: 'Waw !', color: Color(0xFFFF9800)),
  'mdr': (emoji: '😂', word: 'Mdr', color: Color(0xFFFFB300)),
  'dako': (emoji: '👍', word: 'Dakò', color: Color(0xFF2F9BFF)),
  'bonnwit': (emoji: '🌙', word: 'Bòn nwit', color: Color(0xFF1A237E)),
  'fet': (emoji: '🎉', word: 'Fèt !', color: Color(0xFF7B1FE0)),
  'cho': (emoji: '🔥', word: 'Cho !', color: Color(0xFFD50000)),
  'dezole': (emoji: '🥺', word: 'Dezole', color: Color(0xFF455A64)),
  'poumwen': (emoji: '🌹', word: 'Pou ou', color: Color(0xFFC2185B)),
};

const emoticons = [
  '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😉', '😎', '🤩', '🥳', '😏', //
  '😅', '😇', '🙂', '🤔', '😴', '🥺', '😢', '😭', '😡', '😱', '🙄', '🤗',
  '👍', '👎', '👏', '🙏', '💪', '👋', '✌️', '🤝', '❤️', '💔', '💋', '🌹',
  '🔥', '✨', '🎉', '🎁', '☀️', '🌙', '🇭🇹', '💯',
];

class Sticker extends StatelessWidget {
  const Sticker(this.id, {super.key, this.size = 110});
  final String id;
  final double size;

  @override
  Widget build(BuildContext context) {
    final sticker = stickers[id] ?? (emoji: '❔', word: 'Sticker', color: Colors.grey);
    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: sticker.color,
        borderRadius: BorderRadius.circular(size / 4),
        border: Border.all(color: Colors.white, width: 3),
      ),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(sticker.emoji, style: TextStyle(fontSize: size * .38)),
          FittedBox(
            child: Text(
              sticker.word,
              style: TextStyle(color: Colors.white, fontSize: size * .15, fontWeight: FontWeight.w900),
            ),
          ),
        ],
      ),
    );
  }
}
