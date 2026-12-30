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
        ? const NoImage(icon: Icons.hourglass_empty)
        : Image.network(
            video.thumbnailUrl!,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => const NoImage(icon: Icons.broken_image_outlined),
          ),
  );
}

class VideoTile extends StatelessWidget {
  const VideoTile(this.video, {super.key, this.showStatus = false});
  final Video video;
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
    onTap: () => context.push('/video/${video.id}'),
  );
}
