import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/token_store.dart';
import '../config/app_config.dart';
import '../widgets/confirm_password.dart';
import 'adapter_stub.dart' if (dart.library.js_interop) 'adapter_web.dart';

/// Client HTTP : ajoute le jeton d'accès et le renouvelle une fois s'il a expiré.
class ApiClient {
  ApiClient(this.dio, this.tokens, {this.web = kIsWeb, this.confirm = confirmPassword}) {
    if (web) dio.options.headers['x-tidous-client'] = 'web';
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (_access != null) options.headers['authorization'] = 'Bearer $_access';
          handler.next(options);
        },
        onError: (error, handler) async {
          final options = error.requestOptions;
          final data = error.response?.data;
          // Action sur l'argent : le mot de passe est demandé, puis la même demande repart.
          if (error.response?.statusCode == 403 && data is Map && data['code'] == 'confirmation_required' && options.extra['confirmed'] != true) {
            if (!await confirm(dio)) return handler.next(error);
            try {
              options.extra['confirmed'] = true;
              return handler.resolve(await dio.fetch<dynamic>(options));
            } on DioException catch (e) {
              return handler.next(e);
            }
          }
          final retryable = error.response?.statusCode == 401 && _access != null && options.extra['retried'] != true && !options.path.startsWith('/v1/auth/re');
          if (!retryable || !await restore()) return handler.next(error);
          try {
            options.extra['retried'] = true;
            handler.resolve(await dio.fetch<dynamic>(options));
          } on DioException catch (e) {
            handler.next(e);
          }
        },
      ),
    );
  }

  final Dio dio;
  final TokenStore tokens;
  final bool web;
  final Future<bool> Function(Dio dio) confirm;
  String? _access;

  /// Pour la connexion temps réel, qui ne passe pas par les requêtes ordinaires.
  String? get accessToken => _access;
  Future<bool>? _refreshing;

  Future<void> accept(Map<String, dynamic> body) async {
    _access = body['accessToken'] as String;
    if (body['refreshToken'] is String) await tokens.write(body['refreshToken'] as String);
  }

  Future<void> clear() async {
    _access = null;
    await tokens.write(null);
  }

  /// Un seul renouvellement à la fois : le serveur ferme la session si un jeton est rejoué.
  Future<bool> restore() => _refreshing ??= _restore().whenComplete(() => _refreshing = null);

  Future<bool> _restore() async {
    final stored = await tokens.read();
    if (!web && stored == null) return false;
    try {
      final res = await dio.post<Map<String, dynamic>>('/v1/auth/refresh', data: web ? <String, dynamic>{} : {'refreshToken': stored});
      await accept(res.data!);
      return true;
    } on DioException catch (e) {
      if (e.response?.statusCode != 401) rethrow;
      await clear();
      return false;
    }
  }
}

final apiClientProvider = Provider<ApiClient>((ref) {
  final dio = Dio(BaseOptions(baseUrl: apiUrl, connectTimeout: const Duration(seconds: 10), receiveTimeout: const Duration(seconds: 20)));
  configureAdapter(dio);
  return ApiClient(dio, SecureTokenStore());
});
