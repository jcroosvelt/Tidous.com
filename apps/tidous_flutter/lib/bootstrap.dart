import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/app.dart';
import 'core/network/api_error.dart';
import 'core/network/realtime.dart';
import 'features/push/phone_push.dart';
import 'features/push/push_sync.dart';

void bootstrap() {
  WidgetsFlutterBinding.ensureInitialized();
  if (kIsWeb) WidgetsBinding.instance.ensureSemantics(); // lecteurs d'écran
  final android = !kIsWeb && defaultTargetPlatform == TargetPlatform.android;
  runApp(
    ProviderScope(
      retry: apiRetry,
      overrides: [if (android) phonePushProvider.overrideWithValue(FirebasePush())],
      child: const RealtimeSync(child: PushSync(child: TidousApp())),
    ),
  );
}
