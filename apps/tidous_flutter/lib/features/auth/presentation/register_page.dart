import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import '../domain/profile.dart';
import 'auth_form.dart';
import 'session_provider.dart';

/// Lit une date « JJ/MM/AAAA » ; null si elle n'existe pas.
DateTime? parseBirthDate(String text) {
  final m = RegExp(r'^(\d{2})/(\d{2})/(\d{4})$').firstMatch(text.trim());
  if (m == null) return null;
  final day = int.parse(m[1]!), month = int.parse(m[2]!), year = int.parse(m[3]!);
  final date = DateTime.utc(year, month, day);
  return year >= 1900 && date.day == day && date.month == month ? date : null;
}

class RegisterPage extends ConsumerStatefulWidget {
  const RegisterPage({super.key});

  @override
  ConsumerState<RegisterPage> createState() => _RegisterPageState();
}

class _RegisterPageState extends ConsumerState<RegisterPage> {
  final _name = TextEditingController();
  final _username = TextEditingController();
  final _birth = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _terms = false;
  bool _adult = false;

  @override
  void dispose() {
    for (final c in [_name, _username, _birth, _email, _password]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthForm(
    title: 'Créer un compte',
    action: 'S’inscrire',
    onSubmit: () async {
      final profile = await ref
          .read(authRepositoryProvider)
          .register(email: _email.text.trim(), password: _password.text, username: _username.text.trim(), displayName: _name.text.trim(), dateOfBirth: parseBirthDate(_birth.text)!);
      ref.read(sessionProvider.notifier).signedIn(profile);
    },
    footer: TextButton(onPressed: () => context.go('/connexion'), child: const Text('J’ai déjà un compte')),
    children: [
      TextFormField(
        controller: _name,
        decoration: const InputDecoration(labelText: 'Nom affiché'),
        inputFormatters: [LengthLimitingTextInputFormatter(60)],
        validator: (v) => v != null && v.trim().isNotEmpty ? null : 'Entrez un nom.',
      ),
      TextFormField(
        controller: _username,
        decoration: const InputDecoration(labelText: 'Nom d’utilisateur'),
        validator: (v) => RegExp(r'^[a-zA-Z0-9_]{3,30}$').hasMatch(v?.trim() ?? '') ? null : '3 à 30 lettres, chiffres ou _.',
      ),
      TextFormField(
        controller: _birth,
        decoration: const InputDecoration(labelText: 'Date de naissance (JJ/MM/AAAA)'),
        keyboardType: TextInputType.datetime,
        validator: (v) {
          final date = parseBirthDate(v ?? '');
          if (date == null) return 'Format : JJ/MM/AAAA.';
          return isAdult(date, DateTime.now().toUtc()) ? null : 'Tidous est réservé aux 18 ans et plus.';
        },
      ),
      TextFormField(
        controller: _email,
        decoration: const InputDecoration(labelText: 'Adresse e-mail'),
        keyboardType: TextInputType.emailAddress,
        validator: (v) => v != null && v.contains('@') ? null : 'Entrez une adresse e-mail.',
      ),
      TextFormField(
        controller: _password,
        decoration: const InputDecoration(labelText: 'Mot de passe (10 caractères minimum)'),
        obscureText: true,
        validator: (v) => (v?.length ?? 0) >= 10 ? null : '10 caractères minimum.',
      ),
      _accept('J’accepte les conditions d’utilisation', _terms, (v) => _terms = v),
      _accept('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes', _adult, (v) => _adult = v),
    ],
  );

  Widget _accept(String label, bool value, void Function(bool) set) => FormField<bool>(
    validator: (_) => (label.startsWith('J’accepte') ? _terms : _adult) ? null : 'Obligatoire.',
    builder: (field) => CheckboxListTile(
      value: value,
      onChanged: (v) {
        setState(() => set(v ?? false));
        field.didChange(v);
      },
      title: Text(label),
      subtitle: field.hasError ? Text(field.errorText!, style: TextStyle(color: Theme.of(context).colorScheme.error)) : null,
      controlAffinity: ListTileControlAffinity.leading,
      contentPadding: EdgeInsets.zero,
    ),
  );
}
