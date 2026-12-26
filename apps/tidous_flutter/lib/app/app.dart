import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../features/consent/presentation/cookie_banner.dart';
import 'router/app_router.dart';
import 'theme/app_theme.dart';

class TidousApp extends ConsumerWidget {
  const TidousApp({super.key, this.showCookieBanner = kIsWeb});

  /// Les cookies ne concernent que la version Web.
  final bool showCookieBanner;

  @override
  Widget build(BuildContext context, WidgetRef ref) => MaterialApp.router(
    title: 'Tidous',
    theme: tidousTheme(),
    debugShowCheckedModeBanner: false,
    routerConfig: ref.watch(routerProvider),
    builder: (context, child) => Column(
      children: [
        Expanded(child: child!),
        if (showCookieBanner) const CookieBanner(),
      ],
    ),
  );
}
