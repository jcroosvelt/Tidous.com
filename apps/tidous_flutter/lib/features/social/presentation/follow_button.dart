import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/social.dart';

/// Suivre est gratuit ; l'abonnement payant est affiché à part.
class FollowButton extends ConsumerWidget {
  const FollowButton(this.username, {super.key});
  final String username;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final channel = ref.watch(channelProvider(username)).value;
    if (channel == null || channel.self) return const SizedBox.shrink();
    return FilledButton(
      style: FilledButton.styleFrom(minimumSize: const Size(0, 38), backgroundColor: channel.followed ? Colors.white24 : null),
      onPressed: () async {
        if (ref.read(sessionProvider).value == null) return context.go('/connexion');
        try {
          await ref.read(socialRepositoryProvider).follow(username, !channel.followed);
          ref.invalidate(channelProvider(username));
        } catch (e) {
          if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
        }
      },
      child: Text(channel.followed ? 'Suivi' : 'Suivre'),
    );
  }
}
