import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/video_repository.dart';
import 'report_sheet.dart';

/// Lecture d'une vraie vidéo, par lien signé.
class WatchPage extends ConsumerWidget {
  const WatchPage({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final signedIn = ref.watch(sessionProvider).value != null;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        actions: [IconButton(tooltip: 'Signaler', icon: const Icon(Icons.flag_outlined), onPressed: () => showReportSheet(context, id))],
      ),
      body: ref
          .watch(videoProvider(id))
          .when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (video) => ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (video.playbackUrl ?? (signedIn ? null : video.previewUrl) case final url?)
                  _Player(url, key: ValueKey(url))
                else
                  const AspectRatio(
                    aspectRatio: 16 / 9,
                    child: DemoArt(4, icon: Icons.hourglass_empty, radius: 16),
                  ),
                if (!signedIn)
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(
                      leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                      title: const Text('Ceci est un aperçu'),
                      subtitle: const Text('Connectez-vous pour voir toute la vidéo.'),
                      trailing: FilledButton(onPressed: () => context.go('/connexion'), child: const Text('Se connecter')),
                    ),
                  ),
                const SizedBox(height: 14),
                Text(video.title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Avatar(video.author),
                    const SizedBox(width: 8),
                    Text('@${video.author}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    const Spacer(),
                    Chip(label: Text(video.category)),
                  ],
                ),
                if (video.status != 'published')
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(leading: const Icon(Icons.info_outline), title: Text(video.statusLabel), subtitle: video.rejectionReason == null ? null : Text(video.rejectionReason!)),
                  ),
                if (video.description.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(video.description)),
              ],
            ),
          ),
    );
  }
}

class _Player extends StatefulWidget {
  const _Player(this.url, {super.key});
  final String url;

  @override
  State<_Player> createState() => _PlayerState();
}

class _PlayerState extends State<_Player> {
  late final _controller = VideoPlayerController.networkUrl(Uri.parse(widget.url));
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _controller.initialize().then(
      (_) {
        if (mounted) {
          setState(() {});
        }
      },
      onError: (Object _) {
        if (mounted) {
          setState(() => _failed = true);
        }
      },
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_failed || !_controller.value.isInitialized) {
      return AspectRatio(
        aspectRatio: 16 / 9,
        child: Center(child: _failed ? const Text('Lecture impossible sur cet appareil.') : const CircularProgressIndicator()),
      );
    }
    return ValueListenableBuilder(
      valueListenable: _controller,
      builder: (context, value, _) => Column(
        children: [
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 460),
            child: AspectRatio(
              aspectRatio: value.aspectRatio,
              child: Semantics(
                button: true,
                label: value.isPlaying ? 'Pause' : 'Lire',
                child: GestureDetector(
                  onTap: () => value.isPlaying ? _controller.pause() : _controller.play(),
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      VideoPlayer(_controller),
                      if (!value.isPlaying)
                        const CircleAvatar(
                          radius: 32,
                          backgroundColor: TidousColors.pink,
                          child: Icon(Icons.play_arrow, size: 36, color: Colors.white),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          VideoProgressIndicator(_controller, allowScrubbing: true, colors: const VideoProgressColors(playedColor: TidousColors.pink)),
        ],
      ),
    );
  }
}
