import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../auth/data/auth_repository.dart';
import '../../auth/presentation/auth_form.dart';
import '../../auth/presentation/google_button.dart';
import '../../auth/presentation/session_provider.dart';
import '../../messaging/data/device_identity.dart';
import '../../video/data/video_repository.dart';

/// Changer son mot de passe : les autres appareils sont déconnectés.
class PasswordPage extends ConsumerStatefulWidget {
  const PasswordPage({super.key});

  @override
  ConsumerState<PasswordPage> createState() => _PasswordPageState();
}

class _PasswordPageState extends ConsumerState<PasswordPage> {
  final _current = TextEditingController();
  final _password = TextEditingController();
  String? _google;

  @override
  void dispose() {
    _current.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final hasPassword = ref.watch(sessionProvider).value?.hasPassword ?? true;
    return AuthForm(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Mot de passe'))),
      title: tr('Changer mon mot de passe'),
      action: tr('Changer le mot de passe'),
      onSubmit: () async {
        final messenger = ScaffoldMessenger.of(context);
        final router = GoRouter.of(context);
        final session = ref.read(sessionProvider.notifier);
        final repository = ref.read(authRepositoryProvider);
        await repository.changePassword((password: hasPassword ? _current.text : null, google: _google), _password.text);
        session.signedIn(await repository.me());
        messenger.showSnackBar(SnackBar(content: Text(tr('Mot de passe changé. Vos autres appareils ont été déconnectés.'))));
        router.go('/parametres');
      },
      footer: const SizedBox.shrink(),
      children: [
        if (hasPassword)
          TextFormField(
            controller: _current,
            decoration: InputDecoration(labelText: tr('Mot de passe actuel')),
            obscureText: true,
            validator: (v) => (v ?? '').isEmpty ? tr('Entrez votre mot de passe.') : null,
          )
        else
          _GoogleProof((token) => _google = token),
        TextFormField(
          controller: _password,
          decoration: InputDecoration(labelText: tr('Nouveau mot de passe'), helperText: tr('10 caractères minimum.')),
          obscureText: true,
          validator: (v) => (v?.length ?? 0) >= 10 ? null : tr('10 caractères minimum.'),
        ),
      ],
    );
  }
}

/// Un compte Google sans mot de passe prouve qui il est en repassant par Google.
class _GoogleProof extends StatelessWidget {
  const _GoogleProof(this.onConfirmed);
  final ValueChanged<String> onConfirmed;

  @override
  Widget build(BuildContext context) => FormField<String>(
    validator: (token) => token == null ? tr('Confirmez avec votre compte Google.') : null,
    builder: (field) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        Text(field.value != null ? tr('Compte Google confirmé.') : tr('Confirmez avec votre compte Google.')),
        if (field.value == null)
          GoogleButton(
            onCredential: (token) async {
              onConfirmed(token);
              field.didChange(token);
            },
          ),
        if (field.hasError) Text(field.errorText!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
      ],
    ),
  );
}

/// Supprimer son compte : les conséquences sont dites avant, le mot de passe confirme.
class DeleteAccountPage extends ConsumerStatefulWidget {
  const DeleteAccountPage({super.key});

  @override
  ConsumerState<DeleteAccountPage> createState() => _DeleteAccountPageState();
}

class _DeleteAccountPageState extends ConsumerState<DeleteAccountPage> {
  final _password = TextEditingController();
  String? _google;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final creator = ref.watch(creatorProvider);
    final hasPassword = ref.watch(sessionProvider).value?.hasPassword ?? true;
    return AuthForm(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Supprimer mon compte'))),
      title: tr('Cette action est définitive.'),
      action: tr('Supprimer mon compte'),
      onSubmit: () async {
        final messenger = ScaffoldMessenger.of(context);
        final router = GoRouter.of(context);
        final session = ref.read(sessionProvider.notifier);
        final userId = ref.read(sessionProvider).value!.id;
        await session.deleteAccount((password: hasPassword ? _password.text : null, google: _google));
        await forgetMessagingKey(userId);
        messenger.showSnackBar(SnackBar(content: Text(tr('Votre compte est supprimé.'))));
        router.go('/connexion');
      },
      footer: const SizedBox.shrink(),
      children: [
        for (final line in [
          tr('Votre nom, votre e-mail et votre date de naissance sont effacés.'),
          tr('Vos publications et commentaires disparaissent et vos messages envoyés sont effacés.'),
          tr('Les fichiers de vos publications sont effacés 30 jours plus tard, sauf ceux qui ont été signalés.'),
          tr('Vos abonnements s’arrêtent, sans remboursement de la période en cours.'),
          if (creator) tr('Vos abonnés n’auront plus accès à vos publications.'),
          tr('Les achats et ce que la loi oblige à garder sont conservés.'),
        ])
          Text('• $line'),
        if (hasPassword)
          TextFormField(
            controller: _password,
            decoration: InputDecoration(labelText: tr('Mot de passe')),
            obscureText: true,
            validator: (v) => (v ?? '').isEmpty ? tr('Entrez votre mot de passe.') : null,
          )
        else
          _GoogleProof((token) => _google = token),
      ],
    );
  }
}
