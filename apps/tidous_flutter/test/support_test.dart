import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/support/support_page.dart';

void main() {
  test('les sujets sont les mêmes dans l’application, sur le site et sur le serveur', () {
    final server = File('../../services/api/src/modules/support/support.controller.ts').readAsStringSync();
    final site = File('../tidous_web/src/pages/contact.tsx').readAsStringSync();
    final translations = File('lib/core/i18n/translations.dart').readAsStringSync();
    for (final entry in supportSubjects.entries) {
      expect(server, contains("'${entry.key}'"));
      expect(site, contains("${entry.key}: '${entry.value}'"));
      expect(translations, contains("'${entry.value}': ["), reason: entry.value);
    }
  });
}
