import '../../../core/i18n/i18n.dart';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../data/app_icons.dart';
import '../data/shield.dart';

/// Choix de l'icône de l'application, réservé aux abonnés. Revenir à Tidous reste toujours possible.
class IconPage extends ConsumerWidget {
  const IconPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final subscribed = ref.watch(subscribedProvider);
    final current = ref.watch(appIconProvider);

    Future<void> choose(String name) async {
      var message = tr('Icône changée.');
      try {
        await ref.read(appIconProvider.notifier).choose(name);
      } catch (_) {
        message = tr('Impossible de changer l’icône sur cet appareil.');
      }
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    }

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Icône de l’application')),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            kIsWeb ? tr('L’icône et le nom de l’onglet changent sur ce navigateur.') : tr('L’icône et le nom sur l’écran d’accueil changent. Les réglages de l’appareil affichent toujours « Tidous ».'),
            style: const TextStyle(color: TidousColors.muted),
          ),
          if (!subscribed)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: FilledButton(onPressed: () => context.push('/abonnement'), child: Text(tr('Réservé aux abonnés : voir les offres'))),
            ),
          const SizedBox(height: 8),
          for (final MapEntry(:key, :value) in appIcons.entries)
            ListTile(
              contentPadding: const EdgeInsets.symmetric(vertical: 4),
              leading: ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.asset(iconAsset(key), width: 48, height: 48)),
              title: Text(tr(value)),
              trailing: Icon(
                key == current
                    ? Icons.check_circle
                    : subscribed || key == 'tidous'
                    ? Icons.circle_outlined
                    : Icons.lock_outline,
                color: key == current ? TidousColors.pink : TidousColors.muted,
              ),
              onTap: key != current && (subscribed || key == 'tidous') ? () => choose(key) : null,
            ),
        ],
      ),
    );
  }
}
