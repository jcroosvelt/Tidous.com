import 'package:web/web.dart';

import 'site.dart';

/// Préférence qui suit d'une adresse du site à l'autre (« tidous.com », « maria.tidous.com »), par un cookie
/// du domaine. Ailleurs, seule la mémoire de la page compte.
String? readShared(String key) {
  if (!onSiteDomain(Uri.base.host)) return window.localStorage.getItem(key);
  for (final part in document.cookie.split('; ')) {
    if (part.startsWith('$key=')) return Uri.decodeComponent(part.substring(key.length + 1));
  }
  return null;
}

void writeShared(String key, String? value) {
  value == null ? window.localStorage.removeItem(key) : window.localStorage.setItem(key, value);
  if (!onSiteDomain(Uri.base.host)) return;
  final age = value == null ? 0 : 180 * 86400;
  document.cookie = '$key=${Uri.encodeComponent(value ?? '')}; domain=$siteDomain; path=/; max-age=$age; SameSite=Lax';
}

void leaveFor(Uri address) => window.location.assign('$address');
