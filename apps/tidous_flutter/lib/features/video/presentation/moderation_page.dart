import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/presentation/admin_offers.dart';
import '../../social/presentation/comments_section.dart';
import '../data/video_repository.dart';
import 'report_sheet.dart';
import 'video_tile.dart';

/// Réservé aux modérateurs : le serveur vérifie le rôle à chaque appel.
class ModerationPage extends ConsumerWidget {
  const ModerationPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final admin = ref.watch(sessionProvider).value?.isAdmin ?? false;
    Future<void> run(Future<void> Function() action) async {
      try {
        await action();
      } catch (e) {
        if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
      }
      ref.invalidate(queueProvider);
    }

    Widget decision(String kind, String id) => Row(
      mainAxisAlignment: MainAxisAlignment.end,
      spacing: 8,
      children: [
        OutlinedButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide(kind, id, false, 'Contenu non conforme.')), child: const Text('Refuser')),
        FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide(kind, id, true)), child: const Text('Valider')),
      ],
    );

    Widget document(String label, Map<String, dynamic>? file) => TextButton.icon(
      icon: const Icon(Icons.visibility_outlined),
      label: Text(label),
      onPressed: file == null
          ? null
          : () => run(() async {
              final bytes = await ref.read(videoRepositoryProvider).document(file['id'] as String);
              if (!context.mounted) return;
              await showDialog<void>(
                context: context,
                builder: (context) => Dialog(
                  child: file['mime'] == 'application/pdf'
                      ? const Padding(padding: EdgeInsets.all(24), child: Text('Document PDF : l’aperçu n’est pas encore disponible.'))
                      : InteractiveViewer(child: Image.memory(bytes)),
                ),
              );
            }),
    );

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(admin ? 'Administration' : 'Modération'),
      ),
      body: ref
          .watch(queueProvider)
          .when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (queue) {
              final people = (queue['performers'] as List).cast<Map<String, dynamic>>();
              final videos = [for (final v in queue['videos'] as List) Video.fromJson(v as Map<String, dynamic>)];
              final reports = (queue['reports'] as List? ?? []).cast<Map<String, dynamic>>();
              final commentReports = (queue['commentReports'] as List? ?? []).cast<Map<String, dynamic>>();
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (admin) const AdminOffers(),
                  Text('Signalements (${reports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in reports)
                    Card(
                      color: TidousColors.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              reportReasons[r['reason']] ?? '',
                              style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                            ),
                            if ((r['details'] as String).isNotEmpty) Text(r['details'] as String, style: const TextStyle(color: TidousColors.muted)),
                            VideoTile(Video.fromJson(r['video'] as Map<String, dynamic>)),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              spacing: 8,
                              children: [
                                OutlinedButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('reports', r['id'] as String, false)), child: const Text('Ignorer')),
                                FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('reports', r['id'] as String, true)), child: const Text('Retirer la vidéo')),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (commentReports.isNotEmpty) Text('Commentaires signalés (${commentReports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in commentReports)
                    Card(
                      color: TidousColors.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              commentReasons[r['reason']] ?? '',
                              style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                            ),
                            Text('@${r['author']} : ${r['body']}'),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              spacing: 8,
                              children: [
                                OutlinedButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('comment-reports', r['id'] as String, false)), child: const Text('Ignorer')),
                                FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('comment-reports', r['id'] as String, true)), child: const Text('Retirer')),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 20),
                  if (admin) ...[
                    Text('Personnes à vérifier (${people.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    for (final p in people)
                      Card(
                        color: TidousColors.surface,
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${p['legalName']}${p['isSelf'] == true ? ' (créateur)' : ''}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              Text('Né(e) le ${(p['dateOfBirth'] as String).split('-').reversed.join('/')}', style: const TextStyle(color: TidousColors.muted)),
                              document('Pièce d’identité', p['identity'] as Map<String, dynamic>?),
                              decision('performers', p['id'] as String),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 20),
                  ],
                  Text('Vidéos à valider (${videos.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final v in videos)
                    Card(
                      color: TidousColors.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            VideoTile(v),
                            Text(
                              v.performers.isEmpty
                                  ? 'Déclaré : personne n’apparaît.'
                                  : 'Personnes : ${v.performers.map((p) => '${p.name} (${p.status == 'verified' ? 'vérifiée' : 'à vérifier'})').join(', ')}',
                              style: const TextStyle(color: TidousColors.muted),
                            ),
                            const SizedBox(height: 8),
                            decision('videos', v.id),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
    );
  }
}
