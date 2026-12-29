import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';

/// La page du fournisseur de paiement, affichée dans l'application. Remplaçable dans les tests.
final paymentViewProvider = Provider<Widget Function(Uri url)>(
  (ref) =>
      (url) => _ProviderPage(url),
);

/// Rend vrai quand le serveur a confirmé le paiement. Ce que la page affiche ne compte pas.
class PaymentPage extends ConsumerStatefulWidget {
  const PaymentPage({super.key, required this.order, required this.url});
  final Order order;
  final Uri url;

  @override
  ConsumerState<PaymentPage> createState() => _PaymentPageState();
}

class _PaymentPageState extends ConsumerState<PaymentPage> {
  late final Timer _timer;
  late final Widget _page = ref.read(paymentViewProvider)(widget.url);
  // Cinq minutes de vérification ; ensuite, le bouton et « Mes achats » prennent le relais.
  var _left = 60;
  var _done = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 5), (timer) => _left-- > 0 ? _check() : timer.cancel());
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  Future<void> _check({bool asked = false}) async {
    try {
      final order = await ref.read(billingRepositoryProvider).check(widget.order.id);
      if (!mounted || _done) return;
      if (order.status == 'succeeded') {
        _done = true;
        return Navigator.pop(context, true);
      }
      if (asked) setState(() => _message = tr('Le paiement n’est pas encore confirmé.'));
    } catch (e) {
      if (asked && mounted) setState(() => _message = errorMessage(e));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Fermer'), icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context, false)),
      title: Text('${tr('Paiement')} · ${widget.order.amount}'),
    ),
    body: Column(
      children: [
        Expanded(child: _page),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  _message ?? tr('L’accès s’ouvre dès que le paiement est confirmé.'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: _message == null ? TidousColors.muted : TidousColors.pink),
                ),
                const SizedBox(height: 8),
                FilledButton(onPressed: () => _check(asked: true), child: Text(tr('J’ai payé, vérifier'))),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

class _ProviderPage extends StatefulWidget {
  const _ProviderPage(this.url);
  final Uri url;

  @override
  State<_ProviderPage> createState() => _ProviderPageState();
}

class _ProviderPageState extends State<_ProviderPage> {
  late final _controller = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setNavigationDelegate(
      NavigationDelegate(
        // Rien ne sort de la page : ni autre application, ni navigateur.
        onNavigationRequest: (request) => const {'https', 'about', 'data', 'blob'}.contains(Uri.tryParse(request.url)?.scheme) ? NavigationDecision.navigate : NavigationDecision.prevent,
      ),
    )
    ..loadRequest(widget.url);

  @override
  Widget build(BuildContext context) => WebViewWidget(controller: _controller);
}
