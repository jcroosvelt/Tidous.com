import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/pictures.dart';
import '../../../core/widgets/ui.dart';
import '../../video/presentation/report_sheet.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../messaging/data/messaging.dart';
import '../../video/presentation/video_tile.dart';
import '../data/social.dart';
import '../../communication/ui/call_offer_card.dart';
import '../../library/data/library.dart';
import '../../library/presentation/playlists_page.dart';
import '../../requests/presentation/request_widgets.dart';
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
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text('@$username'),
        actions: [
          if (ref.watch(channelProvider(username)).value case final c? when !c.self && (c.hasAvatar || c.hasBanner))
            IconButton(
              tooltip: tr('Signaler la photo'),
              icon: const Icon(Icons.flag_outlined),
              onPressed: () => ref.read(sessionProvider).value == null ? context.go('/connexion') : showPictureReportSheet(context, username),
            ),
        ],
      ),
      body: ref
          .watch(channelProvider(username))
          .when(
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (channel) => ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (channel.hasBanner)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(16),
                      child: AspectRatio(aspectRatio: 32 / 9, child: Picture(username, 'banner')),
                    ),
                  ),
                Center(child: Avatar(channel.displayName, username: username, radius: 46)),
                const SizedBox(height: 10),
                Text(
                  channel.displayName,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
                ),
                Text(
                  '${tr(channel.followers > 1 ? '{0} fans' : '{0} fan', [channel.followers])} • ${tr(channel.views > 1 ? '{0} vues' : '{0} vue', [channel.views])} • ${tr(videos.length > 1 ? '{0} publications' : '{0} publication', [videos.length])}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: TidousColors.muted),
                ),
                if (channel.bio.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(channel.bio, textAlign: TextAlign.center),
                  ),
                const SizedBox(height: 12),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 10,
                  children: [
                    FollowButton(username),
                    if (!channel.self)
                      OutlinedButton.icon(
                        icon: const Icon(Icons.mail_outline, size: 18),
                        label: Text(tr('Message')),
                        onPressed: () async {
                          if (ref.read(sessionProvider).value == null) return context.go('/connexion');
                          try {
                            final id = await ref.read(messagingRepositoryProvider).start(username);
                            if (context.mounted) context.push('/messages/$id');
                          } catch (e) {
                            if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
                          }
                        },
                      ),
                  ],
                ),
                if (channel.subscriptionUsd != null && !channel.self)
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(
                      leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                      title: Text(tr('Abonnement : {0} / mois', [money(channel.subscriptionHtg, channel.subscriptionUsd, currency)])),
                      subtitle: Text(channel.subscribed ? tr('Abonnement actif') : tr('Toucher pour s’abonner')),
                      onTap: () =>
                          ref.read(sessionProvider).value == null ? context.go('/connexion') : subscribeTo(context, ref, username, money(channel.subscriptionHtg, channel.subscriptionUsd, currency)),
                    ),
                  ),
                if (!channel.self) CallOfferCard(username, currency: currency),
                if (!channel.self) RequestCard(username),
                const SizedBox(height: 10),
                for (final list in ref.watch(creatorPlaylistsProvider(username)).value ?? const <Playlist>[]) PlaylistCard(list, showVisibility: false),
                if (videos.isEmpty) SizedBox(height: 120, child: Center(child: Text(tr('Aucune publication pour le moment.')))) else for (final v in videos) VideoTile(v),
              ],
            ),
          ),
    );
  }
}
