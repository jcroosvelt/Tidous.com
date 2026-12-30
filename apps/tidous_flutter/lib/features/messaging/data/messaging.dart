import '../../../core/i18n/i18n.dart';

import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/list_limit.dart';
import '../../auth/presentation/session_provider.dart';
import 'content.dart';
import 'device_identity.dart';
import 'e2ee.dart';

typedef Conversation = ({String id, String username, String displayName, String last, DateTime lastAt, int unread, bool mine, MessageContent? content});
typedef Message = ({String id, bool mine, MessageContent? content, DateTime at, bool read});
typedef Thread = ({String userId, String username, String displayName, bool blocked, bool iBlocked, bool canWrite, bool gone, List<DeviceKey> devices, bool more, List<Message> items});

/// Ce qui lie un message chiffré à sa conversation et à son expéditeur.
String messageContext(String conversationId, String senderId) => '$conversationId|$senderId';

class MessagingRepository {
  MessagingRepository(this.api, this.identity);
  final ApiClient api;
  final Future<DeviceIdentity?> identity;

  Future<Map<String, dynamic>> _get(String path) async => (await api.dio.get<Map<String, dynamic>>(path)).data!;

  Future<MessageContent?> _read(Map<String, dynamic> j, String conversationId) async {
    final me = await identity;
    if (me == null) return null;
    final clear = await decryptMessage(j['envelope'] as Map<String, dynamic>, me: me, senderKey: j['senderKey'] as String?, context: messageContext(conversationId, j['senderId'] as String));
    return clear == null ? null : MessageContent.decode(clear);
  }

  Future<List<Conversation>> conversations(String? myUserId) async {
    final list = <Conversation>[];
    for (final j in ((await _get('/v1/conversations'))['items'] as List).cast<Map<String, dynamic>>()) {
      final content = await _read(j, j['id'] as String);
      list.add((
        id: j['id'] as String,
        username: j['username'] as String,
        displayName: j['displayName'] as String,
        last: content?.preview ?? tr('Message chiffré'),
        lastAt: DateTime.parse(j['lastAt'] as String).toLocal(),
        unread: j['unread'] as int,
        mine: j['senderId'] == myUserId,
        content: content,
      ));
    }
    return list;
  }

  Future<String> start(String username) async => (await api.dio.post<Map<String, dynamic>>('/v1/conversations', data: {'username': username})).data!['id'] as String;

  Future<Thread> thread(String id, int limit) async {
    await identity; // la clé de cet appareil doit être connue du serveur avant de lire la liste
    final j = await _get('/v1/conversations/$id?limit=$limit');
    return (
      userId: j['userId'] as String,
      username: j['username'] as String,
      displayName: j['displayName'] as String,
      blocked: j['blocked'] as bool,
      iBlocked: j['iBlocked'] as bool,
      canWrite: j['canWrite'] as bool? ?? true,
      gone: j['gone'] as bool? ?? false,
      more: j['more'] as bool? ?? false,
      devices: [for (final d in j['devices'] as List) (userId: d['userId'] as String, deviceId: d['deviceId'] as String, publicKey: d['publicKey'] as String)],
      items: [
        for (final m in (j['items'] as List).cast<Map<String, dynamic>>())
          (id: m['id'] as String, mine: m['mine'] as bool, content: await _read(m, id), at: DateTime.parse(m['createdAt'] as String).toLocal(), read: m['read'] as bool),
      ],
    );
  }

  /// Chiffre sur l'appareil puis envoie : le texte ne part jamais en clair.
  Future<void> send(String id, Thread thread, String myUserId, MessageContent content) async {
    final me = await identity;
    if (me == null) throw StateError('no_identity');
    if (!thread.devices.any((d) => d.userId == thread.userId)) throw const RecipientNotReady();
    final envelope = await encryptMessage(content.encode(), me: me, devices: thread.devices, context: messageContext(id, myUserId));
    await api.dio.post<void>('/v1/conversations/$id/messages', data: {'envelope': envelope});
  }

  /// Chiffre le son, le dépose, puis envoie le message qui en contient la clé.
  Future<void> sendAudio(String id, Thread thread, String myUserId, List<int> bytes, {required String mime, required int seconds, List<int>? wave}) async {
    if (!thread.devices.any((d) => d.userId == thread.userId)) throw const RecipientNotReady();
    final sealed = await sealAudio(bytes);
    final audio = (await api.dio.post<Map<String, dynamic>>('/v1/conversations/$id/audio', data: {'data': sealed.data})).data!['id'] as String;
    await send(id, thread, myUserId, MessageContent.audio(audioId: audio, audioKey: sealed.key, mime: mime, seconds: seconds, wave: wave));
  }

  Future<Uint8List> audio(String conversationId, MessageContent content) async =>
      Uint8List.fromList(await openAudio((await _get('/v1/conversations/$conversationId/audio/${content.audioId}'))['data'] as String, content.audioKey!));

  Future<void> report(String conversationId, String messageId, String reason, String excerpt) =>
      api.dio.post<void>('/v1/conversations/$conversationId/messages/$messageId/reports', data: {'reason': reason, 'excerpt': excerpt});

  Future<void> block(String userId, bool block) => block ? api.dio.put<void>('/v1/users/$userId/block') : api.dio.delete<void>('/v1/users/$userId/block');
}

/// L'autre personne n'a pas encore ouvert une version chiffrée de Tidous.
class RecipientNotReady implements Exception {
  const RecipientNotReady();
}

final messagingRepositoryProvider = Provider((ref) => MessagingRepository(ref.watch(apiClientProvider), ref.watch(deviceIdentityProvider.future)));
final conversationsProvider = FutureProvider.autoDispose((ref) {
  final me = ref.watch(sessionProvider).value?.id;
  return ref.watch(messagingRepositoryProvider).conversations(me);
});
final threadLimitProvider = NotifierProvider.autoDispose.family<ListLimit, int, String>((_) => ListLimit(100));

final threadProvider = FutureProvider.autoDispose.family<Thread, String>((ref, id) {
  ref.watch(sessionProvider);
  return ref.watch(messagingRepositoryProvider).thread(id, ref.watch(threadLimitProvider(id)));
});
