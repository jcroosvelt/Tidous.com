import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';

/// Devise décidée par le serveur d'après le pays de connexion.
final currencyProvider = FutureProvider<String>((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/context');
  return res.data!['currency'] as String;
});

class HomePage extends ConsumerWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(sessionProvider).value;
    final currency = ref.watch(currencyProvider).value;
    return Scaffold(
      appBar: AppBar(
        title: Image.asset('assets/images/tidous-horizontal.png', height: 32, semanticLabel: 'Tidous'),
        actions: [IconButton(tooltip: 'Se déconnecter', icon: const Icon(Icons.logout), onPressed: () => ref.read(sessionProvider.notifier).logout())],
      ),
      body: profile == null
          ? const SizedBox.shrink()
          : ListView(
              padding: const EdgeInsets.all(24),
              children: [
                Text('Bonjour ${profile.displayName}', style: Theme.of(context).textTheme.headlineSmall),
                Text('@${profile.username} · ${profile.email}'),
                if (currency != null) Text(currency == 'HTG' ? 'Devise : gourdes (HTG)' : 'Devise : dollars américains (USD)'),
                const SizedBox(height: 24),
                const Text('Les vidéos ne sont pas encore disponibles.'),
              ],
            ),
    );
  }
}
