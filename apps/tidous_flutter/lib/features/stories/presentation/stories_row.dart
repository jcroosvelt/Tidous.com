import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../video/data/video_repository.dart';
import '../data/stories.dart';

class StoriesRow extends ConsumerWidget {
  const StoriesRow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stories = ref.watch(storiesProvider).value ?? const {};
    Widget circle(String label, Widget child, VoidCallback onTap, {required bool highlight, required String semantics}) => Padding(
      padding: const EdgeInsets.only(right: 14),
      child: Semantics(
        button: true,
        label: semantics,
        excludeSemantics: true,
        onTap: onTap,
        child: InkWell(
          onTap: onTap,
          child: Column(
            children: [
              Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(shape: BoxShape.circle, gradient: highlight ? TidousColors.gradient : null, color: highlight ? null : Colors.white24),
                child: child,
              ),
              const SizedBox(height: 4),
              SizedBox(
                width: 68,
                child: Text(label, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
              ),
            ],
          ),
        ),
      ),
    );
    final creator = ref.watch(creatorProvider);
    if (!creator && stories.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 90,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          if (creator)
            circle(
              tr('Ma story'),
              const CircleAvatar(
                radius: 28,
                backgroundColor: TidousColors.surface,
                child: Icon(Icons.add, color: TidousColors.pink),
              ),
              () => context.push('/publier?story=1'),
              highlight: false,
              semantics: tr('Ajouter une story'),
            ),
          for (final MapEntry(key: author, value: items) in stories.entries)
            circle(
              author,
              Avatar(author, username: author, radius: 28),
              () => context.push('/stories/$author'),
              highlight: items.any((s) => !s.seen),
              semantics: tr('Story de {0}', [author]),
            ),
        ],
      ),
    );
  }
}
