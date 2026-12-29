import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../data/billing.dart';

const payoutMethods = {'moncash': 'MonCash', 'natcash': 'NatCash', 'bank': 'Virement bancaire', 'western_union': 'Western Union', 'other': 'Autre moyen'};

const _accountWarning = 'Compte modifié il y a moins de 7 jours : vérifiez auprès du créateur avant de payer.';

/// Administration : ce qui est dû aux créateurs, payé entre le 25 et le 5, puis noté ici avec son numéro de transaction.
class AdminPayouts extends ConsumerWidget {
  const AdminPayouts({super.key});

  Future<void> _record(BuildContext context, WidgetRef ref, Payout payout) async {
    final messenger = ScaffoldMessenger.of(context);
    final result = await showDialog<(String, String)>(context: context, builder: (_) => _RecordDialog(payout));
    if (result == null) return;
    var message = tr('Paiement enregistré.');
    try {
      await ref.read(billingRepositoryProvider).recordPayout(payout, result.$1, result.$2);
      ref.invalidate(payoutsProvider);
    } catch (e) {
      message = errorMessage(e);
    }
    messenger.showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final payouts = ref.watch(payoutsProvider).value ?? const <Payout>[];
    final toPay = payouts.where((p) => p.status == 'due' || p.status == 'late').length;
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      title: Text('${tr('Paiements des créateurs')} ($toPay)', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
      children: [
        Text(tr('Les créateurs sont payés entre le 25 et le 5. Envoyez l’argent par le moyen choisi par le créateur, puis notez-le ici.'), style: const TextStyle(color: TidousColors.muted)),
        if (payouts.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              tr('Votre part sur les ventes des créateurs : {0}', [money(null, payouts.fold<int>(0, (sum, p) => sum + p.commissionUsd), 'USD')]),
              style: const TextStyle(fontWeight: FontWeight.w800, color: TidousColors.pink),
            ),
          ),
        if (payouts.isEmpty) Padding(padding: const EdgeInsets.all(12), child: Text(tr('Aucune vente à payer.'))),
        for (final p in payouts) _card(context, ref, p),
      ],
    );
  }

  Widget _card(BuildContext context, WidgetRef ref, Payout p) {
    final (from, to) = p.window;
    final status = switch (p.status) {
      'paid' => tr('Payé : {0}, transaction {1}', [tr(payoutMethods[p.method]!), p.reference]),
      'due' => tr('À payer avant le {0}', [to]),
      'late' => tr('En retard depuis le {0}', [to]),
      'offset' => tr('Retenu pour un remboursement'),
      _ => tr('En cours : se paie à partir du {0}', [from]),
    };
    return Card(
      margin: const EdgeInsets.only(top: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('${p.displayName} (@${p.username})', style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(tr('Période {0} · ventes : {1}', [p.period.split('-').reversed.join('/'), p.sales])),
            Text(tr('Encaissé : {0} · part Tidous : {1}', [money(null, p.grossUsd, 'USD'), money(null, p.commissionUsd, 'USD')])),
            if (p.deductedUsd > 0) Text(tr('Remboursements retenus : {0}', [money(null, p.deductedUsd, 'USD')])),
            Text(tr('À verser : {0}', [money(p.netHtg, p.netUsd, p.netHtg == null ? 'USD' : 'HTG')]), style: const TextStyle(fontWeight: FontWeight.w800)),
            if (p.status != 'paid') SelectableText(p.destination == null ? tr('Le créateur n’a pas encore indiqué son compte.') : tr('Compte : {0}', [p.destination])),
            if (p.status == 'paid' && p.destination != null) Text(tr('Compte : {0}', [p.destination])),
            if (p.accountChanged) Text(tr(_accountWarning), style: const TextStyle(color: TidousColors.pink)),
            Text(status, style: TextStyle(color: p.status == 'late' ? TidousColors.pink : TidousColors.muted)),
            if (p.status == 'due' || p.status == 'late')
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton(onPressed: () => _record(context, ref, p), child: Text(tr('Noter le paiement'))),
              ),
          ],
        ),
      ),
    );
  }
}

class _RecordDialog extends StatefulWidget {
  const _RecordDialog(this.payout);
  final Payout payout;

  @override
  State<_RecordDialog> createState() => _RecordDialogState();
}

class _RecordDialogState extends State<_RecordDialog> {
  final _reference = TextEditingController();
  late var _method = widget.payout.accountMethod ?? 'moncash';

  @override
  void dispose() {
    _reference.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text('@${widget.payout.username} : ${money(widget.payout.netHtg, widget.payout.netUsd, widget.payout.netHtg == null ? 'USD' : 'HTG')}'),
    content: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (widget.payout.accountChanged)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(tr(_accountWarning), style: const TextStyle(color: TidousColors.pink)),
          ),
        Wrap(
          spacing: 6,
          children: [for (final MapEntry(:key, :value) in payoutMethods.entries) ChoiceChip(label: Text(tr(value)), selected: key == _method, onSelected: (_) => setState(() => _method = key))],
        ),
        TextField(
          controller: _reference,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(labelText: tr('Numéro de transaction')),
        ),
      ],
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: Text(tr('Annuler'))),
      FilledButton(onPressed: _reference.text.trim().length < 3 ? null : () => Navigator.pop(context, (_method, _reference.text.trim())), child: Text(tr('Enregistrer'))),
    ],
  );
}
