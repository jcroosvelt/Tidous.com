import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../home/presentation/home_page.dart';
import '../data/billing.dart';
import 'checkout.dart';

/// Abonnement Tidous, mensuel ou annuel.
class PlansPage extends ConsumerWidget {
  const PlansPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final payable = ref.watch(paymentsProvider).value?.available ?? false;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Abonnement Tidous')),
      ),
      body: ref
          .watch(plansProvider)
          .when(
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (plans) => ListView(
              padding: const EdgeInsets.all(20),
              children: [
                if (plans.activeUntil case final until?)
                  Card(
                    color: TidousColors.surface,
                    child: ListTile(
                      leading: const Icon(Icons.verified, color: Color(0xFF4ADE80)),
                      title: Text(tr('Abonnement actif')),
                      subtitle: Text(tr('Jusqu’au {0}', ['${until.day.toString().padLeft(2, '0')}/${until.month.toString().padLeft(2, '0')}/${until.year}'])),
                    ),
                  ),
                Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text(tr('Les contenus gratuits restent gratuits. L’abonnement ajoute :'))),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.download, color: TidousColors.pink),
                  title: Text(tr('Le téléchargement des vidéos et des photos')),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.screenshot_outlined, color: TidousColors.pink),
                  title: Text(tr('Les captures d’écran')),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.apps, color: TidousColors.pink),
                  title: Text(tr('Le choix de l’icône de l’application')),
                ),
                for (final plan in plans.items)
                  Container(
                    margin: const EdgeInsets.only(top: 14),
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(gradient: TidousColors.gradient, borderRadius: BorderRadius.circular(20)),
                    child: Container(
                      padding: const EdgeInsets.all(18),
                      decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(18)),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(plan.label, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                                Text(
                                  plan.usd == null ? tr('Prix à venir') : '${money(plan.htg, plan.usd, currency)} / ${plan.code == 'annual' ? tr('an') : tr('mois')}',
                                  style: const TextStyle(color: TidousColors.muted),
                                ),
                              ],
                            ),
                          ),
                          FilledButton(
                            onPressed: !payable || plan.usd == null
                                ? null
                                : () async {
                                    final paid = await checkout(
                                      context,
                                      title: '${tr('Abonnement Tidous')} · ${plan.label}',
                                      price: money(plan.htg, plan.usd, currency),
                                      terms: tr('Abonnement Tidous.'),
                                      renews: true,
                                      item: {'kind': 'platform', 'plan': plan.code},
                                    );
                                    if (paid) ref.invalidate(plansProvider);
                                  },
                            child: Text(payable ? tr('Choisir') : tr('Bientôt')),
                          ),
                        ],
                      ),
                    ),
                  ),
                if (!payable)
                  Padding(
                    padding: EdgeInsets.only(top: 18),
                    child: Text(tr('Le paiement par MonCash, NatCash et carte bancaire n’est pas encore activé.'), style: TextStyle(color: TidousColors.muted)),
                  ),
              ],
            ),
          ),
    );
  }
}
