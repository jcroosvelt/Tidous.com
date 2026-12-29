import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/core/widgets/confirm_password.dart';

import 'app_test.dart' show FakeApi, MemoryStore, client;

void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => binding.platformDispatcher.localeTestValue = const Locale('fr'));

  testWidgets('une action sur l’argent redemande le mot de passe puis repart', (tester) async {
    var confirmed = false;
    var saved = 0;
    final api = FakeApi((o) {
      if (o.path == '/v1/auth/confirm') {
        if ((o.data as Map)['password'] != 'mot-de-passe-long') return (403, {'code': 'wrong_password', 'detail': 'Mot de passe incorrect.'});
        confirmed = true;
        return (200, <String, dynamic>{});
      }
      if (!confirmed) return (403, {'code': 'confirmation_required', 'detail': 'Confirmez avec votre mot de passe.'});
      saved++;
      return (200, <String, dynamic>{});
    });
    final dio = client(api, MemoryStore('r1')).dio;
    await tester.pumpWidget(MaterialApp(navigatorKey: rootNavigator, home: const SizedBox()));

    // Annuler : l'action n'est pas faite.
    DioException? refused;
    dio.put<void>('/v1/admin/exchange-rate', data: {'htgPerUsd': 139}).catchError((Object e) {
      refused = e as DioException;
      return Response<void>(requestOptions: RequestOptions());
    });
    await tester.pumpAndSettle();
    await tester.tap(find.text('Annuler'));
    await tester.pumpAndSettle();
    expect(refused?.response?.statusCode, 403);
    expect(saved, 0);

    var done = false;
    dio.put<void>('/v1/admin/exchange-rate', data: {'htgPerUsd': 139}).then((_) => done = true);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'mauvais');
    await tester.pump();
    await tester.tap(find.text('Confirmer'));
    await tester.pumpAndSettle();
    expect(find.text('Mot de passe incorrect.'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'mot-de-passe-long');
    await tester.pump();
    await tester.tap(find.text('Confirmer'));
    await tester.pumpAndSettle();
    expect(done, isTrue);
    expect(saved, 1);
    expect(find.byType(AlertDialog), findsNothing);
  });
}
