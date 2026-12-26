import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../video/presentation/video_tile.dart';
import '../data/social.dart';
import 'follow_button.dart';

/// Chaîne publique d'un créateur.
class PublicChannelPage extends ConsumerWidget {
  const PublicChannelPage({super.key, required this.username});
  final String username;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final videos = ref.watch(authorVideosProvider(username)).value ?? [];
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text('@$username'),
      ),
      body: ref
          .watch(channelProvider(username))
          .when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (channel) => ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Center(child: Avatar(channel.displayName, radius: 46)),
                const SizedBox(height: 10),
                Text(
                  channel.displayName,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
                ),
                Text(
                  '${channel.followers} abonné${channel.followers > 1 ? 's' : ''} • ${channel.views} vue${channel.views > 1 ? 's' : ''} • ${videos.length} publication${videos.length > 1 ? 's' : ''}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: TidousColors.muted),
                ),
                if (channel.bio.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(channel.bio, textAlign: TextAlign.center),
                  ),
                const SizedBox(height: 12),
                Center(child: FollowButton(username)),
                if (channel.subscriptionHtg != null && !channel.self)
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(
                      leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                      title: Text('Abonnement : ${money(channel.subscriptionHtg, channel.subscriptionUsd, currency)} / mois'),
                      subtitle: const Text('Le paiement n’est pas encore activé.'),
                    ),
                  ),
                const SizedBox(height: 10),
                if (videos.isEmpty) const SizedBox(height: 120, child: Center(child: Text('Aucune publication pour le moment.'))) else for (final v in videos) VideoTile(v),
              ],
            ),
          ),
    );
  }
}
