import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/brand.dart';
import '../../../core/widgets/reel_icon.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../social/presentation/comments_section.dart';
import '../../social/presentation/follow_button.dart';
import '../../stories/data/stories.dart';
import '../../stories/presentation/stories_row.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/report_sheet.dart';
import '../../video/presentation/video_actions.dart';
import '../../video_player/data/media.dart';
import '../../video_player/presentation/tidous_player.dart';
import '../../updates/update_page.dart';

/// L'application s'ouvre sans le son ; une fois mis, il reste d'une publication à l'autre.
final soundProvider = NotifierProvider<SoundChoice, bool>(SoundChoice.new);

class SoundChoice extends Notifier<bool> {
  @override
  bool build() => false;
  void turnOn() => state = true;
}

/// Téléphone couché : l'image prend tout l'écran, les boutons se mettent en ligne.
bool lyingDown(BuildContext context) {
  final size = MediaQuery.sizeOf(context);
  return size.width > size.height && size.height < 520;
}

const _shadow = [Shadow(blurRadius: 3, color: Color(0xCC000000))];

/// Toutes les publications en plein écran, l'une après l'autre.
/// [first] : celle qu'on a touchée ailleurs (profil, Explorer, notification), montrée en premier.
class FeedPage extends ConsumerStatefulWidget {
  const FeedPage({super.key, this.first, this.following = false});
  final Video? first;
  final bool following;

  @override
  ConsumerState<FeedPage> createState() => _FeedPageState();
}

class _FeedPageState extends ConsumerState<FeedPage> {
  int _current = 0;
  final List<Video> _older = [];
  String? _next;
  bool _paged = false, _loading = false;

  Future<void> _more(String? next) async {
    if (next == null || _loading) return;
    _loading = true;
    try {
      final page = await ref.read(socialRepositoryProvider).posts(following: widget.following, before: next);
      if (mounted) {
        setState(() {
          _older.addAll(page.items);
          _next = page.next;
          _paged = true;
        });
      }
    } catch (_) {
      // Le réseau reviendra : la suite sera redemandée à la publication suivante.
    } finally {
      _loading = false;
    }
  }

  Widget _empty(BuildContext context, AsyncValue<Reels> feed, bool visitor) {
    Widget message(String text, [(String, String)? button]) => Column(
      mainAxisSize: MainAxisSize.min,
      spacing: 14,
      children: [
        Text(text, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
        if (button case (final label, final path)) FilledButton(onPressed: () => context.go(path), child: Text(label)),
      ],
    );
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: visitor
            ? message(tr('Connectez-vous pour voir les publications de vos abonnements.'), (tr('Se connecter'), '/connexion'))
            : feed.hasValue
            ? widget.following
                  ? message(tr('Les publications des créateurs que vous suivez apparaîtront ici.'), (tr('Trouver des créateurs'), '/explorer'))
                  : message(tr('Aucune publication pour le moment.'))
            : feed.hasError
            ? message(errorMessage(feed.error!))
            : const Loading(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final first = widget.first;
    final signedIn = ref.watch(sessionProvider).value != null;
    final visitor = widget.following && !signedIn;
    final feed = visitor ? const AsyncValue<Reels>.data((items: [], next: null)) : ref.watch(postsProvider(widget.following));
    final loaded = [...?feed.value?.items, ..._older];
    final posts = first == null ? loaded : [first, ...loaded.where((v) => v.id != first.id)];
    // Sans publication à regarder, les onglets et la barre restent : sinon on ne pourrait plus en sortir.
    final flat = lyingDown(context) && posts.isNotEmpty;
    final stories = widget.following && signedIn && !flat;

    return Scaffold(
      backgroundColor: Colors.black,
      bottomNavigationBar: first == null && !flat ? const TidousNavBar(current: '/') : null,
      body: Stack(
        fit: StackFit.expand,
        children: [
          if (posts.isEmpty)
            _empty(context, feed, visitor)
          else
            PageView.builder(
              scrollDirection: Axis.vertical,
              // La publication suivante se prépare pendant qu'on regarde celle-ci.
              allowImplicitScrolling: true,
              // Au bout de la liste, elle recommence : il y a toujours une publication après.
              itemCount: posts.length == 1 ? 1 : null,
              onPageChanged: (i) {
                setState(() => _current = i);
                if (i >= posts.length - 2) _more(_paged ? _next : feed.value?.next);
              },
              itemBuilder: (context, i) {
                final post = posts[i % posts.length];
                return _Post(post, key: ValueKey('$i-${post.id}'), active: i == _current, below: stories ? 96 : 0);
              },
            ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SizedBox(
                    height: 56,
                    child: Padding(
                      padding: const EdgeInsets.only(left: 4, right: 12),
                      child: Row(
                        children: [
                          Expanded(
                            child: Align(
                              alignment: Alignment.centerLeft,
                              child: IconButton(
                                tooltip: first == null ? tr('Rechercher') : tr('Retour'),
                                icon: ReelIcon(first == null ? ReelGlyph.search : ReelGlyph.back, size: 27),
                                onPressed: () => first == null ? context.go('/explorer') : (context.canPop() ? context.pop() : context.go('/')),
                              ),
                            ),
                          ),
                          if (first == null && !flat) ...[
                            _Tab(tr('Nouveautés'), selected: !widget.following, onTap: () => context.go('/')),
                            const SizedBox(width: 16),
                            _Tab(tr('Abonnements'), selected: widget.following, onTap: () => context.go('/?onglet=abonnements')),
                          ],
                          const Expanded(
                            child: Padding(
                              padding: EdgeInsets.only(left: 8),
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: IgnorePointer(child: FittedBox(fit: BoxFit.scaleDown, child: Brand(height: 19))),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  if (stories) const Padding(padding: EdgeInsets.only(left: 12), child: StoriesRow()),
                ],
              ),
            ),
          ),
          if (first == null && !flat) Positioned(top: MediaQuery.paddingOf(context).top + 58, left: 10, right: 10, child: const UpdateBanner()),
        ],
      ),
    );
  }
}

class _Tab extends StatelessWidget {
  const _Tab(this.label, {required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: selected ? null : onTap,
      child: Container(
        padding: const EdgeInsets.only(top: 8, bottom: 5),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(width: 3, color: selected ? TidousColors.pink : Colors.transparent)),
        ),
        child: Text(
          label,
          style: TextStyle(fontSize: 15, fontWeight: selected ? FontWeight.w700 : FontWeight.w500, color: selected ? Colors.white : const Color(0xB8FFFFFF), shadows: _shadow),
        ),
      ),
    ),
  );
}

/// Une publication ; plusieurs photos ou vidéos se feuillettent de côté.
class _Post extends ConsumerStatefulWidget {
  const _Post(this.post, {super.key, required this.active, required this.below});
  final Video post;
  final bool active;

  /// Place prise en haut par la rangée des stories.
  final double below;

  @override
  ConsumerState<_Post> createState() => _PostState();
}

class _PostState extends ConsumerState<_Post> {
  final _strip = PageController();
  int _index = 0;
  bool _placed = false;

  @override
  void dispose() {
    _strip.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final group = ref.watch(reelProvider(widget.post.id)).value?.group ?? const [];
    // Ouverte sur la troisième photo d'un envoi : la bande s'y place.
    if (!_placed && group.length > 1) {
      _placed = true;
      final start = group.indexWhere((m) => m.id == widget.post.id);
      if (start > 0) {
        _index = start;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _strip.hasClients) _strip.jumpToPage(start);
        });
      }
    }
    final ids = group.length > 1 ? [for (final m in group) m.id] : [widget.post.id];
    return Stack(
      fit: StackFit.expand,
      children: [
        PageView(
          controller: _strip,
          physics: ids.length > 1 ? null : const NeverScrollableScrollPhysics(),
          onPageChanged: (i) => setState(() => _index = i),
          children: [
            for (final (i, id) in ids.indexed)
              _Media(
                id,
                key: ValueKey(id),
                post: id == widget.post.id ? widget.post : null,
                active: widget.active && i == _index.clamp(0, ids.length - 1),
                below: widget.below,
              ),
          ],
        ),
        if (ids.length > 1)
          Positioned(
            left: 0,
            right: 0,
            top: MediaQuery.paddingOf(context).top + 56 + widget.below,
            child: IgnorePointer(
              child: Semantics(
                label: tr('Média {0} sur {1}', [_index + 1, ids.length]),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  spacing: 5,
                  children: [
                    for (var i = 0; i < ids.length; i++)
                      Container(
                        width: 6,
                        height: 6,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: i == _index ? TidousColors.pink : const Color(0x66FFFFFF)),
                      ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _Media extends ConsumerStatefulWidget {
  const _Media(this.id, {super.key, this.post, required this.active, required this.below});
  final String id;
  final Video? post;
  final bool active;
  final double below;

  @override
  ConsumerState<_Media> createState() => _MediaState();
}

class _MediaState extends ConsumerState<_Media> {
  VideoPlayerController? _controller;
  String? _url;
  bool _failed = false, _counted = false, _open = false, _sheet = false, _front = true;
  int _burst = 0, _sent = 0;

  bool get _playing => widget.active && _front;

  /// Le lien complet n'est donné que par la fiche ; une publication verrouillée montre son aperçu.
  void _load(Video video) {
    final url = video.playbackUrl ?? video.previewUrl;
    if (url == null || _url != null) return;
    _url = url;
    if (video.isPhoto || isPicture(url)) return;
    final controller = mediaController(url);
    _controller = controller;
    final repository = ref.read(videoRepositoryProvider);
    final resume = video.playbackUrl == null ? Duration.zero : video.resumeAt;
    final signedIn = _signedIn && video.playbackUrl != null;
    controller.initialize().then(
      (_) async {
        if (!mounted) return;
        await controller.setLooping(true);
        await controller.setVolume(ref.read(soundProvider) ? 1 : 0);
        // Vidéo longue : on reprend où l'on s'était arrêté.
        if (resume > Duration.zero) await controller.seekTo(resume);
        if (signedIn) {
          controller.addListener(() {
            final value = controller.value;
            final at = value.position.inSeconds;
            if (value.duration.inSeconds > 60 && (at - _sent).abs() >= 10) {
              _sent = at;
              repository.position(video.id, at);
            }
          });
        }
        if (_playing) await controller.play();
        if (mounted) setState(() {});
      },
      onError: (Object _) {
        if (mounted) setState(() => _failed = true);
      },
    );
  }

  void _follow() {
    final controller = _controller;
    if (controller == null || !controller.value.isInitialized) return;
    controller.setVolume(ref.read(soundProvider) ? 1 : 0);
    _playing ? controller.play() : controller.pause();
  }

  @override
  void didUpdateWidget(_Media old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active) _follow();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Une page ouverte par-dessus met la lecture en pause ; les commentaires, non.
    final front = (ModalRoute.of(context)?.isCurrent ?? true) || _sheet;
    if (front != _front) {
      _front = front;
      _follow();
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  bool get _signedIn => ref.read(sessionProvider).value != null;

  Future<void> _act(Future<void> Function() action) async {
    if (!_signedIn) return context.go('/connexion');
    try {
      await action();
      ref.invalidate(reelProvider(widget.id));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  Future<void> _react(Video video, int value) => _act(() => ref.read(socialRepositoryProvider).react(video.id, value));

  void _tap() {
    final controller = _controller;
    if (controller == null || !controller.value.isInitialized) return;
    // Premier toucher : le son ; ensuite pause et reprise.
    if (!ref.read(soundProvider)) {
      controller.setVolume(1);
      controller.play();
      ref.read(soundProvider.notifier).turnOn();
      return;
    }
    setState(() {
      controller.value.isPlaying ? controller.pause() : controller.play();
    });
  }

  Future<void> _comments(Video video) async {
    _sheet = true;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: TidousColors.background,
      builder: (context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * .6,
          // Un Scaffold à elle : les messages s'affichent sur la feuille, pas dessous.
          child: ScaffoldMessenger(
            child: Scaffold(
              backgroundColor: TidousColors.background,
              resizeToAvoidBottomInset: false,
              body: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                child: CommentsSection(video.id, locked: video.locked, owner: video.mine, open: true),
              ),
            ),
          ),
        ),
      ),
    );
    _sheet = false;
    // Le compteur à droite suit ce qui vient d'être écrit.
    if (mounted) ref.invalidate(reelProvider(widget.id));
  }

  Future<void> _report(String id) async {
    if (!_signedIn) return context.go('/connexion');
    _sheet = true;
    await showReportSheet(context, id);
    _sheet = false;
  }

  Widget _button(ReelGlyph glyph, String label, VoidCallback onPressed, {int? count, bool active = false, required double size}) => Semantics(
    button: true,
    label: count == null ? label : '$label : $count',
    excludeSemantics: true,
    onTap: onPressed,
    child: Tooltip(
      message: label,
      child: InkResponse(
        onTap: onPressed,
        radius: 30,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 52, minHeight: 40),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              ReelIcon(glyph, size: size, color: active ? TidousColors.pink : Colors.white),
              if (count != null)
                Text(
                  '$count',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? TidousColors.pink : Colors.white, shadows: _shadow),
                ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _face(Video video) {
    final unseen = ref.watch(storiesProvider).value?[video.author]?.any((s) => !s.seen) ?? false;
    final label = unseen ? tr('Story de {0}', [video.author]) : '@${video.author}';
    void open() => context.push(unseen ? '/stories/${video.author}' : '/c/${video.author}');
    return SizedBox(
      width: 56,
      height: 62,
      child: Stack(
        alignment: Alignment.topCenter,
        children: [
          Semantics(
            button: true,
            label: label,
            excludeSemantics: true,
            onTap: open,
            child: GestureDetector(
              onTap: open,
              child: Container(
                padding: const EdgeInsets.all(2),
                decoration: BoxDecoration(shape: BoxShape.circle, color: unseen ? TidousColors.pink : Colors.white),
                child: Avatar(video.author, username: video.author, radius: 23),
              ),
            ),
          ),
          Positioned(bottom: -3, child: FollowButton(video.author, badge: true)),
        ],
      ),
    );
  }

  Widget _paywall(Video video, String currency) {
    final sale = video.access == 'paid';
    final price = sale ? money(video.priceHtg, video.priceUsd, currency) : money(video.subscriptionHtg, video.subscriptionUsd, currency);
    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: 12,
      children: [
        const ReelIcon(ReelGlyph.lock, size: 56),
        Text(
          sale ? tr('Contenu payant') : tr('Réservé aux abonnés'),
          textAlign: TextAlign.center,
          style: const TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.w700),
        ),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: TidousColors.pink),
          onPressed: () async {
            if (await buyVideo(context, video, currency)) ref.invalidate(reelProvider(widget.id));
          },
          child: Text('${sale ? tr('Acheter') : tr('S’abonner')} · $price', textAlign: TextAlign.center),
        ),
        Text(sale ? tr('payé une fois') : tr('par mois'), style: const TextStyle(color: TidousColors.muted, fontSize: 12)),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = reelProvider(widget.id);
    final detail = ref.watch(provider).value;
    if (detail != null) _load(detail);
    final video = detail ?? widget.post;
    ref.listen(soundProvider, (_, _) => _follow());
    final sound = ref.watch(soundProvider);
    final signedIn = ref.watch(sessionProvider).value != null;
    final username = ref.watch(sessionProvider).value?.username;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final controller = _controller;
    final ready = controller != null && controller.value.isInitialized;
    final picture = _url != null && controller == null;
    final failed = _failed || (detail != null && _url == null) || ref.watch(provider).hasError;
    // La vue compte quand la publication arrive à l'écran ; le serveur ignore l'auteur et les contenus verrouillés.
    if (widget.active && !_counted && signedIn && detail?.playbackUrl != null) {
      _counted = true;
      ref.read(videoRepositoryProvider).viewed(widget.id);
    }
    final screen = MediaQuery.sizeOf(context);
    final flat = lyingDown(context);
    // Petit téléphone : les boutons se serrent pour ne pas remonter sur le pseudo.
    final small = screen.height < 700;
    final size = small ? 29.0 : 34.0;
    final gap = flat ? const SizedBox(width: 8) : SizedBox(height: small ? 2 : 10);
    final locked = signedIn && (video?.locked ?? false);

    final surface = GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: locked ? null : _tap,
      // Deux touchers : « j'aime ».
      onDoubleTap: video == null || locked
          ? null
          : () {
              setState(() => _burst++);
              if (video.myReaction != 1) _react(video, 1);
            },
      child: LayoutBuilder(
        builder: (context, box) {
          // Écran debout : l'image le remplit. Écran couché : elle reste entière.
          final upright = box.maxHeight >= box.maxWidth;
          if (picture) {
            return Image.network(
              _url!,
              headers: mediaHeaders,
              width: box.maxWidth,
              height: box.maxHeight,
              // Une photo reste entière : la rogner couperait le sujet.
              fit: !(video?.isPhoto ?? false) && upright ? BoxFit.cover : BoxFit.contain,
              errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64, color: Colors.white),
            );
          }
          if (ready) {
            return FittedBox(
              fit: upright ? BoxFit.cover : BoxFit.contain,
              clipBehavior: Clip.hardEdge,
              child: SizedBox(width: controller.value.size.width, height: controller.value.size.height, child: VideoPlayer(controller)),
            );
          }
          return Center(
            child: failed
                ? Text(tr('Lecture impossible sur cet appareil.'), style: const TextStyle(color: Colors.white))
                : const Loading(),
          );
        },
      ),
    );

    final stack = Stack(
      fit: StackFit.expand,
      children: [
        surface,
        // Voile sombre pour que le texte reste lisible ; entier sur un contenu verrouillé.
        IgnorePointer(
          child: DecoratedBox(
            decoration: locked
                ? const BoxDecoration(color: Color(0xCC0B0920))
                : const BoxDecoration(
                    gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Color(0xB3000000)], stops: [.62, 1]),
                  ),
          ),
        ),
        if (video != null && video.overlayAuthor && !locked) AuthorOverlay(video.author, logo: false, height: -.52),
        // Le nom de la personne connectée change de place : une capture reste traçable.
        if (video != null && username != null && video.overlayAuthor && !video.locked && ready)
          IgnorePointer(
            child: ValueListenableBuilder(
              valueListenable: controller,
              builder: (context, value, _) {
                const spots = [Alignment(-.8, -.4), Alignment(.5, -.5), Alignment(-.6, .25), Alignment(.2, .1)];
                return Align(
                  alignment: spots[(value.position.inSeconds ~/ 10) % spots.length],
                  child: Text('@$username', style: const TextStyle(color: Color(0x47FFFFFF), fontSize: 13, fontWeight: FontWeight.w600)),
                );
              },
            ),
          ),
        if (ready && widget.active && sound && !locked && !controller.value.isPlaying) const IgnorePointer(child: Center(child: Opacity(opacity: .7, child: ReelIcon(ReelGlyph.play, size: 76)))),
        if (_burst > 0)
          IgnorePointer(
            child: Center(
              child: TweenAnimationBuilder<double>(
                key: ValueKey(_burst),
                tween: Tween(begin: 0, end: 1),
                duration: const Duration(milliseconds: 700),
                builder: (context, t, heart) => Opacity(
                  opacity: t < .3 ? t / .3 : (t > .7 ? (1 - t) / .3 : 1),
                  child: Transform.scale(scale: t < .3 ? .4 + t * 2.5 : 1.0, child: heart),
                ),
                child: const ReelIcon(ReelGlyph.liked, size: 104, color: TidousColors.pink),
              ),
            ),
          ),
        if (ready && widget.active && !sound && !locked)
          Positioned(
            left: 8,
            top: MediaQuery.paddingOf(context).top + 62 + widget.below,
            child: IconButton(
              tooltip: tr('Activer le son'),
              style: IconButton.styleFrom(backgroundColor: const Color(0x73000000)),
              icon: const ReelIcon(ReelGlyph.muted, size: 24, shadow: false),
              onPressed: _tap,
            ),
          ),
        if (locked && video != null) Positioned(left: 30, right: 80, top: 0, bottom: 0, child: Center(child: SingleChildScrollView(child: _paywall(video, currency)))),
        if (video != null) ...[
          Positioned(
            left: 12,
            right: flat ? 380 : 76,
            bottom: 16,
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  InkWell(
                    onTap: () => context.push('/c/${video.author}'),
                    child: Text(
                      '@${video.author}',
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white, shadows: _shadow),
                    ),
                  ),
                  const SizedBox(height: 6),
                  // Une ligne ; un toucher montre tout.
                  GestureDetector(
                    onTap: () => setState(() => _open = !_open),
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: screen.height * .35),
                      child: SingleChildScrollView(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            for (final line in [video.title, video.description])
                              if (line.isNotEmpty)
                                Text(
                                  line,
                                  maxLines: _open ? null : 1,
                                  overflow: _open ? null : TextOverflow.ellipsis,
                                  style: const TextStyle(color: Colors.white, fontSize: 14, shadows: _shadow),
                                ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (video.locked || (!signedIn && detail != null))
                    Container(
                      margin: const EdgeInsets.only(top: 7),
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(color: const Color(0x99000000), borderRadius: BorderRadius.circular(8)),
                      child: Text(tr('Aperçu'), style: const TextStyle(color: Colors.white, fontSize: 12)),
                    ),
                  if (!signedIn)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: FilledButton(onPressed: () => context.go('/connexion'), child: Text(tr('Se connecter'))),
                    ),
                ],
              ),
            ),
          ),
          Positioned(
            right: flat ? 12 : 6,
            bottom: small ? 8 : 14,
            child: SafeArea(
              top: false,
              child: Flex(
                direction: flat ? Axis.horizontal : Axis.vertical,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (!flat) ...[_face(video), gap],
                  _button(video.myReaction == 1 ? ReelGlyph.liked : ReelGlyph.like, tr('J’aime'), () => _react(video, video.myReaction == 1 ? 0 : 1), count: video.likes, active: video.myReaction == 1, size: size),
                  gap,
                  _button(ReelGlyph.comment, tr('Commentaires'), () => _comments(video), count: video.comments, size: size),
                  if (signedIn) ...[
                    gap,
                    _button(
                      video.saved ? ReelGlyph.saved : ReelGlyph.save,
                      video.saved ? tr('Enregistré') : tr('Enregistrer'),
                      () => _act(() => ref.read(videoRepositoryProvider).save(video.id, !video.saved)),
                      active: video.saved,
                      size: size,
                    ),
                    gap,
                    _button(ReelGlyph.share, tr('Partager'), () => shareVideo(context, ref, video.id), size: size),
                    if (!video.locked) ...[gap, _button(ReelGlyph.download, tr('Télécharger'), () => downloadVideo(context, ref, video.id, photo: video.isPhoto), size: size)],
                  ],
                  gap,
                  _button(ReelGlyph.report, tr('Signaler'), () => _report(video.id), size: size),
                ],
              ),
            ),
          ),
        ],
        if (ready && !locked) Positioned(left: 0, right: 0, bottom: 0, child: _Progress(controller)),
      ],
    );

    // Grand écran : une colonne verticale au centre ; une image large prend toute la largeur.
    final wide = ready && controller.value.aspectRatio > 1;
    if (screen.width < 700 || flat || screen.width > screen.height && wide) return stack;
    return Center(
      child: ConstrainedBox(constraints: BoxConstraints(maxWidth: screen.height * 9 / 16), child: ClipRect(child: stack)),
    );
  }
}

/// La barre rose : on la touche ou on la glisse pour avancer.
class _Progress extends StatefulWidget {
  const _Progress(this.controller);
  final VideoPlayerController controller;

  @override
  State<_Progress> createState() => _ProgressState();
}

class _ProgressState extends State<_Progress> {
  bool _seeking = false;

  void _seek(double x, double width) {
    final total = widget.controller.value.duration;
    if (total == Duration.zero || width <= 0) return;
    widget.controller.seekTo(total * (x / width).clamp(0.0, 1.0));
  }

  String _clock(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) => ValueListenableBuilder(
      valueListenable: widget.controller,
      builder: (context, value, _) => Semantics(
        slider: true,
        label: tr('Position'),
        value: _clock(value.position),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: (d) => _seek(d.localPosition.dx, box.maxWidth),
          onHorizontalDragStart: (d) {
            setState(() => _seeking = true);
            _seek(d.localPosition.dx, box.maxWidth);
          },
          onHorizontalDragUpdate: (d) => _seek(d.localPosition.dx, box.maxWidth),
          onHorizontalDragEnd: (_) => setState(() => _seeking = false),
          onHorizontalDragCancel: () => setState(() => _seeking = false),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (_seeking)
                Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: const Color(0xB3000000), borderRadius: BorderRadius.circular(8)),
                  child: Text('${_clock(value.position)} / ${_clock(value.duration)}', style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w700)),
                ),
              Container(
                height: 14,
                alignment: Alignment.bottomCenter,
                child: LinearProgressIndicator(
                  value: value.duration.inMilliseconds == 0 ? 0 : value.position.inMilliseconds / value.duration.inMilliseconds,
                  minHeight: _seeking ? 7 : 3,
                  color: TidousColors.pink,
                  backgroundColor: const Color(0x38FFFFFF),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
