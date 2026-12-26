import 'dart:io';

import 'package:dio/dio.dart';
import 'package:path_provider/path_provider.dart';
import 'package:photo_manager/photo_manager.dart';

/// Télécharge dans l'application puis range le fichier dans la galerie du téléphone.
Future<void> saveToDevice(String url, {required bool photo}) async {
  final name = 'tidous_${DateTime.now().millisecondsSinceEpoch}.${photo ? 'jpg' : 'mp4'}';
  final file = File('${(await getTemporaryDirectory()).path}/$name');
  try {
    await Dio().download(url, file.path);
    await PhotoManager.requestPermissionExtend();
    photo ? await PhotoManager.editor.saveImageWithPath(file.path, title: name) : await PhotoManager.editor.saveVideo(file, title: name);
  } finally {
    if (await file.exists()) await file.delete();
  }
}
