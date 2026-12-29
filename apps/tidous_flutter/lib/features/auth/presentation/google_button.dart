import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../data/google_accounts.dart';

/// Bouton « Continuer avec Google », aux couleurs demandées par Google. Il ne paraît que si le serveur a réglé Google.
/// [onCredential] reçoit le jeton ; ses erreurs sont affichées ici.
class GoogleButton extends ConsumerStatefulWidget {
  const GoogleButton({super.key, required this.onCredential});
  final Future<void> Function(String credential) onCredential;

  @override
  ConsumerState<GoogleButton> createState() => _GoogleButtonState();
}

class _GoogleButtonState extends ConsumerState<GoogleButton> {
  bool _busy = false;

  Future<void> _press(String clientId) async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final credential = await ref.read(googleAccountsProvider).idToken(clientId);
      if (credential != null && mounted) await widget.onCredential(credential);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorMessage(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final clientId = ref.watch(googleClientIdProvider).value;
    if (clientId == null) return const SizedBox.shrink();
    if (_busy) return const SizedBox(height: 48, child: Center(child: Loading()));
    return OutlinedButton.icon(
      onPressed: () => _press(clientId),
      style: OutlinedButton.styleFrom(
        backgroundColor: const Color(0xFF131314),
        foregroundColor: const Color(0xFFE3E3E3),
        side: const BorderSide(color: Color(0xFF8E918F)),
        shape: const StadiumBorder(),
        minimumSize: const Size.fromHeight(48),
      ),
      icon: Image.asset('assets/images/google_g.png', width: 20, height: 20),
      label: Text(tr('Continuer avec Google')),
    );
  }
}
