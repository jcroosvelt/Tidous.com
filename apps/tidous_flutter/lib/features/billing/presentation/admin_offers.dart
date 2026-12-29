import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';

/// Administration : prix des offres et abonnements accordés à la main.
class AdminOffers extends ConsumerStatefulWidget {
  const AdminOffers({super.key});

  @override
  ConsumerState<AdminOffers> createState() => _AdminOffersState();
}

class _AdminOffersState extends ConsumerState<AdminOffers> {
  final _fields = {
    for (final code in ['monthly', 'annual']) code: TextEditingController(),
  };
  final _username = TextEditingController();
  final _commission = TextEditingController();
  final _rate = TextEditingController();

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    _username.dispose();
    _commission.dispose();
    _rate.dispose();
    super.dispose();
  }

  Future<void> _run(String done, Future<void> Function() action) async {
    String message = done;
    try {
      await action();
      ref.invalidate(plansProvider);
      ref.invalidate(payoutsProvider);
      ref.invalidate(commissionProvider);
      ref.invalidate(exchangeRateProvider);
    } catch (e) {
      message = errorMessage(e);
    }
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) => ExpansionTile(
    tilePadding: EdgeInsets.zero,
    title: Text(tr('Prix, taux et commission'), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
    children: [
      TextField(
        controller: _rate,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: tr('Taux : gourdes pour 1 dollar US'),
          helperText: switch (ref.watch(exchangeRateProvider).value) {
            null => tr('Pas encore fixé.'),
            final rate => tr('Actuel : 1 \$ US = {0} HTG', [rate == rate.roundToDouble() ? rate.round() : rate.toString().replaceAll('.', ',')]),
          },
        ),
      ),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(
          onPressed: () {
            final rate = double.tryParse(_rate.text.trim().replaceAll(',', '.'));
            _run(tr('Taux enregistré.'), () async {
              if (rate == null) throw const FormatException();
              await ref.read(billingRepositoryProvider).setExchangeRate(rate);
            });
          },
          child: Text(tr('Enregistrer le taux')),
        ),
      ),
      TextField(
        controller: _commission,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: tr('Ma part sur les revenus des créateurs (%)'),
          helperText: ref.watch(commissionProvider).value == null ? tr('Pas encore fixée.') : tr('Actuelle : {0}', [percentLabel(ref.watch(commissionProvider).value!)]),
        ),
      ),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(
          onPressed: () {
            final percent = double.tryParse(_commission.text.trim().replaceAll(',', '.'));
            _run(tr('Commission enregistrée.'), () async {
              if (percent == null) throw const FormatException();
              await ref.read(billingRepositoryProvider).setCommission(percent);
            });
          },
          child: Text(tr('Enregistrer la commission')),
        ),
      ),
      for (final entry in _fields.entries) ...[
        Align(
          alignment: Alignment.centerLeft,
          child: Text(entry.key == 'annual' ? tr('Annuel') : tr('Mensuel'), style: const TextStyle(color: TidousColors.muted)),
        ),
        for (final plan in ref.watch(plansProvider).value?.items.where((plan) => plan.code == entry.key) ?? const <Plan>[])
          Align(
            alignment: Alignment.centerLeft,
            child: Text(plan.usd == null ? tr('Pas encore fixé.') : tr('Actuel : {0}', [money(plan.htg, plan.usd, 'HTG')]), style: const TextStyle(fontWeight: FontWeight.w700)),
          ),
        const SizedBox(height: 6),
        TextField(
          controller: entry.value,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: tr('Prix en dollars US'), helperText: tr('Le prix en gourdes suit le taux.')),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () {
              final usd = parsePrice(entry.value.text);
              _run(tr('Prix enregistrés.'), () async {
                if (usd == null) throw const FormatException();
                await ref.read(billingRepositoryProvider).setPlanPrices(entry.key, usd);
              });
            },
            child: Text(tr('Enregistrer le prix')),
          ),
        ),
      ],
      TextField(
        controller: _username,
        decoration: InputDecoration(labelText: tr('Pseudo à abonner')),
      ),
      Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          for (final (code, label) in [('monthly', tr('Offrir 1 mois')), ('annual', tr('Offrir 1 an'))])
            TextButton(onPressed: () => _run(tr('Abonnement accordé.'), () => ref.read(billingRepositoryProvider).grant(_username.text.trim(), code)), child: Text(label)),
        ],
      ),
    ],
  );
}
