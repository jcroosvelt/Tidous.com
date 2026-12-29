/// Photo de profil et bannière : une adresse par pseudo, qui répond sans contenu quand il n'y a pas d'image.
library;

import 'package:material_ui/material_ui.dart';

import '../config/app_config.dart';

/// Change après un envoi : l'image gardée en mémoire ne doit plus servir.
final _versions = <String, int>{};

/// Comptes sans image : on ne redemande pas pendant 10 minutes, comme le navigateur.
final _absent = <String, DateTime>{};

String pictureUrl(String username, String kind) {
  final version = _versions[username.toLowerCase()];
  return '$apiUrl/v1/pictures/${Uri.encodeComponent(username)}/$kind${version == null ? '' : '?v=$version'}';
}

void pictureChanged(String username) => _versions[username.toLowerCase()] = DateTime.now().millisecondsSinceEpoch;

/// L'image d'un compte ; [fallback] tant qu'il n'y en a pas.
class Picture extends StatelessWidget {
  const Picture(this.username, this.kind, {super.key, this.fallback = const SizedBox.shrink()});
  final String username, kind;
  final Widget fallback;

  @override
  Widget build(BuildContext context) {
    final url = pictureUrl(username, kind);
    final since = _absent[url];
    if (since != null && DateTime.now().difference(since) < const Duration(minutes: 10)) return fallback;
    return Image.network(
      url,
      key: ValueKey(url),
      fit: BoxFit.cover,
      excludeFromSemantics: true,
      errorBuilder: (_, error, _) {
        if (error is NetworkImageLoadException && error.statusCode == 204) _absent[url] = DateTime.now();
        return fallback;
      },
      frameBuilder: (_, child, frame, loadedNow) => loadedNow || frame != null ? child : fallback,
    );
  }
}
