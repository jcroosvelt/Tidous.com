import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import 'auth_form.dart';
import 'google_entry.dart';
import 'signup_fields.dart';
import 'session_provider.dart';

export 'signup_fields.dart' show dateInput, parseBirthDate, slashDate;

class RegisterPage extends ConsumerStatefulWidget {
  const RegisterPage({super.key});

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  final _username = TextEditingController();
  final _birth = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    for (final c in [_username, _birth, _email, _password]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => GoogleEntry(
    builder: (google) => AuthForm(
      extra: google,
      title: tr('Créer un compte'),
      action: tr('S’inscrire'),
      onSubmit: () async {
        final profile = await ref
            .read(authRepositoryProvider)
            .register(email: _email.text.trim(), password: _password.text, username: _username.text.trim(), displayName: _username.text.trim(), dateOfBirth: parseBirthDate(_birth.text)!);
        ref.read(sessionProvider.notifier).signedIn(profile);
      },
      footer: TextButton(onPressed: () => context.go('/connexion'), child: Text(tr('J’ai déjà un compte'))),
      children: [
        UsernameField(_username),
        BirthDateField(_birth),
        TextFormField(
          controller: _email,
          decoration: InputDecoration(labelText: tr('Adresse e-mail')),
          keyboardType: TextInputType.emailAddress,
          validator: (v) => v != null && v.contains('@') ? null : tr('Entrez une adresse e-mail.'),
        ),
        TextFormField(
          controller: _password,
          decoration: InputDecoration(labelText: tr('Mot de passe'), helperText: tr('10 caractères minimum.')),
          obscureText: true,
          validator: (v) => (v?.length ?? 0) >= 10 ? null : tr('10 caractères minimum.'),
        ),
        const Consents(),
      ],
    ),
  );
}
