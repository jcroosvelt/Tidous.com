import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../library/presentation/common.dart';
import '../data/requests.dart';

/// Sur la chaîne d'un créateur qui prend des commandes.
class RequestCard extends ConsumerWidget {
  const RequestCard(this.username, {super.key});
  final String username;

  Future<void> _ask(BuildContext context, WidgetRef ref) async {
    final text = TextEditingController();
    final details = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Commande à @{0}', [username])),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          spacing: 8,
          children: [
            // Cette demande n'est pas chiffrée : l'équipe peut la lire en cas de signalement.
            Text(tr('Décrivez les vidéos ou photos voulues. Le créateur propose ensuite un prix. Ce texte n’est pas chiffré.'), style: const TextStyle(fontSize: 12, color: TidousColors.muted)),
            TextField(controller: text, maxLength: 2000, minLines: 3, maxLines: 6, autofocus: true),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Fermer'))),
          FilledButton(onPressed: () => Navigator.pop(context, text.text), child: Text(tr('Envoyer'))),
        ],
      ),
    );
    if (details == null || !context.mounted) return;
    if (await run(context, () => ref.read(requestsRepositoryProvider).create(username, details)) && context.mounted) {
      context.push('/commandes');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!(ref.watch(requestOfferProvider(username)).value ?? false)) return const SizedBox.shrink();
    return Card(
      color: TidousColors.surface,
      child: ListTile(
        leading: const Icon(Icons.photo_camera_outlined, color: TidousColors.pink),
        title: Text(tr('Commander des vidéos ou photos en privé')),
        subtitle: Text(tr('Vous seul les verrez.')),
        onTap: () => _ask(context, ref),
      ),
    );
  }
}

/// Le créateur ouvre ou ferme les commandes privées.
class AcceptRequestsSwitch extends ConsumerWidget {
  const AcceptRequestsSwitch({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => SwitchListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(tr('Accepter les commandes privées')),
    subtitle: Text(tr('Vous proposez le prix et le délai de chaque demande.')),
    value: ref.watch(acceptsRequestsProvider).value ?? false,
    onChanged: (accepts) async {
      await run(context, () => ref.read(requestsRepositoryProvider).setAccepts(accepts));
      ref.invalidate(acceptsRequestsProvider);
    },
  );
}
