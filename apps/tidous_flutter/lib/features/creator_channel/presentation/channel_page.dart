import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../../core/widgets/reel_icon.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../shell/presentation/app_drawer.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../social/presentation/profile_widgets.dart';
import '../../stories/data/stories.dart';
import '../../video/data/video_repository.dart';

/// Son propre profil : ses compteurs, ses publications, ses enregistrements. Le menu est en haut à droite.
class ChannelPage extends ConsumerStatefulWidget {
  const ChannelPage({super.key});

  @override
  ConsumerState<ChannelPage> createState() => _ChannelPageState();
}

class _ChannelPageState extends ConsumerState<ChannelPage> {
  String? _tab;

  Widget _stat(int? value, String label) => SizedBox(
    width: 96,
    child: Column(
      children: [
        Text(value == null ? '–' : compact(value), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        Text(label, textAlign: TextAlign.center, style: const TextStyle(color: TidousColors.muted, fontSize: 12)),
      ],
    ),
  );

  Widget _ghost(String label, String path) => FilledButton(
    style: FilledButton.styleFrom(backgroundColor: TidousColors.surfaceHigh, minimumSize: const Size(0, 36), padding: const EdgeInsets.symmetric(horizontal: 14)),
    onPressed: () => context.push(path),
    child: Text(label),
  );

  Widget _pill(String key, String label, String current) => Semantics(
    button: true,
    selected: current == key,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => setState(() => _tab = key),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(width: 3, color: current == key ? TidousColors.pink : Colors.transparent)),
        ),
        child: Text(
          label,
          style: TextStyle(color: current == key ? Colors.white : TidousColors.muted, fontWeight: current == key ? FontWeight.w700 : FontWeight.w500),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(sessionProvider).value;
    if (profile == null) return const Scaffold();
    final creator = ref.watch(creatorProvider);
    final channel = ref.watch(channelProvider(profile.username)).value;
    final story = ref.watch(storiesProvider).value?[profile.username] != null;
    // Seul un créateur publie : les autres comptes n'ont que leurs enregistrements.
    final current = creator ? (_tab ?? 'posts') : 'saved';
    final videos = ref.watch(current == 'saved' ? savedProvider : myVideosProvider);

    Widget content() {
      if (videos.value case final all?) {
        if (current == 'saved') {
          return all.isEmpty
              ? SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Text(tr('Aucune publication enregistrée.'), textAlign: TextAlign.center),
                  ),
                )
              : ProfileGrid(all);
        }
        return ProfileGrid(
          // Une publication à plusieurs médias n'a qu'une vignette ; les stories ont leur cercle.
          [
            for (final v in all)
              if (!v.isStory && (v.groupCount < 2 || v.group.isEmpty || v.group.first.id == v.id)) v,
          ],
          mine: true,
          empty: FilledButton(onPressed: () => context.push('/publier'), child: Text(tr('Publier'))),
        );
      }
      return SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Center(child: videos.hasError ? Text(errorMessage(videos.error!)) : const Loading()),
        ),
      );
    }

    return Scaffold(
      endDrawer: const AppDrawer(),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        centerTitle: true,
        // Un espace à gauche, de la largeur du menu, garde le pseudo au milieu.
        leading: const SizedBox(),
        title: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: 6,
          children: [
            Flexible(child: Text('@${profile.username}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
            if (channel?.verified ?? false) Icon(Icons.verified, size: 16, color: TidousColors.pink, semanticLabel: tr('Identité vérifiée')),
          ],
        ),
        actions: [
          Builder(
            builder: (context) => IconButton(tooltip: tr('Menu'), icon: const ReelIcon(ReelGlyph.menu, size: 26, shadow: false), onPressed: () => Scaffold.of(context).openEndDrawer()),
          ),
        ],
      ),
      bottomNavigationBar: const TidousNavBar(current: '/chaine'),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 900),
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: Column(
                  spacing: 12,
                  children: [
                    const SizedBox(),
                    GestureDetector(
                      onTap: story ? () => context.push('/stories/${profile.username}') : null,
                      child: Container(
                        padding: const EdgeInsets.all(3),
                        decoration: const BoxDecoration(shape: BoxShape.circle, color: TidousColors.pink),
                        child: CircleAvatar(
                          radius: 46,
                          backgroundColor: TidousColors.background,
                          child: Avatar(profile.displayName, username: profile.username, radius: 43),
                        ),
                      ),
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [_stat(channel?.followers, tr('abonnés')), _stat(channel?.following, tr('suivis')), _stat(channel?.likes, tr('j’aime'))],
                    ),
                    if (profile.bio.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(horizontal: 24), child: Text(profile.bio, textAlign: TextAlign.center)),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Wrap(
                        alignment: WrapAlignment.center,
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _ghost(tr('Modifier le profil'), '/profil'),
                          // Seul un créateur vérifié a un studio et des revenus : le serveur refuse les autres.
                          if (creator) ...[_ghost(tr('Studio'), '/studio'), _ghost(tr('Mes revenus'), '/revenus')],
                        ],
                      ),
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      spacing: 48,
                      children: [if (creator) _pill('posts', tr('Publications'), current), _pill('saved', tr('Enregistrés'), current)],
                    ),
                  ],
                ),
              ),
              const SliverPadding(padding: EdgeInsets.only(top: 4)),
              content(),
            ],
          ),
        ),
      ),
    );
  }
}
