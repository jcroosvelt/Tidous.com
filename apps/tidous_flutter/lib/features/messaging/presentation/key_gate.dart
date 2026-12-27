import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/device_identity.dart';

/// N'ouvre la messagerie qu'une fois la clé sauvegardée, ou retrouvée sur un nouveau téléphone.
class KeyGate extends ConsumerStatefulWidget {
  const KeyGate({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<KeyGate> createState() => _KeyGateState();
}

class _KeyGateState extends ConsumerState<KeyGate> {
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit(MessagingKey key) async {
    final password = _password.text;
    final setup = key.status == KeyStatus.needsPassword;
    final problem = password.length < 8 ? tr('8 caractères au moins.') : (setup && password != _confirm.text ? tr('Les deux mots de passe sont différents.') : null);
    if (problem != null) return setState(() => _error = problem);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final vault = ref.read(keyVaultProvider);
      if (setup) {
        await vault.save(key.identity!, password);
      } else if (!await vault.restore(key.backup!, password)) {
        _error = tr('Mot de passe incorrect.');
      }
    } catch (e) {
      _error = errorMessage(e);
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _forgot() async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Repartir de zéro ?')),
        content: Text(tr('Vos anciens messages ne pourront plus être lus, sur aucun téléphone.')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Annuler'))),
          TextButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Repartir de zéro'))),
        ],
      ),
    );
    if (sure == true) await ref.read(keyVaultProvider).reset();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(messagingKeyProvider);
    final key = state.value;
    if (key == null) return Center(child: state.hasError ? Text(errorMessage(state.error!)) : const Loading());
    if (key.status == KeyStatus.ready) return widget.child;
    final setup = key.status == KeyStatus.needsPassword;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Icon(Icons.lock_outline, size: 48, color: TidousColors.pink),
        const SizedBox(height: 14),
        Text(
          setup ? tr('Protégez vos conversations') : tr('Retrouvez vos conversations'),
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 8),
        Text(
          setup
              ? tr('Choisissez un mot de passe de messagerie. Il vous servira à relire vos messages sur un nouveau téléphone. Tidous ne le connaît pas et ne peut pas le retrouver.')
              : tr('Entrez votre mot de passe de messagerie pour relire vos messages sur ce téléphone.'),
          textAlign: TextAlign.center,
          style: const TextStyle(color: TidousColors.muted),
        ),
        const SizedBox(height: 18),
        TextField(
          controller: _password,
          obscureText: true,
          decoration: InputDecoration(labelText: tr('Mot de passe de messagerie'), errorText: _error),
        ),
        if (setup) ...[
          const SizedBox(height: 10),
          TextField(
            controller: _confirm,
            obscureText: true,
            decoration: InputDecoration(labelText: tr('Confirmez le mot de passe')),
          ),
        ],
        const SizedBox(height: 18),
        FilledButton(onPressed: _busy ? null : () => _submit(key), child: Text(_busy ? tr('Un instant…') : (setup ? tr('Activer') : tr('Retrouver mes messages')))),
        if (!setup) TextButton(onPressed: _busy ? null : _forgot, child: Text(tr('J’ai oublié ce mot de passe'))),
      ],
    );
  }
}
