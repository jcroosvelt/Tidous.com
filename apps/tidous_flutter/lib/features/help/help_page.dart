import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import '../../core/i18n/i18n.dart';
import '../../core/network/api_error.dart';
import '../../core/widgets/loading.dart';
import '../../core/widgets/ui.dart';
import '../auth/presentation/session_provider.dart';
import '../video/data/video_repository.dart';

typedef HelpItem = ({Map<String, dynamic> question, Map<String, dynamic> answer, String? to, String? label, String? who});
typedef HelpSection = ({Map<String, dynamic> title, List<HelpItem> items});

/// Les mêmes questions que sur le site : `assets/help.json`.
List<HelpSection> readHelp(String source) => [
  for (final section in jsonDecode(source) as List)
    (
      title: section['title'] as Map<String, dynamic>,
      items: [
        for (final item in section['items'] as List)
          (question: item['q'] as Map<String, dynamic>, answer: item['a'] as Map<String, dynamic>, to: item['to'] as String?, label: item['label'] as String?, who: item['who'] as String?),
      ],
    ),
];

final helpProvider = FutureProvider<List<HelpSection>>((ref) async => readHelp(await rootBundle.loadString('assets/help.json')));

/// Lisible avec ou sans compte : une personne bloquée à la connexion en a besoin.
class HelpPage extends ConsumerWidget {
  const HelpPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final language = ref.watch(languageProvider);
    final signedIn = ref.watch(sessionProvider).value != null;
    final creator = signedIn && ref.watch(creatorProvider);
    bool reaches(String? who) => switch (who) {
      'all' => true,
      'visitor' => !signedIn,
      'viewer' => signedIn && !creator,
      'creator' => creator,
      _ => signedIn,
    };
    String text(Map<String, dynamic> values) => (values[language] ?? values['fr']) as String;

    return Scaffold(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Aide'))),
      body: ref
          .watch(helpProvider)
          .when(
            loading: () => const Center(child: Loading()),
            error: (error, _) => Center(child: Text(errorMessage(error))),
            data: (sections) => ListView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
              children: [
                Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 720),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        for (final section in sections) ...[
                          Padding(
                            padding: const EdgeInsets.only(top: 22, bottom: 2),
                            child: Text(
                              text(section.title),
                              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: TidousColors.muted),
                            ),
                          ),
                          for (final item in section.items)
                            ExpansionTile(
                              key: PageStorageKey(item.question['fr']),
                              tilePadding: EdgeInsets.zero,
                              childrenPadding: const EdgeInsets.only(bottom: 10),
                              expandedCrossAxisAlignment: CrossAxisAlignment.start,
                              expandedAlignment: Alignment.centerLeft,
                              shape: const Border(bottom: BorderSide(color: Colors.white12)),
                              collapsedShape: const Border(bottom: BorderSide(color: Colors.white12)),
                              iconColor: TidousColors.muted,
                              collapsedIconColor: TidousColors.muted,
                              textColor: Colors.white,
                              title: Text(text(item.question), style: const TextStyle(fontSize: 16)),
                              children: [
                                Text(text(item.answer), style: const TextStyle(height: 1.55)),
                                if (item.to != null && item.label != null && reaches(item.who))
                                  TextButton(
                                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                                    onPressed: () => context.push(item.to!),
                                    child: Text(tr(item.label!)),
                                  ),
                              ],
                            ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
    );
  }
}
