/// Enregistre un fichier sur l'appareil sans jamais ouvrir de navigateur.
library;

export 'saver_native.dart' if (dart.library.js_interop) 'saver_web.dart';
