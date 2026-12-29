import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/app/app.dart';
import 'package:tidous_flutter/core/network/api_client.dart';
import 'package:tidous_flutter/features/notifications/data/notifications.dart';
import 'package:tidous_flutter/features/push/phone_push.dart';
import 'package:tidous_flutter/features/push/push_sync.dart';

import 'app_test.dart' show FakeApi, MemoryStore, client, me;

/// Téléphone simulé, réservé aux tests.
class FakePhone implements PhonePush {
  final changes = StreamController<String>.broadcast();
  final taps = StreamController<Map<String, dynamic>>.broadcast();
  String? value = 'jeton-du-telephone-simule';

  @override
  Future<String?> token() async => value;
  @override
  Stream<String> get tokenChanges => changes.stream;
  @override
  Stream<Map<String, dynamic>> get opened => taps.stream;
}

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => binding.platformDispatcher.localeTestValue = const Locale('fr'));

  final sent = <Map<String, dynamic>>[];

  Future<FakeApi> open(WidgetTester tester, FakePhone phone, {required bool signedIn}) async {
    sent.clear();
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r'});
      if (o.path == '/v1/profiles/me') return signedIn ? (200, {...me, 'id': 'u1'}) : (401, {'code': 'unauthenticated'});
      if (o.path == '/v1/videos') return (200, {'items': <dynamic>[]});
      if (o.path == '/v1/push') {
        sent.add(Map<String, dynamic>.from(o.data as Map));
        return (200, <String, dynamic>{});
      }
      return (200, <String, dynamic>{});
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore(signedIn ? 'r1' : null))), phonePushProvider.overrideWithValue(phone)],
        child: const PushSync(child: TidousApp(showCookieBanner: false)),
      ),
    );
    await tester.pumpAndSettle();
    return api;
  }

  testWidgets('sans compte, le téléphone n’est pas enregistré', (tester) async {
    await open(tester, FakePhone(), signedIn: false);
    expect(sent, isEmpty);
  });

  testWidgets('connecté, le téléphone est enregistré avec sa langue', (tester) async {
    final phone = FakePhone();
    await open(tester, phone, signedIn: true);
    expect(sent.last, {'token': 'jeton-du-telephone-simule', 'language': 'fr', 'discreet': false});
    phone.value = 'nouveau-jeton-du-telephone';
    phone.changes.add(phone.value!);
    await tester.pumpAndSettle();
    expect(sent.last['token'], 'nouveau-jeton-du-telephone');
  });

  testWidgets('autorisation refusée : rien n’est envoyé', (tester) async {
    await open(tester, FakePhone()..value = null, signedIn: true);
    expect(sent, isEmpty);
  });

  testWidgets('un avis touché ouvre sa page', (tester) async {
    final phone = FakePhone();
    final api = await open(tester, phone, signedIn: true);
    phone.taps.add({'kind': 'support_reply'});
    await tester.pumpAndSettle();
    expect(api.calls, contains('/v1/support/mine'));
  });

  test('chaque sorte d’avis a sa page', () {
    expect(notificationPath('message', 'lea', null), '/messages');
    expect(notificationPath('call', 'lea', null), '/appels');
    expect(notificationPath('follow', 'lea', null), '/c/lea');
    expect(notificationPath('like', 'lea', 'v1'), '/video/v1');
    expect(notificationPath('inconnu', null, null), '/notifications');
  });
}
