import '../../../core/i18n/i18n.dart';

import 'dart:convert';
import 'dart:math';

/// Contenu d'un message : texte, sticker ou son. Ni photo, ni vidéo, ni fichier, ni lien.
class MessageContent {
  const MessageContent.text(this.text) : type = 'text', sticker = null, audioId = null, audioKey = null, mime = null, seconds = 0, wave = null;
  const MessageContent.sticker(String this.sticker) : type = 'sticker', text = '', audioId = null, audioKey = null, mime = null, seconds = 0, wave = null;
  const MessageContent.audio({required String this.audioId, required String this.audioKey, required String this.mime, required this.seconds, this.wave}) : type = 'audio', text = '', sticker = null;

  final String type, text;
  final String? sticker, audioId, audioKey, mime;
  final int seconds;

  /// La forme du son (0 à 100 par barre), mesurée à l'enregistrement ; chiffrée avec le reste.
  final List<int>? wave;

  String encode() => jsonEncode(switch (type) {
    'sticker' => {'t': type, 'v': sticker},
    'audio' => {'t': type, 'id': audioId, 'k': audioKey, 'm': mime, 's': seconds, 'w': ?wave},
    _ => {'t': type, 'v': text},
  });

  /// Ce qui vient d'un autre appareil est vérifié avant d'être dessiné.
  static List<int>? _wave(Object? w) => w is List && w.length <= 64 && w.every((v) => v is num && v >= 0 && v <= 100) ? [for (final v in w) (v as num).round()] : null;

  static MessageContent decode(String clear) {
    try {
      final j = jsonDecode(clear) as Map<String, dynamic>;
      return switch (j['t']) {
        'sticker' => MessageContent.sticker(j['v'] as String),
        'audio' => MessageContent.audio(audioId: j['id'] as String, audioKey: j['k'] as String, mime: j['m'] as String, seconds: j['s'] as int, wave: _wave(j['w'])),
        'text' => MessageContent.text(j['v'] as String),
        _ => MessageContent.text(clear),
      };
    } catch (_) {
      return MessageContent.text(clear);
    }
  }

  /// Ligne montrée dans la liste des conversations.
  String get preview => switch (type) {
    'sticker' => tr('Sticker'),
    'audio' => tr('Message vocal'),
    _ => maskLinks(text),
  };
}

// Le serveur ne peut pas lire les messages : l'interdiction des liens est appliquée par l'application,
// à l'envoi comme à l'affichage.
final _link = RegExp(r'(https?://|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(com|net|org|ht|fr|io|info|biz|xyz|tv|site|online|link|gg|ly|app)\b(/\S*)?|\b[a-z0-9-]+\.(me|co|be|to)/\S*', caseSensitive: false);

bool containsLink(String text) => _link.hasMatch(text);
String maskLinks(String text) => text.replaceAll(_link, tr('[lien masqué]'));

/// Ramène les niveaux mesurés pendant l'enregistrement à [bars] barres ; null s'il n'y a que du silence.
List<int>? peaks(List<double> samples, [int bars = 32]) {
  if (samples.isEmpty) return null;
  final levels = <double>[];
  for (var bar = 0; bar < bars; bar++) {
    final start = bar * samples.length ~/ bars;
    final end = max(start + 1, (bar + 1) * samples.length ~/ bars);
    var sum = 0.0;
    for (var i = start; i < end; i++) {
      sum += samples[i] * samples[i];
    }
    levels.add(sqrt(sum / (end - start)));
  }
  final top = levels.reduce(max);
  return top > 0 ? [for (final level in levels) max(8, (level / top * 100).round())] : null;
}
