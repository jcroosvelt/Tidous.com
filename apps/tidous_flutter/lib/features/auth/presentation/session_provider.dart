import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/web/entry.dart';
import '../data/auth_repository.dart';
import '../domain/profile.dart';

/// Utilisateur connecté, ou null. Les erreurs des formulaires restent dans les pages.
class SessionNotifier extends AsyncNotifier<Profile?> {
  @override
  Future<Profile?> build() async {
    try {
      final profile = await ref.read(authRepositoryProvider).restore();
      rememberSignedIn(profile != null);
      return profile;
    } catch (_) {
      return null; // serveur injoignable au démarrage : on propose la connexion
    }
  }

  void signedIn(Profile profile) {
    rememberSignedIn(true);
    state = AsyncData(profile);
  }

  Future<void> deleteAccount(String password) async {
    await ref.read(authRepositoryProvider).deleteAccount(password);
    rememberSignedIn(false);
    state = const AsyncData(null);
  }

  Future<void> logout() async {
    try {
      await ref.read(authRepositoryProvider).logout();
    } catch (_) {
      // La session locale est déjà effacée.
    }
    rememberSignedIn(false);
    state = const AsyncData(null);
  }
}

final sessionProvider = AsyncNotifierProvider<SessionNotifier, Profile?>(SessionNotifier.new);
