import 'package:web/web.dart' as web;

import '../../../core/web/shared_web.dart';

import 'app_icons.dart';

/// Un navigateur ne permet pas d'interdire une capture d'écran : voir [ShieldGate] pour ce qui est fait.
Future<void> setSecure(bool secure) async {}

Future<String> currentIcon() async {
  final saved = readShared('tidous.icon');
  final name = appIcons.containsKey(saved) ? saved! : 'tidous';
  if (name != 'tidous') _favicon(name);
  return name;
}

Future<void> applyIcon(String name) async {
  writeShared('tidous.icon', name);
  _favicon(name);
}

void _favicon(String name) {
  final href = name == 'tidous' ? 'favicon.png' : 'assets/${iconAsset(name)}';
  (web.document.querySelector('link[rel="icon"]') as web.HTMLLinkElement?)?.href = href;
}
