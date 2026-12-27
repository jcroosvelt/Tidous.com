import 'dart:js_interop';

import 'package:web/web.dart';

@JS('tidousChoice')
external _Choice? get _choice;

extension type _Choice._(JSObject _) implements JSObject {
  external bool get adult;
  external bool get preview;
  external String? get language;
}

bool get entryAdult => _choice?.adult ?? false;
bool get entryPreview => _choice?.preview ?? false;
String? get entryLanguage => _choice?.language;

/// Évite à une personne connectée de repasser par l'accueil à chaque visite.
void rememberSignedIn(bool signedIn) => signedIn ? window.localStorage.setItem('tidous.signed', '1') : window.localStorage.removeItem('tidous.signed');

void rememberLanguage(String code) => window.localStorage.setItem('tidous.lang', code);
