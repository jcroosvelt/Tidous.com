import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../social/presentation/profile_widgets.dart';
import '../../video/data/video_repository.dart';
import 'picture_picker.dart';

/// Son propre profil : ses publications, ses compteurs et les raccourcis de gestion.
class ChannelPage extends ConsumerStatefulWidget {
  const ChannelPage({super.key});

  @override
  ConsumerState<ChannelPage> createState() => _ChannelPageState();
}

class _ChannelPageState extends ConsumerState<ChannelPage> {
  String? _tab;

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(sessionProvider).value;
    if (profile == null) return const Scaffold();
    final creator = ref.watch(creatorProvider);
    final channel = ref.watch(channelProvider(profile.username)).value;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final price = channel?.subscriptionUsd == null ? null : money(channel!.subscriptionHtg, channel.subscriptionUsd, currency);
    final tabs = <ProfileTab>[
      if (creator) ...[
        (key: 'all', icon: Icons.grid_on, label: tr('Publications')),
        (key: 'videos', icon: Icons.movie_outlined, label: tr('Vidéos')),
        (key: 'shorts', icon: Icons.smart_display_outlined, label: tr('Shorts')),
        (key: 'photos', icon: Icons.photo, label: tr('Photos')),
        (key: 'stories', icon: Icons.motion_photos_on_outlined, label: tr('Stories')),
      ],
      (key: 'saved', icon: Icons.bookmark_border, label: tr('Enregistrés')),
      (key: 'about', icon: Icons.info_outline, label: tr('À propos')),
    ];
    final current = _tab ?? tabs.first.key;

    Widget content() {
      if (current == 'about') return ProfileAbout(bio: profile.bio, channel: channel, price: price);
      final videos = ref.watch(current == 'saved' ? savedProvider : myVideosProvider);
      if (videos.value case final all?) {
        if (current == 'saved') return ProfileGrid(all);
        final listed = [
          for (final v in all)
            // Une publication à plusieurs médias n'a qu'une vignette.
            if (current == 'stories'
                ? v.isStory
                : !v.isStory &&
                      (v.groupCount < 2 || v.group.isEmpty || v.group.first.id == v.id) &&
                      switch (current) {
                        'videos' => v.kind == 'video' && !v.isShort,
                        'shorts' => v.isShort,
                        'photos' => v.kind == 'photo',
                        _ => true,
                      })
              v,
        ];
        return ProfileGrid(
          listed,
          mine: true,
          empty: FilledButton(onPressed: () => context.push(current == 'stories' ? '/publier?story=1' : '/publier'), child: Text(tr('Publier'))),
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
      bottomNavigationBar: const TidousNavBar(current: '/chaine'),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 900),
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: ProfileTop(
                  username: profile.username,
                  displayName: profile.displayName,
                  bio: profile.bio,
                  channel: channel,
                  left: coverButton(tr('Retour'), Icons.arrow_back, () => context.go('/')),
                  right: coverButton(tr('Paramètres'), Icons.settings_outlined, () => context.push('/parametres')),
                  coverPicker: creator ? PicturePicker(profile.username, 'banner', onChanged: () => setState(() {})) : null,
                  avatarPicker: creator ? PicturePicker(profile.username, 'avatar', onChanged: () => setState(() {})) : null,
                  actions: [
                    FilledButton(
                      style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 14)),
                      onPressed: () => context.push('/profil'),
                      child: Text(tr('Modifier mon profil')),
                    ),
                    // Seul un créateur vérifié a un studio et des tarifs : le serveur refuse les autres.
                    if (creator) ...[
                      FilledButton.tonal(style: quietButton, onPressed: () => context.push('/studio'), child: Text(tr('Studio'))),
                      IconButton.filledTonal(style: quietIconButton, tooltip: tr('Mes tarifs'), icon: const Icon(Icons.sell_outlined, size: 20), onPressed: () => context.push('/tarifs')),
                    ],
                    IconButton.filledTonal(
                      style: quietIconButton,
                      tooltip: tr('Partager le profil'),
                      icon: const Icon(Icons.share, size: 20),
                      onPressed: () => shareProfile(context, profile.username),
                    ),
                  ],
                ),
              ),
              if (creator)
                SliverToBoxAdapter(
                  child: Card(
                    color: TidousColors.surface,
                    margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Padding(
                      padding: const EdgeInsets.all(10),
                      child: Row(
                        spacing: 8,
                        children: [
                          Avatar(profile.displayName, username: profile.username, radius: 20),
                          Expanded(
                            child: OutlinedButton(
                              style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, foregroundColor: TidousColors.muted),
                              onPressed: () => context.push('/publier'),
                              child: Text(tr('Quoi de neuf ?')),
                            ),
                          ),
                          IconButton.filledTonal(
                            style: quietIconButton,
                            tooltip: tr('Publier'),
                            icon: const Icon(Icons.add_photo_alternate_outlined, size: 20),
                            onPressed: () => context.push('/publier'),
                          ),
                          IconButton.filledTonal(
                            style: quietIconButton,
                            tooltip: tr('Ajouter une story'),
                            icon: const Icon(Icons.motion_photos_on_outlined, size: 20),
                            onPressed: () => context.push('/publier?story=1'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              const SliverPadding(padding: EdgeInsets.only(top: 10)),
              ProfileTabs(tabs: tabs, current: current, onSelect: (key) => setState(() => _tab = key)),
              content(),
            ],
          ),
        ),
      ),
    );
  }
}
