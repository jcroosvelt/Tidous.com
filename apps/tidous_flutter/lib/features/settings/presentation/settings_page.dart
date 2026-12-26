import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../auth/presentation/session_provider.dart';
import '../../home/presentation/home_page.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currency = ref.watch(currencyProvider).value;
    return Scaffold(
      appBar: AppBar(title: const Text('Paramètres')),
      body: ListView(
        children: [
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: const Text('Modifier mon profil'),
            subtitle: Text(ref.watch(sessionProvider).value?.email ?? ''),
            onTap: () => context.push('/profil'),
          ),
          ListTile(leading: const Icon(Icons.devices), title: const Text('Mes appareils connectés'), onTap: () => context.push('/appareils')),
          if (currency != null)
            ListTile(leading: const Icon(Icons.payments_outlined), title: Text(currency == 'HTG' ? 'Devises : gourdes (HTG) et dollars (USD)' : 'Devise : dollars américains (USD)')),
        ],
      ),
    );
  }
}
