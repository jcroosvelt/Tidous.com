import 'dart:js_interop';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:web/web.dart' as web;

/// Le fichier est reçu par la page puis remis au navigateur, qui reste sur Tidous.
Future<void> saveToDevice(String url, {required bool photo}) async {
  final bytes = (await Dio().get<List<int>>(url, options: Options(responseType: ResponseType.bytes))).data!;
  final blob = web.Blob([Uint8List.fromList(bytes).toJS].toJS, web.BlobPropertyBag(type: photo ? 'image/jpeg' : 'video/mp4'));
  final link = web.URL.createObjectURL(blob);
  web.HTMLAnchorElement()
    ..href = link
    ..download = 'tidous.${photo ? 'jpg' : 'mp4'}'
    ..click();
  web.URL.revokeObjectURL(link);
}
