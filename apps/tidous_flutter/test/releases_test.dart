import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/updates/releases_page.dart';

void main() {
  test('le fichier est découpé en morceaux égaux, sans rien perdre', () async {
    final parts = await inParts(Stream.fromIterable([[1, 2, 3], [4], [5, 6, 7, 8, 9]]), 4).toList();
    expect(parts, [[1, 2, 3, 4], [5, 6, 7, 8], [9]]);
  });
}
