import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/checkout.dart';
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
    final payable = ref.watch(paymentsProvider).value?.available ?? false;
    return Card(
      color: TidousColors.surface,
      child: ListTile(
        leading: const Icon(Icons.videocam_outlined, color: TidousColors.pink),
        title: Text(offer.usd == null ? tr('Appel vidéo') : tr('Appel vidéo à deux : {0}', [money(offer.htg, offer.usd, currency)])),
        subtitle: Text([
          if (offer.minutes != null) tr('Durée : {0} min.', [offer.minutes]),
          offer.paid ? tr('Appel payé, à faire') : payable ? tr('Un achat donne un appel.') : tr('Le paiement n’est pas encore activé.'),
        ].join(' ')),
        trailing: offer.paid
            ? IconButton.filled(
                tooltip: tr('Appel vidéo'),
                icon: const Icon(Icons.videocam),
                onPressed: () async {
                  await startCall(context, ref, username);
                  ref.invalidate(callOfferProvider(username));
                },
              )
            : payable
            ? FilledButton(
                onPressed: () async {
                  final paid = await checkout(
                    context,
                    title: tr('Appel vidéo avec @{0}', [username]),
                    price: money(offer.htg, offer.usd, currency),
                    terms: tr('Un achat donne un appel de {0} minutes, valable un an.', [offer.minutes]),
                    item: {'kind': 'call', 'creator': username},
                  );
                  if (paid) ref.invalidate(callOfferProvider(username));
                },
                child: Text(tr('Acheter')),
              )
            : null,
      ),
    );
  }
}
