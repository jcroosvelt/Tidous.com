import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/auth_repository.dart';
import 'auth_form.dart';
import 'google_button.dart';
import 'session_provider.dart';
import 'signup_fields.dart';

/// Connexion Google : directe si le compte est connu, sinon l'écran qui complète ce qui manque.
class GoogleEntry extends ConsumerStatefulWidget {
  const GoogleEntry({super.key, required this.builder});

  /// L'écran de départ, avec le bouton à y placer.
  final Widget Function(Widget button) builder;

  @override
  ConsumerState<GoogleEntry> createState() => _GoogleEntryState();
}

class _GoogleEntryState extends ConsumerState<GoogleEntry> {
  String? _credential;
  bool _link = false;
  final _password = TextEditingController();
  final _username = TextEditingController();
  final _birth = TextEditingController();

  @override
  void dispose() {
    for (final c in [_password, _username, _birth]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _enter(String credential, {String? password, String? username, DateTime? dateOfBirth}) async {
    final session = ref.read(sessionProvider.notifier);
    final profile = await ref.read(authRepositoryProvider).google(credential, password: password, username: username, dateOfBirth: dateOfBirth);
    session.signedIn(profile);
  }

  /// Première réponse du serveur : un refus attendu ouvre l'écran suivant.
  Future<void> _first(String credential) async {
    try {
      await _enter(credential);
    } catch (e) {
      final code = errorCode(e);
      if (code != 'google_link_required' && code != 'google_signup_required') rethrow;
      if (mounted) {
        setState(() {
          _credential = credential;
          _link = code == 'google_link_required';
        });
      }
    }
  }

  void _back() => setState(() => _credential = null);

  @override
  Widget build(BuildContext context) {
    final credential = _credential;
    if (credential == null) return widget.builder(GoogleButton(onCredential: _first));
    final back = TextButton(onPressed: _back, child: Text(tr('Retour à la connexion')));
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) => didPop ? null : _back(),
      child: _link
          ? AuthForm(
              key: const ValueKey('google-link'),
              title: tr('Relier à Google'),
              action: tr('Se connecter'),
              onSubmit: () => _enter(credential, password: _password.text),
              footer: back,
              children: [
                Text(tr('Un compte existe déjà avec cette adresse. Entrez son mot de passe pour le relier à Google.')),
                TextFormField(
                  controller: _password,
                  decoration: InputDecoration(labelText: tr('Mot de passe')),
                  obscureText: true,
                  validator: (v) => (v ?? '').isEmpty ? tr('Entrez votre mot de passe.') : null,
                ),
              ],
            )
          : AuthForm(
              key: const ValueKey('google-signup'),
              title: tr('Créer un compte'),
              action: tr('S’inscrire'),
              onSubmit: () => _enter(credential, username: _username.text.trim(), dateOfBirth: parseBirthDate(_birth.text)),
              footer: back,
              children: [UsernameField(_username), BirthDateField(_birth), const Consents()],
            ),
    );
  }
}
