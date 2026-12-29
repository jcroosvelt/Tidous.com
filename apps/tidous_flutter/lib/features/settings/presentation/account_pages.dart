import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../auth/data/auth_repository.dart';
import '../../auth/presentation/auth_form.dart';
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

  @override
  void dispose() {
    _current.dispose();
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthForm(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Mot de passe'))),
    title: tr('Changer mon mot de passe'),
    action: tr('Changer le mot de passe'),
    onSubmit: () async {
      final messenger = ScaffoldMessenger.of(context);
      final router = GoRouter.of(context);
      await ref.read(authRepositoryProvider).changePassword(_current.text, _password.text);
      messenger.showSnackBar(SnackBar(content: Text(tr('Mot de passe changé. Vos autres appareils ont été déconnectés.'))));
      router.go('/parametres');
    },
    footer: const SizedBox.shrink(),
    children: [
      TextFormField(
        controller: _current,
        decoration: InputDecoration(labelText: tr('Mot de passe actuel')),
        obscureText: true,
        validator: (v) => (v ?? '').isEmpty ? tr('Entrez votre mot de passe.') : null,
      ),
      TextFormField(
        controller: _password,
        decoration: InputDecoration(labelText: tr('Nouveau mot de passe'), helperText: tr('10 caractères minimum.')),
        obscureText: true,
        validator: (v) => (v?.length ?? 0) >= 10 ? null : tr('10 caractères minimum.'),
      ),
    ],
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

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final creator = ref.watch(creatorProvider);
    return AuthForm(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Supprimer mon compte'))),
      title: tr('Cette action est définitive.'),
      action: tr('Supprimer mon compte'),
      onSubmit: () async {
        final messenger = ScaffoldMessenger.of(context);
        final router = GoRouter.of(context);
        final session = ref.read(sessionProvider.notifier);
        final userId = ref.read(sessionProvider).value!.id;
        await session.deleteAccount(_password.text);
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
        TextFormField(
          controller: _password,
          decoration: InputDecoration(labelText: tr('Mot de passe')),
          obscureText: true,
          validator: (v) => (v ?? '').isEmpty ? tr('Entrez votre mot de passe.') : null,
        ),
      ],
    );
  }
}
