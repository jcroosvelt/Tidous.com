import '../core/i18n/i18n.dart';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../features/communication/ui/incoming_call.dart';
import '../features/messaging/data/device_identity.dart';
import '../features/consent/presentation/cookie_banner.dart';
import '../features/shield/data/app_icons.dart';
import '../features/shield/data/shield.dart';
import '../features/shield/presentation/shield_gate.dart';
import 'router/app_router.dart';
import 'theme/app_theme.dart';

class TidousApp extends ConsumerWidget {
  const TidousApp({super.key, this.showCookieBanner = kIsWeb});

  /// Les cookies ne concernent que la version Web.
  final bool showCookieBanner;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(deviceIdentityProvider);
    ref.watch(languageProvider);
    ref.listen(languageProvider, (_, _) => WidgetsBinding.instance.addPostFrameCallback((_) => rebuildAll(context)));
    return MaterialApp.router(
      locale: currentLocale,
      supportedLocales: [for (final code in languages.keys) Locale(code)],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      // Titre de l'onglet et de la tâche : suit l'icône choisie.
      title: tr(appIcons[ref.watch(appIconProvider)]!),
      theme: tidousTheme(),
      debugShowCheckedModeBanner: false,
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) => ShieldGate(
        child: Column(
          children: [
            Expanded(child: IncomingCall(child: child!)),
            if (showCookieBanner) const CookieBanner(),
          ],
        ),
      ),
    );
  }
}
