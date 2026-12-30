import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/reel_icon.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/checkout.dart';
import '../../home/presentation/home_page.dart';
import '../data/social.dart';

/// Un mois d'abonnement au créateur [username].
Future<void> subscribeTo(BuildContext context, WidgetRef ref, String username, String price) async {
  final paid = await checkout(context, title: tr('S’abonner à @{0}', [username]), price: price, terms: tr('Abonnement d’un mois.'), renews: true, item: {'kind': 'creator', 'creator': username});
  if (paid && context.mounted) ref.invalidate(channelProvider(username));
}

/// Suivre est gratuit, sauf si le créateur a fixé un abonnement : il faut alors être abonné.
class FollowButton extends ConsumerWidget {
  const FollowButton(this.username, {super.key, this.badge = false});
  final String username;

  /// Sur un reel : un petit « + » sous la photo du créateur, qui disparaît une fois suivi.
  final bool badge;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final channel = ref.watch(channelProvider(username)).value;
    if (channel == null || channel.self || badge && (channel.followed || channel.subscribed)) return const SizedBox.shrink();
    if (!channel.followed && !channel.subscribed && channel.subscriptionUsd != null) {
      final price = money(channel.subscriptionHtg, channel.subscriptionUsd, ref.watch(currencyProvider).value ?? 'USD');
      void subscribe() {
        if (ref.read(sessionProvider).value == null) return context.go('/connexion');
        subscribeTo(context, ref, username, price);
      }

      if (badge) return _Plus(tr('S’abonner'), subscribe);
      return FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size(0, 38)),
        onPressed: subscribe,
        child: Text(tr('S’abonner')),
      );
    }
    Future<void> follow() async {
        if (ref.read(sessionProvider).value == null) return context.go('/connexion');
        try {
          await ref.read(socialRepositoryProvider).follow(username, !channel.followed);
          ref.invalidate(channelProvider(username));
        } catch (e) {
          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
        }
    }

    if (badge) return _Plus(tr('Suivre'), follow);
    return FilledButton(
      style: FilledButton.styleFrom(minimumSize: const Size(0, 38), backgroundColor: channel.followed ? Colors.white24 : null),
      onPressed: follow,
      child: Text(channel.followed ? tr('Suivi') : tr('Suivre')),
    );
  }
}

class _Plus extends StatelessWidget {
  const _Plus(this.label, this.onPressed);
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Tooltip(
    message: label,
    child: GestureDetector(
      onTap: onPressed,
      // La zone touchable déborde un peu le petit rond.
      child: const Padding(
        padding: EdgeInsets.all(4),
        child: CircleAvatar(radius: 11, backgroundColor: TidousColors.pink, child: ReelIcon(ReelGlyph.plus, size: 14, shadow: false)),
      ),
    ),
  );
}
