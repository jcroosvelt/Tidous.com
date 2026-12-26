import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/auth_repository.dart';
import '../domain/profile.dart';

/// Utilisateur connecté, ou null. Les erreurs des formulaires restent dans les pages.
class SessionNotifier extends AsyncNotifier<Profile?> {
  @override
  Future<Profile?> build() async {
    try {
      return await ref.read(authRepositoryProvider).restore();
    } catch (_) {
      return null; // serveur injoignable au démarrage : on propose la connexion
    }
  }

  void signedIn(Profile profile) => state = AsyncData(profile);

  Future<void> logout() async {
    try {
      await ref.read(authRepositoryProvider).logout();
    } catch (_) {
      // La session locale est déjà effacée.
    }
    state = const AsyncData(null);
  }
}

final sessionProvider = AsyncNotifierProvider<SessionNotifier, Profile?>(SessionNotifier.new);
