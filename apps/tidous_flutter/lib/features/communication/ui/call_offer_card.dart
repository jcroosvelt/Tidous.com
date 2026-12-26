import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../billing/data/billing.dart';
import '../data/communication.dart';
import 'call_page.dart';

/// Sur la chaîne d'un créateur : le prix de son appel vidéo, et le bouton quand il est payé.
class CallOfferCard extends ConsumerWidget {
  const CallOfferCard(this.username, {super.key, required this.currency});
  final String username, currency;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final offer = ref.watch(callOfferProvider(username)).value;
    if (offer == null || !offer.available) return const SizedBox.shrink();
    return Card(
      color: TidousColors.surface,
      child: ListTile(
        leading: const Icon(Icons.videocam_outlined, color: TidousColors.pink),
        title: Text(offer.usd == null ? tr('Appel vidéo') : tr('Appel vidéo à deux : {0}', [money(offer.htg, offer.usd, currency)])),
        subtitle: Text(offer.paid ? tr('Appel payé, à faire') : tr('Le paiement n’est pas encore activé.')),
        trailing: offer.paid
            ? IconButton.filled(
                tooltip: tr('Appel vidéo'),
                icon: const Icon(Icons.videocam),
                onPressed: () async {
                  await startCall(context, ref, username);
                  ref.invalidate(callOfferProvider(username));
                },
              )
            : null,
      ),
    );
  }
}
