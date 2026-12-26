import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';
import '../../library/presentation/common.dart';
import '../../social/presentation/comments_section.dart';
import '../data/video_repository.dart';

final suspendedProvider = FutureProvider.autoDispose((ref) async {
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/admin/suspended')).data!;
  return [for (final item in data['items'] as List) (item as Map<String, dynamic>)['username'] as String];
});

/// Messages signalés : le texte montré est celui que la personne a choisi de joindre.
class MessageReports extends ConsumerWidget {
  const MessageReports(this.reports, {super.key, required this.admin});
  final List<Map<String, dynamic>> reports;
  final bool admin;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Future<void> decide(String id, bool approve, {bool suspend = false}) async {
      if (suspend && !await confirm(context, tr('Suspendre ce compte ? Il ne pourra plus se connecter.'), action: tr('Suspendre le compte'))) return;
      if (!context.mounted) return;
      await run(context, () => ref.read(apiClientProvider).dio.post<void>('/v1/moderation/message-reports/$id', data: {'approve': approve, if (suspend) 'suspend': true}));
      ref.invalidate(queueProvider);
      ref.invalidate(suspendedProvider);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (reports.isNotEmpty) Text('${tr('Messages signalés')} (${reports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        for (final r in reports)
          Card(
            color: TidousColors.surface,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    tr(commentReasons[r['reason']] ?? ''),
                    style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                  ),
                  Text('@${r['author']} : ${r['excerpt']}'),
                  Text(tr('Texte joint par la personne qui signale ; le serveur ne peut pas le vérifier.'), style: const TextStyle(color: TidousColors.muted, fontSize: 11)),
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: 8,
                    children: [
                      OutlinedButton(onPressed: () => decide(r['id'] as String, false), child: Text(tr('Ignorer'))),
                      OutlinedButton(onPressed: () => decide(r['id'] as String, true), child: Text(tr('Fondé'))),
                      if (admin) FilledButton(onPressed: () => decide(r['id'] as String, true, suspend: true), child: Text(tr('Suspendre le compte'))),
                    ],
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Comptes suspendus, à rétablir si besoin (administrateur).
class SuspendedAccounts extends ConsumerWidget {
  const SuspendedAccounts({super.key});

  Future<void> _suspend(BuildContext context, WidgetRef ref) async {
    final name = TextEditingController(), reason = TextEditingController();
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Suspendre un compte')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          spacing: 8,
          children: [
            TextField(
              controller: name,
              decoration: InputDecoration(labelText: tr('Pseudo')),
            ),
            TextField(
              controller: reason,
              decoration: InputDecoration(labelText: tr('Motif')),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Fermer'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Suspendre le compte'))),
        ],
      ),
    );
    if (sure != true || !context.mounted) return;
    await run(context, () => ref.read(apiClientProvider).dio.post<void>('/v1/admin/accounts/${Uri.encodeComponent(name.text.trim().replaceFirst('@', ''))}/suspend', data: {'reason': reason.text.trim()}));
    ref.invalidate(suspendedProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => ExpansionTile(
    tilePadding: EdgeInsets.zero,
    leading: const Icon(Icons.person_off_outlined),
    title: Text(tr('Comptes suspendus')),
    children: [
      for (final username in ref.watch(suspendedProvider).value ?? const <String>[])
        ListTile(
          title: Text('@$username'),
          trailing: TextButton(
            onPressed: () async {
              await run(context, () => ref.read(apiClientProvider).dio.post<void>('/v1/admin/accounts/$username/restore'));
              ref.invalidate(suspendedProvider);
            },
            child: Text(tr('Rétablir')),
          ),
        ),
      OutlinedButton(onPressed: () => _suspend(context, ref), child: Text(tr('Suspendre un compte'))),
    ],
  );
}
