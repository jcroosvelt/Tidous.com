import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';

/// La forme d'un message vocal ; [played] : la part déjà écoutée, de 0 à 1.
/// Un ancien message, sans forme mesurée, montre un simple trait.
class Wave extends StatelessWidget {
  const Wave(this.values, {super.key, this.played = 0, this.color = Colors.white, this.playedColor = TidousColors.pink, this.height = 28});
  final List<int>? values;
  final double played, height;
  final Color color, playedColor;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: CustomPaint(size: Size(double.infinity, height), painter: _WavePainter(values, played, color, playedColor)),
  );
}

class _WavePainter extends CustomPainter {
  const _WavePainter(this.values, this.played, this.color, this.playedColor);
  final List<int>? values;
  final double played;
  final Color color, playedColor;

  @override
  void paint(Canvas canvas, Size size) {
    final values = this.values;
    if (values == null || values.isEmpty) {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(0, size.height / 2 - 1.5, size.width, 3), const Radius.circular(2)), Paint()..color = color.withValues(alpha: .4));
      return;
    }
    final step = size.width / values.length;
    final width = (step * .6).clamp(1.0, 4.0);
    for (var i = 0; i < values.length; i++) {
      final high = (size.height * values[i] / 100).clamp(2.0, size.height);
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(i * step, (size.height - high) / 2, width, high), const Radius.circular(2)),
        Paint()..color = i < played * values.length ? playedColor : color.withValues(alpha: .5),
      );
    }
  }

  @override
  bool shouldRepaint(_WavePainter old) => old.values != values || old.played != played;
}
