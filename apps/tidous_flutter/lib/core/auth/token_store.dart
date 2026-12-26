import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Jeton de renouvellement. Sur le Web il reste dans un cookie HttpOnly, hors de portée du code.
abstract class TokenStore {
  Future<String?> read();
  Future<void> write(String? token);
}

class SecureTokenStore implements TokenStore {
  static const _key = 'refresh_token';
  final _storage = const FlutterSecureStorage();

  @override
  Future<String?> read() async => kIsWeb ? null : _storage.read(key: _key);

  @override
  Future<void> write(String? token) async {
    if (kIsWeb) return;
    token == null ? await _storage.delete(key: _key) : await _storage.write(key: _key, value: token);
  }
}
