import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/app/app.dart';
import 'package:tidous_flutter/app/router/app_router.dart';
import 'package:tidous_flutter/core/network/api_client.dart';
import 'package:tidous_flutter/features/auth/data/google_accounts.dart';

import 'app_test.dart' show FakeApi, MemoryStore, client, me;

/// Fenêtre Google simulée, réservée aux tests.
class FakeGoogle implements GoogleAccounts {
  FakeGoogle(this.token);
  String? token;
  final asked = <String>[];

  @override
  Future<String?> idToken(String serverClientId) async {
    asked.add(serverClientId);
    return token;
  }
}

const context = {'country': 'HT', 'currency': 'HTG', 'googleClientId': 'web-id'};

/// Ouvre la page de connexion d'un visiteur majeur.
Future<void> open(WidgetTester tester, FakeApi api, FakeGoogle google) async {
  await tester.pumpWidget(
    ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore())), googleAccountsProvider.overrideWithValue(google)], child: const TidousApp(showCookieBanner: false)),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.text('J’ai 18 ans ou plus'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Se connecter'));
  await tester.pumpAndSettle();
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => binding.platformDispatcher.localeTestValue = const Locale('fr'));

  testWidgets('Google : sans réglage sur le serveur, aucun bouton', (tester) async {
    final api = FakeApi((o) => o.path == '/v1/context' ? (200, {'country': 'HT', 'currency': 'HTG'}) : (401, {'code': 'unauthenticated'}));
    await open(tester, api, FakeGoogle('jeton'));
    expect(find.text('Continuer avec Google'), findsNothing);
  });

  testWidgets('Google : fenêtre fermée, rien n’est envoyé', (tester) async {
    final api = FakeApi((o) => o.path == '/v1/context' ? (200, context) : (401, {'code': 'unauthenticated'}));
    final google = FakeGoogle(null);
    await open(tester, api, google);
    await tap(tester, find.text('Continuer avec Google'));
    expect(google.asked, ['web-id']);
    expect(api.calls, isNot(contains('/v1/auth/google')));
  });

  testWidgets('Google : première visite, pseudo et âge demandés', (tester) async {
    final bodies = <Map<String, dynamic>>[];
    final api = FakeApi((o) {
      if (o.path == '/v1/context') return (200, context);
      if (o.path == '/v1/auth/google') {
        bodies.add(Map<String, dynamic>.from(o.data as Map));
        return (o.data as Map).containsKey('username')
            ? (200, {'accessToken': 'a', 'refreshToken': 'r'})
            : (409, {'code': 'google_signup_required', 'detail': 'Choisissez un pseudo et donnez votre date de naissance.'});
      }
      if (o.path == '/v1/videos') return (200, {'items': <dynamic>[]});
      return (200, me);
    });
    await open(tester, api, FakeGoogle('jeton'));
    await tap(tester, find.text('Continuer avec Google'));
    expect(bodies.single, {'credential': 'jeton'});
    await tester.enterText(find.widgetWithText(TextFormField, 'Pseudo'), 'alice');
    await tester.enterText(find.widgetWithText(TextFormField, 'Date de naissance'), '05031990');
    // Sans les deux cases, rien ne part.
    await tap(tester, find.text('S’inscrire'));
    expect(bodies, hasLength(1));
    await tap(tester, find.text('J’accepte les conditions d’utilisation'));
    await tap(tester, find.text('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes'));
    await tap(tester, find.text('S’inscrire'));
    expect(bodies.last, {'credential': 'jeton', 'username': 'alice', 'dateOfBirth': '1990-03-05', 'acceptTerms': true, 'acceptAdultContent': true});
    expect(find.text('Créer un compte'), findsNothing);
  });

  testWidgets('Google : compte existant relié avec son mot de passe', (tester) async {
    final bodies = <Map<String, dynamic>>[];
    final api = FakeApi((o) {
      if (o.path == '/v1/context') return (200, context);
      if (o.path == '/v1/auth/google') {
        bodies.add(Map<String, dynamic>.from(o.data as Map));
        return (o.data as Map).containsKey('password') ? (200, {'accessToken': 'a', 'refreshToken': 'r'}) : (409, {'code': 'google_link_required'});
      }
      if (o.path == '/v1/videos') return (200, {'items': <dynamic>[]});
      return (200, me);
    });
    await open(tester, api, FakeGoogle('jeton'));
    await tap(tester, find.text('Continuer avec Google'));
    expect(find.text('Relier à Google'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextFormField, 'Mot de passe'), 'mot-de-passe-long');
    await tap(tester, find.widgetWithText(FilledButton, 'Se connecter'));
    expect(bodies.last, {'credential': 'jeton', 'password': 'mot-de-passe-long'});
  });

  testWidgets('un compte Google sans mot de passe se supprime après confirmation Google', (tester) async {
    Map<String, dynamic>? sent;
    final api = FakeApi((o) {
      if (o.path == '/v1/context') return (200, context);
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r'});
      if (o.path == '/v1/videos') return (200, {'items': <dynamic>[]});
      if (o.path == '/v1/account/delete') {
        sent = Map<String, dynamic>.from(o.data as Map);
        return (200, <String, dynamic>{});
      }
      if (o.path == '/v1/profiles/me') return (200, {...me, 'id': 'u1', 'hasPassword': false});
      return (200, <String, dynamic>{});
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore('r1'))), googleAccountsProvider.overrideWithValue(FakeGoogle('frais'))],
        child: const TidousApp(showCookieBanner: false),
      ),
    );
    await tester.pumpAndSettle();
    ProviderScope.containerOf(tester.element(find.byType(TidousApp))).read(routerProvider).go('/supprimer-compte');
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextFormField, 'Mot de passe'), findsNothing);
    await tap(tester, find.widgetWithText(FilledButton, 'Supprimer mon compte'));
    expect(sent, isNull);
    await tap(tester, find.text('Continuer avec Google'));
    expect(find.text('Compte Google confirmé.'), findsOneWidget);
    await tap(tester, find.widgetWithText(FilledButton, 'Supprimer mon compte'));
    expect(sent, {'google': 'frais'});
  });
}
