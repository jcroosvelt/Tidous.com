import '../../../core/i18n/i18n.dart';

import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';

class SplashPage extends StatelessWidget {
  const SplashPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    body: CustomPaint(
      painter: _Waves(),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image(image: AssetImage('assets/images/logo-vertical-clair.webp'), width: 250, semanticLabel: 'Tidous'),
            SizedBox(height: 16),
            Text(tr('Regarde. Partage. Connecte-toi.'), style: TextStyle(color: Colors.white)),
            SizedBox(height: 90),
            SizedBox(
              width: 100,
              child: LinearProgressIndicator(color: TidousColors.pink, backgroundColor: TidousColors.purple, minHeight: 5),
            ),
          ],
        ),
      ),
    ),
  );
}

class _Waves extends CustomPainter {
  @override
  void paint(Canvas canvas, Size s) {
    final w = s.width, h = s.height;
    void wave(Path p, List<Color> colors) => canvas.drawPath(p, Paint()..shader = LinearGradient(colors: colors).createShader(Offset.zero & s));
    wave(
      Path()
        ..moveTo(0, 0)
        ..lineTo(w * .55, 0)
        ..cubicTo(w * .4, h * .12, w * .2, h * .08, 0, h * .24)
        ..close(),
      [TidousColors.purple, TidousColors.pink],
    );
    wave(
      Path()
        ..moveTo(w, h * .6)
        ..cubicTo(w * .7, h * .72, w * .85, h * .86, w * .35, h)
        ..lineTo(w, h)
        ..close(),
      [TidousColors.pink, TidousColors.purple],
    );
    wave(
      Path()
        ..moveTo(0, h * .72)
        ..cubicTo(w * .35, h * .78, w * .25, h * .94, w * .65, h)
        ..lineTo(0, h)
        ..close(),
      [TidousColors.blue, TidousColors.purple],
    );
  }

  @override
  bool shouldRepaint(_Waves old) => false;
}
