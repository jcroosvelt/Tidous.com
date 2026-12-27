import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../data/sessions_repository.dart';

class SessionsPage extends ConsumerWidget {
  const SessionsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    String two(int n) => n.toString().padLeft(2, '0');
    String date(DateTime d) => '${two(d.day)}/${two(d.month)}/${d.year} à ${two(d.hour)}:${two(d.minute)}';

    Future<void> revoke(String id) async {
      final messenger = ScaffoldMessenger.of(context);
      try {
        await ref.read(apiClientProvider).dio.delete<void>('/v1/auth/sessions/$id');
        ref.invalidate(sessionsProvider);
      } catch (e) {
        messenger.showSnackBar(SnackBar(content: Text(errorMessage(e))));
      }
    }

    return Scaffold(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Appareils connectés'))),
      body: ref
          .watch(sessionsProvider)
          .when(
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(errorMessage(e)),
                  TextButton(onPressed: () => ref.invalidate(sessionsProvider), child: Text(tr('Réessayer'))),
                ],
              ),
            ),
            data: (items) => ListView(
              children: [
                for (final s in items)
                  ListTile(
                    leading: const Icon(Icons.devices),
                    title: Text(s.current ? tr('{0} (cet appareil)', [s.label]) : s.label),
                    subtitle: Text(tr('Connecté le {0}', [date(s.createdAt)])),
                    trailing: s.current ? null : TextButton(onPressed: () => revoke(s.id), child: Text(tr('Déconnecter'))),
                  ),
              ],
            ),
          ),
    );
  }
}
