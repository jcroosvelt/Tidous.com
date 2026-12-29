import '../../../core/widgets/loading.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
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
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (orders) {
            final subscriptions = ref.watch(mySubscriptionsProvider).value ?? const [];
            return ListView(
              padding: const EdgeInsets.all(12),
              children: [
                if (orders.isEmpty && subscriptions.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 40),
                    child: Center(child: Text(tr('Aucun achat pour le moment.'))),
                  ),
                for (final s in subscriptions) _SubscriptionTile(s),
                for (final o in orders) OrderTile(o),
                TextButton(onPressed: () => context.push('/contact?sujet=payment'), child: Text(tr('Un problème avec un achat ? Écrivez à l’équipe.'))),
              ],
            );
          },
        ),
  );
}

class _SubscriptionTile extends ConsumerWidget {
  const _SubscriptionTile(this.subscription);
  final Subscription subscription;

  Future<void> _cancel(BuildContext context, WidgetRef ref) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Annuler le renouvellement ?')),
        content: Text(tr('Vous gardez l’accès jusqu’à la fin de la période payée.')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Fermer'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Confirmer'))),
        ],
      ),
    );
    if (sure != true) return;
    try {
      await ref.read(billingRepositoryProvider).cancelSubscription(subscription.id);
      ref.invalidate(mySubscriptionsProvider);
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = subscription;
    final date = '${s.renewsAt.day.toString().padLeft(2, '0')}/${s.renewsAt.month.toString().padLeft(2, '0')}/${s.renewsAt.year}';
    final amount = '${(s.amountMinor / 100).toStringAsFixed(2)} ${s.currency}';
    return Card(
      child: ListTile(
        leading: const Icon(Icons.autorenew, color: TidousColors.pink),
        title: Text(s.creator == null ? tr('Abonnement Tidous') : tr('Abonnement à @{0}', [s.creator])),
        subtitle: Text(s.late ? tr('Paiement refusé : un nouvel essai aura lieu.') : tr('Prochain prélèvement : {0}, le {1}', [amount, date])),
        trailing: TextButton(onPressed: () => _cancel(context, ref), child: Text(tr('Annuler'))),
      ),
    );
  }
}
