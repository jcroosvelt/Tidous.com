import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../social/data/social.dart';
import '../../social/presentation/comments_section.dart';
import '../../social/presentation/follow_button.dart';
import '../data/video_repository.dart';
import 'report_sheet.dart';

/// Lecture d'une vraie vidéo, par lien signé.
class WatchPage extends ConsumerWidget {
  const WatchPage({super.key, required this.id});
  final String id;

  Future<void> _download(BuildContext context, WidgetRef ref) async {
    try {
      final url = await ref.read(videoRepositoryProvider).downloadUrl(id);
      await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (e) {
      if (!context.mounted) return;
      final needsPlan = e is DioException && (e.response?.data as Map?)?['code'] == 'subscription_required';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(errorMessage(e)),
          action: needsPlan ? SnackBarAction(label: 'Voir les offres', onPressed: () => context.push('/abonnement')) : null,
        ),
      );
    }
  }

  Future<void> _react(BuildContext context, WidgetRef ref, int value) async {
    if (ref.read(sessionProvider).value == null) return context.go('/connexion');
    try {
      await ref.read(socialRepositoryProvider).react(id, value);
      ref.invalidate(videoProvider(id));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final signedIn = ref.watch(sessionProvider).value != null;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        actions: [IconButton(tooltip: 'Signaler', icon: const Icon(Icons.flag_outlined), onPressed: () => showReportSheet(context, id))],
      ),
      body: ref
          .watch(videoProvider(id))
          .when(
            skipLoadingOnReload: true,
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (video) => ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (video.isPhoto)
                  _Photo(video.playbackUrl ?? video.previewUrl)
                else if (video.playbackUrl ?? (signedIn && !video.locked ? null : video.previewUrl) case final url?)
                  _Player(url, key: ValueKey(url))
                else
                  const AspectRatio(
                    aspectRatio: 16 / 9,
                    child: DemoArt(4, icon: Icons.hourglass_empty, radius: 16),
                  ),
                if (signedIn && video.locked)
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(
                      leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                      title: Text(
                        video.access == 'paid'
                            ? 'Prix : ${money(video.priceHtg, video.priceUsd, currency)}'
                            : 'Réservé aux abonnés : ${money(video.subscriptionHtg, video.subscriptionUsd, currency)} / mois',
                      ),
                      subtitle: const Text('Le paiement n’est pas encore activé.'),
                    ),
                  ),
                if (signedIn && !video.locked && video.status == 'published')
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: OutlinedButton.icon(icon: const Icon(Icons.download), label: const Text('Télécharger'), onPressed: () => _download(context, ref)),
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
                Text('${video.views} vue${video.views > 1 ? 's' : ''} • ${video.category}', style: const TextStyle(color: TidousColors.muted)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Flexible(
                      child: TextButton(
                        style: TextButton.styleFrom(padding: EdgeInsets.zero, foregroundColor: Colors.white),
                        onPressed: () => context.push('/c/${video.author}'),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ExcludeSemantics(child: Avatar(video.author)),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Text(
                                '@${video.author}',
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const Spacer(),
                    FollowButton(video.author),
                  ],
                ),
                if (video.status == 'published')
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Row(
                      spacing: 8,
                      children: [
                        for (final (value, icon, count, tooltip) in [(1, Icons.thumb_up, video.likes, 'J’aime'), (-1, Icons.thumb_down, video.dislikes, 'Je n’aime pas')])
                          OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(backgroundColor: video.myReaction == value ? TidousColors.pink.withValues(alpha: .25) : null),
                            icon: Icon(icon, size: 18, semanticLabel: tooltip),
                            label: Text('$count'),
                            onPressed: () => _react(context, ref, video.myReaction == value ? 0 : value),
                          ),
                      ],
                    ),
                  ),
                if (video.status != 'published')
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(leading: const Icon(Icons.info_outline), title: Text(video.statusLabel), subtitle: video.rejectionReason == null ? null : Text(video.rejectionReason!)),
                  ),
                if (video.description.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(video.description)),
                if (video.status == 'published') CommentsSection(video.id, locked: video.locked),
              ],
            ),
          ),
    );
  }
}

class _Photo extends StatelessWidget {
  const _Photo(this.url);
  final String? url;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(maxHeight: 480),
    child: url == null
        ? const AspectRatio(aspectRatio: 1, child: DemoArt(4, icon: Icons.hourglass_empty, radius: 16))
        : ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Image.network(url!, fit: BoxFit.contain, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64)),
          ),
  );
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
