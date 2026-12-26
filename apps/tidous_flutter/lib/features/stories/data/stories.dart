import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';

/// Stories de moins de 24 h, groupées par auteur, de la plus ancienne à la plus récente.
final storiesProvider = FutureProvider.autoDispose<Map<String, List<Video>>>((ref) async {
  if (ref.watch(sessionProvider).value == null) return const {};
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/stories')).data!;
  final byAuthor = <String, List<Video>>{};
  for (final item in data['items'] as List) {
    final story = Video.fromJson(item as Map<String, dynamic>);
    byAuthor.putIfAbsent(story.author, () => []).insert(0, story);
  }
  return byAuthor;
});
