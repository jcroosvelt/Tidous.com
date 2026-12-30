import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';

/// Les icônes des reels, dessinées pour Tidous : trait rond et point rose. Les mêmes que sur le site.
enum ReelGlyph { like, liked, comment, save, saved, share, download, report, muted, search, back, play, plus }

typedef _Layer = ({String d, bool fill, Color? color, double width});

_Layer _f(String d, [Color? color]) => (d: d, fill: true, color: color, width: 0);
_Layer _s(String d, [Color? color, double width = 2.2]) => (d: d, fill: false, color: color, width: width);

final Map<ReelGlyph, List<_Layer>> _glyphs = {
  ReelGlyph.like: [
    _s('M12 20.2 C7.2 17 3.4 13.6 3.4 9.4 C3.4 6.6 5.5 4.4 8.2 4.4 C9.9 4.4 11.2 5.3 12 6.8 C12.8 5.3 14.1 4.4 15.8 4.4'),
    _s('M20.2 7 C20.5 7.7 20.6 8.5 20.6 9.4 C20.6 13.6 16.8 17 12 20.2'),
    _f('M17 4.6 C17 3.5 17.9 2.6 19 2.6 C20.1 2.6 21 3.5 21 4.6 C21 5.7 20.1 6.6 19 6.6 C17.9 6.6 17 5.7 17 4.6 Z', TidousColors.pink),
  ],
  ReelGlyph.liked: [
    _f('M12 20.2 C7.2 17 3.4 13.6 3.4 9.4 C3.4 6.6 5.5 4.4 8.2 4.4 C9.9 4.4 11.2 5.3 12 6.8 C12.8 5.3 14.1 4.4 15.8 4.4 C18.5 4.4 20.6 6.6 20.6 9.4 C20.6 13.6 16.8 17 12 20.2 Z'),
    _s('M12 20.2 C7.2 17 3.4 13.6 3.4 9.4 C3.4 6.6 5.5 4.4 8.2 4.4 C9.9 4.4 11.2 5.3 12 6.8 C12.8 5.3 14.1 4.4 15.8 4.4 C18.5 4.4 20.6 6.6 20.6 9.4 C20.6 13.6 16.8 17 12 20.2 Z'),
    _f('M17.4 5 C17.4 4.01 18.21 3.2 19.2 3.2 C20.19 3.2 21 4.01 21 5 C21 5.99 20.19 6.8 19.2 6.8 C18.21 6.8 17.4 5.99 17.4 5 Z', Colors.white),
  ],
  ReelGlyph.comment: [
    _s('M15 3.9 C14 3.6 13 3.4 12 3.4 C7.2 3.4 3.4 6.9 3.4 11.3 C3.4 13.3 4.2 15.1 5.5 16.5 L4.2 20.4 L8.6 18.6 C9.6 19 10.8 19.2 12 19.2 C16.8 19.2 20.6 15.7 20.6 11.3 C20.6 10.5 20.5 9.8 20.2 9'),
    _f('M16.8 5.2 C16.8 4.1 17.7 3.2 18.8 3.2 C19.9 3.2 20.8 4.1 20.8 5.2 C20.8 6.3 19.9 7.2 18.8 7.2 C17.7 7.2 16.8 6.3 16.8 5.2 Z', TidousColors.pink),
    _f('M7.4 11.3 C7.4 10.64 7.94 10.1 8.6 10.1 C9.26 10.1 9.8 10.64 9.8 11.3 C9.8 11.96 9.26 12.5 8.6 12.5 C7.94 12.5 7.4 11.96 7.4 11.3 Z'),
    _f('M11.2 11.3 C11.2 10.64 11.74 10.1 12.4 10.1 C13.06 10.1 13.6 10.64 13.6 11.3 C13.6 11.96 13.06 12.5 12.4 12.5 C11.74 12.5 11.2 11.96 11.2 11.3 Z'),
    _f('M15 11.3 C15 10.64 15.54 10.1 16.2 10.1 C16.86 10.1 17.4 10.64 17.4 11.3 C17.4 11.96 16.86 12.5 16.2 12.5 C15.54 12.5 15 11.96 15 11.3 Z'),
  ],
  ReelGlyph.save: [
    _s('M14 3.6 L7.6 3.6 C6.4 3.6 5.6 4.4 5.6 5.6 L5.6 20.6 L12 16.4 L18.4 20.6 L18.4 10'),
    _f('M16.2 4.8 C16.2 3.59 17.19 2.6 18.4 2.6 C19.61 2.6 20.6 3.59 20.6 4.8 C20.6 6.01 19.61 7 18.4 7 C17.19 7 16.2 6.01 16.2 4.8 Z', TidousColors.pink),
  ],
  ReelGlyph.saved: [
    _f('M7.6 3.6 L16.4 3.6 C17.6 3.6 18.4 4.4 18.4 5.6 L18.4 20.6 L12 16.4 L5.6 20.6 L5.6 5.6 C5.6 4.4 6.4 3.6 7.6 3.6 Z'),
    _s('M7.6 3.6 L16.4 3.6 C17.6 3.6 18.4 4.4 18.4 5.6 L18.4 20.6 L12 16.4 L5.6 20.6 L5.6 5.6 C5.6 4.4 6.4 3.6 7.6 3.6 Z'),
    _f('M16.2 4.8 C16.2 3.59 17.19 2.6 18.4 2.6 C19.61 2.6 20.6 3.59 20.6 4.8 C20.6 6.01 19.61 7 18.4 7 C17.19 7 16.2 6.01 16.2 4.8 Z', Colors.white),
  ],
  ReelGlyph.share: [
    _s('M20.6 4 L3.6 10.6 L10.4 13.6 L13.4 20.4 L20.6 4 Z'),
    _s('M10.4 13.6 L14.4 9.8'),
    _f('M2.6 18.8 C2.6 17.7 3.5 16.8 4.6 16.8 C5.7 16.8 6.6 17.7 6.6 18.8 C6.6 19.9 5.7 20.8 4.6 20.8 C3.5 20.8 2.6 19.9 2.6 18.8 Z', TidousColors.pink),
  ],
  ReelGlyph.download: [
    _s('M12 3.4 L12 14.2'),
    _s('M7.4 10 L12 14.6 L16.6 10'),
    _s('M4 16 C4.6 19.2 7.6 20.8 12 20.8 C16.4 20.8 19.4 19.2 20 16'),
    _f('M17 4.6 C17 3.5 17.9 2.6 19 2.6 C20.1 2.6 21 3.5 21 4.6 C21 5.7 20.1 6.6 19 6.6 C17.9 6.6 17 5.7 17 4.6 Z', TidousColors.pink),
  ],
  ReelGlyph.report: [
    _s('M5.4 21.2 L5.4 3.8'),
    _s('M5.4 4.6 C8.4 2.8 10.8 3.6 12.8 4.8 C14.8 6 17 6.4 19.4 5.4 L17.2 9.6 L19.4 13.6 C16.8 14.8 14.6 14.4 12.6 13.2 C10.6 12 8.2 11.6 5.4 13'),
  ],
  ReelGlyph.muted: [
    _s('M4 9.4 L7.4 9.4 L12.4 5 L12.4 19 L7.4 14.6 L4 14.6 Z'),
    _s('M16 9.6 L20.6 14.4', TidousColors.pink),
    _s('M20.6 9.6 L16 14.4', TidousColors.pink),
  ],
  ReelGlyph.search: [
    _s('M4 10.6 C4 6.97 6.97 4 10.6 4 C14.23 4 17.2 6.97 17.2 10.6 C17.2 14.23 14.23 17.2 10.6 17.2 C6.97 17.2 4 14.23 4 10.6 Z'),
    _s('M15.6 15.6 L20.4 20.4', TidousColors.pink, 2.8),
  ],
  ReelGlyph.back: [
    _s('M14.6 4.6 L7.2 12 L14.6 19.4', null, 2.6),
  ],
  ReelGlyph.play: [
    _f('M7.6 5.2 C7.6 3.9 9 3.1 10.1 3.8 L20 10.4 C21.1 11.1 21.1 12.9 20 13.6 L10.1 20.2 C9 20.9 7.6 20.1 7.6 18.8 Z'),
  ],
  ReelGlyph.plus: [
    _s('M12 5 L12 19', null, 3.6),
    _s('M5 12 L19 12', null, 3.6),
  ],
};

/// Chemins absolus M, L, C et Z sur une grille de 24.
Path _path(String d) {
  final path = Path();
  for (final command in RegExp(r'([MLCZ])([^MLCZ]*)').allMatches(d)) {
    final v = [for (final n in command[2]!.trim().split(' ')) if (n.isNotEmpty) double.parse(n)];
    switch (command[1]) {
      case 'M':
        path.moveTo(v[0], v[1]);
      case 'L':
        path.lineTo(v[0], v[1]);
      case 'C':
        path.cubicTo(v[0], v[1], v[2], v[3], v[4], v[5]);
      case 'Z':
        path.close();
    }
  }
  return path;
}

class ReelIcon extends StatelessWidget {
  const ReelIcon(this.glyph, {super.key, this.size = 32, this.color = Colors.white, this.shadow = true});
  final ReelGlyph glyph;
  final double size;
  final Color color;

  /// Une ombre pour rester lisible sur une image claire.
  final bool shadow;

  @override
  Widget build(BuildContext context) => CustomPaint(size: Size.square(size), painter: _ReelPainter(glyph, color, shadow));
}

class _ReelPainter extends CustomPainter {
  const _ReelPainter(this.glyph, this.color, this.shadow);
  final ReelGlyph glyph;
  final Color color;
  final bool shadow;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    for (final under in [if (shadow) true, false]) {
      for (final layer in _glyphs[glyph]!) {
        final paint = Paint()
          ..color = under ? const Color(0x8C000000) : layer.color ?? color
          ..style = layer.fill ? PaintingStyle.fill : PaintingStyle.stroke
          ..strokeWidth = layer.width
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round;
        if (under) paint.maskFilter = const MaskFilter.blur(BlurStyle.normal, .9);
        canvas.drawPath(under ? _path(layer.d).shift(const Offset(0, .5)) : _path(layer.d), paint);
      }
    }
  }

  @override
  bool shouldRepaint(_ReelPainter old) => old.glyph != glyph || old.color != color || old.shadow != shadow;
}
