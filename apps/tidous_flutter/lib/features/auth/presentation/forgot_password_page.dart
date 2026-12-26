import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import 'auth_form.dart';

/// Deux étapes : demander un code par e-mail, puis choisir un nouveau mot de passe.
class ForgotPasswordPage extends ConsumerStatefulWidget {
  const ForgotPasswordPage({super.key});

  @override
  ConsumerState<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends ConsumerState<ForgotPasswordPage> {
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _codeSent = false;

  @override
  void dispose() {
    _email.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthForm(
    key: ValueKey(_codeSent),
    title: _codeSent ? tr('Nouveau mot de passe') : tr('Mot de passe oublié'),
    action: _codeSent ? tr('Changer le mot de passe') : tr('Recevoir un code'),
    onSubmit: () async {
      final auth = ref.read(authRepositoryProvider);
      if (!_codeSent) {
        await auth.requestPasswordReset(_email.text.trim());
        if (mounted) setState(() => _codeSent = true);
      } else {
        await auth.resetPassword(_code.text.trim(), _password.text);
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Mot de passe changé. Connectez-vous.'))));
        context.go('/connexion');
      }
    },
    footer: TextButton(onPressed: () => context.go('/connexion'), child: Text(tr('Retour à la connexion'))),
    children: _codeSent
        ? [
            Text(tr('Si un compte existe pour cette adresse, un code valable 30 minutes a été envoyé.'), textAlign: TextAlign.center),
            TextFormField(
              controller: _code,
              decoration: InputDecoration(labelText: tr('Code reçu')),
              validator: (v) => (v?.trim().length ?? 0) >= 20 ? null : tr('Collez le code reçu.'),
            ),
            TextFormField(
              controller: _password,
              decoration: InputDecoration(labelText: tr('Nouveau mot de passe')),
              obscureText: true,
              validator: (v) => (v?.length ?? 0) >= 10 ? null : tr('10 caractères minimum.'),
            ),
          ]
        : [
            TextFormField(
              controller: _email,
              decoration: InputDecoration(labelText: tr('Adresse e-mail')),
              keyboardType: TextInputType.emailAddress,
              validator: (v) => v != null && v.contains('@') ? null : tr('Entrez une adresse e-mail.'),
            ),
          ],
  );
}
