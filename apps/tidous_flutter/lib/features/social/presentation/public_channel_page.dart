import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../communication/ui/call_offer_card.dart';
import '../../home/presentation/home_page.dart';
import '../../library/data/library.dart';
import '../../library/presentation/common.dart';
import '../../library/presentation/playlists_page.dart';
import '../../messaging/data/messaging.dart';
import '../../requests/presentation/request_widgets.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/report_sheet.dart';
import '../data/social.dart';
import 'follow_button.dart';
import 'profile_widgets.dart';

/// Profil public d'un compte.
class PublicChannelPage extends ConsumerStatefulWidget {
  const PublicChannelPage({super.key, required this.username});
  final String username;

  @override
  ConsumerState<PublicChannelPage> createState() => _PublicChannelPageState();
}

class _PublicChannelPageState extends ConsumerState<PublicChannelPage> {
  String _tab = 'all';

  /// Pages suivantes ; [_of] est la première page qu'elles prolongent : une relecture les rend caduques.
  Object? _of;
  final _more = <Video>[];
  String? _next;
  bool _loading = false;

  String get username => widget.username;

  Future<void> _load(String before) async {
    setState(() => _loading = true);
    await run(context, () async {
      final page = await ref.read(socialRepositoryProvider).published(username, before);
      _more.addAll(page.items);
      _next = page.next;
    });
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _block() async {
    final api = ref.read(apiClientProvider).dio;
    if (!await confirm(context, tr('Bloquer @{0} ? Vous ne verrez plus ses publications ni ses messages.', [username]), action: tr('Bloquer')) || !mounted) return;
    final done = await run(context, () async {
      final id = (await api.get<Map<String, dynamic>>('/v1/profiles/${Uri.encodeComponent(username)}')).data!['id'] as String;
      await api.put<void>('/v1/users/$id/block');
    });
    if (!done || !mounted) return;
    // Ses publications disparaissent partout.
    ref.invalidate(feedProvider);
    ref.invalidate(channelProvider(username));
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('@{0} est bloqué : vous ne verrez plus ses publications ni ses messages.', [username]))));
    context.go('/');
  }

  Future<void> _message() async {
    if (ref.read(sessionProvider).value == null) return context.go('/connexion');
    await run(context, () async {
      final id = await ref.read(messagingRepositoryProvider).start(username);
      if (mounted) context.push('/messages/$id');
    });
  }

  void _back() => context.canPop() ? context.pop() : context.go('/');

  @override
  Widget build(BuildContext context) {
    final channel = ref.watch(channelProvider(username));
    final c = channel.value;
    // Sur son propre profil, on veut les boutons de gestion.
    if (c?.self ?? false) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) context.replace('/chaine');
      });
    }
    if (c == null || c.self) {
      return Scaffold(
        appBar: AppBar(
          leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: _back),
          title: Text('@$username'),
        ),
        body: Center(child: channel.hasError ? Text(errorMessage(channel.error!)) : const Loading()),
      );
    }
    final signedIn = ref.watch(sessionProvider).value != null;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final price = c.subscriptionUsd == null ? null : money(c.subscriptionHtg, c.subscriptionUsd, currency);
    final first = ref.watch(authorVideosProvider(username)).value;
    if (!identical(_of, first)) {
      _of = first;
      _more.clear();
      _next = first?.next;
    }
    final videos = [...?first?.items, ..._more];
    final lists = ref.watch(creatorPlaylistsProvider(username)).value ?? const <Playlist>[];
    final tabs = <ProfileTab>[
      (key: 'all', icon: Icons.grid_on, label: tr('Publications')),
      (key: 'videos', icon: Icons.movie_outlined, label: tr('Vidéos')),
      (key: 'shorts', icon: Icons.smart_display_outlined, label: tr('Shorts')),
      (key: 'photos', icon: Icons.photo, label: tr('Photos')),
      if (lists.isNotEmpty) (key: 'lists', icon: Icons.playlist_play, label: tr('Listes')),
      (key: 'about', icon: Icons.info_outline, label: tr('À propos')),
    ];
    final listed = [
      for (final v in videos)
        if (switch (_tab) {
          'videos' => v.kind == 'video' && !v.isShort,
          'shorts' => v.isShort,
          'photos' => v.kind == 'photo',
          _ => true,
        })
          v,
    ];
    final menu = <(String, VoidCallback)>[
      if (c.hasAvatar || c.hasBanner) (tr('Signaler la photo'), () => signedIn ? showPictureReportSheet(context, username) : context.go('/connexion')),
      if (signedIn) (tr('Bloquer @{0}', [username]), _block),
    ];

    return Scaffold(
      bottomNavigationBar: const TidousNavBar(),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 900),
          child: CustomScrollView(
            slivers: [
              SliverToBoxAdapter(
                child: ProfileTop(
                  username: username,
                  displayName: c.displayName,
                  bio: c.bio,
                  channel: c,
                  left: coverButton(tr('Retour'), Icons.arrow_back, _back),
                  right: menu.isEmpty
                      ? null
                      : DecoratedBox(
                          decoration: const BoxDecoration(color: Color(0xAA000000), shape: BoxShape.circle),
                          child: PopupMenuButton<int>(
                            tooltip: tr('Plus d’options'),
                            icon: const Icon(Icons.more_vert, color: Colors.white),
                            onSelected: (i) => menu[i].$2(),
                            itemBuilder: (_) => [for (final (i, item) in menu.indexed) PopupMenuItem(value: i, child: Text(item.$1))],
                          ),
                        ),
                  actions: [
                    FollowButton(username),
                    FilledButton.tonalIcon(style: quietButton, icon: const Icon(Icons.mail_outline, size: 18), label: Text(tr('Message')), onPressed: _message),
                    IconButton.filledTonal(style: quietIconButton, tooltip: tr('Partager le profil'), icon: const Icon(Icons.share, size: 20), onPressed: () => shareProfile(context, username)),
                  ],
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
                sliver: SliverList.list(
                  children: [
                    if (price != null)
                      Card(
                        color: TidousColors.surface,
                        child: ListTile(
                          leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                          title: Text(tr('Abonnement : {0} / mois', [price])),
                          subtitle: Text(c.subscribed ? tr('Abonnement actif') : tr('Toucher pour s’abonner')),
                          onTap: () => signedIn ? subscribeTo(context, ref, username, price) : context.go('/connexion'),
                        ),
                      ),
                    CallOfferCard(username, currency: currency),
                    RequestCard(username),
                  ],
                ),
              ),
              ProfileTabs(tabs: tabs, current: _tab, onSelect: (key) => setState(() => _tab = key)),
              if (_tab == 'about')
                ProfileAbout(bio: c.bio, channel: c, price: price)
              else if (_tab == 'lists')
                SliverList.list(children: [for (final list in lists) PlaylistCard(list, showVisibility: false)])
              else if (first == null)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.all(32),
                    child: Center(child: Loading()),
                  ),
                )
              else ...[
                ProfileGrid(listed),
                if (_next case final next?)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Center(
                        child: OutlinedButton(onPressed: _loading ? null : () => _load(next), child: Text(tr('Voir plus'))),
                      ),
                    ),
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
