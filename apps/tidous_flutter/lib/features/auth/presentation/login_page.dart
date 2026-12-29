import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import 'auth_form.dart';
import 'google_entry.dart';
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
  Widget build(BuildContext context) => GoogleEntry(
    builder: (google) => AuthForm(
      extra: google,
      title: tr('Connexion'),
      action: tr('Se connecter'),
      onSubmit: () async {
        final profile = await ref.read(authRepositoryProvider).login(_email.text.trim(), _password.text);
        ref.read(sessionProvider.notifier).signedIn(profile);
      },
      footer: Column(
        children: [
          TextButton(onPressed: () => context.go('/mot-de-passe'), child: Text(tr('Mot de passe oublié ?'))),
          TextButton(onPressed: () => context.go('/inscription'), child: Text(tr('Créer un compte'))),
          TextButton(onPressed: () => context.push('/aide'), child: Text(tr('Aide'))),
        ],
      ),
      children: [
        TextFormField(
          controller: _email,
          decoration: InputDecoration(labelText: tr('Adresse e-mail')),
          keyboardType: TextInputType.emailAddress,
          validator: (v) => v != null && v.contains('@') ? null : tr('Entrez une adresse e-mail.'),
        ),
        TextFormField(
          controller: _password,
          decoration: InputDecoration(labelText: tr('Mot de passe')),
          obscureText: true,
          validator: (v) => v != null && v.isNotEmpty ? null : tr('Entrez votre mot de passe.'),
        ),
      ],
    ),
  );
}
