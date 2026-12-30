import '../../../core/widgets/loading.dart';
import '../../addresses/presentation/admin_domains.dart';
import '../../billing/presentation/admin_payouts.dart';
import '../../communication/data/communication.dart';
import '../../communication/ui/live_room_page.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/pictures.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/presentation/admin_offers.dart';
import '../../social/presentation/comments_section.dart';
import '../data/video_repository.dart';
import 'pdf_viewer.dart';
import 'report_sheet.dart';
import 'account_moderation.dart';
import 'video_tile.dart';
import 'moderation_words.dart';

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
        OutlinedButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide(kind, id, false, tr('Contenu non conforme.'))), child: Text(tr('Refuser'))),
        FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide(kind, id, true)), child: Text(tr('Valider'))),
      ],
    );

    Widget document(String label, Map<String, dynamic>? file) => TextButton.icon(
      icon: const Icon(Icons.visibility_outlined),
      label: Text(label),
      onPressed: file == null
          ? null
          : () => run(() async {
              final bytes = await ref.read(videoRepositoryProvider).document(file['id'] as String);
              if (file['mime'] == 'application/pdf') {
                final pages = await ref.read(pdfPagesProvider)(bytes);
                if (!context.mounted) return;
                if (pages != null) return showPdf(context, label, pages);
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Ce PDF ne peut pas être lu.'))));
                return;
              }
              if (!context.mounted) return;
              await showDialog<void>(
                context: context,
                builder: (context) => Dialog(child: InteractiveViewer(child: Image.memory(bytes))),
              );
            }),
    );

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(admin ? tr('Administration') : tr('Modération')),
      ),
      body: ref
          .watch(queueProvider)
          .when(
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (queue) {
              final people = (queue['performers'] as List).cast<Map<String, dynamic>>();
              final reports = (queue['reports'] as List? ?? []).cast<Map<String, dynamic>>();
              final commentReports = (queue['commentReports'] as List? ?? []).cast<Map<String, dynamic>>();
              final liveReports = (queue['liveReports'] as List? ?? []).cast<Map<String, dynamic>>();
              final pictureReports = (queue['pictureReports'] as List? ?? []).cast<Map<String, dynamic>>();
              Future<void> picture(Map<String, dynamic> r, bool approve) => run(() async {
                await ref.read(videoRepositoryProvider).decide('picture-reports', r['id'] as String, approve);
                if (approve) pictureChanged(r['author'] as String);
              });
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  if (admin) const AdminOffers(),
                  if (admin) const AdminPayouts(),
                  if (admin) const AdminDomains(),
                  if (admin)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.query_stats),
                      title: Text(tr('Finances et remboursements')),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/finances'),
                    ),
                  if (admin)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.mail_outline),
                      title: Text(tr('Messages reçus')),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/assistance'),
                    ),
                  if (admin)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.history),
                      title: Text(tr('Journal d’administration')),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/journal'),
                    ),
                  if (admin)
                    ListTile(
                      leading: const Icon(Icons.download),
                      title: Text(tr('Versions de l’application')),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/versions'),
                    ),
                  if (admin) const ModerationWords(),
                  if (liveReports.isNotEmpty) Text('${tr('Directs signalés')} (${liveReports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in liveReports)
                    Card(
                      color: TidousColors.surface,
                      child: ListTile(
                        title: Text(
                          tr(liveReasons[r['reason']] ?? ''),
                          style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                        ),
                        subtitle: Text('@${r['author']} : ${r['title']}'),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(tooltip: tr('Regarder'), icon: const Icon(Icons.visibility_outlined), onPressed: () => context.push('/direct/${r['liveId']}')),
                            IconButton(tooltip: tr('Ignorer'), icon: const Icon(Icons.check), onPressed: () => run(() => ref.read(communicationProvider).decideLive(r['id'] as String, false))),
                            IconButton(
                              tooltip: tr('Arrêter le direct'),
                              icon: const Icon(Icons.stop_circle_outlined),
                              onPressed: () => run(() => ref.read(communicationProvider).decideLive(r['id'] as String, true)),
                            ),
                          ],
                        ),
                      ),
                    ),
                  Text('${tr('Signalements')} (${reports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in reports)
                    Card(
                      color: TidousColors.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              r['reason'] == 'keyword' ? tr('Signalement automatique') : tr(reportReasons[r['reason']] ?? ''),
                              style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                            ),
                            if ((r['details'] as String).isNotEmpty)
                              Text(
                                r['reason'] == 'keyword' ? tr('Mots détectés : {0}', [(r['details'] as String).split(' : ').last]) : r['details'] as String,
                                style: const TextStyle(color: TidousColors.muted),
                              ),
                            VideoTile(Video.fromJson(r['video'] as Map<String, dynamic>)),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              spacing: 8,
                              children: [
                                OutlinedButton(
                                  onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('reports', r['id'] as String, false)),
                                  child: Text(r['reason'] == 'keyword' ? tr('Autoriser') : tr('Ignorer')),
                                ),
                                FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('reports', r['id'] as String, true)), child: Text(tr('Retirer la vidéo'))),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (pictureReports.isNotEmpty) Text('${tr('Photos signalées')} (${pictureReports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in pictureReports)
                    Card(
                      color: TidousColors.surface,
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 8,
                          children: [
                            Text(
                              tr(reportReasons[r['reason']] ?? ''),
                              style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFFFC300)),
                            ),
                            Text('@${r['author']}'),
                            AspectRatio(aspectRatio: 32 / 9, child: Picture(r['author'] as String, 'banner')),
                            Avatar(r['author'] as String, username: r['author'] as String, radius: 46),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              spacing: 8,
                              children: [
                                OutlinedButton(onPressed: () => picture(r, false), child: Text(tr('Ignorer'))),
                                FilledButton(onPressed: () => picture(r, true), child: Text(tr('Retirer les photos'))),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (commentReports.isNotEmpty) Text('${tr('Commentaires signalés')} (${commentReports.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  for (final r in commentReports)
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
                            Text('@${r['author']} : ${r['body']}'),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              spacing: 8,
                              children: [
                                OutlinedButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('comment-reports', r['id'] as String, false)), child: Text(tr('Ignorer'))),
                                FilledButton(onPressed: () => run(() => ref.read(videoRepositoryProvider).decide('comment-reports', r['id'] as String, true)), child: Text(tr('Retirer'))),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  MessageReports((queue['messageReports'] as List? ?? []).cast<Map<String, dynamic>>(), admin: admin),
                  if (admin) const SuspendedAccounts(),
                  const SizedBox(height: 20),
                  if (admin) ...[
                    Text('${tr('Personnes à vérifier')} (${people.length})', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    for (final p in people)
                      Card(
                        color: TidousColors.surface,
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${p['legalName']}${p['isSelf'] == true ? ' (créateur)' : ''}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              Text(tr('Né(e) le {0}', [(p['dateOfBirth'] as String).split('-').reversed.join('/')]), style: const TextStyle(color: TidousColors.muted)),
                              document(tr('Pièce d’identité'), p['identity'] as Map<String, dynamic>?),
                              decision('performers', p['id'] as String),
                            ],
                          ),
                        ),
                      ),
                    const SizedBox(height: 20),
                  ],
                ],
              );
            },
          ),
    );
  }
}
