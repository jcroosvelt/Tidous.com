import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/widgets/loading.dart';
import '../data/billing.dart';

/// La page du fournisseur de paiement, affichée dans l'application. Remplaçable dans les tests.
/// [onReturn] : le fournisseur renvoie vers la page de retour du compte marchand.
final paymentViewProvider = Provider<Widget Function(Uri url, VoidCallback onReturn)>(
  (ref) =>
      (url, onReturn) => _ProviderPage(url, onReturn),
);

/// La page de retour est réglée pour tout le compte marchand (elle peut être celle d'un autre site) : elle
/// n'est pas chargée dans l'application. La référence « TD- » la fait reconnaître.
bool isPaymentReturn(Uri url) => (url.queryParameters['refference_id']?.startsWith('TD-') ?? false) && url.queryParameters.containsKey('statut');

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
  late final Widget _page = ref.read(paymentViewProvider)(widget.url, _onReturn);
  // Dix minutes de vérification ; ensuite, « Mes achats » prend le relais.
  var _left = 120;
  var _done = false;
  var _returned = false;
  var _late = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 5), (timer) {
      if (_left-- > 0) {
        _check();
      } else {
        timer.cancel();
        setState(() => _late = true);
      }
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  /// La page du fournisseur a fini : on attend la confirmation du serveur.
  void _onReturn() {
    setState(() => _returned = true);
    _check();
  }

  Future<void> _check() async {
    try {
      final order = await ref.read(billingRepositoryProvider).check(widget.order.id);
      if (!mounted || _done || order.status != 'succeeded') return;
      _done = true;
      Navigator.pop(context, true);
    } catch (_) {
      // Réseau coupé ou fournisseur muet : la vérification suivante reprend.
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
        Expanded(
          child: _returned || _late
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (!_late) const Loading(),
                        const SizedBox(height: 16),
                        Text(
                          _late
                              ? tr('Le paiement n’est pas encore confirmé. Dès qu’il le sera, l’accès s’ouvrira et il apparaîtra dans « Mes achats ».')
                              : tr('En attente de la confirmation du paiement.'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: TidousColors.muted),
                        ),
                      ],
                    ),
                  ),
                )
              : _page,
        ),
      ],
    ),
  );
}

class _ProviderPage extends StatefulWidget {
  const _ProviderPage(this.url, this.onReturn);
  final Uri url;
  final VoidCallback onReturn;

  @override
  State<_ProviderPage> createState() => _ProviderPageState();
}

class _ProviderPageState extends State<_ProviderPage> {
  late final _controller = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setNavigationDelegate(
      NavigationDelegate(
        // Rien ne sort de la page : ni autre application, ni navigateur.
        onNavigationRequest: (request) {
          final url = Uri.tryParse(request.url);
          if (url != null && isPaymentReturn(url)) {
            widget.onReturn();
            return NavigationDecision.prevent;
          }
          return const {'https', 'about'}.contains(url?.scheme) ? NavigationDecision.navigate : NavigationDecision.prevent;
        },
      ),
    )
    ..loadRequest(widget.url);

  @override
  void dispose() {
    // La session du compte mobile money ne reste pas dans le téléphone.
    unawaited(WebViewCookieManager().clearCookies());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => WebViewWidget(controller: _controller);
}
