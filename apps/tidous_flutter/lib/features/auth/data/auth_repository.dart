import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/profile.dart';

class AuthRepository {
  AuthRepository(this.api);

  final ApiClient api;

  Future<Profile> me() async => Profile.fromJson((await api.dio.get<Map<String, dynamic>>('/v1/profiles/me')).data!);

  Future<Profile?> restore() async => await api.restore() ? me() : null;

  Future<Profile> login(String email, String password) => _open('/v1/auth/login', {'email': email, 'password': password});

  Future<Profile> register({required String email, required String password, required String username, required String displayName, required DateTime dateOfBirth}) => _open('/v1/auth/register', {
    'email': email,
    'password': password,
    'username': username,
    'displayName': displayName,
    'dateOfBirth': dateOfBirth.toIso8601String().substring(0, 10),
    'acceptTerms': true,
    'acceptAdultContent': true,
  });

  Future<void> requestPasswordReset(String email) => api.dio.post<void>('/v1/auth/password/forgot', data: {'email': email});

  Future<void> resetPassword(String code, String password) => api.dio.post<void>('/v1/auth/password/reset', data: {'token': code, 'password': password});

  Future<void> changePassword(String current, String password) => api.dio.post<void>('/v1/account/password', data: {'current': current, 'password': password});

  Future<void> deleteAccount(String password) async {
    await api.dio.post<void>('/v1/account/delete', data: {'password': password});
    await api.clear();
  }

  Future<void> logout() async {
    try {
      await api.dio.post<void>('/v1/auth/logout');
    } finally {
      await api.clear();
    }
  }

  Future<Profile> _open(String path, Map<String, dynamic> body) async {
    await api.accept((await api.dio.post<Map<String, dynamic>>(path, data: body)).data!);
    return me();
  }
}

final authRepositoryProvider = Provider((ref) => AuthRepository(ref.watch(apiClientProvider)));
