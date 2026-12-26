import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/checkout.dart';
import '../../home/presentation/home_page.dart';
import '../data/social.dart';

/// Un mois d'abonnement au créateur [username].
Future<void> subscribeTo(BuildContext context, WidgetRef ref, String username, String price) async {
  final paid = await checkout(
    context,
    title: tr('S’abonner à @{0}', [username]),
    price: price,
    terms: tr('Un mois d’abonnement, sans renouvellement automatique.'),
    item: {'kind': 'creator', 'creator': username},
  );
  if (paid && context.mounted) ref.invalidate(channelProvider(username));
}

/// Suivre est gratuit, sauf si le créateur a fixé un abonnement : il faut alors être abonné.
class FollowButton extends ConsumerWidget {
  const FollowButton(this.username, {super.key});
  final String username;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final channel = ref.watch(channelProvider(username)).value;
    if (channel == null || channel.self) return const SizedBox.shrink();
    if (!channel.followed && !channel.subscribed && channel.subscriptionUsd != null) {
      final price = money(channel.subscriptionHtg, channel.subscriptionUsd, ref.watch(currencyProvider).value ?? 'USD');
      return FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size(0, 38)),
        onPressed: () {
          if (ref.read(sessionProvider).value == null) return context.go('/connexion');
          subscribeTo(context, ref, username, price);
        },
        child: Text(tr('S’abonner')),
      );
    }
    return FilledButton(
      style: FilledButton.styleFrom(minimumSize: const Size(0, 38), backgroundColor: channel.followed ? Colors.white24 : null),
      onPressed: () async {
        if (ref.read(sessionProvider).value == null) return context.go('/connexion');
        try {
          await ref.read(socialRepositoryProvider).follow(username, !channel.followed);
          ref.invalidate(channelProvider(username));
        } catch (e) {
          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
        }
      },
      child: Text(channel.followed ? tr('Suivi') : tr('Suivre')),
    );
  }
}
