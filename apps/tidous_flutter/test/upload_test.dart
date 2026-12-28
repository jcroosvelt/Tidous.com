import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/video/data/upload_transfer.dart';
import 'package:tidous_flutter/features/video/data/video_repository.dart';

void main() {
  test('envoi direct : reprend là où le service en est, sans rien perdre ni répéter', () async {
    final received = <int>[];
    final seen = <String?>[];
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    var patches = 0;
    server.listen((request) async {
      final body = [for (final chunk in await request.toList()) ...chunk];
      seen.add(request.headers.value('authorization'));
      if (request.method == 'POST') {
        request.response
          ..statusCode = 201
          ..headers.set('location', '/tus/1');
      } else if (request.method == 'PATCH') {
        expect(int.parse(request.headers.value('upload-offset')!), received.length);
        // Le premier envoi n'est gardé qu'en partie, comme après une coupure.
        received.addAll(++patches == 1 ? body.take(5) : body);
        request.response
          ..statusCode = 204
          ..headers.set('upload-offset', '${received.length}');
      }
      await request.response.close();
    });
    final parts = [
      Uint8List.fromList([1, 2, 3]),
      Uint8List.fromList([4, 5, 6, 7]),
      Uint8List.fromList([8, 9]),
    ];
    final progress = <double>[];
    await tusUpload(
      Dio(),
      {'endpoint': 'http://127.0.0.1:${server.port}/tusupload', 'headers': {'VideoId': '1'}},
      () => Stream.fromIterable(parts),
      9,
      'video/mp4',
      onProgress: progress.add,
    );
    await server.close();
    expect(received, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(patches, 2);
    expect(progress.last, 1);
    // Le jeton de connexion de Tidous ne part jamais vers le service vidéo.
    expect(seen, everyElement(isNull));
  });

  test('adresses : une image est reconnue, et un nouveau lien signé reste le même média', () {
    expect(isPicture('https://v.b-cdn.net/a/preview.webp?token=x&expires=1'), isTrue);
    expect(isPicture('https://v.b-cdn.net/bcdn_token=x&expires=1/a/playlist.m3u8'), isFalse);
    expect(sameMedia('https://v.b-cdn.net/bcdn_token=a&token_path=%2Fa%2F&expires=1/a/playlist.m3u8'), sameMedia('https://v.b-cdn.net/bcdn_token=b&token_path=%2Fa%2F&expires=2/a/playlist.m3u8'));
    expect(sameMedia('http://x/v1/media?key=media%2Fa%2Fvideo.mp4&exp=1&sig=a'), sameMedia('http://x/v1/media?key=media%2Fa%2Fvideo.mp4&exp=2&sig=b'));
    expect(sameMedia('http://x/v1/media?key=media%2Fa%2Fvideo.mp4&exp=1'), isNot(sameMedia('http://x/v1/media?key=media%2Fa%2Fapercu.mp4&exp=1')));
  });
}
