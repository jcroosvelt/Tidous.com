import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import 'auth_form.dart';
import 'session_provider.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _email = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthForm(
    title: 'Connexion',
    action: 'Se connecter',
    onSubmit: () async {
      final profile = await ref.read(authRepositoryProvider).login(_email.text.trim(), _password.text);
      ref.read(sessionProvider.notifier).signedIn(profile);
    },
    footer: Column(
      children: [
        TextButton(onPressed: () => context.go('/mot-de-passe'), child: const Text('Mot de passe oublié ?')),
        TextButton(onPressed: () => context.go('/inscription'), child: const Text('Créer un compte')),
      ],
    ),
    children: [
      TextFormField(
        controller: _email,
        decoration: const InputDecoration(labelText: 'Adresse e-mail'),
        keyboardType: TextInputType.emailAddress,
        validator: (v) => v != null && v.contains('@') ? null : 'Entrez une adresse e-mail.',
      ),
      TextFormField(
        controller: _password,
        decoration: const InputDecoration(labelText: 'Mot de passe'),
        obscureText: true,
        validator: (v) => v != null && v.isNotEmpty ? null : 'Entrez votre mot de passe.',
      ),
    ],
  );
}
