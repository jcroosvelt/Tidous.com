import '../../core/widgets/confirm_password.dart';
import '../../features/billing/presentation/earnings_page.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/web/shared.dart';
import '../../core/widgets/narrow.dart';
import '../../features/addresses/data/addresses.dart';
import '../../features/addresses/presentation/address_page.dart';
import '../../features/auth/presentation/age_gate.dart';
import '../../features/auth/presentation/forgot_password_page.dart';
import '../../features/auth/presentation/login_page.dart';
import '../../features/auth/presentation/register_page.dart';
import '../../features/auth/presentation/session_provider.dart';
import '../../features/billing/presentation/creator_prices_page.dart';
import '../../features/billing/presentation/finance_page.dart';
import '../../features/billing/presentation/plans_page.dart';
import '../../features/billing/presentation/purchases_page.dart';
import '../../features/creator_channel/presentation/channel_page.dart';
import '../../features/help/help_page.dart';
import '../../features/support/support_page.dart';
import '../../features/legal/legal_pages.dart';
import '../../features/discovery/presentation/explore_page.dart';
import '../../features/feed/presentation/feed_page.dart';
import '../../features/library/presentation/history_page.dart';
import '../../features/studio/presentation/studio_page.dart';
import '../../features/communication/data/communication.dart';
import '../../features/communication/ui/call_page.dart';
import '../../features/communication/ui/calls_page.dart';
import '../../features/communication/ui/live_list_page.dart';
import '../../features/communication/ui/live_room_page.dart';
import '../../features/messaging/presentation/chat_page.dart';
import '../../features/messaging/presentation/conversations_page.dart';
import '../../features/notifications/presentation/notification_choices_page.dart';
import '../../features/settings/presentation/blocked_page.dart';
import '../../features/notifications/presentation/notifications_page.dart';
import '../../features/stories/presentation/story_page.dart';
import '../../features/profile/presentation/edit_profile_page.dart';
import '../../features/settings/presentation/account_pages.dart';
import '../../features/settings/presentation/sessions_page.dart';
import '../../features/settings/presentation/settings_page.dart';
import '../../features/shell/presentation/splash_page.dart';
import '../../features/social/presentation/public_channel_page.dart';
import '../../features/updates/releases_page.dart';
import '../../features/updates/update_page.dart';
import '../../features/studio/presentation/statistics_page.dart';
import '../../features/video/presentation/audit_page.dart';
import '../../features/video/presentation/moderation_page.dart';
import '../../features/shield/presentation/icon_page.dart';
import '../../features/video/presentation/saved_page.dart';
import '../../features/video/presentation/shared_page.dart';
import '../../features/video/presentation/upload_page.dart';
import '../../features/video/presentation/watch_page.dart';
import '../../features/requests/presentation/requests_page.dart';

/// Renvoie la page à afficher à la place de [path], ou null pour la laisser.
String? guard({required bool loading, required bool signedIn, required String path}) {
  if (loading) return path == '/chargement' ? null : '/chargement';
  final authPage = path == '/connexion' || path == '/inscription' || path == '/mot-de-passe';
  // Sans compte : accueil, exploration, aperçus, aide, contact et confidentialité seulement.
  final open =
      path == '/' || path == '/explorer' || path == '/aide' || path == '/contact' || path == '/mise-a-jour' || path == '/confidentialite' || path == '/conditions' || path.startsWith('/video/') || path.startsWith('/c/');
  if (!signedIn) {
    if (path == '/chargement') return '/';
    return authPage || open ? null : '/connexion';
  }
  return authPage || path == '/chargement' ? '/' : null;
}

/// Lien reçu par l'application : l'adresse du site porte la page après « # ».
String? linkTarget(Uri uri) => uri.fragment.startsWith('/') ? uri.fragment : null;

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => refresh.value++);
  final router = GoRouter(
    navigatorKey: rootNavigator,
    refreshListenable: refresh,
    redirect: (context, state) {
      final linked = linkTarget(state.uri);
      if (linked != null) return linked;
      // Aucune page à cette adresse : on le dit, au lieu de renvoyer ailleurs.
      if (state.topRoute == null) return null;
      final session = ref.read(sessionProvider);
      final path = state.matchedLocation;
      // La messagerie ne s'ouvre qu'à l'adresse principale, même depuis l'espace d'un créateur.
      final main = mainSiteFor(Uri.base);
      if (main != null && path.startsWith('/messages')) {
        leaveFor(main.replace(fragment: state.uri.toString()));
        return null;
      }
      final next = state.uri.queryParameters['suite'];
      // La page demandée est gardée pendant la reprise de session (rechargement, lien direct).
      if (!session.isLoading && path == '/chargement' && next != null && next.startsWith('/')) return next;
      final target = guard(loading: session.isLoading, signedIn: session.value != null, path: path);
      return target == '/chargement' ? Uri(path: '/chargement', queryParameters: {'suite': state.uri.toString()}).toString() : target;
    },
    errorBuilder: (_, _) => const NotFoundPage(),
    routes: [
      GoRoute(path: '/aide', builder: (_, _) => const Narrow(HelpPage())),
      GoRoute(
        path: '/contact',
        builder: (_, state) => Narrow(ContactPage(subject: state.uri.queryParameters['sujet'])),
      ),
      GoRoute(path: '/confidentialite', builder: (_, _) => const Narrow(LegalPage())),
      GoRoute(path: '/conditions', builder: (_, _) => const Narrow(LegalPage(terms: true))),
      GoRoute(
        path: '/',
        builder: (_, state) {
          final following = state.uri.queryParameters['onglet'] == 'abonnements';
          return AgeGate(
            child: FeedPage(key: ValueKey('fil-$following'), following: following),
          );
        },
      ),
      GoRoute(
        path: '/connexion',
        builder: (_, _) => const AgeGate(preview: false, child: LoginPage()),
      ),
      GoRoute(
        path: '/inscription',
        builder: (_, _) => const AgeGate(preview: false, child: RegisterPage()),
      ),
      GoRoute(
        path: '/mot-de-passe',
        builder: (_, _) => const AgeGate(preview: false, child: ForgotPasswordPage()),
      ),
      GoRoute(path: '/chargement', builder: (_, _) => const SplashPage()),
      GoRoute(
        path: '/explorer',
        builder: (_, _) => const AgeGate(child: ExplorePage()),
      ),
      GoRoute(
        path: '/video/:id',
        builder: (_, state) {
          final id = state.pathParameters['id']!;
          return AgeGate(child: WatchPage(id: id));
        },
      ),
      GoRoute(
        path: '/c/:username',
        builder: (_, state) => AgeGate(child: PublicChannelPage(username: state.pathParameters['username']!)),
      ),
      GoRoute(path: '/historique', builder: (_, _) => const Narrow(HistoryPage())),
      GoRoute(path: '/studio', builder: (_, _) => const Narrow(StudioPage(), width: 900)),
      GoRoute(path: '/statistiques', builder: (_, _) => const Narrow(StatisticsPage(), width: 900)),
      GoRoute(path: '/abonnement', builder: (_, _) => const Narrow(PlansPage())),
      GoRoute(path: '/tarifs', builder: (_, _) => const Narrow(CreatorPricesPage())),
      GoRoute(path: '/adresse', builder: (_, _) => const Narrow(AddressPage())),
      GoRoute(path: '/commandes', builder: (_, _) => const Narrow(RequestsPage())),
      GoRoute(path: '/achats', builder: (_, _) => const Narrow(PurchasesPage())),
      GoRoute(path: '/finances', builder: (_, _) => const Narrow(FinancePage(), width: 900)),
      GoRoute(path: '/versions', builder: (_, _) => const Narrow(ReleasesPage())),
      GoRoute(path: '/mise-a-jour', builder: (_, _) => const Narrow(UpdatePage())),
      GoRoute(path: '/journal', builder: (_, _) => const Narrow(AuditPage())),
      GoRoute(path: '/assistance', builder: (_, _) => const Narrow(SupportInboxPage())),
      GoRoute(path: '/revenus', builder: (_, _) => const Narrow(EarningsPage())),
      GoRoute(
        path: '/publier',
        builder: (_, state) => UploadPage(story: state.uri.queryParameters['story'] == '1', requestId: state.uri.queryParameters['commande']),
      ),
      GoRoute(
        path: '/stories/:author',
        builder: (_, state) => StoryPage(author: state.pathParameters['author']!),
      ),
      GoRoute(path: '/icone', builder: (_, _) => const Narrow(IconPage())),
      GoRoute(path: '/p/:token', builder: (_, state) => SharedPage(state.pathParameters['token']!)),
      GoRoute(path: '/enregistres', builder: (_, _) => const Narrow(SavedPage())),
      GoRoute(
        path: '/notifications',
        builder: (_, state) {
          final category = state.uri.queryParameters['type'];
          return Narrow(NotificationsPage(key: ValueKey(category), category: const {'follows', 'likes', 'comments', 'others'}.contains(category) ? category : null));
        },
      ),
      GoRoute(path: '/moderation', builder: (_, _) => const Narrow(ModerationPage(), width: 900)),
      GoRoute(path: '/shorts', builder: (_, _) => const FeedPage()),
      GoRoute(path: '/direct', builder: (_, _) => const Narrow(LiveListPage())),
      GoRoute(
        path: '/direct/:id',
        builder: (_, state) => LiveRoomPage(id: state.pathParameters['id']!, access: state.extra as LiveAccess?),
      ),
      GoRoute(path: '/appels', builder: (_, _) => const Narrow(CallsPage())),
      GoRoute(
        path: '/appel',
        // Un jeton ne se met pas dans une adresse : sans lui (page rechargée), retour à la liste.
        redirect: (_, state) => state.extra is (CallAccess, bool) ? null : '/appels',
        builder: (_, state) {
          final (access, outgoing) = state.extra! as (CallAccess, bool);
          return CallPage(access: access, outgoing: outgoing);
        },
      ),
      GoRoute(path: '/messages', builder: (_, _) => const Narrow(ConversationsPage())),
      GoRoute(
        path: '/messages/:id',
        builder: (_, state) => Narrow(ChatPage(id: state.pathParameters['id']!)),
      ),
      GoRoute(path: '/chaine', builder: (_, _) => const Narrow(ChannelPage())),
      GoRoute(path: '/profil', builder: (_, _) => const EditProfilePage()),
      GoRoute(path: '/parametres', builder: (_, _) => const SettingsPage()),
      GoRoute(path: '/appareils', builder: (_, _) => const SessionsPage()),
      GoRoute(path: '/bloques', builder: (_, _) => const BlockedPage()),
      GoRoute(path: '/reglages-notifications', builder: (_, _) => const NotificationChoicesPage()),
      GoRoute(path: '/securite', builder: (_, _) => const PasswordPage()),
      GoRoute(path: '/supprimer-compte', builder: (_, _) => const DeleteAccountPage()),
    ],
  );
  // Site ouvert par l'adresse d'un créateur : sa chaîne, une seule fois ; ensuite on navigue librement.
  ref.listen(hostCreatorProvider, (_, next) {
    if (next.value case final username?) router.go('/c/$username');
  });
  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});
