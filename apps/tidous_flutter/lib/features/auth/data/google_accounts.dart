import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';

/// La fenêtre de comptes Google du téléphone : rien ne s'ouvre dans un navigateur.
abstract class GoogleAccounts {
  /// Le jeton d'identité signé par Google ; null si la personne ferme la fenêtre.
  Future<String?> idToken(String serverClientId);
}

class GoogleFailure implements Exception {}

class PhoneGoogleAccounts implements GoogleAccounts {
  Future<void>? _ready;

  @override
  Future<String?> idToken(String serverClientId) async {
    try {
      await (_ready ??= GoogleSignIn.instance.initialize(serverClientId: serverClientId));
      return (await GoogleSignIn.instance.authenticate()).authentication.idToken ?? (throw GoogleFailure());
    } on GoogleSignInException catch (e) {
      // Une application mal déclarée chez Google répond aussi « annulé », avec un code entre crochets.
      if (e.code == GoogleSignInExceptionCode.canceled && !(e.description ?? '').contains('[')) return null;
      throw GoogleFailure();
    } on GoogleFailure {
      rethrow;
    } catch (_) {
      _ready = null;
      throw GoogleFailure();
    }
  }
}

final googleAccountsProvider = Provider<GoogleAccounts>((ref) => PhoneGoogleAccounts());

/// Identifiant Web de Google, donné par le serveur. Null : Google n'est pas réglé et le bouton ne paraît pas.
final googleClientIdProvider = FutureProvider<String?>((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/context');
  return res.data!['googleClientId'] as String?;
});

String googleFailureMessage() => tr('Google n’a pas pu s’ouvrir sur ce téléphone. Réessayez.');
