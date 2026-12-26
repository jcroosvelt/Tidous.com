import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../auth/domain/profile.dart';

class ProfileRepository {
  ProfileRepository(this.api);

  final ApiClient api;

  Future<Profile> update({required String displayName, required String bio, required bool private}) async {
    final res = await api.dio.patch<Map<String, dynamic>>('/v1/profiles/me', data: {'displayName': displayName, 'bio': bio, 'visibility': private ? 'private' : 'public'});
    return Profile.fromJson(res.data!);
  }
}

final profileRepositoryProvider = Provider((ref) => ProfileRepository(ref.watch(apiClientProvider)));
