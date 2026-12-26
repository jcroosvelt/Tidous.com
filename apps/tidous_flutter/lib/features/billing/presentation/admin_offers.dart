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

  @override
  void dispose() {
    for (final f in _fields.values) {
      f.htg.dispose();
      f.usd.dispose();
    }
    _username.dispose();
    super.dispose();
  }

  Future<void> _run(String done, Future<void> Function() action) async {
    String message = done;
    try {
      await action();
      ref.invalidate(plansProvider);
    } catch (e) {
      message = errorMessage(e);
    }
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) => ExpansionTile(
    tilePadding: EdgeInsets.zero,
    title: const Text('Offres d’abonnement', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
    children: [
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
                if (htg == null || usd == null) throw const FormatException();
                await ref.read(billingRepositoryProvider).setPlanPrices(entry.key, htg, usd);
              });
            },
            child: const Text('Enregistrer le prix'),
          ),
        ),
      ],
      TextField(
        controller: _username,
        decoration: const InputDecoration(labelText: 'Nom d’utilisateur à abonner'),
      ),
      Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          for (final (code, label) in [('monthly', 'Offrir 1 mois'), ('annual', 'Offrir 1 an')])
            TextButton(onPressed: () => _run('Abonnement accordé.', () => ref.read(billingRepositoryProvider).grant(_username.text.trim(), code)), child: Text(label)),
        ],
      ),
    ],
  );
}
