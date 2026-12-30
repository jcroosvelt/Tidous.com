import '../../../core/i18n/i18n.dart';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../billing/presentation/checkout.dart';
import '../data/saver.dart';
import '../data/video_repository.dart';

/// Ce qu'on peut faire d'une publication, depuis la page de lecture comme depuis les reels.

/// Adresse publique de Tidous, quand elle existera.
const publicUrl = String.fromEnvironment('PUBLIC_URL');

/// Remplaçable dans les tests.
final saverProvider = Provider<Future<void> Function(String url, bool photo)>(
  (ref) =>
      (url, photo) => saveToDevice(url, photo: photo),
);

void _say(BuildContext context, String message) {
  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

/// Un abonné télécharge ; les autres sont envoyés vers les offres. C'est le serveur qui décide.
Future<void> downloadVideo(BuildContext context, WidgetRef ref, String id, {bool photo = false}) async {
  if (ref.read(sessionProvider).value == null) return context.go('/connexion');
  try {
    final url = await ref.read(videoRepositoryProvider).downloadUrl(id);
    await ref.read(saverProvider)(url, photo);
    if (context.mounted) _say(context, tr('Enregistré sur votre appareil.'));
  } catch (e) {
    if (!context.mounted) return;
    if (e is DioException && (e.response?.data as Map?)?['code'] == 'subscription_required') {
      context.push('/abonnement');
      return;
    }
    _say(context, errorMessage(e));
  }
}

/// Copie un lien valable une heure. Hors du Web, il faudra attendre le nom de domaine.
Future<void> shareVideo(BuildContext context, WidgetRef ref, String id) async {
  var message = tr('Le partage sera possible dès que Tidous aura son adresse en ligne.');
  try {
    if (publicUrl.isNotEmpty || kIsWeb) {
      final token = await ref.read(videoRepositoryProvider).share(id);
      await Clipboard.setData(ClipboardData(text: '${publicUrl.isNotEmpty ? publicUrl : Uri.base.origin}/#/p/$token'));
      message = tr('Lien copié, valable 1 heure.');
    }
  } catch (e) {
    message = errorMessage(e);
  }
  if (context.mounted) _say(context, message);
}

/// Achat à l'unité, ou abonnement au créateur, selon l'accès de la publication. Vrai une fois payé.
Future<bool> buyVideo(BuildContext context, Video video, String currency) {
  final sale = video.access == 'paid';
  return checkout(
    context,
    title: sale ? video.title : tr('S’abonner à @{0}', [video.author]),
    price: sale ? money(video.priceHtg, video.priceUsd, currency) : money(video.subscriptionHtg, video.subscriptionUsd, currency),
    terms: sale ? tr('Accès à ce contenu, payé une fois.') : tr('Abonnement d’un mois.'),
    renews: !sale,
    item: sale ? {'kind': 'post', 'videoId': video.id} : {'kind': 'creator', 'creator': video.author},
  );
}
