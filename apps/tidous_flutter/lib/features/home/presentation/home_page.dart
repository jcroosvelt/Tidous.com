import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/brand.dart';
import '../../../core/widgets/loading.dart';
import '../../auth/presentation/session_provider.dart';
import '../../notifications/data/notifications.dart';
import '../../shell/presentation/app_drawer.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../stories/presentation/stories_row.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/suggestions.dart';
import '../../video/presentation/video_tile.dart';

/// Devise décidée par le serveur d'après le pays de connexion.
final currencyProvider = FutureProvider<String>((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/context');
  return res.data!['currency'] as String;
});

class HomePage extends ConsumerWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final width = MediaQuery.sizeOf(context).width;
    final signedIn = ref.watch(sessionProvider).value != null;
    final feed = ref.watch(feedProvider);
    final creator = signedIn && ref.watch(creatorProvider);
    final unread = signedIn ? ref.watch(inboxProvider).value?.unread ?? 0 : 0;
    return Scaffold(
      drawer: signedIn ? const AppDrawer() : null,
      appBar: AppBar(
        title: const Brand(),
        titleSpacing: signedIn ? 0 : 16,
        automaticallyImplyLeading: false,
        leading: !signedIn
            ? null
            : Builder(
                builder: (context) => IconButton(tooltip: tr('Menu'), icon: const Icon(Icons.menu), onPressed: () => Scaffold.of(context).openDrawer()),
              ),
        actions: [
          if (!signedIn) TextButton(onPressed: () => context.go('/connexion'), child: Text(tr('Se connecter'))),
          IconButton(tooltip: tr('Rechercher'), icon: const Icon(Icons.search), onPressed: () => context.go('/explorer')),
          if (signedIn)
            IconButton(
              tooltip: tr('Notifications'),
              icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), backgroundColor: TidousColors.pink, child: const Icon(Icons.notifications_none)),
              onPressed: () async {
                await context.push('/notifications');
                ref.invalidate(inboxProvider);
              },
            ),
        ],
      ),
      bottomNavigationBar: const TidousNavBar(current: '/'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        children: [
          if (signedIn) const StoriesRow(),
          const SizedBox(height: 8),
          ...feed.when(
            loading: () => [const Padding(padding: EdgeInsets.all(48), child: Center(child: Loading()))],
            error: (e, _) => [Padding(padding: const EdgeInsets.all(48), child: Text(errorMessage(e), textAlign: TextAlign.center))],
            data: (published) => published.isEmpty
                ? [
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
                      child: Column(
                        spacing: 12,
                        children: [
                          Text(tr('Aucune publication pour le moment.'), textAlign: TextAlign.center),
                          Text(tr('Les vidéos et photos des créateurs apparaîtront ici.'), textAlign: TextAlign.center),
                          if (creator) FilledButton(onPressed: () => context.push('/publier'), child: Text(tr('Publier'))),
                        ],
                      ),
                    ),
                  ]
                : [
                    Text(tr('Nouveautés'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                    // Téléphone : une liste. Écran large : des vignettes, 4 ou 6 par ligne.
                    if (width < 600)
                      for (final v in published) VideoTile(v)
                    else
                      for (var i = 0; i < published.length; i += suggestionColumns(width))
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            spacing: 10,
                            children: [for (var j = i; j < i + suggestionColumns(width); j++) Expanded(child: j < published.length ? VideoCard(published[j]) : const SizedBox())],
                          ),
                        ),
                  ],
          ),
        ],
      ),
    );
  }
}
