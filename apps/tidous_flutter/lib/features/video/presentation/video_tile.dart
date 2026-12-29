import '../../../core/i18n/i18n.dart';

import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../data/video_repository.dart';

class VideoThumbnail extends StatelessWidget {
  const VideoThumbnail(this.video, {super.key, this.radius = 12});
  final Video video;
  final double radius;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: video.thumbnailUrl == null
        ? const DemoArt(3, icon: Icons.hourglass_empty)
        : Image.network(
            video.thumbnailUrl!,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => const DemoArt(3, icon: Icons.broken_image_outlined),
          ),
  );
}

class VideoTile extends StatelessWidget {
  const VideoTile(this.video, {super.key, this.showStatus = false, this.playlist});
  final Video video;

  /// Liste en cours de lecture.
  final String? playlist;
  final bool showStatus;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: const EdgeInsets.symmetric(vertical: 4),
    leading: SizedBox(width: 104, height: 60, child: VideoThumbnail(video)),
    title: Text(
      video.groupCount > 1 ? '${video.title} (+${video.groupCount - 1})' : video.title,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: const TextStyle(fontWeight: FontWeight.w700),
    ),
    subtitle: Text(
      [
        showStatus ? video.statusLabel : '@${video.author}',
        if (video.isStory) tr('Story'),
        video.isPhoto ? tr('Photo') : video.durationLabel,
        if (video.access != 'free') video.accessLabel,
      ].join(' • '),
      style: TextStyle(color: showStatus && video.status != 'published' ? const Color(0xFFFFC300) : TidousColors.muted, fontSize: 12),
    ),
    trailing: video.locked ? const Icon(Icons.lock_outline, size: 18, color: TidousColors.pink) : null,
    onTap: () => context.push(playlist == null ? '/video/${video.id}' : '/video/${video.id}?liste=$playlist'),
  );
}

/// Grande vignette avec le titre dessous, pour les grilles à deux colonnes.
class VideoCard extends StatelessWidget {
  const VideoCard(this.video, {super.key});
  final Video video;

  Widget _badge(Widget child) => DecoratedBox(
    decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.65), borderRadius: BorderRadius.circular(6)),
    child: Padding(padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2), child: child),
  );

  @override
  Widget build(BuildContext context) => InkWell(
    borderRadius: BorderRadius.circular(12),
    onTap: () => context.push('/video/${video.id}'),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AspectRatio(
          aspectRatio: 16 / 10,
          child: Stack(
            fit: StackFit.expand,
            children: [
              VideoThumbnail(video),
              Positioned(
                right: 6,
                bottom: 6,
                child: _badge(
                  Text(
                    video.isPhoto ? (video.groupCount > 1 ? tr('{0} photos', [video.groupCount]) : tr('Photo')) : video.durationLabel,
                    style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              if (video.locked) Positioned(left: 6, top: 6, child: _badge(const Icon(Icons.lock_outline, size: 14, color: TidousColors.pink))),
            ],
          ),
        ),
        const SizedBox(height: 6),
        Text(
          video.title,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, height: 1.25),
        ),
        const SizedBox(height: 2),
        Text(
          ['@${video.author}', if (video.access != 'free') video.accessLabel].join(' • '),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(color: TidousColors.muted, fontSize: 11),
        ),
      ],
    ),
  );
}
