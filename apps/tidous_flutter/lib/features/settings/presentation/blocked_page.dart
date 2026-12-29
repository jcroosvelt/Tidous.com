import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../../core/widgets/ui.dart';
import '../../library/presentation/common.dart';

typedef BlockedAccount = ({String id, String username, String displayName});

final blockedProvider = FutureProvider.autoDispose<List<BlockedAccount>>((ref) async {
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/users/blocked')).data!;
  return [for (final item in data['items'] as List) (id: item['id'] as String, username: item['username'] as String, displayName: item['displayName'] as String)];
});

/// Les comptes que l'on a bloqués : leur chaîne étant cachée, on les débloque d'ici.
class BlockedPage extends ConsumerWidget {
  const BlockedPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Comptes bloqués'))),
    body: ref
        .watch(blockedProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (items) => items.isEmpty
              ? Center(child: Text(tr('Vous n’avez bloqué personne.')))
              : ListView(
                  children: [
                    for (final account in items)
                      ListTile(
                        leading: Avatar(account.displayName, username: account.username),
                        title: Text(account.displayName),
                        subtitle: Text('@${account.username}'),
                        trailing: OutlinedButton(
                          onPressed: () async {
                            if (await run(context, () => ref.read(apiClientProvider).dio.delete<void>('/v1/users/${account.id}/block'))) ref.invalidate(blockedProvider);
                          },
                          child: Text(tr('Débloquer')),
                        ),
                      ),
                  ],
                ),
        ),
  );
}
