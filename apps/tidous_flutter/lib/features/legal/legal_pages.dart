import '../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import '../../core/widgets/brand.dart';
import '../../core/widgets/ui.dart';
import 'privacy_text.dart';

/// Lisible par tous, avec ou sans compte.
class PrivacyPage extends ConsumerWidget {
  const PrivacyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final language = ref.watch(languageProvider);
    final sections = privacySections[language] ?? privacySections['fr']!;
    return Scaffold(
      appBar: AppBar(
        leading: const BackOrHome(),
        title: Text(privacyTitles[language] ?? privacyTitles['fr']!, maxLines: 2, style: const TextStyle(fontSize: 18, height: 1.2)),
      ),
      body: SelectionArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 720),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(privacyDates[language] ?? privacyDates['fr']!, style: const TextStyle(color: TidousColors.muted)),
                    for (final (title, paragraphs) in sections) ...[
                      Padding(
                        padding: const EdgeInsets.only(top: 20, bottom: 6),
                        child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                      ),
                      for (final text in paragraphs)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(text, style: const TextStyle(height: 1.5)),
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

/// Lien discret vers la politique de confidentialité.
class PrivacyLink extends StatelessWidget {
  const PrivacyLink({super.key});

  @override
  Widget build(BuildContext context) => Center(
    child: TextButton(onPressed: () => context.push('/confidentialite'), child: Text(tr('Politique de confidentialité'))),
  );
}

/// Adresse inconnue dans l'application.
class NotFoundPage extends StatelessWidget {
  const NotFoundPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: 14,
            children: [
              const Brand(height: 56),
              const Text(
                '404',
                style: TextStyle(fontSize: 56, fontWeight: FontWeight.w700, color: TidousColors.pink),
              ),
              Text(
                tr('Cette page n’existe pas'),
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
              ),
              Text(tr('L’adresse est mal écrite, ou la page a été retirée.'), textAlign: TextAlign.center),
              FilledButton(onPressed: () => context.go('/'), child: Text(tr('Retour à l’accueil'))),
            ],
          ),
        ),
      ),
    ),
  );
}
