import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app/app.dart';
import 'core/network/realtime.dart';

void bootstrap() {
  WidgetsFlutterBinding.ensureInitialized();
  if (kIsWeb) WidgetsBinding.instance.ensureSemantics(); // lecteurs d'écran
  runApp(const ProviderScope(child: RealtimeSync(child: TidousApp())));
}
