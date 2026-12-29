import '../../../core/widgets/loading.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'admin_payouts.dart';
import 'payout_account_form.dart';

/// Ce que le créateur a gagné, ce qui lui reste à recevoir et ce qui lui a été versé.
class EarningsPage extends ConsumerWidget {
  const EarningsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final earnings = ref.watch(earningsProvider);
    final commission = ref.watch(commissionProvider).value;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Mes revenus')),
      ),
      body: earnings.when(
        loading: () => const Center(child: Loading()),
        error: (error, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(errorMessage(error)),
              TextButton(onPressed: () => ref.invalidate(earningsProvider), child: Text(tr('Réessayer'))),
            ],
          ),
        ),
        data: (lines) {
          final waiting = lines.where((p) => p.status != 'paid');
          final usd = waiting.fold(0, (sum, p) => sum + p.netUsd);
          // Sans taux de change fixé, le total ne s'affiche qu'en dollars.
          final htg = waiting.any((p) => p.netHtg == null) ? null : waiting.fold(0, (sum, p) => sum + p.netHtg!);
          return ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Text(tr('À recevoir'), style: const TextStyle(color: TidousColors.muted)),
              Text(money(htg, usd, htg == null ? 'USD' : 'HTG'), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              Text(tr('Les créateurs sont payés entre le 25 et le 5.'), style: const TextStyle(color: TidousColors.muted)),
              if (commission != null) Text(tr('Tidous retient {0} de vos revenus.', [percentLabel(commission)]), style: const TextStyle(color: TidousColors.muted)),
              const SizedBox(height: 16),
              const PayoutAccountForm(),
              const SizedBox(height: 16),
              if (lines.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 24),
                  child: Text(tr('Aucune vente pour le moment.'), textAlign: TextAlign.center),
                ),
              for (final p in lines) _Period(p),
            ],
          );
        },
      ),
    );
  }
}

class _Period extends StatelessWidget {
  const _Period(this.p);
  final Payout p;

  @override
  Widget build(BuildContext context) {
    final (from, to) = p.window;
    final status = switch (p.status) {
      'paid' => tr('Payé : {0}, transaction {1}', [tr(payoutMethods[p.method]!), p.reference]),
      'due' => tr('Paiement attendu avant le {0}', [to]),
      'late' => tr('En retard depuis le {0}', [to]),
      'offset' => tr('Retenu pour un remboursement'),
      _ => tr('En cours : se paie à partir du {0}', [from]),
    };
    return Card(
      margin: const EdgeInsets.only(top: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(tr('Période {0} · ventes : {1}', [p.period.split('-').reversed.join('/'), p.sales]), style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(tr('Encaissé : {0} · part Tidous : {1}', [money(null, p.grossUsd, 'USD'), money(null, p.commissionUsd, 'USD')])),
            if (p.deductedUsd > 0) Text(tr('Remboursements retenus : {0}', [money(null, p.deductedUsd, 'USD')])),
            Text(tr('Pour vous : {0}', [money(p.netHtg, p.netUsd, p.netHtg == null ? 'USD' : 'HTG')]), style: const TextStyle(fontWeight: FontWeight.w800)),
            Text(status, style: TextStyle(color: p.status == 'late' ? TidousColors.pink : TidousColors.muted)),
          ],
        ),
      ),
    );
  }
}
