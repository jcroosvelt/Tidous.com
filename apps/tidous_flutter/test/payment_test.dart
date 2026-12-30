import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:tidous_flutter/core/network/api_client.dart';
import 'package:tidous_flutter/features/billing/presentation/checkout.dart';
import 'package:tidous_flutter/features/billing/presentation/payment_page.dart';

import 'app_test.dart' show FakeApi, MemoryStore, client;

/// Fournisseur de paiement simulé, réservé aux tests.
void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => binding.platformDispatcher.localeTestValue = const Locale('fr'));

  var confirmed = false;
  Map<String, dynamic> order(String status) => {
    'id': 'o1',
    'kind': 'platform',
    'status': status,
    'amountMinor': 65000,
    'currency': 'HTG',
    'test': false,
    'createdAt': '2026-12-29T10:00:00Z',
    'paymentUrl': 'https://paiement.example.test/o1',
  };

  test('la page de retour du compte marchand est reconnue, quelle qu’elle soit', () {
    expect(isPaymentReturn(Uri.parse('https://autre-site.example/retour?statut=ok&id_transaction=1&refference_id=TD-abc')), isTrue);
    expect(isPaymentReturn(Uri.parse('https://plopplop.solutionip.app/square/payment?id_transaction=1')), isFalse);
    expect(isPaymentReturn(Uri.parse('https://autre-site.example/retour?statut=ok&refference_id=CMD-1')), isFalse);
  });

  testWidgets('le moyen choisi ouvre la page dans l’application ; seul le serveur confirme', (tester) async {
    confirmed = false;
    final sent = <Map<String, dynamic>>[];
    final api = FakeApi((o) {
      if (o.path == '/v1/payments/config') {
        return (
          200,
          {
            'available': true,
            'test': false,
            'recurring': false,
            'methods': ['moncash', 'natcash', 'card'],
            'unavailable': <String>[],
          },
        );
      }
      if (o.path == '/v1/orders') {
        sent.add(Map<String, dynamic>.from(o.data as Map));
        return (200, order('pending'));
      }
      if (o.path == '/v1/orders/o1/check') return (200, order(confirmed ? 'succeeded' : 'pending'));
      return (200, <String, dynamic>{});
    });
    bool? paid;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(client(api, MemoryStore('r1'))), paymentViewProvider.overrideWithValue((url, onReturn) => Text('page $url'))],
        child: MaterialApp(
          home: Builder(
            builder: (context) => TextButton(
              onPressed: () async => paid = await checkout(context, title: 'Abonnement', price: '5 \$ US', terms: 'Un mois.', item: {'kind': 'platform', 'plan': 'monthly'}),
              child: const Text('acheter'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('acheter'));
    await tester.pumpAndSettle();
    expect(find.text('MonCash'), findsOneWidget);
    expect(find.text('NatCash'), findsOneWidget);
    await tester.tap(find.text('Carte bancaire'));
    await tester.pumpAndSettle();
    expect(sent.single['method'], 'card');
    expect(find.text('page https://paiement.example.test/o1'), findsOneWidget);
    // Aucun bouton : le serveur est interrogé tout seul.
    expect(find.byType(FilledButton), findsNothing);
    await tester.pump(const Duration(seconds: 5));
    await tester.pump();
    expect(paid, isNull);
    confirmed = true;
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(paid, isTrue);
  });
}
