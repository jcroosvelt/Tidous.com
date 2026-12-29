import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/profile.dart';

/// Le mot de passe actuel, ou pour un compte Google qui n'en a pas, une nouvelle confirmation Google.
typedef Proof = ({String? password, String? google});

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

  /// [password] relie un compte existant ; le pseudo et la date de naissance créent le compte.
  Future<Profile> google(String credential, {String? password, String? username, DateTime? dateOfBirth}) => _open('/v1/auth/google', {
    'credential': credential,
    'password': ?password,
    if (username != null) ...{'username': username, 'dateOfBirth': dateOfBirth!.toIso8601String().substring(0, 10), 'acceptTerms': true, 'acceptAdultContent': true},
  });

  Future<void> requestPasswordReset(String email) => api.dio.post<void>('/v1/auth/password/forgot', data: {'email': email});

  Future<void> resetPassword(String code, String password) => api.dio.post<void>('/v1/auth/password/reset', data: {'token': code, 'password': password});

  Future<void> changePassword(Proof proof, String password) => api.dio.post<void>('/v1/account/password', data: {'current': ?proof.password, 'google': ?proof.google, 'password': password});

  Future<void> deleteAccount(Proof proof) async {
    await api.dio.post<void>('/v1/account/delete', data: {'password': ?proof.password, 'google': ?proof.google});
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
