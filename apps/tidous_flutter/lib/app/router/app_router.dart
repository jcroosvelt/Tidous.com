import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/auth/presentation/login_page.dart';
import '../../features/auth/presentation/register_page.dart';
import '../../features/auth/presentation/session_provider.dart';
import '../../features/home/presentation/home_page.dart';

/// Renvoie la page à afficher à la place de [path], ou null pour la laisser.
String? guard({required bool loading, required bool signedIn, required String path}) {
  if (loading) return path == '/chargement' ? null : '/chargement';
  final authPage = path == '/connexion' || path == '/inscription';
  if (!signedIn) return authPage ? null : '/connexion';
  return authPage || path == '/chargement' ? '/' : null;
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => refresh.value++);
  final router = GoRouter(
    refreshListenable: refresh,
    redirect: (context, state) {
      final session = ref.read(sessionProvider);
      return guard(loading: session.isLoading, signedIn: session.value != null, path: state.matchedLocation);
    },
    routes: [
      GoRoute(path: '/', builder: (_, _) => const HomePage()),
      GoRoute(path: '/connexion', builder: (_, _) => const LoginPage()),
      GoRoute(path: '/inscription', builder: (_, _) => const RegisterPage()),
      GoRoute(
        path: '/chargement',
        builder: (_, _) => const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});
