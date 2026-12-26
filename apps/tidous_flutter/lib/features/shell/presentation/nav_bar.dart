import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../video/data/video_repository.dart';

/// Barre du bas : Accueil, Explorer, créer, Profil.
class TidousNavBar extends ConsumerWidget {
  const TidousNavBar({super.key, this.current});
  final String? current;

  Widget _tab(BuildContext context, String path, String label, IconData icon) {
    final color = current == path ? TidousColors.pink : Colors.white;
    return Expanded(
      child: InkWell(
        onTap: () => context.go(path),
        child: Semantics(
          button: true,
          selected: current == path,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, color: color),
              Text(
                label,
                style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Material(
    color: TidousColors.surface,
    child: SafeArea(
      top: false,
      child: SizedBox(
        height: 66,
        child: Row(
          children: [
            _tab(context, '/', tr('Accueil'), Icons.home_rounded),
            _tab(context, '/explorer', tr('Explorer'), Icons.explore_outlined),
            // Seuls les créateurs publient.
            if (ref.watch(creatorProvider))
              Expanded(
                child: Center(
                  child: DecoratedBox(
                    decoration: const BoxDecoration(gradient: TidousColors.gradient, shape: BoxShape.circle),
                    child: IconButton(
                      tooltip: tr('Publier'),
                      icon: const Icon(Icons.add, color: Colors.white),
                      onPressed: () => context.push('/publier'),
                    ),
                  ),
                ),
              ),
            _tab(context, '/chaine', tr('Profil'), Icons.account_circle_outlined),
          ],
        ),
      ),
    ),
  );
}
