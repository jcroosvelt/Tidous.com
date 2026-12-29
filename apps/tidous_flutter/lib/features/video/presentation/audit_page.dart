import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../billing/data/billing.dart';

String _action(String code) => switch (code) {
  'role.grant' => tr('Rôle ajouté'),
  'account.suspend' => tr('Compte suspendu'),
  'account.restore' => tr('Compte rétabli'),
  'account.delete' => tr('Compte supprimé'),
  'document.view' => tr('Pièce d’identité consultée'),
  'performer.verify' => tr('Personne vérifiée'),
  'performer.reject' => tr('Pièce d’identité refusée'),
  'report.uphold' => tr('Signalement d’une publication : fondé'),
  'report.dismiss' => tr('Signalement d’une publication : ignoré'),
  'comment_report.uphold' => tr('Signalement d’un commentaire : fondé'),
  'comment_report.dismiss' => tr('Signalement d’un commentaire : ignoré'),
  'picture_report.uphold' => tr('Signalement d’une photo : fondé'),
  'picture_report.dismiss' => tr('Signalement d’une photo : ignoré'),
  'message_report.uphold' => tr('Signalement d’un message : fondé'),
  'message_report.dismiss' => tr('Signalement d’un message : ignoré'),
  'live_report.uphold' => tr('Signalement d’un direct : fondé'),
  'live_report.dismiss' => tr('Signalement d’un direct : ignoré'),
  'live.stop' => tr('Direct arrêté'),
  'video.download' => tr('Publication téléchargée'),
  'order.refund' => tr('Commande remboursée'),
  'payout.account' => tr('Compte de paiement modifié'),
  'payout.record' => tr('Paiement à un créateur noté'),
  'commission.set' => tr('Commission modifiée'),
  'rate.set' => tr('Taux de change modifié'),
  'plan.price' => tr('Prix d’une offre modifié'),
  'subscription.grant' => tr('Abonnement accordé'),
  'call.grant' => tr('Appel accordé'),
  'domain.activate' => tr('Nom de domaine activé'),
  'support.reply' => tr('Message reçu : répondu'),
  'support.close' => tr('Message reçu : classé'),
  _ => code,
};

String _role(String code) => switch (code) {
  'creator' => tr('Créateur'),
  'moderator' => tr('Modérateur'),
  'admin' => tr('Administrateur'),
  _ => code,
};

typedef _Page = ({List<Map<String, dynamic>> items, String? next});

Future<_Page> _load(ApiClient api, [String? before]) async {
  final res = await api.dio.get<Map<String, dynamic>>('/v1/admin/audit-logs', queryParameters: {'before': ?before});
  return (items: (res.data!['items'] as List).cast<Map<String, dynamic>>(), next: res.data!['nextBefore'] as String?);
}

final _firstPage = FutureProvider.autoDispose((ref) => _load(ref.watch(apiClientProvider)));

/// Qui a fait quoi, du plus récent au plus ancien. Le serveur n'autorise que les administrateurs.
class AuditPage extends ConsumerStatefulWidget {
  const AuditPage({super.key});

  @override
  ConsumerState<AuditPage> createState() => _AuditPageState();
}

class _AuditPageState extends ConsumerState<AuditPage> {
  _Page? _older;
  bool _busy = false;

  Future<void> _more(String before) async {
    setState(() => _busy = true);
    try {
      final page = await _load(ref.read(apiClientProvider), before);
      _older = (items: [...?_older?.items, ...page.items], next: page.next);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
    if (mounted) setState(() => _busy = false);
  }

  Widget _entry(Map<String, dynamic> entry) {
    final data = (entry['metadata_json'] as Map).cast<String, dynamic>();
    final cents = (data['amountUsd'] ?? data['netUsd']) as int?;
    final details = [
      if (entry['video'] != null) entry['video'] as String else if (entry['person'] != null) '@${entry['person']}',
      if (data['role'] != null) _role(data['role'] as String),
      if ((data['plan'] ?? data['code']) != null) (data['plan'] ?? data['code']) == 'annual' ? tr('Annuel') : tr('Mensuel'),
      if (cents != null) money(null, cents, 'USD'),
      if (data['priceUsd'] != null) money(data['priceHtg'] as int?, data['priceUsd'] as int?, 'HTG'),
      if (data['htgPerUsd'] != null) '1 \$ US = ${'${data['htgPerUsd']}'.replaceAll('.', ',')} HTG',
      if (data['percent'] != null) percentLabel((data['percent'] as num).toDouble()),
      if (data['reference'] != null) data['reference'] as String,
      if (data['reason'] != null) '${tr('Motif')} : ${data['reason']}',
    ];
    String two(int n) => '$n'.padLeft(2, '0');
    final at = DateTime.parse(entry['created_at'] as String).toLocal();
    final who = entry['actor'] == null ? '—' : '@${entry['actor']}';
    return Card(
      color: TidousColors.surface,
      child: ListTile(
        title: Text(_action(entry['action'] as String), style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (details.isNotEmpty) Text(details.join(' · ')),
            Text('$who · ${two(at.day)}/${two(at.month)}/${at.year} · ${two(at.hour)}:${two(at.minute)}', style: const TextStyle(color: TidousColors.muted)),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/moderation')),
      title: Text(tr('Journal d’administration')),
    ),
    body: ref
        .watch(_firstPage)
        .when(
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (first) {
            final items = [...first.items, ...?_older?.items];
            final next = _older == null ? first.next : _older!.next;
            return ListView(
              padding: const EdgeInsets.all(12),
              children: [
                if (items.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(tr('Aucune action enregistrée.'))),
                for (final entry in items) _entry(entry),
                if (next != null) TextButton(onPressed: _busy ? null : () => _more(next), child: Text(tr('Voir plus'))),
              ],
            );
          },
        ),
  );
}
