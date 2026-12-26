import 'package:material_ui/material_ui.dart';

import 'color_tokens.dart';

ThemeData tidousTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: TidousColors.pink,
    brightness: Brightness.dark,
  ).copyWith(primary: TidousColors.pink, onPrimary: Colors.white, secondary: TidousColors.purple, surface: TidousColors.background);
  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: TidousColors.background,
    appBarTheme: const AppBarTheme(backgroundColor: TidousColors.background, surfaceTintColor: Colors.transparent),
    chipTheme: const ChipThemeData(selectedColor: Color(0xFFD6006F), backgroundColor: TidousColors.surface, side: BorderSide.none, shape: StadiumBorder(), showCheckmark: false),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: TidousColors.surface,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: TidousColors.pink),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(backgroundColor: const Color(0xFFD6006F), foregroundColor: Colors.white, minimumSize: const Size(64, 48)),
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}
