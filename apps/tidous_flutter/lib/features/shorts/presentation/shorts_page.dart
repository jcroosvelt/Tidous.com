import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter/foundation.dart';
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
import '../../video/data/video_repository.dart';
import '../../video/presentation/report_sheet.dart';
import '../../video/presentation/video_actions.dart';
import '../../video_player/data/media.dart';
import '../../video_player/presentation/tidous_player.dart';

/// Les reels en plein écran, l'un après l'autre. [first] : celui qu'on a touché ailleurs, montré en premier.
class ShortsPage extends ConsumerStatefulWidget {
  const ShortsPage({super.key, this.first});
  final Video? first;

  @override
  ConsumerState<ShortsPage> createState() => _ShortsPageState();
}

class _ShortsPageState extends ConsumerState<ShortsPage> {
  int _current = 0;

  /// Sur le Web, la lecture automatique n'est permise que sans le son. Le choix vaut pour les reels suivants.
  bool _muted = kIsWeb;

  final List<Video> _older = [];
  String? _next;
  bool _paged = false, _loading = false;

  Future<void> _more(String? next) async {
    if (next == null || _loading) return;
    _loading = true;
    try {
      final page = await ref.read(socialRepositoryProvider).reels(next);
      if (mounted) {
        setState(() {
          _older.addAll(page.items);
          _next = page.next;
          _paged = true;
        });
      }
    } catch (_) {
      // Le réseau reviendra : la suite sera redemandée au reel suivant.
    } finally {
      _loading = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final first = widget.first;
    final feed = ref.watch(shortsProvider);
    final loaded = [...?feed.value?.items, ..._older];
    final reels = first == null ? loaded : [first, ...loaded.where((v) => v.id != first.id)];
    return Scaffold(
      backgroundColor: Colors.black,
      bottomNavigationBar: first == null ? const TidousNavBar() : null,
      body: Stack(
        fit: StackFit.expand,
        children: [
          if (reels.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: feed.hasValue
                    ? Text(tr('Aucun reel pour le moment.\nEn publiant une vidéo, choisissez « Reels ».'), textAlign: TextAlign.center)
                    : feed.hasError
                    ? Text(errorMessage(feed.error!))
                    : const Loading(),
              ),
            )
          else
            PageView.builder(
              scrollDirection: Axis.vertical,
              // Le reel suivant se prépare pendant qu'on regarde celui-ci.
              allowImplicitScrolling: true,
              // Au bout de la liste, elle recommence : il y a toujours un reel après.
              itemCount: reels.length == 1 ? 1 : null,
              onPageChanged: (i) {
                setState(() => _current = i);
                if (i >= reels.length - 2) _more(_paged ? _next : feed.value?.next);
              },
              itemBuilder: (context, i) {
                final reel = reels[i % reels.length];
                return _Reel(reel, key: ValueKey('$i-${reel.id}'), active: i == _current, muted: _muted, onSound: () => setState(() => _muted = false));
              },
            ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              bottom: false,
              child: SizedBox(
                height: 56,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Text(
                      tr('Reels'),
                      style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Colors.white, shadows: [Shadow(blurRadius: 3, color: Color(0xAA000000))]),
                    ),
                    Positioned(
                      left: 6,
                      child: IconButton(
                        tooltip: first == null ? tr('Rechercher') : tr('Retour'),
                        icon: ReelIcon(first == null ? ReelGlyph.search : ReelGlyph.back, size: 28),
                        onPressed: () => first == null ? context.go('/explorer') : (context.canPop() ? context.pop() : context.go('/')),
                      ),
                    ),
                    const Positioned(right: 12, child: IgnorePointer(child: Brand(height: 17))),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Reel extends ConsumerStatefulWidget {
  const _Reel(this.short, {super.key, required this.active, required this.muted, required this.onSound});
  final Video short;
  final bool active, muted;
  final VoidCallback onSound;

  @override
  ConsumerState<_Reel> createState() => _ReelState();
}

class _ReelState extends ConsumerState<_Reel> {
  VideoPlayerController? _controller;
  String? _url;
  bool _failed = false, _counted = false, _open = false, _sheet = false, _front = true;
  int _burst = 0;

  bool get _playing => widget.active && _front;

  /// Le lien complet n'est donné que par la fiche ; un reel verrouillé montre son aperçu.
  void _load(Video video) {
    final url = video.playbackUrl ?? video.previewUrl;
    if (url == null || _url != null) return;
    _url = url;
    if (isPicture(url)) return;
    final controller = mediaController(url);
    _controller = controller;
    controller.initialize().then(
      (_) async {
        if (!mounted) return;
        await controller.setLooping(true);
        await controller.setVolume(widget.muted ? 0 : 1);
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
    controller.setVolume(widget.muted ? 0 : 1);
    _playing ? controller.play() : controller.pause();
  }

  @override
  void didUpdateWidget(_Reel old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active || old.muted != widget.muted) _follow();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Une page ouverte par-dessus met le reel en pause ; les commentaires, non.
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
      ref.invalidate(reelProvider(widget.short.id));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  Future<void> _react(Video video, int value) => _act(() => ref.read(socialRepositoryProvider).react(video.id, value));

  void _tap() {
    final controller = _controller;
    if (controller == null || !controller.value.isInitialized) return;
    // Premier toucher : le son ; ensuite pause et reprise.
    if (widget.muted) {
      controller.setVolume(1);
      controller.play();
      widget.onSound();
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
    if (mounted) ref.invalidate(reelProvider(widget.short.id));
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
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? TidousColors.pink : Colors.white, shadows: const [Shadow(blurRadius: 3, color: Color(0xCC000000))]),
                ),
            ],
          ),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final provider = reelProvider(widget.short.id);
    final detail = ref.watch(provider).value;
    if (detail != null) _load(detail);
    final video = detail ?? widget.short;
    final signedIn = ref.watch(sessionProvider).value != null;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final controller = _controller;
    final ready = controller != null && controller.value.isInitialized;
    // La vue compte quand le reel arrive à l'écran ; le serveur ignore l'auteur et les contenus verrouillés.
    if (widget.active && !_counted && signedIn && detail?.playbackUrl != null) {
      _counted = true;
      ref.read(videoRepositoryProvider).viewed(video.id);
    }
    // Petit téléphone : les boutons se serrent pour ne pas remonter sur le pseudo.
    final small = MediaQuery.sizeOf(context).height < 700;
    final size = small ? 29.0 : 34.0, gap = SizedBox(height: small ? 2 : 10);
    const shadow = [Shadow(blurRadius: 3, color: Color(0xCC000000))];

    return Stack(
      fit: StackFit.expand,
      children: [
        GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _tap,
          // Deux touchers : « j'aime ».
          onDoubleTap: () {
            setState(() => _burst++);
            if (video.myReaction != 1) _react(video, 1);
          },
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (_url case final url? when isPicture(url))
                Image.network(
                  url,
                  headers: mediaHeaders,
                  fit: BoxFit.contain,
                  errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64, color: Colors.white),
                )
              else if (ready)
                LayoutBuilder(
                  builder: (context, box) => FittedBox(
                    // Remplir l'écran seulement si cela ne rogne que les côtés. Un logo ou un pseudo gravé
                    // dans l'image est près du bord : l'image reste alors entière.
                    fit: video.overlayAuthor && controller.value.aspectRatio <= 2 / 3 && box.maxWidth / box.maxHeight <= controller.value.aspectRatio * 1.02
                        ? BoxFit.cover
                        : BoxFit.contain,
                    clipBehavior: Clip.hardEdge,
                    child: SizedBox(width: controller.value.size.width, height: controller.value.size.height, child: VideoPlayer(controller)),
                  ),
                )
              else if (_failed || (detail != null && _url == null) || ref.watch(provider).hasError)
                Center(
                  child: Text(tr('Lecture impossible sur cet appareil.'), style: const TextStyle(color: Colors.white)),
                )
              else
                const Center(child: Loading()),
              if (ready && widget.active && !widget.muted && !controller.value.isPlaying) const Center(child: Opacity(opacity: .7, child: ReelIcon(ReelGlyph.play, size: 76))),
            ],
          ),
        ),
        // Voile sombre pour que le texte reste lisible sur une image claire.
        const IgnorePointer(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Color(0xB3000000)], stops: [.62, 1]),
            ),
          ),
        ),
        if (video.overlayAuthor) AuthorOverlay(video.author, logo: false, height: -.52),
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
        if (ready && widget.active && widget.muted)
          Positioned(
            left: 8,
            top: MediaQuery.paddingOf(context).top + 62,
            child: IconButton(
              tooltip: tr('Activer le son'),
              style: IconButton.styleFrom(backgroundColor: const Color(0x73000000)),
              icon: const ReelIcon(ReelGlyph.muted, size: 24, shadow: false),
              onPressed: _tap,
            ),
          ),
        Positioned(
          left: 12,
          right: 76,
          bottom: 16,
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (video.locked)
                  Chip(
                    avatar: const Icon(Icons.lock_outline, size: 16, color: TidousColors.pink),
                    label: Text(tr('Aperçu')),
                  ),
                InkWell(
                  onTap: () => context.push('/c/${video.author}'),
                  child: Text(
                    '@${video.author}',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white, shadows: shadow),
                  ),
                ),
                const SizedBox(height: 6),
                // Une ligne ; un toucher montre tout.
                GestureDetector(
                  onTap: () => setState(() => _open = !_open),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .35),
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
                                style: const TextStyle(color: Colors.white, shadows: shadow),
                              ),
                        ],
                      ),
                    ),
                  ),
                ),
                if (signedIn && video.locked)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: FilledButton(
                      onPressed: () async {
                        if (await buyVideo(context, video, currency)) ref.invalidate(provider);
                      },
                      child: Text(
                        video.access == 'paid'
                            ? '${tr('Acheter')} · ${money(video.priceHtg, video.priceUsd, currency)}'
                            : '${tr('S’abonner')} · ${money(video.subscriptionHtg, video.subscriptionUsd, currency)}',
                      ),
                    ),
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
          right: 6,
          bottom: small ? 8 : 14,
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 56,
                  height: 62,
                  child: Stack(
                    alignment: Alignment.topCenter,
                    children: [
                      Semantics(
                        button: true,
                        label: '@${video.author}',
                        excludeSemantics: true,
                        onTap: () => context.push('/c/${video.author}'),
                        child: GestureDetector(
                          onTap: () => context.push('/c/${video.author}'),
                          child: CircleAvatar(radius: 25, backgroundColor: Colors.white, child: Avatar(video.author, username: video.author, radius: 23)),
                        ),
                      ),
                      Positioned(bottom: -3, child: FollowButton(video.author, badge: true)),
                    ],
                  ),
                ),
                gap,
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
                  if (!video.locked) ...[gap, _button(ReelGlyph.download, tr('Télécharger'), () => downloadVideo(context, ref, video.id), size: size)],
                ],
                gap,
                _button(ReelGlyph.report, tr('Signaler'), () => _report(video.id), size: size),
              ],
            ),
          ),
        ),
        if (ready)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: IgnorePointer(
              child: ValueListenableBuilder(
                valueListenable: controller,
                builder: (context, value, _) => LinearProgressIndicator(
                  value: value.duration.inMilliseconds == 0 ? 0 : value.position.inMilliseconds / value.duration.inMilliseconds,
                  minHeight: 3,
                  color: TidousColors.pink,
                  backgroundColor: const Color(0x38FFFFFF),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
