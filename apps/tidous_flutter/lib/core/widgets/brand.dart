import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';

/// Symbole « lecture » de la maquette, dessiné en vectoriel.
class PlayMark extends StatelessWidget {
  const PlayMark({super.key, this.size = 28});
  final double size;

  @override
  Widget build(BuildContext context) => CustomPaint(size: Size.square(size), painter: _PlayPainter());
}

class _PlayPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size s) {
    Path triangle(double l, double t, double r, double b) => Path()
      ..moveTo(s.width * l, s.height * t)
      ..lineTo(s.width * r, s.height * .5)
      ..lineTo(s.width * l, s.height * b)
      ..close();
    final outer = triangle(.16, .14, .88, .86);
    final gradient = const LinearGradient(begin: Alignment.topRight, end: Alignment.bottomLeft, colors: [TidousColors.pink, TidousColors.purple, TidousColors.blue]).createShader(Offset.zero & s);
    canvas.drawPath(outer, Paint()..shader = gradient);
    canvas.drawPath(
      outer,
      Paint()
        ..shader = gradient
        ..style = PaintingStyle.stroke
        ..strokeJoin = StrokeJoin.round
        ..strokeWidth = s.width * .2,
    );
    canvas.drawPath(triangle(.34, .33, .66, .67), Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_PlayPainter old) => false;
}

class Brand extends StatelessWidget {
  const Brand({super.key, this.label = 'Tidous', this.size = 24});
  final String label;
  final double size;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      PlayMark(size: size * 1.3),
      const SizedBox(width: 6),
      Text(
        label,
        style: TextStyle(fontSize: size, fontWeight: FontWeight.w700, color: Colors.white),
      ),
    ],
  );
}
