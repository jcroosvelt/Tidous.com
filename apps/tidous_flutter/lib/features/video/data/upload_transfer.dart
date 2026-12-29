import 'dart:async';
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
  // La position GPS enregistrée par le téléphone ne doit pas partir avec la vidéo.
  Stream<Uint8List> content() => mime == 'video/webm' ? open() : withoutLocation(open());
  final created = await dio.post<void>(endpoint, options: Options(headers: {...headers, 'Upload-Length': '$size', 'Upload-Metadata': 'filetype ${base64of(mime)},title ${base64of('tidous')}'}));
  final location = created.headers.value('location');
  if (location == null) throw DioException(requestOptions: created.requestOptions);
  final url = Uri.parse(endpoint).resolve(location).toString();
  var offset = 0;
  var failures = 0;
  while (offset < size) {
    try {
      final sent = await dio.patch<void>(
        url,
        data: _from(content(), offset),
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

/// Boîtes d'un MP4 qui décrivent le fichier sans servir à le lire : position GPS, modèle du téléphone.
const _private = {'udta', 'meta', 'uuid'};
const _free = [0x66, 0x72, 0x65, 0x65];

String _name(Uint8List b, int at) => String.fromCharCodes(b, at + 4, at + 8);

int _uint64(ByteData data, int at) => data.getUint32(at) * 4294967296 + data.getUint32(at + 4);

/// Vide, sur place, les boîtes privées contenues entre [from] et [end].
void _clean(Uint8List b, int from, int end) {
  var at = from;
  while (at + 8 <= end) {
    final data = ByteData.sublistView(b, at);
    var size = data.getUint32(0);
    var head = 8;
    if (size == 1) {
      if (at + 16 > end) return;
      size = _uint64(data, 8);
      head = 16;
    } else if (size == 0) {
      size = end - at;
    }
    if (size < head || at + size > end) return;
    final name = _name(b, at);
    if (_private.contains(name)) {
      b.setRange(at + 4, at + 8, _free);
      b.fillRange(at + head, at + size, 0);
    } else if (name == 'trak' || name == 'mdia') {
      _clean(b, at + head, at + size);
    }
    at += size;
  }
}

/// La même vidéo MP4 ou MOV, sans le lieu du tournage, à la même taille. Seules les descriptions sont
/// gardées en mémoire : l'image et le son passent au fur et à mesure.
Stream<Uint8List> withoutLocation(Stream<Uint8List> source) async* {
  final input = StreamIterator(source);
  var rest = Uint8List(0);
  // Les octets suivants, au plus [max] ; rien à la fin du fichier.
  Future<Uint8List> next(int max) async {
    while (rest.isEmpty) {
      if (!await input.moveNext()) return rest;
      rest = input.current;
    }
    final count = rest.length < max ? rest.length : max;
    final out = Uint8List.sublistView(rest, 0, count);
    rest = Uint8List.sublistView(rest, count);
    return out;
  }

  Future<Uint8List> exactly(int count) async {
    final out = BytesBuilder();
    while (out.length < count) {
      final part = await next(count - out.length);
      if (part.isEmpty) break;
      out.add(part);
    }
    return out.takeBytes();
  }

  // Tout ce qui reste, sans le lire.
  const all = 1 << 30;
  try {
    while (true) {
      var header = await exactly(8);
      if (header.length < 8) {
        if (header.isNotEmpty) yield header;
        return;
      }
      var size = ByteData.sublistView(header).getUint32(0);
      if (size == 1) {
        final large = await exactly(8);
        header = Uint8List.fromList([...header, ...large]);
        size = large.length == 8 ? _uint64(ByteData.sublistView(large), 0) : 0;
      }
      if (size < header.length) {
        // « Jusqu'à la fin » (ou illisible) : le reste part tel quel.
        yield header;
        for (var part = await next(all); part.isNotEmpty; part = await next(all)) {
          yield part;
        }
        return;
      }
      final name = _name(header, 0);
      var body = size - header.length;
      if (name == 'moov') {
        final moov = Uint8List.fromList(await exactly(body));
        _clean(moov, 0, moov.length);
        yield header;
        yield moov;
        continue;
      }
      final private = _private.contains(name);
      if (private) header.setRange(4, 8, _free);
      yield header;
      while (body > 0) {
        final part = await next(body);
        if (part.isEmpty) return;
        body -= part.length;
        yield private ? Uint8List(part.length) : part;
      }
    }
  } finally {
    await input.cancel();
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

Uint8List _jpeg((ByteBuffer, int, int) image) => img.encodeJpg(img.Image.fromBytes(width: image.$2, height: image.$3, bytes: image.$1, numChannels: 4, order: img.ChannelOrder.rgba), quality: 90);
