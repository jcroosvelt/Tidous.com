import '../../../core/i18n/i18n.dart';

import 'dart:async';
import 'dart:math';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/app_config.dart';
import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import 'upload_transfer.dart';

/// Les vidéos de l'hébergeur vidéo ont une adresse complète ; le reste vient de l'API.
String mediaAddress(String path) => path.startsWith('https://') ? path : '$apiUrl$path';

/// Une image (aperçu animé d'une vidéo comprise), à afficher plutôt qu'à lire.
bool isPicture(String url) => RegExp(r'\.(jpe?g|png|webp)$', caseSensitive: false).hasMatch(Uri.parse(url).path);

/// Le même média sous un nouveau lien signé : le lecteur ne doit pas repartir du début.
String sameMedia(String url) => url.replaceAll(RegExp(r'/bcdn_token=[^/]+'), '').replaceAll(RegExp(r'[?&](sig|exp|u|token|expires)=[^&]*'), '');

class PickedFile {
  const PickedFile(this.name, this.size, this.open, {this.thumbnail, this.seconds});

  /// Durée d'une vidéo choisie dans la galerie, quand elle est connue.
  final int? seconds;

  /// Petite image pour la galerie, quand il y en a une.
  final Future<Uint8List?> Function()? thumbnail;
  final String name;
  final int size;
  final Stream<Uint8List> Function() open;

  String? get mime => switch (name.split('.').last.toLowerCase()) {
    'mp4' => 'video/mp4',
    'mov' => 'video/quicktime',
    'webm' => 'video/webm',
    'jpg' || 'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'pdf' => 'application/pdf',
    _ => null,
  };
}

typedef Picker = Future<PickedFile?> Function(List<String> extensions);

final pickerProvider = Provider<Picker>(
  (ref) => (extensions) async {
    final file = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: extensions);
    if (file == null) return null;
    return PickedFile(file.name, await file.length() ?? 0, file.readAsByteStream);
  },
);

/// Identifiant (UUID v4) qui relie les médias d'une même publication.
String newGroupId() {
  final random = Random.secure();
  final bytes = List.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

/// Plusieurs photos et vidéos, choisies avec le sélecteur du système (Web).
final mediaPickerProvider = Provider<Future<List<PickedFile>> Function()>(
  (ref) => () async {
    final files = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: ['jpg', 'jpeg', 'png', 'mp4', 'mov', 'webm']);
    return [
      for (final file in files)
        PickedFile(file.name, await file.length() ?? 0, file.readAsByteStream, thumbnail: RegExp(r'\.(jpe?g|png)$', caseSensitive: false).hasMatch(file.name) ? file.readAsBytes : null),
    ];
  },
);

/// La galerie intégrée lit les fichiers du téléphone ; un navigateur ne le permet pas.
final deviceGalleryProvider = Provider<bool>((ref) => !kIsWeb && defaultTargetPlatform == TargetPlatform.android);

/// « 05/08/2026 14:30 », à l'heure de l'appareil.
String momentLabel(DateTime at) {
  String two(int n) => '$n'.padLeft(2, '0');
  return '${two(at.day)}/${two(at.month)}/${at.year} ${two(at.hour)}:${two(at.minute)}';
}

class Video {
  final int groupCount;
  final List<({String id, String kind, String? thumbnailUrl})> group;
  Video.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      title = j['title'] as String,
      groupCount = j['groupCount'] as int? ?? 1,
      group = [for (final m in j['group'] as List? ?? const []) (id: m['id'] as String, kind: m['kind'] as String, thumbnailUrl: _absolute(m['thumbnailUrl']))],
      description = j['description'] as String,
      status = j['status'] as String,
      author = j['author'] as String,
      kind = j['kind'] as String? ?? 'video',
      access = j['access'] as String? ?? 'free',
      locked = j['locked'] as bool? ?? false,
      isStory = j['isStory'] as bool? ?? false,
      seen = j['seen'] as bool? ?? false,
      overlayAuthor = j['overlayAuthor'] as bool? ?? false,
      isShort = j['short'] as bool? ?? false,
      saved = j['saved'] as bool? ?? false,
      mine = j['mine'] as bool? ?? false,
      likes = j['likes'] as int? ?? 0,
      dislikes = j['dislikes'] as int? ?? 0,
      views = j['views'] as int? ?? 0,
      comments = j['comments'] as int? ?? 0,
      myReaction = j['myReaction'] as int? ?? 0,
      resumeAt = Duration(seconds: (j['resumeAt'] as num?)?.toInt() ?? 0),
      publishedAt = DateTime.tryParse(j['publishedAt'] as String? ?? ''),
      publishAt = DateTime.tryParse(j['publishAt'] as String? ?? '')?.toLocal(),
      priceHtg = j['priceHtg'] as int?,
      priceUsd = j['priceUsd'] as int?,
      fixedPriceHtg = j['fixedPriceHtg'] as int?,
      visibility = j['visibility'] as String? ?? 'public',
      subscriptionHtg = j['subscriptionHtg'] as int?,
      subscriptionUsd = j['subscriptionUsd'] as int?,
      rejectionReason = j['rejectionReason'] as String?,
      duration = Duration(milliseconds: j['durationMs'] as int? ?? 0),
      thumbnailUrl = _absolute(j['thumbnailUrl']),
      playbackUrl = _absolute(j['playbackUrl']),
      previewUrl = _absolute(j['previewUrl']),
      performers = [for (final p in j['performers'] as List? ?? []) Performer.fromJson(p as Map<String, dynamic>)];

  static String? _absolute(Object? path) => path == null ? null : mediaAddress(path as String);

  /// Le pseudo n'est pas incrusté dans la vidéo : le lecteur l'affiche.
  final bool overlayAuthor;

  /// Vidéo verticale courte, lue au format « reels ».
  final bool isShort;

  final String id, title, description, status, author, visibility;

  /// Où reprendre la lecture ; zéro : au début.
  final Duration resumeAt;

  /// [publishAt] : mise en ligne programmée, pas encore atteinte.
  final DateTime? publishedAt, publishAt;
  final String? rejectionReason, thumbnailUrl, playbackUrl, previewUrl;
  final Duration duration;
  final List<Performer> performers;

  final String kind, access;
  final bool locked, isStory, seen, saved, mine;
  final int likes, dislikes, views, comments, myReaction;
  final int? priceHtg, priceUsd, fixedPriceHtg, subscriptionHtg, subscriptionUsd;
  bool get isPhoto => kind == 'photo';
  String get accessLabel => switch (access) {
    'subscribers' => tr('Abonnés'),
    'paid' => tr('Payant'),
    _ => tr('Gratuit'),
  };

  String get durationLabel => '${duration.inMinutes.toString().padLeft(2, '0')}:${(duration.inSeconds % 60).toString().padLeft(2, '0')}';

  String get statusLabel => switch (status) {
    'processing' => tr('Traitement en cours'),
    'in_review' => publishAt == null ? tr('En attente de vérification') : tr('Programmée le {0}', [momentLabel(publishAt!)]),
    'published' => tr('Publiée'),
    'rejected' => tr('Refusée'),
    'failed' => tr('Échec du traitement'),
    _ => tr('Retirée'),
  };
}

class Performer {
  Performer.fromJson(Map<String, dynamic> j) : id = j['id'] as String? ?? '', name = j['legalName'] as String, status = j['status'] as String, isSelf = j['isSelf'] as bool? ?? false;
  final String id, name, status;
  final bool isSelf;
}

class VideoRepository {
  VideoRepository(this.api, {Dio? direct}) : _direct = direct ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 30)));
  final ApiClient api;

  /// Pour les envois directs au service vidéo, sans l'identité de connexion.
  final Dio _direct;

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>(path)).data!;
  Future<List<T>> _list<T>(String path, T Function(Map<String, dynamic>) from) async => [for (final item in (await _get(path))['items'] as List) from(item as Map<String, dynamic>)];

  Future<List<Performer>> performers() => _list('/v1/performers', Performer.fromJson);
  Future<List<Video>> feed() => _list('/v1/videos', Video.fromJson);

  /// Une page du fil, à partir de [before].
  Future<({List<Video> items, String? next})> page(int limit, [String? before]) async {
    final data = (await api.dio.get<Map<String, dynamic>>('/v1/videos', queryParameters: {'limit': limit, 'before': ?before})).data!;
    return (items: [for (final item in data['items'] as List) Video.fromJson(item as Map<String, dynamic>)], next: data['nextBefore'] as String?);
  }

  /// Jeton d'un lien de partage, valable une heure.
  Future<String> share(String id) async => (await api.dio.post<Map<String, dynamic>>('/v1/videos/$id/share')).data!['token'] as String;
  Future<String> shared(String token) async => (await api.dio.get<Map<String, dynamic>>('/v1/share/$token')).data!['id'] as String;
  Future<List<Video>> saved() => _list('/v1/videos/saved', Video.fromJson);
  Future<void> save(String id, bool saved) => api.dio.put<void>('/v1/videos/$id/saved', data: {'saved': saved});
  Future<List<Video>> mine() => _list('/v1/videos/mine', Video.fromJson);
  Future<Video> video(String id) async => Video.fromJson(await _get('/v1/videos/$id'));

  /// Fiche d'un reel préparé à l'avance : aucune vue n'est comptée avant qu'il passe à l'écran.
  Future<Video> peek(String id) async => Video.fromJson(await _get('/v1/videos/$id?peek=true'));
  Future<void> viewed(String id) => api.dio.post<void>('/v1/videos/$id/view').then((_) {}, onError: (Object _) {});

  /// Réserve un envoi puis transfère le fichier. Renvoie l'identifiant de l'envoi.
  Future<String> upload(String kind, PickedFile picked, {void Function(double)? onProgress}) async {
    final file = await _lighter(kind, picked);
    final created = (await api.dio.post<Map<String, dynamic>>('/v1/uploads', data: {'kind': kind, 'mime': file.mime, 'size': file.size})).data!;
    if (created['tus'] case final Map<String, dynamic> target) {
      await tusUpload(_direct, target, file.open, file.size, file.mime!, onProgress: onProgress);
      // Le service vidéo peut mettre un instant à enregistrer l'arrivée du fichier.
      for (var attempt = 1; ; attempt++) {
        try {
          await api.dio.post<void>('/v1/uploads/${created['id']}/complete');
          return created['id'] as String;
        } on DioException {
          if (attempt >= 4) rethrow;
          await Future<void>.delayed(Duration(milliseconds: attempt * 1500));
        }
      }
    }
    await api.dio.put<void>(
      created['uploadUrl'] as String,
      data: file.open(),
      options: Options(contentType: 'application/octet-stream', headers: {if (!api.web) Headers.contentLengthHeader: file.size}, receiveTimeout: const Duration(minutes: 5)),
      onSendProgress: (sent, _) => onProgress?.call(sent / file.size),
    );
    return created['id'] as String;
  }

  /// Une grosse image est réduite : envoi plus court, et l'hébergeur refuse les gros fichiers.
  Future<PickedFile> _lighter(String kind, PickedFile file) async {
    if (!(file.mime?.startsWith('image/') ?? false) || file.size <= shrinkAbove) return file;
    final bytes = BytesBuilder(copy: false);
    await for (final chunk in file.open()) {
      bytes.add(chunk);
    }
    final smaller = await shrinkImage(bytes.takeBytes(), kind == 'identity' ? 2200 : 2048);
    if (smaller == null) return file;
    return PickedFile('${file.name.replaceAll(RegExp(r'\.[^.]*$'), '')}.jpg', smaller.length, () => Stream.value(smaller));
  }

  /// La pièce d'identité suffit ; [self] désigne celle du créateur, envoyée une seule fois.
  Future<void> createPerformer({required String legalName, required DateTime birth, required PickedFile identity, bool self = false}) async {
    final identityUploadId = await upload('identity', identity);
    await api.dio.post<void>('/v1/performers', data: {'legalName': legalName, 'dateOfBirth': birth.toIso8601String().substring(0, 10), 'identityUploadId': identityUploadId, 'self': self});
  }

  /// Où le lecteur en est ; un échec du réseau est sans conséquence.
  Future<void> position(String videoId, int seconds) => api.dio.put<void>('/v1/videos/$videoId/position', data: {'seconds': seconds}).then((_) {}, onError: (Object _) {});

  Future<void> setPicture(String kind, PickedFile file) async => api.dio.put<void>('/v1/profiles/me/pictures/$kind', data: {'uploadId': await upload('photo', file)});
  Future<void> removePicture(String kind) => api.dio.delete<void>('/v1/profiles/me/pictures/$kind');
  Future<void> reportPicture(String username, String reason) => api.dio.post<void>('/v1/profiles/${Uri.encodeComponent(username)}/picture-reports', data: {'reason': reason});

  Future<void> report(String videoId, String reason, String details) => api.dio.post<void>('/v1/videos/$videoId/reports', data: {'reason': reason, 'details': details});

  Future<void> publish({
    required String uploadId,
    required String title,
    required String description,
    required bool private,
    required List<String> performerIds,
    String kind = 'video',
    String access = 'free',
    int? priceHtg,
    int? priceUsd,
    bool story = false,
    bool reel = false,
    String? groupId,
    String? requestId,
    DateTime? publishAt,
  }) => api.dio.post<void>(
    '/v1/videos',
    data: {
      'uploadId': uploadId,
      'title': title,
      'description': description,
      'visibility': private ? 'private' : 'public',
      'performerIds': performerIds,
      'noPeople': performerIds.isEmpty,
      'attestRights': true,
      'kind': kind,
      'story': story,
      if (reel) 'reel': true,
      'groupId': ?groupId,
      'requestId': ?requestId,
      'publishAt': ?publishAt?.toUtc().toIso8601String(),
      'access': access,
      if (access == 'paid') ...{'priceHtg': priceHtg, 'priceUsd': priceUsd},
    },
  );

  Future<String> downloadUrl(String id) async => mediaAddress((await _get('/v1/videos/$id/download'))['url'] as String);

  Future<Map<String, dynamic>> queue() => _get('/v1/moderation/queue');
  Future<List<String>> moderationWords() async => ((await _get('/v1/moderation/words'))['items'] as List).cast<String>();
  Future<void> addModerationWord(String word) => api.dio.post<void>('/v1/moderation/words', data: {'word': word});
  Future<void> removeModerationWord(String word) => api.dio.delete<void>('/v1/moderation/words/${Uri.encodeComponent(word)}');
  Future<Uint8List> document(String id) async => Uint8List.fromList((await api.dio.get<List<int>>('/v1/moderation/documents/$id', options: Options(responseType: ResponseType.bytes))).data!);
  Future<void> decide(String kind, String id, bool approve, [String? reason]) => api.dio.post<void>('/v1/moderation/$kind/$id', data: {'approve': approve, 'reason': ?reason});
}

final videoRepositoryProvider = Provider((ref) => VideoRepository(ref.watch(apiClientProvider)));

/// Rechargées quand l'utilisateur change.
final feedProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(videoRepositoryProvider).feed();
});

/// Tant qu'une vidéo est en traitement, la liste se recharge toute seule.
final myVideosProvider = FutureProvider.autoDispose((ref) async {
  ref.watch(sessionProvider);
  Timer? timer;
  ref.onDispose(() => timer?.cancel());
  final videos = await ref.watch(videoRepositoryProvider).mine();
  if (ref.mounted && videos.any((v) => v.status == 'processing')) timer = Timer(const Duration(seconds: 3), ref.invalidateSelf);
  return videos;
});
final savedProvider = FutureProvider.autoDispose((ref) {
  ref.watch(sessionProvider);
  return ref.watch(videoRepositoryProvider).saved();
});
final reelProvider = FutureProvider.autoDispose.family<Video, String>((ref, id) {
  ref.watch(sessionProvider);
  return ref.watch(videoRepositoryProvider).peek(id);
});
final videoProvider = FutureProvider.autoDispose.family<Video, String>((ref, id) {
  ref.watch(sessionProvider);
  return ref.watch(videoRepositoryProvider).video(id);
});
// Sans compte, il n'y a rien à demander.
final performersProvider = FutureProvider.autoDispose((ref) async => ref.watch(sessionProvider).value == null ? <Performer>[] : await ref.watch(videoRepositoryProvider).performers());
final queueProvider = FutureProvider.autoDispose((ref) => ref.watch(videoRepositoryProvider).queue());

/// Créateur : sa pièce a été validée. Les autres comptes regardent et commentent.
final creatorProvider = Provider.autoDispose<bool>((ref) => ref.watch(performersProvider).value?.any((p) => p.isSelf && p.status == 'verified') ?? false);
