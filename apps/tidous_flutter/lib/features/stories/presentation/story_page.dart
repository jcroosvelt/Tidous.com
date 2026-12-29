import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../video/data/video_repository.dart';
import '../../video_player/data/media.dart';
import '../../video_player/presentation/tidous_player.dart';
import '../../video/presentation/report_sheet.dart';
import '../data/stories.dart';

/// Lecture plein écran des stories d'un auteur.
class StoryPage extends ConsumerStatefulWidget {
  const StoryPage({super.key, required this.author});
  final String author;

  @override
  ConsumerState<StoryPage> createState() => _StoryPageState();
}

class _StoryPageState extends ConsumerState<StoryPage> {
  int _index = 0;

  /// La liste est figée à l'ouverture : elle ne doit pas bouger pendant la lecture.
  List<Video>? _stories;

  void _close() {
    ref.invalidate(storiesProvider);
    context.canPop() ? context.pop() : context.go('/');
  }

  void _move(int step) {
    final next = _index + step;
    if (next < 0) return;
    if (next >= _stories!.length) return _close();
    setState(() => _index = next);
  }

  @override
  Widget build(BuildContext context) {
    _stories ??= ref.watch(storiesProvider).value?[widget.author];
    final stories = _stories;
    if (stories == null) {
      return Scaffold(
        appBar: AppBar(
          leading: IconButton(tooltip: tr('Fermer'), icon: const Icon(Icons.close), onPressed: _close),
        ),
        body: Center(child: ref.watch(storiesProvider).isLoading ? const Loading() : Text(tr('Cette story n’est plus disponible.'))),
      );
    }
    final story = stories[_index];
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(
                spacing: 4,
                children: [for (var i = 0; i < stories.length; i++) Expanded(child: Container(height: 3, color: i <= _index ? Colors.white : Colors.white24))],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                children: [
                  Avatar(story.author, username: story.author),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '@${story.author}',
                      style: const TextStyle(fontWeight: FontWeight.w700, color: Colors.white),
                    ),
                  ),
                  IconButton(
                    tooltip: tr('Signaler'),
                    icon: const Icon(Icons.flag_outlined, color: Colors.white),
                    onPressed: () => showReportSheet(context, story.id),
                  ),
                  IconButton(
                    tooltip: tr('Fermer'),
                    icon: const Icon(Icons.close, color: Colors.white),
                    onPressed: _close,
                  ),
                ],
              ),
            ),
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapUp: (d) => _move(d.localPosition.dx < MediaQuery.sizeOf(context).width / 3 ? -1 : 1),
                child: _Media(story.id, key: ValueKey(story.id), onDone: () => _move(1)),
              ),
            ),
            if (story.title != tr('Story'))
              Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  story.title,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 16),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _Media extends ConsumerStatefulWidget {
  const _Media(this.id, {super.key, required this.onDone});
  final String id;
  final VoidCallback onDone;

  @override
  ConsumerState<_Media> createState() => _MediaState();
}

class _MediaState extends ConsumerState<_Media> {
  VideoPlayerController? _controller;
  Timer? _timer;
  bool _started = false;
  bool _failed = false;

  /// Une photo (ou un aperçu verrouillé) reste 6 s ; une vidéo jusqu'à sa fin.
  void _start(Video story) {
    if (_started) return;
    _started = true;
    final url = story.playbackUrl ?? story.previewUrl;
    if (story.isPhoto || url == null || isPicture(url)) {
      _timer = Timer(const Duration(seconds: 6), widget.onDone);
      return;
    }
    final controller = mediaController(url);
    _controller = controller;
    controller.initialize().then(
      (_) async {
        if (!mounted) return;
        // Sur le Web, la lecture automatique n'est permise que sans le son.
        await controller.setVolume(0);
        await controller.play();
        controller.addListener(_finished);
        setState(() {});
      },
      onError: (Object _) {
        // Ce qui ne se lit pas reste 6 s, comme une photo, puis la story suivante vient.
        if (!mounted) return;
        _timer = Timer(const Duration(seconds: 6), widget.onDone);
        setState(() => _failed = true);
      },
    );
  }

  void _finished() {
    final value = _controller!.value;
    if (value.isCompleted) {
      _controller!.removeListener(_finished);
      widget.onDone();
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final query = ref.watch(videoProvider(widget.id));
    final story = query.value;
    if (story == null) return Center(child: query.hasError ? const Icon(Icons.broken_image_outlined, size: 64) : const Loading());
    _start(story);
    final controller = _controller;
    return Stack(
      fit: StackFit.expand,
      children: [
        if (story.isPhoto || isPicture(story.playbackUrl ?? story.previewUrl ?? ''))
          Image.network(story.playbackUrl ?? story.previewUrl ?? '', headers: mediaHeaders, fit: BoxFit.contain, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64))
        else if (controller != null && controller.value.isInitialized)
          Center(
            child: AspectRatio(aspectRatio: controller.value.aspectRatio, child: VideoPlayer(controller)),
          )
        else if (_failed)
          const Center(child: Icon(Icons.broken_image_outlined, size: 64))
        else
          const Center(child: Loading()),
        if (story.overlayAuthor) AuthorOverlay(story.author),
        if (story.locked)
          Align(
            alignment: Alignment.bottomCenter,
            child: Chip(
              avatar: Icon(Icons.lock_outline, size: 16, color: TidousColors.pink),
              label: Text(tr('Aperçu : contenu réservé')),
            ),
          ),
        if (controller != null && controller.value.isInitialized)
          Align(
            alignment: Alignment.bottomRight,
            child: IconButton(
              tooltip: tr('Son'),
              icon: Icon(controller.value.volume == 0 ? Icons.volume_off : Icons.volume_up, color: Colors.white),
              onPressed: () => setState(() => controller.setVolume(controller.value.volume == 0 ? 1 : 0)),
            ),
          ),
      ],
    );
  }
}
