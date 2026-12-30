import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/app/app.dart';
import 'package:tidous_flutter/app/router/app_router.dart';
import 'package:tidous_flutter/core/network/api_client.dart';
import 'package:tidous_flutter/core/widgets/reel_icon.dart';

import 'app_test.dart' show FakeApi, MemoryStore, client, me;

Map<String, Object> post(String id, String title) => {
  'id': id,
  'title': title,
  'description': '',
  'status': 'published',
  'author': 'maria',
  'likes': 4,
  'comments': 2,
  'myReaction': 0,
  'saved': false,
};

void main() {
  // Sans lecteur vidéo dans les essais, la publication dit qu'il ne peut pas être lu : les boutons restent là.
  Future<(FakeApi, ProviderContainer)> open(WidgetTester tester, String path) async {
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/refresh') return (200, {'accessToken': 'a', 'refreshToken': 'r2'});
      if (o.path == '/v1/videos') return (200, {'items': [post('a', 'Premier'), post('b', 'Deuxième')], 'nextBefore': null});
      if (o.path.startsWith('/v1/videos/a')) return (200, post('a', 'Premier'));
      if (o.path.startsWith('/v1/videos/b')) return (200, post('b', 'Deuxième'));
      return (200, {...me, 'items': [], 'total': 0, 'enabled': true});
    });
    tester.platformDispatcher.localeTestValue = const Locale('fr');
    addTearDown(tester.platformDispatcher.clearLocaleTestValue);
    await tester.pumpWidget(ProviderScope(overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore('r1')))], child: const TidousApp(showCookieBanner: false)));
    await tester.pumpAndSettle();
    final container = ProviderScope.containerOf(tester.element(find.byType(TidousApp)));
    container.read(routerProvider).go(path);
    await tester.pumpAndSettle();
    return (api, container);
  }

  testWidgets('fil : boutons à droite, « j’aime » envoyé, glisser vers le haut montre le suivant', (tester) async {
    final (api, _) = await open(tester, '/');
    expect(find.text('Premier'), findsOneWidget);
    for (final label in ['J’aime', 'Commentaires', 'Enregistrer', 'Partager', 'Télécharger', 'Signaler']) {
      expect(find.byTooltip(label), findsOneWidget, reason: label);
    }
    await tester.tap(find.byTooltip('J’aime'));
    await tester.pumpAndSettle();
    expect(api.calls, contains('/v1/videos/a/reaction'));
    await tester.tap(find.byTooltip('Commentaires'));
    await tester.pumpAndSettle();
    expect(api.calls, contains('/v1/videos/a/comments'));
    await tester.tapAt(const Offset(20, 40));
    await tester.pumpAndSettle();
    await tester.fling(find.byType(PageView).first, const Offset(0, -400), 1500);
    await tester.pumpAndSettle();
    expect(find.text('Deuxième'), findsOneWidget);
    // Après le dernier, la liste recommence.
    await tester.fling(find.byType(PageView).first, const Offset(0, -400), 1500);
    await tester.pumpAndSettle();
    expect(find.text('Premier'), findsOneWidget);
  });

  testWidgets('une publication ouverte ailleurs s’affiche dans le fil, avec un retour', (tester) async {
    final (_, _) = await open(tester, '/video/b');
    expect(find.byType(PageView), findsWidgets);
    expect(find.text('Deuxième'), findsOneWidget);
    expect(find.byTooltip('Retour'), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w is ReelIcon && w.glyph == ReelGlyph.share), findsOneWidget);
  });
}
