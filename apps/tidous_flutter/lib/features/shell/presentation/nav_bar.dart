import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/reel_icon.dart';
import '../../auth/presentation/session_provider.dart';
import '../../notifications/data/notifications.dart';
import '../../video/data/video_repository.dart';

/// Barre du bas : Accueil, Explorer, créer, Messages, Profil.
class TidousNavBar extends ConsumerWidget {
  const TidousNavBar({super.key, this.current});
  final String? current;

  Widget _tab(BuildContext context, String path, String label, ReelGlyph glyph, {int badge = 0}) {
    final active = current == path;
    final color = active ? Colors.white : TidousColors.muted;
    return Expanded(
      child: InkWell(
        onTap: () => context.go(path),
        child: Semantics(
          button: true,
          selected: active,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: 3,
            children: [
              Badge(
                isLabelVisible: badge > 0,
                label: Text('$badge'),
                backgroundColor: TidousColors.pink,
                child: ReelIcon(glyph, size: 26, color: color, shadow: false),
              ),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: color, fontSize: 11, fontWeight: active ? FontWeight.w700 : FontWeight.w500),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final inbox = ref.watch(sessionProvider).value == null ? null : ref.watch(inboxProvider).value;
    return Material(
      color: TidousColors.surface,
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 66,
          child: Row(
            children: [
              _tab(context, '/', tr('Accueil'), ReelGlyph.home),
              _tab(context, '/explorer', tr('Explorer'), ReelGlyph.explore),
              // Seuls les créateurs publient.
              if (ref.watch(creatorProvider))
                Expanded(
                  child: Center(
                    child: Tooltip(
                      message: tr('Publier'),
                      child: Semantics(
                        button: true,
                        label: tr('Publier'),
                        child: GestureDetector(
                          onTap: () => context.push('/publier'),
                          child: Container(
                            width: 46,
                            height: 34,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: TidousColors.pinkDeep, borderRadius: BorderRadius.circular(12)),
                            child: const ReelIcon(ReelGlyph.plus, size: 22, shadow: false),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              _tab(context, '/messages', tr('Messages'), ReelGlyph.mail, badge: (inbox?.unreadMessages ?? 0) + (inbox?.unread ?? 0)),
              _tab(context, '/chaine', tr('Profil'), ReelGlyph.user),
            ],
          ),
        ),
      ),
    );
  }
}
