import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../data/billing.dart';

const orderStatuses = {'pending': 'En attente', 'succeeded': 'Payée', 'failed': 'Échouée', 'canceled': 'Annulée', 'refunded': 'Remboursée', 'disputed': 'Contestée'};

String orderLabel(Order o) => switch (o.kind) {
  'platform' => tr('Abonnement Tidous'),
  'creator' => tr('Abonnement à @{0}', [o.creator ?? '']),
  'call' => tr('Appel vidéo avec @{0}', [o.creator ?? '']),
  'custom' => tr('Commande privée à @{0}', [o.creator ?? '']),
  _ => tr('Publication « {0} »', [o.title ?? '—']),
};

String orderDate(DateTime d) => '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

class OrderTile extends StatelessWidget {
  const OrderTile(this.order, {super.key, this.action});
  final Order order;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Card(
    color: TidousColors.surface,
    child: ListTile(
      title: Text(orderLabel(order)),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text([if (order.buyer != null && action != null) '@${order.buyer}', orderDate(order.createdAt), tr(orderStatuses[order.status] ?? order.status), if (order.test) tr('Test')].join(' · ')),
          if (action != null && order.toRefund) Text(tr('Payée en trop : à rembourser'), style: const TextStyle(color: TidousColors.pink)),
        ],
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(order.amount, style: const TextStyle(fontWeight: FontWeight.w800)),
          ?action,
        ],
      ),
    ),
  );
}
