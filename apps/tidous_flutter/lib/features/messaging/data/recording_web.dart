import 'dart:typed_data';

import 'package:dio/dio.dart';

/// Le navigateur garde l'enregistrement en mémoire.
Future<String> recordingPath() async => '';

Future<Uint8List> takeRecording(String path) async => Uint8List.fromList((await Dio().get<List<int>>(path, options: Options(responseType: ResponseType.bytes))).data!);
