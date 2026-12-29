import '../../../core/widgets/loading.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/checkout.dart';
import '../../billing/presentation/order_tile.dart';
import '../../billing/presentation/price_fields.dart';
import '../../home/presentation/home_page.dart';
import '../../library/presentation/common.dart';
import '../data/requests.dart';

const _statuses = {
  'requested': 'En attente du prix',
  'quoted': 'Prix proposé',
  'declined': 'Refusée',
  'canceled': 'Annulée',
  'paid': 'Payée, en préparation',
  'delivered': 'Livrée',
  'refunded': 'Remboursée',
};

/// Commandes privées : celles que j'ai passées et celles que mes clients m'ont passées.
class RequestsPage extends ConsumerWidget {
  const RequestsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: pageBar(
      context,
      tr('Commandes privées'),
      actions: [IconButton(tooltip: tr('Actualiser'), icon: const Icon(Icons.refresh), onPressed: () => ref.invalidate(requestsProvider))],
    ),
    body: ref
        .watch(requestsProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (items) => items.isEmpty ? Center(child: Text(tr('Aucune commande pour le moment.'))) : ListView(padding: const EdgeInsets.all(12), children: [for (final r in items) _RequestCard(r)]),
        ),
  );
}

class _RequestCard extends ConsumerWidget {
  const _RequestCard(this.request);
  final CustomRequest request;

  Future<void> _act(BuildContext context, WidgetRef ref, Future<void> Function(RequestsRepository) action) async {
    await run(context, () => action(ref.read(requestsRepositoryProvider)));
    ref.invalidate(requestsProvider);
  }

  Future<void> _quote(BuildContext context, WidgetRef ref) async {
    final sent = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, backgroundColor: TidousColors.surface, builder: (_) => _QuoteSheet(request.id));
    if (sent == true) ref.invalidate(requestsProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final r = request;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    final price = r.priceUsd == null ? null : money(r.priceHtg, r.priceUsd, currency);
    final open = r.status == 'requested' || r.status == 'quoted';
    final late = r.status == 'paid' && r.dueAt != null && r.dueAt!.isBefore(DateTime.now());
    return Card(
      color: TidousColors.surface,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            Text(r.outgoing ? tr('Commande à @{0}', [r.creator]) : tr('Commande de @{0}', [r.client]), style: const TextStyle(fontWeight: FontWeight.w800)),
            Text(r.details),
            Text(
              [
                tr(_statuses[r.status] ?? r.status),
                ?price,
                if (r.days != null && open) tr('Livraison sous {0} jours', [r.days]),
                if (r.status == 'paid' && r.dueAt != null) tr('Attendue le {0}', [orderDate(r.dueAt!)]),
              ].join(' · '),
              style: const TextStyle(color: TidousColors.muted, fontSize: 12),
            ),
            if (late) ...[
              Text(tr('En retard. Vous pouvez demander un remboursement à l’équipe.'), style: const TextStyle(color: TidousColors.pink, fontSize: 12)),
              TextButton(onPressed: () => context.push('/contact?sujet=payment'), child: Text(tr('Écrire à l’équipe'))),
            ],
            if (r.media.isNotEmpty)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final m in r.media)
                    InkWell(
                      onTap: () => context.push('/video/${m.id}'),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: SizedBox(
                          width: 96,
                          height: 96,
                          child: m.thumbnailUrl == null
                              ? const ColoredBox(color: Colors.black26, child: Icon(Icons.hourglass_top))
                              : Image.network(
                                  m.thumbnailUrl!,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, _, _) => const ColoredBox(color: Colors.black26, child: Icon(Icons.movie_outlined)),
                                ),
                        ),
                      ),
                    ),
                ],
              ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.end,
              children: [
                if (r.outgoing && open) TextButton(onPressed: () => _act(context, ref, (repo) => repo.act(r.id, 'cancel')), child: Text(tr('Annuler'))),
                if (r.outgoing && r.status == 'quoted')
                  FilledButton(
                    onPressed: () async {
                      final paid = await checkout(
                        context,
                        title: tr('Commande à @{0}', [r.creator]),
                        price: price!,
                        terms: tr('Payé une fois. Livraison sous {0} jours.', [r.days]),
                        item: {'kind': 'custom', 'requestId': r.id},
                      );
                      if (paid) ref.invalidate(requestsProvider);
                    },
                    child: Text(tr('Payer')),
                  ),
                if (!r.outgoing && open) TextButton(onPressed: () => _act(context, ref, (repo) => repo.act(r.id, 'decline')), child: Text(tr('Refuser'))),
                if (!r.outgoing && open) FilledButton(onPressed: () => _quote(context, ref), child: Text(tr('Proposer un prix'))),
                if (!r.outgoing && r.status == 'paid') ...[
                  OutlinedButton.icon(
                    icon: const Icon(Icons.add_photo_alternate_outlined),
                    label: Text(tr('Ajouter les médias')),
                    onPressed: () async {
                      await context.push('/publier?commande=${r.id}');
                      ref.invalidate(requestsProvider);
                    },
                  ),
                  FilledButton(onPressed: r.media.isEmpty ? null : () => _act(context, ref, (repo) => repo.act(r.id, 'deliver')), child: Text(tr('Livrer'))),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Le créateur propose son prix et son délai.
class _QuoteSheet extends ConsumerStatefulWidget {
  const _QuoteSheet(this.id);
  final String id;

  @override
  ConsumerState<_QuoteSheet> createState() => _QuoteSheetState();
}

class _QuoteSheetState extends ConsumerState<_QuoteSheet> {
  final _htg = TextEditingController();
  final _usd = TextEditingController();
  final _days = TextEditingController(text: '7');
  String? _message;

  @override
  void dispose() {
    _htg.dispose();
    _usd.dispose();
    _days.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final usd = parsePrice(_usd.text), htg = parsePrice(_htg.text), days = int.tryParse(_days.text.trim());
    if (usd == null || (htg == null && _htg.text.trim().isNotEmpty)) return setState(() => _message = tr('Indiquez le prix en dollars (les gourdes peuvent rester vides).'));
    if (days == null || days < 1 || days > 90) return setState(() => _message = tr('Indiquez un délai de 1 à 90 jours.'));
    try {
      await ref.read(requestsRepositoryProvider).quote(widget.id, usd, htg, days);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _message = errorMessage(e));
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        Text(tr('Proposer un prix'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        PriceFields(htg: _htg, usd: _usd),
        TextField(
          controller: _days,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: tr('Délai de livraison (jours)')),
        ),
        if (_message != null) Text(_message!, style: const TextStyle(color: TidousColors.pink)),
        FilledButton(onPressed: _send, child: Text(tr('Envoyer'))),
      ],
    ),
  );
}
