import '../../../core/i18n/i18n.dart';

import '../../communication/data/communication.dart';
import '../../communication/ui/call_price_section.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'price_fields.dart';
import '../../requests/presentation/request_widgets.dart';

/// Le créateur fixe le prix de l'abonnement à son profil.
class CreatorPricesPage extends ConsumerStatefulWidget {
  const CreatorPricesPage({super.key});

  @override
  ConsumerState<CreatorPricesPage> createState() => _CreatorPricesPageState();
}

class _CreatorPricesPageState extends ConsumerState<CreatorPricesPage> {
  final _htg = TextEditingController();
  final _usd = TextEditingController();
  String? _message;

  @override
  void initState() {
    super.initState();
    ref.listenManual(creatorPricesProvider, (_, next) {
      final prices = next.value;
      if (prices?.htg != null) _htg.text = (prices!.htg! / 100).toStringAsFixed(prices.htg! % 100 == 0 ? 0 : 2);
      if (prices?.usd != null) _usd.text = (prices!.usd! / 100).toStringAsFixed(prices.usd! % 100 == 0 ? 0 : 2);
    }, fireImmediately: true);
  }

  @override
  void dispose() {
    _htg.dispose();
    _usd.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final empty = _htg.text.trim().isEmpty && _usd.text.trim().isEmpty;
    final htg = parsePrice(_htg.text), usd = parsePrice(_usd.text);
    if (!empty && (usd == null || (htg == null && _htg.text.trim().isNotEmpty))) return setState(() => _message = tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    try {
      await ref.read(billingRepositoryProvider).setCreatorPrices(htg, usd);
      if (mounted) setState(() => _message = empty ? tr('Abonnement désactivé.') : tr('Prix enregistrés.'));
    } catch (e) {
      if (mounted) setState(() => _message = errorMessage(e));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      title: Text(tr('Mes tarifs')),
    ),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(tr('Abonnement à mon profil (par mois)'), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        const SizedBox(height: 4),
        Text(tr('Laissez vide pour ne pas proposer d’abonnement. Le prix d’une vidéo ou d’une photo à l’unité se fixe au moment de la publier.'), style: TextStyle(color: TidousColors.muted)),
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(switch (ref.watch(commissionProvider).value) {
            null => tr('La part retenue par Tidous n’est pas encore fixée.'),
            final percent => tr('Tidous retient {0} de vos revenus.', [percentLabel(percent)]),
          }),
        ),
        const SizedBox(height: 16),
        PriceFields(htg: _htg, usd: _usd),
        const SizedBox(height: 16),
        if (_message != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(_message!)),
        FilledButton(onPressed: _save, child: Text(tr('Enregistrer'))),
        if (ref.watch(modulesProvider).value?.video ?? false) const CallPriceSection(),
        const Divider(height: 32),
        const AcceptRequestsSwitch(),
      ],
    ),
  );
}
