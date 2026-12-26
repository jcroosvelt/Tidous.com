import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'order_tile.dart';

/// Les commandes de la personne connectée.
class PurchasesPage extends ConsumerWidget {
  const PurchasesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      title: Text(tr('Mes achats')),
    ),
    body: ref
        .watch(myOrdersProvider)
        .when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (orders) => orders.isEmpty ? Center(child: Text(tr('Aucun achat pour le moment.'))) : ListView(padding: const EdgeInsets.all(12), children: [for (final o in orders) OrderTile(o)]),
        ),
  );
}
