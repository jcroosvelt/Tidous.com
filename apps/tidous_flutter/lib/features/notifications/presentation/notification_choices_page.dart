import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../../core/widgets/ui.dart';
import '../../library/presentation/common.dart';
import '../data/notifications.dart';

/// Familles coupées.
final mutedProvider = FutureProvider.autoDispose<Set<String>>((ref) async {
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/notifications/preferences')).data!;
  return (data['muted'] as List).cast<String>().toSet();
});

const _families = [
  ('publications', 'Nouveautés des chaînes suivies', 'Publications, stories et directs.'),
  ('comments', 'Commentaires et réponses', 'Sur vos publications et vos commentaires.'),
  ('likes', 'Mentions J’aime', 'Quand on aime vos publications.'),
  ('follows', 'Nouveaux fans', 'Quand un compte vous suit.'),
];

class NotificationChoicesPage extends ConsumerWidget {
  const NotificationChoicesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Choix des notifications'))),
    body: ref
        .watch(mutedProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (muted) => ListView(
            children: [
              for (final (family, title, subtitle) in _families)
                SwitchListTile(
                  title: Text(tr(title)),
                  subtitle: Text(tr(subtitle)),
                  value: !muted.contains(family),
                  onChanged: (on) async {
                    final next = on ? muted.difference({family}) : {...muted, family};
                    if (await run(context, () => ref.read(apiClientProvider).dio.put<void>('/v1/notifications/preferences', data: {'muted': next.toList()}))) {
                      ref.invalidate(mutedProvider);
                      ref.invalidate(inboxProvider);
                    }
                  },
                ),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Text(tr('Les avis sur vos paiements, vos commandes et la modération arrivent toujours.'), style: const TextStyle(color: TidousColors.muted)),
              ),
            ],
          ),
        ),
  );
}
