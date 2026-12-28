import 'dart:math' as math;

import '../../../core/widgets/loading.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'order_tile.dart';

/// Administration : ce qui a été vendu, ce qui revient à Tidous et aux créateurs, et les remboursements.
class FinancePage extends ConsumerWidget {
  const FinancePage({super.key});

  Future<void> _refund(BuildContext context, WidgetRef ref, Order order) async {
    var reference = '';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Rembourser {0} à @{1}', [order.amount, order.buyer ?? ''])),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(tr('Rendez d’abord l’argent hors de l’application, puis notez la transaction ici. L’accès sera retiré.')),
            TextField(
              decoration: InputDecoration(labelText: tr('Numéro de transaction')),
              onChanged: (value) => reference = value.trim(),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Annuler'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Rembourser'))),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    var message = tr('Remboursement enregistré.');
    try {
      await ref.read(billingRepositoryProvider).refund(order.id, reference);
      ref.invalidate(allOrdersProvider);
      ref.invalidate(financeProvider);
    } catch (e) {
      message = errorMessage(e);
    }
    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  /// Deux par ligne sur un téléphone.
  Widget _figure(BuildContext context, String label, int cents) => SizedBox(
    width: math.min(170.0, (MediaQuery.sizeOf(context).width - 24) / 2),
    child: Card(
      color: TidousColors.surface,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(color: TidousColors.muted)),
            Text(money(null, cents, 'USD'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          ],
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final finance = ref.watch(financeProvider);
    final orders = ref.watch(allOrdersProvider).value ?? const <Order>[];
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/moderation')),
        title: Text(tr('Finances')),
      ),
      body: finance.when(
        loading: () => const Center(child: Loading()),
        error: (e, _) => Center(child: Text(errorMessage(e))),
        data: (f) => ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Wrap(
              children: [
                _figure(context, tr('Ventes'), f.sales),
                _figure(context, tr('Part de Tidous'), f.platform),
                _figure(context, tr('À payer aux créateurs'), f.owed),
                _figure(context, tr('Déjà payé'), f.paid),
                _figure(context, tr('Remboursé'), f.refunded),
              ],
            ),
            if (f.test > 0)
              Padding(
                padding: const EdgeInsets.all(8),
                child: Text(tr('Dont paiements de test : {0}', [money(null, f.test, 'USD')]), style: const TextStyle(color: TidousColors.pink)),
              ),
            if (f.errors > 0)
              Padding(
                padding: const EdgeInsets.all(8),
                child: Text(tr('Confirmations de paiement à vérifier : {0}', [f.errors]), style: const TextStyle(color: TidousColors.pink)),
              ),
            const SizedBox(height: 8),
            Text(tr('Commandes'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
            if (orders.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(tr('Aucune vente pour le moment.'))),
            for (final o in orders)
              OrderTile(
                o,
                action: o.status == 'succeeded' ? IconButton(tooltip: tr('Rembourser'), icon: const Icon(Icons.undo), onPressed: () => _refund(context, ref, o)) : const SizedBox(width: 48),
              ),
          ],
        ),
      ),
    );
  }
}
