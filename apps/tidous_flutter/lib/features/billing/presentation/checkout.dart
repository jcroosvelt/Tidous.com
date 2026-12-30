import '../../../core/widgets/loading.dart';

import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';
import 'payment_page.dart';

const _names = {'moncash': 'MonCash', 'natcash': 'NatCash', 'card': 'Carte bancaire'};

/// Feuille d'achat. Rend vrai quand le serveur a confirmé le paiement ; lui seul ouvre l'accès.
/// [item] : ce qui est demandé au serveur, qui fixe le prix.
Future<bool> checkout(BuildContext context, {required String title, required String price, required String terms, required Map<String, dynamic> item, bool renews = false}) async {
  final paid = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: TidousColors.surface,
    builder: (_) => _Checkout(title: title, price: price, terms: terms, item: item, renews: renews),
  );
  if (paid != true) return false;
  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Paiement confirmé.'))));
  return true;
}

class _Checkout extends ConsumerStatefulWidget {
  const _Checkout({required this.title, required this.price, required this.terms, required this.item, required this.renews});
  final String title, price, terms;
  final Map<String, dynamic> item;
  final bool renews;

  @override
  ConsumerState<_Checkout> createState() => _CheckoutState();
}

class _CheckoutState extends ConsumerState<_Checkout> {
  // Une seule clé par feuille : deux appuis ne font pas deux commandes.
  final _key = '${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 30)}';
  var _busy = false;
  String? _message;

  Future<void> _pay(bool success) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final repository = ref.read(billingRepositoryProvider);
    try {
      final order = await repository.createOrder(widget.item, _key);
      final result = await repository.simulate(order.id, success);
      if (!mounted) return;
      if (result.status == 'succeeded') return Navigator.pop(context, true);
      _message = tr('Le paiement a échoué. Aucun accès n’a été ouvert.');
    } catch (e) {
      _message = errorMessage(e);
    }
    if (mounted) setState(() => _busy = false);
  }

  /// Paiement sur la page du fournisseur, ouverte dans l'application.
  Future<void> _open(String method) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final order = await ref.read(billingRepositoryProvider).createOrder({...widget.item, 'method': method}, '$_key-$method');
      if (!mounted) return;
      if (order.status == 'succeeded') return Navigator.pop(context, true);
      final url = Uri.tryParse(order.paymentUrl ?? '');
      if (url == null || url.scheme != 'https') {
        _message = tr('Le paiement a échoué. Aucun accès n’a été ouvert.');
      } else {
        final paid = await Navigator.of(context, rootNavigator: true).push<bool>(
          MaterialPageRoute(
            builder: (_) => PaymentPage(order: order, url: url),
          ),
        );
        if (!mounted) return;
        if (paid == true) return Navigator.pop(context, true);
      }
    } catch (e) {
      _message = errorMessage(e);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final config = ref.watch(paymentsProvider).value;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(widget.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Text(widget.price, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Text(widget.terms, style: const TextStyle(color: TidousColors.muted)),
            // Les conditions de renouvellement sont dites avant de payer.
            if (widget.renews && config != null)
              Text(
                config.recurring ? tr('Renouvelé automatiquement à chaque échéance, au même prix. Vous pouvez annuler à tout moment dans « Mes achats ».') : tr('Sans renouvellement automatique.'),
                style: const TextStyle(color: TidousColors.muted),
              ),
            const SizedBox(height: 16),
            if (config == null)
              const Center(child: Loading())
            else if (config.available && config.methods.isNotEmpty)
              for (final method in config.methods)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: OutlinedButton(
                    onPressed: _busy || config.unavailable.contains(method) ? null : () => _open(method),
                    child: Text('${tr(_names[method] ?? method)}${config.unavailable.contains(method) ? ' (${tr('indisponible')})' : ''}'),
                  ),
                )
            else if (!config.available || !config.test)
              Text(tr('Le paiement n’est pas encore activé.'))
            else ...[
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: const Color(0x33FBBF24), borderRadius: BorderRadius.circular(12)),
                child: Text(tr('Paiement de test : aucun argent n’est prélevé.')),
              ),
              const SizedBox(height: 12),
              FilledButton(onPressed: _busy ? null : () => _pay(true), child: Text(tr('Payer (test)'))),
              TextButton(onPressed: _busy ? null : () => _pay(false), child: Text(tr('Simuler un échec'))),
            ],
            if (_message case final message?)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(message, style: const TextStyle(color: TidousColors.pink)),
              ),
          ],
        ),
      ),
    );
  }
}
