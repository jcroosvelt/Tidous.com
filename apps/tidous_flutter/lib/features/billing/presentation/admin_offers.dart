import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'price_fields.dart';

/// Administration : prix des offres et abonnements accordés à la main.
class AdminOffers extends ConsumerStatefulWidget {
  const AdminOffers({super.key});

  @override
  ConsumerState<AdminOffers> createState() => _AdminOffersState();
}

class _AdminOffersState extends ConsumerState<AdminOffers> {
  final _fields = {
    for (final code in ['monthly', 'annual']) code: (htg: TextEditingController(), usd: TextEditingController()),
  };
  final _username = TextEditingController();
  final _creator = TextEditingController();
  final _commission = TextEditingController();
  final _rate = TextEditingController();

  @override
  void dispose() {
    for (final f in _fields.values) {
      f.htg.dispose();
      f.usd.dispose();
    }
    _username.dispose();
    _creator.dispose();
    _commission.dispose();
    _rate.dispose();
    super.dispose();
  }

  Future<void> _run(String done, Future<void> Function() action) async {
    String message = done;
    try {
      await action();
      ref.invalidate(plansProvider);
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
    title: const Text('Prix, taux et commission', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
    children: [
      TextField(
        controller: _rate,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: 'Taux : gourdes pour 1 dollar US',
          helperText: switch (ref.watch(exchangeRateProvider).value) {
            null => 'Pas encore fixé.',
            final rate => 'Actuel : 1 \$ US = ${rate == rate.roundToDouble() ? rate.round() : rate.toString().replaceAll('.', ',')} HTG',
          },
        ),
      ),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(
          onPressed: () {
            final rate = double.tryParse(_rate.text.trim().replaceAll(',', '.'));
            _run('Taux enregistré.', () async {
              if (rate == null) throw const FormatException();
              await ref.read(billingRepositoryProvider).setExchangeRate(rate);
            });
          },
          child: const Text('Enregistrer le taux'),
        ),
      ),
      TextField(
        controller: _commission,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: InputDecoration(
          labelText: 'Ma part sur les revenus des créateurs (%)',
          helperText: ref.watch(commissionProvider).value == null ? 'Pas encore fixée.' : 'Actuelle : ${percentLabel(ref.watch(commissionProvider).value!)}',
        ),
      ),
      Align(
        alignment: Alignment.centerRight,
        child: TextButton(
          onPressed: () {
            final percent = double.tryParse(_commission.text.trim().replaceAll(',', '.'));
            _run('Commission enregistrée.', () async {
              if (percent == null) throw const FormatException();
              await ref.read(billingRepositoryProvider).setCommission(percent);
            });
          },
          child: const Text('Enregistrer la commission'),
        ),
      ),
      for (final entry in _fields.entries) ...[
        Align(
          alignment: Alignment.centerLeft,
          child: Text(entry.key == 'annual' ? 'Annuel' : 'Mensuel', style: const TextStyle(color: TidousColors.muted)),
        ),
        const SizedBox(height: 6),
        PriceFields(htg: entry.value.htg, usd: entry.value.usd),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () {
              final htg = parsePrice(entry.value.htg.text), usd = parsePrice(entry.value.usd.text);
              _run('Prix enregistrés.', () async {
                if (usd == null || (htg == null && entry.value.htg.text.trim().isNotEmpty)) throw const FormatException();
                await ref.read(billingRepositoryProvider).setPlanPrices(entry.key, htg, usd);
              });
            },
            child: const Text('Enregistrer le prix'),
          ),
        ),
      ],
      TextField(
        controller: _username,
        decoration: const InputDecoration(labelText: 'Pseudo à abonner'),
      ),
      const SizedBox(height: 8),
      TextField(
        controller: _creator,
        decoration: const InputDecoration(labelText: 'Au créateur (vide : abonnement Tidous)'),
      ),
      Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          for (final (code, label) in [('monthly', 'Offrir 1 mois'), ('annual', 'Offrir 1 an')])
            TextButton(
              onPressed: () => _run('Abonnement accordé.', () => ref.read(billingRepositoryProvider).grant(_username.text.trim(), code, creator: _creator.text.trim())),
              child: Text(label),
            ),
        ],
      ),
    ],
  );
}
