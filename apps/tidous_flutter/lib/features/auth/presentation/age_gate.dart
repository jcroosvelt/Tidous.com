import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/brand.dart';
import 'session_provider.dart';

class AdultConfirmed extends Notifier<bool> {
  @override
  bool build() => false;
  void confirm() => state = true;
}

final adultConfirmedProvider = NotifierProvider<AdultConfirmed, bool>(AdultConfirmed.new);

/// Un visiteur sans compte confirme sa majorité avant de voir des aperçus.
class AgeGate extends ConsumerWidget {
  const AgeGate({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(sessionProvider).value != null || ref.watch(adultConfirmedProvider)) return child;
    return Scaffold(
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 14,
              children: [
                const Center(child: Brand(height: 56)),
                Text(tr('Tidous est réservé aux personnes de 18 ans et plus.'), textAlign: TextAlign.center, style: TextStyle(fontSize: 17)),
                FilledButton(onPressed: () => ref.read(adultConfirmedProvider.notifier).confirm(), child: Text(tr('J’ai 18 ans ou plus'))),
                const LanguagePicker(),
                TextButton(onPressed: () => context.go('/connexion'), child: Text(tr('Se connecter'))),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
