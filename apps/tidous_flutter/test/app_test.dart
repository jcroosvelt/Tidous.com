import 'package:tidous_flutter/core/web/site.dart';
import 'package:tidous_flutter/features/addresses/data/addresses.dart';

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/app/app.dart';
import 'package:tidous_flutter/app/router/app_router.dart';
import 'package:tidous_flutter/core/auth/token_store.dart';
import 'package:tidous_flutter/core/network/api_client.dart';
import 'package:tidous_flutter/core/network/api_error.dart';
import 'package:tidous_flutter/features/auth/domain/profile.dart';
import 'package:tidous_flutter/features/auth/presentation/register_page.dart';
import 'package:tidous_flutter/features/billing/data/billing.dart';
import 'package:tidous_flutter/features/legal/privacy_text.dart';
import 'package:tidous_flutter/features/legal/terms_text.dart';
import 'package:tidous_flutter/features/video/data/video_repository.dart';
import 'package:tidous_flutter/features/video/presentation/suggestions.dart';

import '../tool/privacy_page.dart';

class MemoryStore implements TokenStore {
  MemoryStore([this.value]);
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String? token) async => value = token;
}

/// Faux transport, réservé aux tests.
class FakeApi implements HttpClientAdapter {
  FakeApi(this.handle);
  final (int, Object) Function(RequestOptions) handle;
  final calls = <String>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    calls.add(options.path);
    final (status, body) = handle(options);
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

ApiClient client(FakeApi api, TokenStore store) => ApiClient(Dio()..httpClientAdapter = api, store, web: false);

const me = {'username': 'alice', 'displayName': 'Alice', 'email': 'alice@example.test'};

void main() {
  test('espace d’un créateur : la messagerie renvoie à l’adresse principale', () {
    expect('${mainSiteFor(Uri.parse('https://maria.tidous.com/#/c/maria'))}', 'https://tidous.com/');
    for (final main in ['https://tidous.com/', 'https://www.tidous.com/', 'https://tidous-web.vercel.app/', 'https://faux-tidous.com/']) {
      expect(mainSiteFor(Uri.parse(main)), isNull, reason: main);
    }
  });

  test('adresse d’un créateur : reconnue à la racine du site seulement', () {
    expect(creatorHost(Uri.parse('https://maria.tidous.com/')), 'maria.tidous.com');
    expect(creatorHost(Uri.parse('https://maria-officiel.com/#/')), 'maria-officiel.com');
    for (final other in [
      'https://tidous.com/',
      'https://www.tidous.com/',
      'https://tidous-web.vercel.app/',
      'http://localhost:8080/',
      'file:///',
      'https://maria.tidous.com/#/video/1',
      'https://maria.tidous.com/confidentialite',
    ]) {
      expect(creatorHost(Uri.parse(other)), isNull, reason: other);
    }
  });

  // Les tests lisent les textes français, quelle que soit la langue de la machine.
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => binding.platformDispatcher.localeTestValue = const Locale('fr'));
  test('un refus du serveur n’est pas redemandé, une panne l’est quelques fois', () {
    DioException failed(int? status) => DioException(
      requestOptions: RequestOptions(),
      response: status == null ? null : Response(requestOptions: RequestOptions(), statusCode: status),
    );
    expect(apiRetry(0, failed(401)), isNull);
    expect(apiRetry(0, failed(429)), isNull);
    expect(apiRetry(0, failed(503)), const Duration(seconds: 1));
    expect(apiRetry(2, failed(null)), const Duration(seconds: 4));
    expect(apiRetry(3, failed(null)), isNull);
  });

  test('majorité et date de naissance', () {
    final today = DateTime.utc(2026, 12, 26);
    expect(isAdult(DateTime.utc(2008, 12, 26), today), isTrue);
    expect(isAdult(DateTime.utc(2008, 12, 27), today), isFalse);
    expect(parseBirthDate('31/02/2000'), isNull);
    expect(parseBirthDate('05/03/1990'), DateTime.utc(1990, 3, 5));
    expect(parseBirthDate('05031990'), DateTime.utc(1990, 3, 5));
    expect(parseBirthDate('5.3.1990'), DateTime.utc(1990, 3, 5));
    expect(slashDate('05031990'), '05/03/1990');
    expect(slashDate('05/'), '05/');
  });

  test('montants en gourdes et en dollars', () {
    expect(parsePrice('2,50'), 250);
    expect(parsePrice('250'), 25000);
    expect(parsePrice('0'), isNull);
    expect(parsePrice('-3'), isNull);
    expect(money(25000, 200, 'HTG'), '250 HTG · 2 \$ US');
    expect(money(25000, 250, 'USD'), '2,50 \$ US');
  });

  test('un lien partagé reçu par l’application ouvre la bonne page', () {
    expect(linkTarget(Uri.parse('https://tidous.com/#/p/abc.def')), '/p/abc.def');
    expect(linkTarget(Uri.parse('/p/abc')), isNull);
  });

  test('la politique de confidentialité est la même dans l’application et sur la page Web', () {
    expect(privacySections.keys, ['fr', 'en', 'es', 'pt']);
    for (final sections in privacySections.values) {
      expect(sections.length, privacySections['fr']!.length);
    }
    expect(File('web/confidentialite.html').readAsStringSync(), privacyPage(), reason: 'relancer : dart run tool/privacy_page.dart');
    expect(File('web/conditions.html').readAsStringSync(), termsPage(), reason: 'relancer : dart run tool/privacy_page.dart');
    expect(termsSections.keys, privacySections.keys);
    for (final sections in termsSections.values) {
      expect(sections.length, termsSections['fr']!.length);
    }
  });

  test('gardes de navigation', () {
    expect(guard(loading: false, signedIn: false, path: '/'), isNull);
    expect(guard(loading: false, signedIn: false, path: '/video/abc'), isNull);
    expect(guard(loading: false, signedIn: false, path: '/publier'), '/connexion');
    expect(guard(loading: false, signedIn: false, path: '/inscription'), isNull);
    expect(guard(loading: false, signedIn: true, path: '/connexion'), '/');
    expect(guard(loading: true, signedIn: false, path: '/'), '/chargement');
  });

  test('renouvelle le jeton expiré puis rejoue la requête', () async {
    var meCalls = 0;
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'neuf', 'refreshToken': 'r2'});
      return ++meCalls == 1 ? (401, {'code': 'unauthenticated'}) : (200, me);
    });
    final store = MemoryStore('r1');
    final c = client(api, store);
    await c.accept({'accessToken': 'vieux'});
    final res = await c.dio.get<Map<String, dynamic>>('/v1/profiles/me');
    expect(res.data, me);
    expect(api.calls, ['/v1/profiles/me', '/v1/auth/refresh', '/v1/profiles/me']);
    expect(store.value, 'r2');
  });

  testWidgets('un visiteur lit la confidentialité, et une adresse inconnue est annoncée clairement', (tester) async {
    final api = FakeApi((o) => (401, {'code': 'unauthenticated'}));
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore()))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    final router = ProviderScope.containerOf(tester.element(find.byType(TidousApp))).read(routerProvider);

    // Sans compte, rien n'est demandé qui exige un compte.
    router.go('/');
    await tester.tap(find.text('J’ai 18 ans ou plus'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continuer sans connexion'));
    await tester.pumpAndSettle();
    expect(api.calls, isNot(contains('/v1/performers')));

    router.go('/confidentialite');
    await tester.pumpAndSettle();
    expect(find.text('Politique de confidentialité'), findsOneWidget);
    expect(find.text('En bref'), findsOneWidget);

    router.go('/nimporte/quoi');
    await tester.pumpAndSettle();
    expect(find.text('Cette page n’existe pas'), findsOneWidget);
    await tester.tap(find.text('Retour à l’accueil'));
    await tester.pumpAndSettle();
    expect(find.text('Cette page n’existe pas'), findsNothing);
  });

  testWidgets('connexion : affiche l’erreur du serveur puis ouvre l’accueil', (tester) async {
    final api = FakeApi(
      (o) => switch (o.path) {
        '/v1/auth/login' when (o.data as Map)['password'] == 'bon' => (200, {'accessToken': 'a', 'refreshToken': 'r'}),
        '/v1/auth/login' => (401, {'code': 'invalid_credentials', 'detail': 'E-mail ou mot de passe incorrect.'}),
        '/v1/videos' => (200, {'items': <dynamic>[]}),
        '/v1/context' => (200, {'country': 'HT', 'currency': 'HTG'}),
        _ => (200, me),
      },
    );
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore()))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    // Visiteur : l'âge est demandé avant tout aperçu.
    expect(find.text('J’ai 18 ans ou plus'), findsOneWidget);
    expect(find.text('Aucune publication pour le moment.'), findsNothing);
    // « Se connecter » reste grisé tant que l'âge n'est pas confirmé.
    FilledButton button(String label) => tester.widget<FilledButton>(find.widgetWithText(FilledButton, label));
    expect(button('Se connecter').onPressed, isNull);
    await tester.tap(find.text('J’ai 18 ans ou plus'));
    await tester.pumpAndSettle();
    expect(button('J’ai 18 ans ou plus').onPressed, isNull);
    expect(button('Se connecter').onPressed, isNotNull);
    await tester.tap(find.text('Se connecter'));
    await tester.pumpAndSettle();

    Future<void> login(String password) async {
      await tester.enterText(find.widgetWithText(TextFormField, 'Adresse e-mail'), 'alice@example.test');
      await tester.enterText(find.widgetWithText(TextFormField, 'Mot de passe'), password);
      await tester.tap(find.text('Se connecter'));
      await tester.pumpAndSettle();
    }

    await login('faux');
    expect(find.text('E-mail ou mot de passe incorrect.'), findsOneWidget);
    await login('bon');
    // Sans publication, l'accueil le dit : aucun contenu inventé.
    expect(find.text('Aucune publication pour le moment.'), findsOneWidget);
    expect(find.text('DÉMO'), findsNothing);
    await tester.tap(find.byTooltip('Menu'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('Paramètres'),
      100,
      scrollable: find.descendant(of: find.byType(Drawer), matching: find.byType(Scrollable)),
    );
    await tester.ensureVisible(find.text('Paramètres'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Paramètres'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Devises : gourdes (HTG) et dollars (USD)'), 100, scrollable: find.byType(Scrollable).last);
    expect(find.text('Devises : gourdes (HTG) et dollars (USD)'), findsOneWidget);
  });

  testWidgets('historique : liste ce qui a été vu et l’efface après confirmation', (tester) async {
    var cleared = false;
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r2'});
      if (o.path == '/v1/history' && o.method == 'DELETE') {
        cleared = true;
        return (200, {});
      }
      if (o.path == '/v1/history') {
        return (
          200,
          {
            'items': [
              if (!cleared) {'id': 'v1', 'title': 'Déjà vue', 'description': '', 'status': 'published', 'author': 'jean'},
            ],
          },
        );
      }
      return (200, {...me, 'items': []});
    });
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore('r1')))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    ProviderScope.containerOf(tester.element(find.byType(TidousApp))).read(routerProvider).go('/historique');
    await tester.pumpAndSettle();
    expect(find.text('Déjà vue'), findsOneWidget);
    await tester.tap(find.byTooltip('Tout effacer'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Effacer'));
    await tester.pumpAndSettle();
    expect(find.text('Aucune vidéo regardée.'), findsOneWidget);
  });

  testWidgets('profil : enregistre les changements', (tester) async {
    Map<String, dynamic>? sent;
    final api = FakeApi((o) {
      if (o.method == 'PATCH') {
        sent = o.data as Map<String, dynamic>;
        return (200, {...me, 'displayName': 'Alice B', 'bio': 'Salut', 'visibility': 'private'});
      }
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r2'});
      if (o.path == '/v1/context') return (200, {'country': null, 'currency': 'USD'});
      return (200, me);
    });
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore('r1')))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Profil'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Modifier mon profil'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'Pseudo affiché'), 'Alice B');
    await tester.tap(find.byType(Switch));
    await tester.tap(find.text('Enregistrer'));
    await tester.pumpAndSettle();
    expect(sent, {'displayName': 'Alice B', 'bio': '', 'visibility': 'private'});
    expect(find.text('Profil enregistré.'), findsOneWidget);
  });

  testWidgets('publication : exige les personnes filmées puis envoie la vidéo', (tester) async {
    tester.view.physicalSize = const Size(800, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Object? published;
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r2'});
      if (o.path == '/v1/profiles/me') return (200, me);
      if (o.path == '/v1/uploads') return (201, {'id': 'u1', 'uploadUrl': '/v1/uploads/u1/content'});
      if (o.path == '/v1/performers') {
        return (
          200,
          {
            'items': [
              {'id': 'me', 'legalName': 'Alice Test', 'status': 'verified', 'isSelf': true},
            ],
          },
        );
      }
      if (o.path == '/v1/videos' && o.method == 'POST') {
        published = o.data;
        return (201, {'id': 'v1', 'status': 'processing'});
      }
      return (200, {'items': <Object>[], 'currency': 'HTG'});
    });
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(client(api, MemoryStore('r1'))),
          deviceGalleryProvider.overrideWithValue(false),
          mediaPickerProvider.overrideWithValue(() async => [PickedFile('clip.mp4', 3, () => Stream.value(Uint8List(3)))]),
        ],
        child: const TidousApp(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Publier'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Photos et vidéos'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Continuer (1)'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Titre'), 'Mon clip');
    await tester.tap(find.widgetWithText(FilledButton, 'Publier'));
    await tester.pump();
    expect(find.textContaining('Indiquez les personnes filmées'), findsOneWidget);
    expect(published, isNull);

    await tester.tap(find.text('Personne n’apparaît'));
    await tester.tap(find.textContaining('Je détiens les droits'));
    await tester.tap(find.widgetWithText(FilledButton, 'Publier'));
    await tester.pumpAndSettle();
    expect(published, containsPair('noPeople', true));
    expect(published, containsPair('uploadId', 'u1'));
    expect(api.calls, contains('/v1/uploads/u1/content'));
  });

  test('vidéos proposées : 2 par ligne sur téléphone, 4 sur tablette, 6 sur ordinateur', () {
    expect([390.0, 820.0, 1440.0].map(suggestionColumns), [2, 4, 6]);
  });

  testWidgets('langue : le choix traduit les écrans et se change à tout moment', (tester) async {
    final api = FakeApi((o) => (401, {'code': 'unauthenticated'}));
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore()))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('English'));
    await tester.pumpAndSettle();
    expect(find.text('I am 18 or older'), findsOneWidget);
    await tester.tap(find.text('Español'));
    await tester.pumpAndSettle();
    expect(find.text('Tengo 18 años o más'), findsOneWidget);
  });
}
