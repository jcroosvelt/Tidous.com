import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../billing/data/billing.dart';
import '../../home/presentation/home_page.dart';
import '../../social/data/social.dart';
import '../../social/presentation/comments_section.dart';
import '../../social/presentation/follow_button.dart';
import '../../video_player/data/media.dart';
import '../../video_player/presentation/tidous_player.dart';
import '../data/video_repository.dart';
import 'report_sheet.dart';
import 'suggestions.dart';
import '../data/saver.dart';
import '../../billing/presentation/checkout.dart';

/// Adresse publique de Tidous, quand elle existera.
const publicUrl = String.fromEnvironment('PUBLIC_URL');

/// Lecture d'une vraie vidéo, par lien signé.
/// Remplaçable dans les tests.
final saverProvider = Provider<Future<void> Function(String url, bool photo)>(
  (ref) =>
      (url, photo) => saveToDevice(url, photo: photo),
);

class WatchPage extends ConsumerWidget {
  const WatchPage({super.key, required this.id});
  final String id;

  /// Un abonné télécharge ; les autres sont envoyés vers les offres. C'est le serveur qui décide.
  /// Le dépôt est lu maintenant : le lecteur envoie aussi la position en se fermant.
  ValueChanged<int> _keep(WidgetRef ref, String id) {
    final repository = ref.read(videoRepositoryProvider);
    return (seconds) => repository.position(id, seconds);
  }

  Future<void> _download(BuildContext context, WidgetRef ref, bool photo) async {
    if (ref.read(sessionProvider).value == null) return context.go('/connexion');
    try {
      final url = await ref.read(videoRepositoryProvider).downloadUrl(id);
      await ref.read(saverProvider)(url, photo);
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Enregistré sur votre appareil.'))));
    } catch (e) {
      if (!context.mounted) return;
      if (e is DioException && (e.response?.data as Map?)?['code'] == 'subscription_required') {
        context.push('/abonnement');
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  Future<void> _react(BuildContext context, WidgetRef ref, int value) async {
    if (ref.read(sessionProvider).value == null) return context.go('/connexion');
    try {
      await ref.read(socialRepositoryProvider).react(id, value);
      ref.invalidate(videoProvider(id));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  /// Icône seule ; son nom reste lu par les lecteurs d'écran et affiché à l'appui long.
  Widget _iconAction(IconData icon, String name, VoidCallback onPressed, {bool active = false}) => IconButton.filledTonal(
    tooltip: name,
    style: IconButton.styleFrom(backgroundColor: active ? TidousColors.pink : TidousColors.surface, foregroundColor: Colors.white),
    onPressed: onPressed,
    icon: Icon(icon, size: 20),
  );

  Widget _action(IconData icon, String label, VoidCallback onPressed, {bool active = false, String? semantics}) => FilledButton.tonalIcon(
    style: FilledButton.styleFrom(minimumSize: const Size(0, 38), backgroundColor: active ? TidousColors.pink : TidousColors.surface, foregroundColor: Colors.white),
    onPressed: onPressed,
    icon: Icon(icon, size: 18, semanticLabel: semantics),
    label: Text(label),
  );

  /// Copie un lien valable une heure. Hors du Web, il faudra attendre le nom de domaine.
  Future<void> _share(BuildContext context, WidgetRef ref) async {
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
    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _save(BuildContext context, WidgetRef ref, bool saved) async {
    try {
      await ref.read(videoRepositoryProvider).save(id, saved);
      ref.invalidate(videoProvider(id));
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final signedIn = ref.watch(sessionProvider).value != null;
    final currency = ref.watch(currencyProvider).value ?? 'USD';
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      ),
      body: ref
          .watch(videoProvider(id))
          .when(
            skipLoadingOnReload: true,
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (video) => ListView(
              padding: const EdgeInsets.only(bottom: 16),
              children: [
                // La vidéo va d'un bord à l'autre, comme sur YouTube ; le reste garde une marge.
                if (video.isPhoto)
                  _Photo(video.playbackUrl ?? video.previewUrl)
                else if (video.playbackUrl ?? (signedIn && !video.locked ? null : video.previewUrl) case final url? when isPicture(url))
                  // Aperçu animé d'une vidéo verrouillée, ou montrée à un visiteur.
                  _Still(url, reel: video.isShort, marked: video.overlayAuthor)
                else if (video.playbackUrl ?? (signedIn && !video.locked ? null : video.previewUrl) case final url?)
                  TidousPlayer(
                    url,
                    key: ValueKey(sameMedia(url)),
                    author: video.overlayAuthor ? video.author : null,
                    reel: video.isShort,
                    start: video.resumeAt,
                    onPosition: signedIn && video.playbackUrl != null ? _keep(ref, video.id) : null,
                    viewer: ref.watch(sessionProvider).value?.username,
                    onDownload: video.status == 'published' && !video.locked ? () => _download(context, ref, video.isPhoto) : null,
                  )
                else
                  const AspectRatio(
                    aspectRatio: 16 / 9,
                    child: NoImage(icon: Icons.hourglass_empty, radius: 16),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (signedIn && video.locked)
                        Card(
                          color: TidousColors.surface,
                          child: ListTile(
                            leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                            title: Text(
                              video.access == 'paid'
                                  ? tr('Prix : {0}', [money(video.priceHtg, video.priceUsd, currency)])
                                  : tr('Réservé aux abonnés : {0} / mois', [money(video.subscriptionHtg, video.subscriptionUsd, currency)]),
                            ),
                            trailing: FilledButton(
                              onPressed: () async {
                                final sale = video.access == 'paid';
                                final paid = await checkout(
                                  context,
                                  title: sale ? video.title : tr('S’abonner à @{0}', [video.author]),
                                  price: sale ? money(video.priceHtg, video.priceUsd, currency) : money(video.subscriptionHtg, video.subscriptionUsd, currency),
                                  terms: sale ? tr('Accès à ce contenu, payé une fois.') : tr('Abonnement d’un mois.'),
                                  renews: !sale,
                                  item: sale ? {'kind': 'post', 'videoId': video.id} : {'kind': 'creator', 'creator': video.author},
                                );
                                if (paid) ref.invalidate(videoProvider(id));
                              },
                              child: Text(video.access == 'paid' ? tr('Acheter') : tr('S’abonner')),
                            ),
                          ),
                        ),
                      if (!signedIn)
                        Card(
                          color: TidousColors.surface,
                          child: ListTile(
                            leading: const Icon(Icons.lock_outline, color: TidousColors.pink),
                            title: Text(tr('Ceci est un aperçu')),
                            subtitle: Text(tr('Connectez-vous pour voir toute la vidéo.')),
                            trailing: FilledButton(onPressed: () => context.go('/connexion'), child: Text(tr('Se connecter'))),
                          ),
                        ),
                      if (video.group.length > 1)
                        Padding(
                          padding: const EdgeInsets.only(top: 10),
                          child: SizedBox(
                            height: 64,
                            child: ListView(
                              scrollDirection: Axis.horizontal,
                              children: [
                                for (final (i, m) in video.group.indexed)
                                  Semantics(
                                    button: true,
                                    selected: m.id == video.id,
                                    label: tr('Média {0} sur {1}', [i + 1, video.group.length]),
                                    excludeSemantics: true,
                                    onTap: () => context.replace('/video/${m.id}'),
                                    child: GestureDetector(
                                      onTap: () => context.replace('/video/${m.id}'),
                                      child: Container(
                                        width: 64,
                                        margin: const EdgeInsets.only(right: 8),
                                        clipBehavior: Clip.antiAlias,
                                        decoration: BoxDecoration(
                                          color: TidousColors.surface,
                                          borderRadius: BorderRadius.circular(12),
                                          border: Border.all(color: m.id == video.id ? TidousColors.pink : Colors.transparent, width: 2),
                                        ),
                                        child: m.thumbnailUrl == null ? const Icon(Icons.hourglass_empty) : Image.network(m.thumbnailUrl!, fit: BoxFit.cover),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      const SizedBox(height: 14),
                      Text(video.title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 10),
                      Text(tr(video.views > 1 ? '{0} vues' : '{0} vue', [video.views]), style: const TextStyle(color: TidousColors.muted)),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Flexible(
                            child: TextButton(
                              style: TextButton.styleFrom(padding: EdgeInsets.zero, foregroundColor: Colors.white),
                              onPressed: () => context.push('/c/${video.author}'),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  ExcludeSemantics(child: Avatar(video.author, username: video.author)),
                                  const SizedBox(width: 8),
                                  Flexible(
                                    child: Text(
                                      '@${video.author}',
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w700),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const Spacer(),
                          FollowButton(video.author),
                        ],
                      ),
                      if (video.status == 'published')
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              _action(Icons.thumb_up, '${video.likes}', () => _react(context, ref, video.myReaction == 1 ? 0 : 1), active: video.myReaction == 1, semantics: tr('J’aime')),
                              _action(
                                Icons.thumb_down,
                                '${video.dislikes}',
                                () => _react(context, ref, video.myReaction == -1 ? 0 : -1),
                                active: video.myReaction == -1,
                                semantics: tr('Je n’aime pas'),
                              ),
                              if (signedIn) _iconAction(Icons.reply, tr('Partager'), () => _share(context, ref)),
                              if (signedIn)
                                _iconAction(
                                  video.saved ? Icons.bookmark : Icons.bookmark_border,
                                  video.saved ? tr('Enregistré') : tr('Enregistrer'),
                                  () => _save(context, ref, !video.saved),
                                  active: video.saved,
                                ),
                              if (signedIn && !video.locked) _iconAction(Icons.download, tr('Télécharger'), () => _download(context, ref, video.isPhoto)),
                              _iconAction(Icons.flag_outlined, tr('Signaler'), () => showReportSheet(context, video.id)),
                            ],
                          ),
                        ),
                      if (video.status != 'published')
                        Card(
                          color: TidousColors.surface,
                          child: ListTile(leading: const Icon(Icons.info_outline), title: Text(video.statusLabel), subtitle: video.rejectionReason == null ? null : Text(tr(video.rejectionReason!))),
                        ),
                      if (video.description.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(video.description)),
                      if (video.status == 'published') CommentsSection(video.id, locked: video.locked, owner: video.mine),
                      if (video.status == 'published') Suggestions(video.id, key: ValueKey('suite-${video.id}')),
                    ],
                  ),
                ),
              ],
            ),
          ),
    );
  }
}

/// Image d'attente d'une vidéo, dans le même cadre que le lecteur.
class _Still extends StatelessWidget {
  const _Still(this.url, {required this.reel, required this.marked});
  final String url;
  final bool reel;

  /// L'aperçu d'une vidéo n'a pas de logo incrusté : il est posé dessus.
  final bool marked;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) => Container(
      height: playerHeight(context, box.maxWidth, reel: reel),
      color: Colors.black,
      child: Stack(
        alignment: Alignment.topRight,
        children: [
          Positioned.fill(child: Image.network(url, headers: mediaHeaders, fit: BoxFit.contain, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64))),
          if (marked) Padding(padding: const EdgeInsets.all(8), child: Image.asset('assets/images/logo-horizontal-clair.webp', width: 56)),
        ],
      ),
    ),
  );
}

class _Photo extends StatelessWidget {
  const _Photo(this.url);
  final String? url;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(maxHeight: 480),
    child: url == null
        ? const AspectRatio(aspectRatio: 1, child: NoImage(icon: Icons.hourglass_empty, radius: 16))
        : ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Image.network(url!, headers: mediaHeaders, fit: BoxFit.contain, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, size: 64)),
          ),
  );
}
