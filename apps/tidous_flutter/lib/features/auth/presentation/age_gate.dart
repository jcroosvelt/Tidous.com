import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/web/entry.dart';
import '../../../core/widgets/brand.dart';
import '../../legal/legal_pages.dart';
import 'session_provider.dart';

/// Un choix fait une fois par le visiteur, gardé tant que l'application reste ouverte.
class Flag extends Notifier<bool> {
  Flag([this.initial = false]);
  final bool initial;

  @override
  bool build() => initial;
  void set() => state = true;
}

// Sur le Web, ces choix sont déjà faits sur la page d'accueil, affichée avant l'application.
final adultConfirmedProvider = NotifierProvider<Flag, bool>(() => Flag(entryAdult));
final previewOpenedProvider = NotifierProvider<Flag, bool>(() => Flag(entryPreview));

/// Un visiteur sans compte confirme sa majorité avant toute autre chose : aperçus, connexion ou inscription.
class AgeGate extends ConsumerWidget {
  const AgeGate({super.key, required this.child, this.preview = true});
  final Widget child;

  /// Faux pour les pages de compte : la confirmation suffit à les ouvrir.
  final bool preview;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final adult = ref.watch(adultConfirmedProvider);
    final opened = ref.watch(previewOpenedProvider);
    if (ref.watch(sessionProvider).value != null || (adult && (!preview || opened))) return child;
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
                // Grisé une fois choisi ; les suites ne s'ouvrent qu'à ce moment.
                FilledButton(onPressed: adult ? null : () => ref.read(adultConfirmedProvider.notifier).set(), child: Text(tr('J’ai 18 ans ou plus'))),
                FilledButton(onPressed: adult ? () => context.go('/connexion') : null, child: Text(tr('Se connecter'))),
                TextButton(onPressed: adult ? () => ref.read(previewOpenedProvider.notifier).set() : null, child: Text(tr('Continuer sans connexion'))),
                const LanguagePicker(),
                const PrivacyLink(),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
