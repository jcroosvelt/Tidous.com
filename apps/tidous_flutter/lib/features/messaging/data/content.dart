import '../../../core/i18n/i18n.dart';

import 'dart:convert';

/// Contenu d'un message : texte, sticker ou son. Ni photo, ni vidéo, ni fichier, ni lien.
class MessageContent {
  const MessageContent.text(this.text) : type = 'text', sticker = null, audioId = null, audioKey = null, mime = null, seconds = 0;
  const MessageContent.sticker(String this.sticker) : type = 'sticker', text = '', audioId = null, audioKey = null, mime = null, seconds = 0;
  const MessageContent.audio({required String this.audioId, required String this.audioKey, required String this.mime, required this.seconds}) : type = 'audio', text = '', sticker = null;

  final String type, text;
  final String? sticker, audioId, audioKey, mime;
  final int seconds;

  String encode() => jsonEncode(switch (type) {
    'sticker' => {'t': type, 'v': sticker},
    'audio' => {'t': type, 'id': audioId, 'k': audioKey, 'm': mime, 's': seconds},
    _ => {'t': type, 'v': text},
  });

  static MessageContent decode(String clear) {
    try {
      final j = jsonDecode(clear) as Map<String, dynamic>;
      return switch (j['t']) {
        'sticker' => MessageContent.sticker(j['v'] as String),
        'audio' => MessageContent.audio(audioId: j['id'] as String, audioKey: j['k'] as String, mime: j['m'] as String, seconds: j['s'] as int),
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
    'audio' => tr('🎤 Message vocal'),
    _ => maskLinks(text),
  };
}

// Le serveur ne peut pas lire les messages : l'interdiction des liens est appliquée par l'application,
// à l'envoi comme à l'affichage.
final _link = RegExp(r'(https?://|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(com|net|org|ht|fr|io|info|biz|xyz|tv|site|online|link|gg|ly|app)\b(/\S*)?|\b[a-z0-9-]+\.(me|co|be|to)/\S*', caseSensitive: false);

bool containsLink(String text) => _link.hasMatch(text);
String maskLinks(String text) => text.replaceAll(_link, tr('[lien masqué]'));
