import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/help/help_page.dart';

void main() {
  test('chaque question existe dans les quatre langues et mène à une page connue', () {
    final sections = readHelp(File('assets/help.json').readAsStringSync());
    final router = File('lib/app/router/app_router.dart').readAsStringSync();
    final translations = File('lib/core/i18n/translations.dart').readAsStringSync();
    expect(sections, isNotEmpty);
    for (final section in sections) {
      for (final language in ['fr', 'en', 'es', 'pt']) {
        expect(section.title[language], isA<String>());
        for (final item in section.items) {
          expect(item.question[language], isA<String>(), reason: '${item.question['fr']} ($language)');
          expect(item.answer[language], isA<String>(), reason: '${item.question['fr']} ($language)');
        }
      }
      for (final item in section.items.where((i) => i.to != null)) {
        expect(router, contains("path: '${item.to}'"));
        expect(translations, contains("'${item.label}': ["), reason: item.label);
      }
    }
  });
}
