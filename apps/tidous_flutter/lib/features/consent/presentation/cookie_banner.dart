import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_client.dart';

/// true tant que le visiteur n'a pas choisi.
class CookieChoiceNeeded extends AsyncNotifier<bool> {
  @override
  Future<bool> build() async {
    final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/consents/cookies');
    return res.data!['choice'] == null;
  }

  Future<void> choose({required bool all}) async {
    await ref.read(apiClientProvider).dio.put<void>('/v1/consents/cookies', data: {'preferences': all, 'analytics': all});
    state = const AsyncData(false);
  }
}

final cookieChoiceProvider = AsyncNotifierProvider<CookieChoiceNeeded, bool>(CookieChoiceNeeded.new);

class CookieBanner extends ConsumerWidget {
  const CookieBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(cookieChoiceProvider).value != true) return const SizedBox.shrink();
    void choose(bool all) => ref.read(cookieChoiceProvider.notifier).choose(all: all).ignore();
    return Material(
      elevation: 8,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 8,
              children: [
                Text(tr('Tidous utilise des cookies nécessaires à la connexion. Les autres sont facultatifs.'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 13)),
                // Refuser et accepter ont la même importance visuelle.
                Row(
                  spacing: 8,
                  children: [
                    for (final (label, all) in [('Refuser les facultatifs', false), ('Tout accepter', true)])
                      Expanded(
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 6)),
                          onPressed: () => choose(all),
                          child: Text(tr(label), textAlign: TextAlign.center, style: const TextStyle(fontSize: 13)),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
