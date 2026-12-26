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
    title: _codeSent ? 'Nouveau mot de passe' : 'Mot de passe oublié',
    action: _codeSent ? 'Changer le mot de passe' : 'Recevoir un code',
    onSubmit: () async {
      final auth = ref.read(authRepositoryProvider);
      if (!_codeSent) {
        await auth.requestPasswordReset(_email.text.trim());
        if (mounted) setState(() => _codeSent = true);
      } else {
        await auth.resetPassword(_code.text.trim(), _password.text);
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Mot de passe changé. Connectez-vous.')));
        context.go('/connexion');
      }
    },
    footer: TextButton(onPressed: () => context.go('/connexion'), child: const Text('Retour à la connexion')),
    children: _codeSent
        ? [
            const Text('Si un compte existe pour cette adresse, un code valable 30 minutes a été envoyé.', textAlign: TextAlign.center),
            TextFormField(
              controller: _code,
              decoration: const InputDecoration(labelText: 'Code reçu'),
              validator: (v) => (v?.trim().length ?? 0) >= 20 ? null : 'Collez le code reçu.',
            ),
            TextFormField(
              controller: _password,
              decoration: const InputDecoration(labelText: 'Nouveau mot de passe'),
              obscureText: true,
              validator: (v) => (v?.length ?? 0) >= 10 ? null : '10 caractères minimum.',
            ),
          ]
        : [
            TextFormField(
              controller: _email,
              decoration: const InputDecoration(labelText: 'Adresse e-mail'),
              keyboardType: TextInputType.emailAddress,
              validator: (v) => v != null && v.contains('@') ? null : 'Entrez une adresse e-mail.',
            ),
          ],
  );
}
