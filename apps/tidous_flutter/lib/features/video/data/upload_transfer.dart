import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;

/// Envoi direct au service vidéo (protocole TUS 1.0.0) : coupé par le réseau, il reprend où il s'est arrêté.
/// [dio] est volontairement distinct de celui de l'API : le jeton de connexion ne doit pas partir ailleurs.
Future<void> tusUpload(Dio dio, Map<String, dynamic> target, Stream<Uint8List> Function() open, int size, String mime, {void Function(double)? onProgress}) async {
  final endpoint = target['endpoint'] as String;
  final headers = <String, String>{...(target['headers'] as Map).cast<String, String>(), 'Tus-Resumable': '1.0.0'};
  String base64of(String value) => base64.encode(utf8.encode(value));
  final created = await dio.post<void>(
    endpoint,
    options: Options(headers: {...headers, 'Upload-Length': '$size', 'Upload-Metadata': 'filetype ${base64of(mime)},title ${base64of('tidous')}'}),
  );
  final location = created.headers.value('location');
  if (location == null) throw DioException(requestOptions: created.requestOptions);
  final url = Uri.parse(endpoint).resolve(location).toString();
  var offset = 0;
  var failures = 0;
  while (offset < size) {
    try {
      final sent = await dio.patch<void>(
        url,
        data: _from(open(), offset),
        options: Options(contentType: 'application/offset+octet-stream', headers: {...headers, 'Upload-Offset': '$offset', if (!kIsWeb) Headers.contentLengthHeader: size - offset}),
        onSendProgress: (done, _) => onProgress?.call((offset + done) / size),
      );
      final next = int.tryParse(sent.headers.value('upload-offset') ?? '') ?? offset;
      if (next <= offset) throw DioException(requestOptions: sent.requestOptions);
      offset = next;
      failures = 0;
    } on DioException {
      if (++failures > 5) rethrow;
      await Future<void>.delayed(Duration(seconds: failures * 2));
      try {
        final known = await dio.head<void>(url, options: Options(headers: headers));
        offset = int.tryParse(known.headers.value('upload-offset') ?? '') ?? offset;
      } on DioException {
        // Réseau encore coupé : on réessaie au même endroit.
      }
    }
  }
}

/// Le contenu à partir de l'octet [offset].
Stream<Uint8List> _from(Stream<Uint8List> source, int offset) async* {
  var skip = offset;
  await for (final chunk in source) {
    if (skip >= chunk.length) {
      skip -= chunk.length;
      continue;
    }
    yield skip > 0 ? Uint8List.sublistView(chunk, skip) : chunk;
    skip = 0;
  }
}

/// Une image plus petite que ce seuil part telle quelle.
const shrinkAbove = 1536 * 1024;

/// Réduit une photo à [max] pixels et la convertit en JPEG ; null si elle ne se lit pas.
Future<Uint8List?> shrinkImage(Uint8List bytes, int max) async {
  try {
    final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    final codec = await ui.instantiateImageCodecWithSize(
      buffer,
      getTargetSize: (width, height) => width <= max && height <= max
          ? const ui.TargetImageSize()
          : width >= height
          ? ui.TargetImageSize(width: max)
          : ui.TargetImageSize(height: max),
    );
    final frame = (await codec.getNextFrame()).image;
    final raw = await frame.toByteData();
    final size = (frame.width, frame.height);
    frame.dispose();
    codec.dispose();
    if (raw == null) return null;
    return await compute(_jpeg, (raw.buffer, size.$1, size.$2));
  } catch (_) {
    return null;
  }
}

Uint8List _jpeg((ByteBuffer, int, int) image) =>
    img.encodeJpg(img.Image.fromBytes(width: image.$2, height: image.$3, bytes: image.$1, numChannels: 4, order: img.ChannelOrder.rgba), quality: 90);
