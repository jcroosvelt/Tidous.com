import 'dart:io';

import 'package:cryptography/cryptography.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';

import '../../core/network/api_client.dart';

/// Une version publiée par l'administration.
class Release {
  const Release({required this.id, required this.versionCode, required this.versionName, required this.size, required this.sha256, required this.notes, required this.url, this.pending = false});

  factory Release.fromJson(Map<String, dynamic> json) => Release(
    id: json['id'] as String,
    versionCode: json['versionCode'] as int,
    versionName: json['versionName'] as String,
    size: json['size'] as int,
    sha256: json['sha256'] as String? ?? '',
    notes: json['notes'] as String? ?? '',
    url: json['url'] as String,
    pending: json['publishedAt'] == null,
  );

  final String id, versionName, sha256, notes, url;
  final int versionCode, size;

  /// Déposée, pas encore sur GitHub.
  final bool pending;

  String get megabytes => '${(size / 1000000).round()} Mo';
}

/// Ce qu'Android sait faire, et que Dart lui demande.
class Installer {
  const Installer();
  static const _channel = MethodChannel('tidous/update');

  bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
  Future<int> versionCode() async => await _channel.invokeMethod<int>('versionCode') ?? 0;
  Future<bool> allowed() async => await _channel.invokeMethod<bool>('allowed') ?? false;
  Future<void> allow() => _channel.invokeMethod('allow');
  Future<void> install(String path) => _channel.invokeMethod('install', path);
}

final installerProvider = Provider((ref) => const Installer());

/// La version à proposer : null si l'application est à jour, ou ailleurs que sur Android.
final updateProvider = FutureProvider<Release?>((ref) async {
  final installer = ref.watch(installerProvider);
  if (!installer.supported) return null;
  try {
    final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/app/release');
    final data = res.data?['release'] as Map<String, dynamic>?;
    if (data == null) return null;
    final release = Release.fromJson(data);
    return release.versionCode > await installer.versionCode() ? release : null;
  } on DioException {
    return null; // La proposition reviendra à la prochaine ouverture.
  } on PlatformException {
    return null;
  }
});

/// Télécharge le fichier dans l'espace privé de l'application et vérifie qu'il est intact.
Future<String> downloadRelease(Release release, void Function(double) onProgress) async {
  final folder = Directory('${(await getTemporaryDirectory()).path}/update');
  if (folder.existsSync()) folder.deleteSync(recursive: true);
  folder.createSync(recursive: true);
  final file = File('${folder.path}/Tidous.apk');
  // Un client à part : ce qui identifie le compte ne part pas vers GitHub.
  await Dio().download(release.url, file.path, onReceiveProgress: (received, _) => onProgress((received / release.size).clamp(0, 1)));
  final hash = Sha256().newHashSink();
  await for (final chunk in file.openRead()) {
    hash.add(chunk);
  }
  hash.close();
  final digest = (await hash.hash()).bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  if (digest != release.sha256) {
    file.deleteSync();
    throw const FileSystemException('fichier abîmé');
  }
  return file.path;
}
