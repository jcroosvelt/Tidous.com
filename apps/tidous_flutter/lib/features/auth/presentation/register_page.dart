import '../../../core/i18n/i18n.dart';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../data/auth_repository.dart';
import '../domain/profile.dart';
import '../../legal/legal_pages.dart';
import 'auth_form.dart';
import 'session_provider.dart';

/// Ajoute les barres pendant la frappe : certains claviers à chiffres n'en ont pas.
String slashDate(String text) => text
    .replaceFirstMapped(RegExp(r'^(\d{2})(\d)'), (m) => '${m[1]}/${m[2]}')
    .replaceFirstMapped(RegExp(r'^(\d{1,2}/\d{2})(\d)'), (m) => '${m[1]}/${m[2]}');

final dateInput = <TextInputFormatter>[
  TextInputFormatter.withFunction((_, value) {
    final text = slashDate(value.text);
    return text == value.text ? value : TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
  }),
  LengthLimitingTextInputFormatter(10),
];

/// Lit une date « JJ/MM/AAAA » (ou avec des points, des tirets, sans rien) ; null si elle n'existe pas.
DateTime? parseBirthDate(String text) {
  final value = text.trim();
  final m = RegExp(r'^(\d{1,2})[/.\- ,](\d{1,2})[/.\- ,](\d{4})$').firstMatch(value) ?? RegExp(r'^(\d{2})(\d{2})(\d{4})$').firstMatch(value);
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
  final _username = TextEditingController();
  final _birth = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _terms = false;
  bool _adult = false;

  @override
  void dispose() {
    for (final c in [_username, _birth, _email, _password]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthForm(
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
      TextFormField(
        controller: _username,
        decoration: InputDecoration(labelText: tr('Pseudo'), helperText: tr('Visible par les autres : évitez votre vrai nom.'), helperMaxLines: 2),
        validator: (v) => RegExp(r'^[a-zA-Z0-9_]{3,30}$').hasMatch(v?.trim() ?? '') ? null : tr('3 à 30 lettres, chiffres ou _.'),
      ),
      TextFormField(
        controller: _birth,
        decoration: InputDecoration(labelText: tr('Date de naissance'), helperText: tr('JJ/MM/AAAA')),
        keyboardType: TextInputType.datetime,
        inputFormatters: dateInput,
        validator: (v) {
          final date = parseBirthDate(v ?? '');
          if (date == null) return tr('Format : JJ/MM/AAAA.');
          return isAdult(date, DateTime.now().toUtc()) ? null : tr('Tidous est réservé aux 18 ans et plus.');
        },
      ),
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
      _accept(tr('J’accepte les conditions d’utilisation'), _terms, (v) => _terms = v),
      _accept(tr('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes'), _adult, (v) => _adult = v),
      const TermsLink(),
      const PrivacyLink(),
    ],
  );

  Widget _accept(String label, bool value, void Function(bool) set) => FormField<bool>(
    validator: (_) => value ? null : tr('Obligatoire.'),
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
