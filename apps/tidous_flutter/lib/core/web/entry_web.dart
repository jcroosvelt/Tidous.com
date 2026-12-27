import 'dart:js_interop';

import 'shared_web.dart';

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
void rememberSignedIn(bool signedIn) => writeShared('tidous.signed', signedIn ? '1' : null);

void rememberLanguage(String code) => writeShared('tidous.lang', code);

/// Langue choisie à une autre adresse du site.
String? get sharedLanguage => readShared('tidous.lang');
