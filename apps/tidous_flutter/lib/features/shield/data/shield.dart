import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../billing/data/billing.dart';
import 'platform.dart';

/// Vrai pour un abonné Tidous. Tant qu'on ne sait pas, personne ne l'est.
final subscribedProvider = Provider<bool>((ref) => ref.watch(plansProvider).value?.activeUntil != null);

class AppIcon extends Notifier<String> {
  @override
  String build() {
    currentIcon().then((name) {
      state = name;
    }, onError: (Object _) {});
    return 'tidous';
  }

  Future<void> choose(String name) async {
    await applyIcon(name);
    state = name;
  }
}

final appIconProvider = NotifierProvider<AppIcon, String>(AppIcon.new);
