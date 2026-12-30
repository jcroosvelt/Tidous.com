import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../updates/app_update.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../auth/presentation/session_provider.dart';
import '../../video/data/video_repository.dart';
import '../../social/presentation/profile_widgets.dart';

class AppDrawer extends ConsumerWidget {
  const AppDrawer({super.key});

  static const _items = <(String, IconData, String)>[
    ('Accueil', Icons.home_rounded, '/'),
    ('Explorer', Icons.search, '/explorer'),
    ('En direct', Icons.sensors, '/direct'),
    ('Messages', Icons.mail_outline, '/messages'),
    ('Appels', Icons.videocam_outlined, '/appels'),
    ('Notifications', Icons.notifications_none, '/notifications'),
    ('Enregistrés', Icons.bookmark_border, '/enregistres'),
    ('Historique', Icons.history, '/historique'),
    ('Ma chaîne', Icons.video_camera_front_outlined, '/chaine'),
    ('Abonnements', Icons.subscriptions_outlined, '/abonnement'),
    ('Commandes privées', Icons.photo_camera_outlined, '/commandes'),
    ('Mes achats', Icons.receipt_long_outlined, '/achats'),
    ('Icône de l’app', Icons.apps, '/icone'),
    ('Paramètres', Icons.settings_outlined, '/parametres'),
    ('Aide', Icons.help_outline, '/aide'),
    ('Politique de confidentialité', Icons.privacy_tip_outlined, '/confidentialite'),
  ];

  /// Le menu s'ouvre à droite sur le profil.
  void _close(BuildContext context) => Scaffold.of(context)
    ..closeDrawer()
    ..closeEndDrawer();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(sessionProvider).value;
    final location = GoRouterState.of(context).matchedLocation;
    return Drawer(
      backgroundColor: TidousColors.background,
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Avatar(profile?.displayName ?? '', username: profile?.username, radius: 34),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(profile?.displayName ?? '', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                        Text('@${profile?.username ?? ''}', style: const TextStyle(color: TidousColors.muted)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final (label, icon, path) in [
                    ..._items,
                    if (ref.watch(updateProvider).value != null) (tr('Mise à jour'), Icons.download, '/mise-a-jour'),
                    if (ref.watch(creatorProvider)) ('Studio', Icons.dashboard_outlined, '/studio'),
                    if (ref.watch(creatorProvider)) (tr('Mes tarifs'), Icons.sell_outlined, '/tarifs'),
                    if (ref.watch(creatorProvider)) (tr('Mes revenus'), Icons.account_balance_wallet_outlined, '/revenus'),
                    ref.watch(creatorProvider) ? (tr('Nouvelle story'), Icons.motion_photos_on_outlined, '/publier?story=1') : (tr('Devenir créateur'), Icons.badge_outlined, '/publier'),
                    if (profile?.isModerator ?? false) (profile!.isAdmin ? tr('Administration') : tr('Modération'), Icons.verified_user_outlined, '/moderation'),
                  ])
                    ListTile(
                      dense: true,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      tileColor: path == location ? TidousColors.surfaceHigh : null,
                      leading: Icon(icon, color: path == location ? TidousColors.pink : Colors.white),
                      title: Text(tr(label), style: const TextStyle(color: Colors.white, fontSize: 15)),
                      onTap: () {
                        _close(context);
                        if (path != location) context.push(path);
                      },
                    ),
                ],
              ),
            ),
            if (profile != null)
              ListTile(
                dense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 28),
                leading: const Icon(Icons.share, color: Colors.white),
                title: Text(tr('Partager le profil'), style: const TextStyle(color: Colors.white, fontSize: 15)),
                onTap: () {
                  shareProfile(context, profile.username);
                  _close(context);
                },
              ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: FilledButton.tonalIcon(
                style: quietButton.copyWith(minimumSize: const WidgetStatePropertyAll(Size.fromHeight(46))),
                onPressed: () => ref.read(sessionProvider.notifier).logout(),
                icon: const Icon(Icons.logout),
                label: Text(tr('Se déconnecter')),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
