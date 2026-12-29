import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/video/data/upload_transfer.dart';

/// Une boîte MP4 : taille, nom, contenu.
List<int> box(String name, List<int> content) {
  final size = ByteData(4)..setUint32(0, content.length + 8);
  return [...size.buffer.asUint8List(), ...latin1.encode(name), ...content];
}

void main() {
  const place = '+18.5944-072.3074/';
  final picture = List<int>.generate(300, (i) => i % 251);
  final file = Uint8List.fromList([
    ...box('ftyp', latin1.encode('isomiso2')),
    ...box('mdat', picture),
    ...box('moov', [
      ...box('mvhd', List.filled(20, 7)),
      ...box('udta', box('©xyz', latin1.encode(place))),
      ...box('trak', [...box('tkhd', List.filled(12, 3)), ...box('mdia', box('meta', latin1.encode('com.apple.quicktime.location.ISO6709$place')))]),
    ]),
    ...box('uuid', latin1.encode('<xmp>$place</xmp>')),
  ]);

  test("la position GPS ne part pas avec la vidéo, et rien d'autre ne change", () async {
    for (final step in [1, 7, 64, 100000]) {
      final chunks = Stream.fromIterable([for (var i = 0; i < file.length; i += step) Uint8List.sublistView(file, i, i + step > file.length ? file.length : i + step)]);
      final sent = [for (final part in await withoutLocation(chunks).toList()) ...part];
      expect(sent.length, file.length);
      final text = latin1.decode(sent);
      expect(text.contains('18.5944'), isFalse);
      expect(text.contains('location'), isFalse);
      expect(sent.sublist(0, 16 + 8 + picture.length), file.sublist(0, 16 + 8 + picture.length));
      expect(text.contains('tkhd'), isTrue);
    }
  });

  test('un fichier qui n’est pas un MP4 passe tel quel', () async {
    final other = Uint8List.fromList([0, 0, 0, 0, ...latin1.encode('abcdefgh')]);
    final sent = [for (final part in await withoutLocation(Stream.value(other)).toList()) ...part];
    expect(sent, other);
  });
}
