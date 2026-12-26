import 'package:material_ui/material_ui.dart';

/// Stickers Tidous : dessinés par l'application, rien à télécharger.
const stickers = <String, ({String emoji, String word, List<Color> colors})>{
  'bonjou': (emoji: '👋', word: 'Bonjou !', colors: [Color(0xFF7B1FE0), Color(0xFF2F9BFF)]),
  'mesi': (emoji: '🙏', word: 'Mèsi', colors: [Color(0xFF00897B), Color(0xFF7B1FE0)]),
  'tibo': (emoji: '😘', word: 'Ti bo', colors: [Color(0xFFF2148C), Color(0xFFFF7043)]),
  'renmen': (emoji: '😍', word: 'Mwen renmen sa', colors: [Color(0xFFF2148C), Color(0xFF7B1FE0)]),
  'waw': (emoji: '🤩', word: 'Waw !', colors: [Color(0xFFFF9800), Color(0xFFF2148C)]),
  'mdr': (emoji: '😂', word: 'Mdr', colors: [Color(0xFFFFB300), Color(0xFFFF7043)]),
  'dako': (emoji: '👍', word: 'Dakò', colors: [Color(0xFF2F9BFF), Color(0xFF00897B)]),
  'bonnwit': (emoji: '🌙', word: 'Bòn nwit', colors: [Color(0xFF1A237E), Color(0xFF7B1FE0)]),
  'fet': (emoji: '🎉', word: 'Fèt !', colors: [Color(0xFF7B1FE0), Color(0xFFF2148C)]),
  'cho': (emoji: '🔥', word: 'Cho !', colors: [Color(0xFFD50000), Color(0xFFFF9800)]),
  'dezole': (emoji: '🥺', word: 'Dezole', colors: [Color(0xFF455A64), Color(0xFF2F9BFF)]),
  'poumwen': (emoji: '🌹', word: 'Pou ou', colors: [Color(0xFFC2185B), Color(0xFF4A148C)]),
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
    final sticker = stickers[id] ?? (emoji: '❔', word: 'Sticker', colors: const [Colors.grey, Colors.black]);
    return Container(
      width: size,
      height: size,
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        gradient: LinearGradient(colors: sticker.colors, begin: Alignment.topLeft, end: Alignment.bottomRight),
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
