import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../library/presentation/common.dart';
import '../data/addresses.dart';

/// Domaines prouvés par les créateurs : à ajouter chez l'hébergeur avant de les activer.
class AdminDomains extends ConsumerWidget {
  const AdminDomains({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final domains = ref.watch(pendingDomainsProvider).value ?? [];
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      leading: const Icon(Icons.language),
      title: Text('${tr('Noms de domaine')} (${domains.where((d) => !d.active).length})'),
      children: [
        for (final d in domains)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(d.domain),
            subtitle: Text('@${d.username}'),
            trailing: d.active
                ? const Icon(Icons.check_circle_outline)
                : FilledButton(
                    onPressed: () async {
                      if (!await confirm(context, tr('Ce domaine est-il déjà ajouté chez l’hébergeur ?'), action: tr('Activer'))) return;
                      if (!context.mounted) return;
                      await run(context, () => ref.read(addressRepositoryProvider).activate(d.creatorId));
                      ref.invalidate(pendingDomainsProvider);
                    },
                    child: Text(tr('Activer')),
                  ),
          ),
      ],
    );
  }
}
