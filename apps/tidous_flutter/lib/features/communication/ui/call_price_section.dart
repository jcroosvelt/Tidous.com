import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/price_fields.dart';
import '../data/communication.dart';

/// Le créateur fixe le prix de son appel vidéo à deux.
class CallPriceSection extends ConsumerStatefulWidget {
  const CallPriceSection({super.key});

  @override
  ConsumerState<CallPriceSection> createState() => _CallPriceSectionState();
}

class _CallPriceSectionState extends ConsumerState<CallPriceSection> {
  final _htg = TextEditingController();
  final _usd = TextEditingController();
  final _minutes = TextEditingController();
  String? _message;

  @override
  void initState() {
    super.initState();
    ref.listenManual(callPriceProvider, (_, next) {
      String text(int? cents) => cents == null ? '' : (cents / 100).toStringAsFixed(cents % 100 == 0 ? 0 : 2);
      final price = next.value;
      if (price == null) return;
      _htg.text = text(price.htg);
      _usd.text = text(price.usd);
      _minutes.text = price.minutes?.toString() ?? '';
    }, fireImmediately: true);
  }

  @override
  void dispose() {
    _htg.dispose();
    _usd.dispose();
    _minutes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final empty = _htg.text.trim().isEmpty && _usd.text.trim().isEmpty;
    final htg = parsePrice(_htg.text), usd = parsePrice(_usd.text);
    if (!empty && (usd == null || (htg == null && _htg.text.trim().isNotEmpty))) return setState(() => _message = tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    final minutes = int.tryParse(_minutes.text.trim());
    if (!empty && (minutes == null || minutes < 1 || minutes > 180)) return setState(() => _message = tr('Indiquez la durée de l’appel, de 1 à 180 minutes.'));
    try {
      await ref.read(communicationProvider).setCallPrice(htg, usd, empty ? null : minutes);
      if (mounted) setState(() => _message = empty ? tr('Appels vidéo désactivés.') : tr('Prix enregistrés.'));
    } catch (e) {
      if (mounted) setState(() => _message = errorMessage(e));
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 12,
    children: [
      const Divider(height: 32),
      Text(tr('Appel vidéo à deux (par appel)'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      Text(tr('Payant. Laissez vide pour ne pas recevoir d’appels.')),
      PriceFields(htg: _htg, usd: _usd),
      TextField(
        controller: _minutes,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: tr('Durée de l’appel (minutes)')),
      ),
      if (_message != null) Text(_message!),
      FilledButton(onPressed: _save, child: Text(tr('Enregistrer le prix de l’appel'))),
    ],
  );
}
