import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Combien d'éléments d'une longue liste sont demandés au serveur ; « voir plus » en ajoute autant.
class ListLimit extends Notifier<int> {
  ListLimit(this.step);
  final int step;

  @override
  int build() => step;

  void more() => state += step;
}
