import 'dart:io';
import 'dart:typed_data';

import 'package:path_provider/path_provider.dart';

Future<String> recordingPath() async => '${(await getTemporaryDirectory()).path}/vocal.m4a';

/// Lit l'enregistrement puis l'efface du téléphone.
Future<Uint8List> takeRecording(String path) async {
  final file = File(path);
  final bytes = await file.readAsBytes();
  await file.delete();
  return bytes;
}
