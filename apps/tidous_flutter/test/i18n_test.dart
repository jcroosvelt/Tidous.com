import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/core/i18n/translations.dart';

/// Noms propres affichés tels quels.
const same = {'MarieLove', 'Kesnel', 'Djenika', 'Richelieu', 'Micheline', 'Tidous'};

void main() {
  final slots = RegExp(r'\{\d\}');
  List<String> found(String text) => [for (final m in slots.allMatches(text)) m[0]!]..sort();

  test('chaque texte affiché existe en anglais, espagnol et portugais', () {
    final call = RegExp(r"\btr\(\s*'((?:\\.|[^'\\])*)'");
    final missing = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>()) {
      for (final match in call.allMatches(file.readAsStringSync())) {
        final key = match[1]!.replaceAll(r"\'", "'").replaceAll(r'\$', r'$').replaceAll(r'\n', '\n');
        if (!same.contains(key) && !translations.containsKey(key)) missing.add(key);
      }
    }
    expect(missing, isEmpty);
  });

  test('les messages du serveur sont traduits', () {
    final problem = RegExp(r'''new Problem\(\s*\d+,\s*'[a-z_]+',\s*(?:'((?:\\.|[^'\\])*)'|"([^"]*)")''');
    final missing = <String>[];
    for (final file in Directory('../../services/api/src').listSync(recursive: true).whereType<File>()) {
      for (final match in problem.allMatches(file.readAsStringSync())) {
        final key = match[1] ?? match[2]!;
        if (!translations.containsKey(key)) missing.add(key);
      }
    }
    expect(missing, isEmpty);
  });

  test('les trois traductions reprennent les mêmes emplacements', () {
    for (final MapEntry(:key, :value) in translations.entries) {
      expect(value, hasLength(3), reason: key);
      for (final text in value) {
        expect(found(text), found(key), reason: '$key → $text');
      }
    }
  });
}
