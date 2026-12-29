import 'package:material_ui/material_ui.dart';

/// Sur un grand écran (Chromebook, tablette), les listes et les formulaires restent en colonne au centre.
class Narrow extends StatelessWidget {
  const Narrow(this.child, {super.key, this.width = 720});
  final Widget child;
  final double width;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Theme.of(context).scaffoldBackgroundColor,
    child: Center(
      child: ConstrainedBox(constraints: BoxConstraints(maxWidth: width), child: child),
    ),
  );
}
