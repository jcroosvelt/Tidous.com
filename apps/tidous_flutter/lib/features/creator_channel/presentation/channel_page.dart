import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/pictures.dart';
import '../../../core/widgets/ui.dart';
import 'picture_picker.dart';
import '../../auth/presentation/session_provider.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/video_tile.dart';

/// Chaîne de l'utilisateur connecté : données réelles, compteurs tirés du serveur.
class ChannelPage extends ConsumerStatefulWidget {
  const ChannelPage({super.key});

  @override
  ConsumerState<ChannelPage> createState() => _ChannelPageState();
}

class _ChannelPageState extends ConsumerState<ChannelPage> {
  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(sessionProvider).value;
    if (profile == null) return const Scaffold();
    final videos = ref.watch(myVideosProvider).value ?? [];
    final channel = ref.watch(channelProvider(profile.username)).value;
    Widget stat(String value, String label) => Expanded(
      child: Column(
        children: [
          Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
          Text(label, style: const TextStyle(color: TidousColors.muted, fontSize: 12)),
        ],
      ),
    );
    return Scaffold(
      bottomNavigationBar: const TidousNavBar(current: '/chaine'),
      body: DefaultTabController(
        length: 4,
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            SizedBox(
              height: 210,
              child: Stack(
                children: [
                  Positioned.fill(
                    bottom: 46,
                    child: Picture(profile.username, 'banner', fallback: const DemoArt(3, icon: Icons.landscape_outlined)),
                  ),
                  Positioned(
                    left: 8,
                    top: 8,
                    child: SafeArea(
                      child: IconButton(
                        tooltip: tr('Retour'),
                        icon: const Icon(Icons.arrow_back, color: Colors.white),
                        onPressed: () => context.go('/'),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 16,
                    bottom: 0,
                    child: Container(
                      padding: const EdgeInsets.all(3),
                      decoration: const BoxDecoration(gradient: TidousColors.gradient, shape: BoxShape.circle),
                      child: Avatar(profile.displayName, username: profile.username, radius: 46),
                    ),
                  ),
                  if (ref.watch(creatorProvider)) ...[
                    Positioned(
                      right: 8,
                      top: 8,
                      child: SafeArea(child: PicturePicker(profile.username, 'banner', onChanged: () => setState(() {}))),
                    ),
                    Positioned(left: 90, bottom: 0, child: PicturePicker(profile.username, 'avatar', onChanged: () => setState(() {}))),
                  ],
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(profile.displayName, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
                  Text('@${profile.username}', style: const TextStyle(color: TidousColors.muted)),
                  if (profile.bio.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(profile.bio)),
                  const SizedBox(height: 16),
                  Row(children: [stat('${channel?.followers ?? 0}', tr('Abonnés')), stat('${channel?.views ?? 0}', tr('Vues')), stat('${videos.length}', tr('Publications'))]),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    onPressed: () => context.push('/profil'),
                    icon: const Icon(Icons.edit),
                    label: Text(tr('Modifier mon profil')),
                  ),
                  const SizedBox(height: 8),
                  // Seul un créateur vérifié a un studio et des tarifs : le serveur refuse les autres.
                  if (ref.watch(creatorProvider)) ...[
                    FilledButton.tonalIcon(
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                      onPressed: () => context.push('/studio'),
                      icon: const Icon(Icons.dashboard_outlined),
                      label: Text(tr('Studio')),
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46)),
                      onPressed: () => context.push('/tarifs'),
                      icon: const Icon(Icons.sell_outlined),
                      label: Text(tr('Mes tarifs')),
                    ),
                    const SizedBox(height: 8),
                  ],
                  TabBar(
                    tabs: [
                      Tab(text: tr('Vidéos')),
                      Tab(text: tr('Shorts')),
                      Tab(text: tr('En direct')),
                      Tab(text: tr('Stories')),
                    ],
                    labelPadding: EdgeInsets.zero,
                  ),
                  if (videos.isEmpty)
                    SizedBox(
                      height: 120,
                      child: Center(
                        child: Text(tr('Aucune publication pour le moment.'), style: TextStyle(color: TidousColors.muted)),
                      ),
                    )
                  else
                    for (final v in videos) VideoTile(v, showStatus: true),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
