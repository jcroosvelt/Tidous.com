import 'package:material_ui/material_ui.dart';

import 'color_tokens.dart';

ThemeData tidousTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: TidousColors.navy).copyWith(primary: TidousColors.navy, secondary: TidousColors.pinkStrong, surface: Colors.white);
  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: Colors.white,
    inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder()),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(backgroundColor: TidousColors.pinkStrong, minimumSize: const Size.fromHeight(48)),
    ),
  );
}
