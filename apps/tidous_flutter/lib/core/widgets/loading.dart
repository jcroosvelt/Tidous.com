import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../i18n/i18n.dart';

/// Attente : la silhouette du logo tourne sur elle-même.
class Loading extends StatefulWidget {
  const Loading({super.key, this.size = 56});
  final double size;

  @override
  State<Loading> createState() => _LoadingState();
}

class _LoadingState extends State<Loading> with SingleTickerProviderStateMixin {
  late final _turn = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400))..repeat();

  @override
  void dispose() {
    _turn.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    label: tr('Chargement…'),
    child: AnimatedBuilder(
      animation: _turn,
      // Autour de l'axe vertical, avec un peu de perspective : elle n'est jamais la tête en bas.
      builder: (_, child) => Transform(alignment: Alignment.center, transform: Matrix4.identity()..setEntry(3, 2, 0.002)..rotateY(_turn.value * 2 * pi), child: child),
      child: Image.asset('assets/images/silhouette.webp', height: widget.size, excludeFromSemantics: true),
    ),
  );
}
