import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Ce que le téléphone sait faire pour les notifications.
abstract class PhonePush {
  /// Demande l'autorisation et rend le jeton de ce téléphone ; null si refusé ou indisponible.
  Future<String?> token();

  Stream<String> get tokenChanges;

  /// Les avis que la personne touche : sorte, auteur et publication.
  Stream<Map<String, dynamic>> get opened;
}

/// Ailleurs que sur Android : rien.
class NoPush implements PhonePush {
  @override
  Future<String?> token() async => null;
  @override
  Stream<String> get tokenChanges => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get opened => const Stream.empty();
}

/// Firebase Cloud Messaging, réglé par android/app/google-services.json. Un téléphone sans les services
/// Google reste simplement sans notifications.
class FirebasePush implements PhonePush {
  late final Future<bool> _ready = Firebase.initializeApp().then((_) => true, onError: (_) => false);

  @override
  Future<String?> token() async {
    if (!await _ready) return null;
    try {
      final settings = await FirebaseMessaging.instance.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return null;
      // Le jeton reste accepté par Firebase ; son remplaçant (identifiant d'installation) n'a pas encore de date imposée.
      // ignore: deprecated_member_use
      return await FirebaseMessaging.instance.getToken();
    } catch (_) {
      return null;
    }
  }

  @override
  Stream<String> get tokenChanges async* {
    // ignore: deprecated_member_use
    if (await _ready) yield* FirebaseMessaging.instance.onTokenRefresh;
  }

  @override
  Stream<Map<String, dynamic>> get opened async* {
    if (!await _ready) return;
    // L'application était fermée : c'est ce toucher qui l'a ouverte.
    final first = await FirebaseMessaging.instance.getInitialMessage();
    if (first != null) yield first.data;
    yield* FirebaseMessaging.onMessageOpenedApp.map((message) => message.data);
  }
}

final phonePushProvider = Provider<PhonePush>((ref) => NoPush());
