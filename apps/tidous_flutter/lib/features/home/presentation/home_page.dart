import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_client.dart';
import '../../../core/widgets/brand.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../demo/presentation/demo_data.dart';
import '../../notifications/data/notifications.dart';
import '../../shell/presentation/app_drawer.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../stories/presentation/stories_row.dart';
import '../../video/data/video_repository.dart';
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
    final signedIn = ref.watch(sessionProvider).value != null;
    final published = ref.watch(feedProvider).value ?? [];
    final unread = signedIn ? ref.watch(inboxProvider).value?.unread ?? 0 : 0;
    const videos = demoVideos;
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
          if (published.isNotEmpty) ...[Text(tr('Nouveautés'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)), for (final v in published) VideoTile(v), const SizedBox(height: 14)],
          _Hero(videos.first),
          const SizedBox(height: 18),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                spacing: 8,
                children: [
                  Text(tr('Vidéos recommandées'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                  DemoBadge(),
                ],
              ),
              TextButton(
                onPressed: () => context.go('/explorer'),
                child: Text(tr('Voir tout'), style: TextStyle(color: Colors.white)),
              ),
            ],
          ),
          GridView.count(
            crossAxisCount: MediaQuery.sizeOf(context).width > 700 ? 4 : 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 14,
            crossAxisSpacing: 12,
            childAspectRatio: 1.1,
            children: [for (final v in videos.skip(1)) VideoCard(v)],
          ),
        ],
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero(this.video);
  final DemoVideo video;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: tr('Regarder {0}', [video.title]),
    child: InkWell(
      onTap: () => context.push('/video/${video.id}'),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxHeight: 320),
        child: AspectRatio(
          aspectRatio: 1.25,
          child: DemoArt(
            video.id,
            icon: Icons.favorite_outline,
            radius: 20,
            child: Align(
              alignment: Alignment.bottomLeft,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            video.title,
                            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Colors.white),
                          ),
                          Text(tr('Découvrez, vibrez, partagez !'), style: TextStyle(color: Colors.white)),
                        ],
                      ),
                    ),
                    const CircleAvatar(
                      backgroundColor: TidousColors.pink,
                      child: Icon(Icons.play_arrow, color: Colors.white),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class VideoCard extends StatelessWidget {
  const VideoCard(this.video, {super.key});
  final DemoVideo video;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: () => context.push('/video/${video.id}'),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: DemoArt(
            video.id,
            radius: 14,
            child: Align(
              alignment: Alignment.bottomRight,
              child: Container(
                margin: const EdgeInsets.all(6),
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: Colors.black87, borderRadius: BorderRadius.circular(8)),
                child: Text(video.duration, style: const TextStyle(fontSize: 12, color: Colors.white)),
              ),
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          video.title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        Text(
          video.stats,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: TidousColors.muted, fontSize: 11),
        ),
      ],
    ),
  );
}
