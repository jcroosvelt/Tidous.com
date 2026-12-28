import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/brand.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../social/presentation/follow_button.dart';
import '../../video/data/video_repository.dart';
import '../../video_player/data/media.dart';
import '../../video_player/presentation/tidous_player.dart';

/// Vidéos verticales de 90 secondes au plus, à faire défiler.
class ShortsPage extends ConsumerStatefulWidget {
  const ShortsPage({super.key});

  @override
  ConsumerState<ShortsPage> createState() => _ShortsPageState();
}

class _ShortsPageState extends ConsumerState<ShortsPage> {
  int _current = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
    bottomNavigationBar: const TidousNavBar(),
    body: ref
        .watch(shortsProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (shorts) => shorts.isEmpty
              ? Center(
                  child: Padding(
                    padding: EdgeInsets.all(32),
                    child: Text(tr('Aucun Short pour le moment.\nPubliez une vidéo verticale de 90 secondes au plus.'), textAlign: TextAlign.center),
                  ),
                )
              : PageView.builder(
                  scrollDirection: Axis.vertical,
                  itemCount: shorts.length,
                  onPageChanged: (i) => setState(() => _current = i),
                  itemBuilder: (context, i) => _Short(shorts[i], active: i == _current),
                ),
        ),
  );
}

class _Short extends ConsumerStatefulWidget {
  const _Short(this.short, {required this.active});
  final Video short;
  final bool active;

  @override
  ConsumerState<_Short> createState() => _ShortState();
}

class _ShortState extends ConsumerState<_Short> {
  VideoPlayerController? _controller;
  String? _url;
  bool _failed = false;

  /// Le lien complet n'est donné que par la fiche ; un Short verrouillé montre son aperçu.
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
        // Sur le Web, la lecture automatique n'est permise que sans le son.
        await controller.setVolume(0);
        if (widget.active) await controller.play();
        setState(() {});
      },
      onError: (Object _) {
        if (mounted) setState(() => _failed = true);
      },
    );
  }

  @override
  void didUpdateWidget(_Short old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active) widget.active ? _controller?.play() : _controller?.pause();
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final detail = ref.watch(videoProvider(widget.short.id)).value;
    if (detail != null) _load(detail);
    final video = detail ?? widget.short;
    final controller = _controller;
    final ready = controller != null && controller.value.isInitialized;
    return GestureDetector(
      onTap: () {
        if (!ready) return;
        // Premier toucher : le son ; ensuite pause et reprise.
        if (controller.value.volume == 0) {
          controller.setVolume(1);
        } else {
          controller.value.isPlaying ? controller.pause() : controller.play();
        }
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (_url case final url? when isPicture(url))
            Image.network(
              url,
              fit: BoxFit.contain,
              errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64, color: Colors.white),
            )
          else if (ready)
            FittedBox(
              // Format « reels » : remplir l'écran seulement si cela ne rogne que les côtés.
              fit: controller.value.aspectRatio <= 2 / 3 && MediaQuery.sizeOf(context).aspectRatio <= controller.value.aspectRatio * 1.02 ? BoxFit.cover : BoxFit.contain,
              clipBehavior: Clip.hardEdge,
              child: SizedBox(width: controller.value.size.width, height: controller.value.size.height, child: VideoPlayer(controller)),
            )
          else if (_failed || (detail != null && _url == null) || ref.watch(videoProvider(widget.short.id)).hasError)
            Center(
              child: Text(tr('Lecture impossible sur cet appareil.'), style: const TextStyle(color: Colors.white)),
            )
          else
            const Center(child: Loading()),
          if (video.overlayAuthor) AuthorOverlay(video.author, logo: false),
          // Voiles sombres pour que le texte reste lisible sur une image claire.
          const IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x66000000), Colors.transparent, Colors.transparent, Color(0xE6000000)],
                  stops: [0, .13, .62, 1],
                ),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        tr('Shorts'),
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white),
                      ),
                      IconButton(
                        tooltip: tr('Rechercher'),
                        icon: const Icon(Icons.search, color: Colors.white),
                        onPressed: () => context.go('/explorer'),
                      ),
                      const Spacer(),
                      const Brand(height: 17),
                    ],
                  ),
                  const Spacer(),
                  if (video.locked)
                    Chip(
                      avatar: Icon(Icons.lock_outline, size: 16, color: TidousColors.pink),
                      label: Text(tr('Aperçu')),
                    ),
                  Row(
                    children: [
                      Flexible(
                        child: InkWell(
                          onTap: () => context.push('/c/${video.author}'),
                          child: Text(
                            '@${video.author}',
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w700, color: Colors.white),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      FollowButton(video.author),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(video.title, style: const TextStyle(color: Colors.white)),
                  TextButton.icon(
                    style: TextButton.styleFrom(foregroundColor: Colors.white, padding: EdgeInsets.zero),
                    onPressed: () => context.push('/video/${video.id}'),
                    icon: const Icon(Icons.chat_bubble_outline, size: 18),
                    label: Text('${tr('{0} j’aime', [video.likes])} • ${tr(video.comments > 1 ? '{0} commentaires' : '{0} commentaire', [video.comments])}'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
