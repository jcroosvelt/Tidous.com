import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'admin_payouts.dart';

/// Le créateur choisit comment il veut être payé. Aucun numéro de carte n'est demandé.
class PayoutAccountForm extends ConsumerStatefulWidget {
  const PayoutAccountForm({super.key});

  @override
  ConsumerState<PayoutAccountForm> createState() => _PayoutAccountFormState();
}

class _PayoutAccountFormState extends ConsumerState<PayoutAccountForm> {
  final _name = TextEditingController();
  final _number = TextEditingController();
  final _detail = TextEditingController();
  var _method = 'moncash';
  var _loaded = false;
  String? _message;

  @override
  void dispose() {
    _name.dispose();
    _number.dispose();
    _detail.dispose();
    super.dispose();
  }

  void _choose(String method) => setState(() {
    _method = method;
    _message = null;
    _detail.clear();
  });

  bool get _mobile => _method == 'moncash' || _method == 'natcash';

  Future<void> _save() async {
    if (_name.text.trim().length < 2 || _number.text.trim().length < 3 || (!_mobile && _detail.text.trim().length < 2)) {
      return setState(() => _message = tr('Remplissez tous les champs.'));
    }
    var message = tr('Compte enregistré.');
    try {
      await ref.read(billingRepositoryProvider).setPayoutAccount((method: _method, holderName: _name.text.trim(), number: _number.text.trim(), detail: _mobile ? null : _detail.text.trim()));
      ref.invalidate(payoutAccountProvider);
    } catch (e) {
      message = errorMessage(e);
    }
    if (mounted) setState(() => _message = message);
  }

  @override
  Widget build(BuildContext context) {
    final saved = ref.watch(payoutAccountProvider);
    // Les champs sont remplis une seule fois avec le compte déjà enregistré.
    if (!_loaded && saved.hasValue) {
      _loaded = true;
      if (saved.value case final a?) {
        _method = a.method;
        _name.text = a.holderName;
        _number.text = a.number;
        _detail.text = a.detail ?? '';
      }
    }
    // Libellés du champ propre au moyen choisi (aucun pour MonCash et NatCash) et de l'identifiant.
    final (detailLabel, numberLabel) = switch (_method) {
      'bank' => (tr('Nom de la banque'), tr('Numéro de compte bancaire')),
      'western_union' => (tr('Ville et pays de retrait'), tr('Numéro de téléphone')),
      'other' => (tr('Nom du service'), tr('Numéro, e-mail ou identifiant du compte')),
      _ => (null, tr('Numéro de téléphone du compte')),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(tr('Comment recevoir mes revenus'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [for (final MapEntry(:key, :value) in payoutMethods.entries) ChoiceChip(label: Text(tr(value)), selected: key == _method, onSelected: (_) => _choose(key))],
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _name,
          decoration: InputDecoration(labelText: _method == 'western_union' ? tr('Nom complet (comme sur la pièce)') : tr('Nom du titulaire du compte')),
        ),
        const SizedBox(height: 8),
        if (detailLabel != null) ...[
          TextField(
            controller: _detail,
            decoration: InputDecoration(labelText: detailLabel),
          ),
          const SizedBox(height: 8),
        ],
        TextField(
          controller: _number,
          keyboardType: _method == 'bank' || _method == 'other' ? TextInputType.text : TextInputType.phone,
          decoration: InputDecoration(labelText: numberLabel),
        ),
        const SizedBox(height: 4),
        Text(tr('Vérifiez bien le numéro. N’indiquez jamais un numéro de carte ni un code secret.'), style: const TextStyle(color: TidousColors.muted, fontSize: 12)),
        const SizedBox(height: 8),
        if (_message != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_message!)),
        FilledButton(onPressed: saved.hasValue ? _save : null, child: Text(tr('Enregistrer le compte'))),
      ],
    );
  }
}
