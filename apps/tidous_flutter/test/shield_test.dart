import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/shield/data/shield.dart';
import 'package:tidous_flutter/features/shield/presentation/shield_gate.dart';

void main() {
  Future<void> pump(WidgetTester tester, {required bool subscribed}) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [subscribedProvider.overrideWithValue(subscribed)],
        child: const MaterialApp(home: ShieldGate(web: true, child: Text('vidéo'))),
      ),
    );
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await tester.pump();
  }

  testWidgets('masque la page Web d’un non-abonné qui passe à un autre outil', (tester) async {
    await pump(tester, subscribed: false);
    expect(find.textContaining('Contenu masqué'), findsOneWidget);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    expect(find.textContaining('Contenu masqué'), findsNothing);
  });

  testWidgets('ne masque rien pour un abonné', (tester) async {
    await pump(tester, subscribed: true);
    expect(find.textContaining('Contenu masqué'), findsNothing);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  });
}
