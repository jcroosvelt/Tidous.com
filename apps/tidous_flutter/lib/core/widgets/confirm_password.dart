import 'package:dio/dio.dart';
import 'package:material_ui/material_ui.dart';

import '../i18n/i18n.dart';
import '../network/api_error.dart';

/// Le navigateur de l'application : la demande de mot de passe peut s'ouvrir depuis n'importe quel écran.
final rootNavigator = GlobalKey<NavigatorState>();

/// Avant une action sur l'argent, le serveur redemande le mot de passe. Rend vrai quand il l'a accepté.
Future<bool> confirmPassword(Dio dio) async {
  final context = rootNavigator.currentContext;
  if (context == null) return false;
  return await showDialog<bool>(context: context, builder: (_) => _ConfirmDialog(dio)) ?? false;
}

class _ConfirmDialog extends StatefulWidget {
  const _ConfirmDialog(this.dio);
  final Dio dio;

  @override
  State<_ConfirmDialog> createState() => _ConfirmDialogState();
}

class _ConfirmDialogState extends State<_ConfirmDialog> {
  final _password = TextEditingController();
  String? _message;
  var _busy = false;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_password.text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await widget.dio.post<void>('/v1/auth/confirm', data: {'password': _password.text});
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _message = errorMessage(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(tr('Confirmez avec votre mot de passe')),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(tr('Cette action touche à de l’argent.')),
        const SizedBox(height: 20),
        TextField(
          controller: _password,
          obscureText: true,
          autofocus: true,
          autofillHints: const [AutofillHints.password],
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _submit(),
          decoration: InputDecoration(labelText: tr('Mot de passe'), errorText: _message),
        ),
      ],
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Annuler'))),
      FilledButton(onPressed: _busy || _password.text.isEmpty ? null : _submit, child: Text(tr('Confirmer'))),
    ],
  );
}
