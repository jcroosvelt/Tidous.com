import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../home/presentation/home_page.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currency = ref.watch(currencyProvider).value;
    return Scaffold(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Paramètres'))),
      body: ListView(
        children: [
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: Text(tr('Modifier mon profil')),
            subtitle: Text(ref.watch(sessionProvider).value?.email ?? ''),
            onTap: () => context.push('/profil'),
          ),
          const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: LanguagePicker()),
          ListTile(leading: const Icon(Icons.devices), title: Text(tr('Mes appareils connectés')), onTap: () => context.push('/appareils')),
          ListTile(leading: const Icon(Icons.notifications_none), title: Text(tr('Choix des notifications')), onTap: () => context.push('/reglages-notifications')),
          ListTile(leading: const Icon(Icons.block), title: Text(tr('Comptes bloqués')), onTap: () => context.push('/bloques')),
          ListTile(leading: const Icon(Icons.lock_outline), title: Text(tr('Changer mon mot de passe')), onTap: () => context.push('/securite')),
          ListTile(leading: const Icon(Icons.help_outline), title: Text(tr('Aide')), onTap: () => context.push('/aide')),
          ListTile(leading: const Icon(Icons.mail_outline), title: Text(tr('Nous contacter')), onTap: () => context.push('/contact')),
          ListTile(leading: const Icon(Icons.privacy_tip_outlined), title: Text(tr('Politique de confidentialité')), onTap: () => context.push('/confidentialite')),
          ListTile(leading: const Icon(Icons.gavel), title: Text(tr('Conditions d’utilisation')), onTap: () => context.push('/conditions')),
          if (currency != null)
            ListTile(leading: const Icon(Icons.payments_outlined), title: Text(currency == 'HTG' ? tr('Devises : gourdes (HTG) et dollars (USD)') : tr('Devise : dollars américains (USD)'))),
          ListTile(
            leading: const Icon(Icons.delete_outline, color: Color(0xFFFF5C7A)),
            title: Text(tr('Supprimer mon compte')),
            onTap: () => context.push('/supprimer-compte'),
          ),
        ],
      ),
    );
  }
}
