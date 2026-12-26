import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/billing/data/billing.dart';
import 'package:tidous_flutter/features/messaging/data/content.dart';
import 'package:tidous_flutter/features/messaging/data/e2ee.dart';

void main() {
  test('chiffre pour les appareils des deux participants, et pour eux seuls', () async {
    final marie = await DeviceIdentity.create(), jean = await DeviceIdentity.create(), intrus = await DeviceIdentity.create();
    final devices = [(userId: 'm', deviceId: marie.deviceId, publicKey: marie.publicKey), (userId: 'j', deviceId: jean.deviceId, publicKey: jean.publicKey)];
    final envelope = await encryptMessage('Salut Jean, à 20 h ?', me: marie, devices: devices, context: 'c1|m');
    expect(jsonEncode(envelope), isNot(contains('Salut')));
    final received = jsonDecode(jsonEncode(envelope)) as Map<String, dynamic>;
    Future<String?> read(DeviceIdentity me, {String? sender, String context = 'c1|m', Map<String, dynamic>? message}) =>
        decryptMessage(message ?? received, me: me, senderKey: sender ?? marie.publicKey, context: context);
    expect(await read(jean), 'Salut Jean, à 20 h ?');
    expect(await read(marie), 'Salut Jean, à 20 h ?');
    expect(await read(await DeviceIdentity.restore(await jean.serialize())), 'Salut Jean, à 20 h ?');
    expect(await read(intrus), isNull, reason: 'appareil non destinataire');
    expect(await read(jean, sender: intrus.publicKey), isNull, reason: 'expéditeur usurpé');
    expect(await read(jean, context: 'c2|m'), isNull, reason: 'rejoué dans une autre conversation');
    final box = base64Decode(received['box'] as String)..[14] ^= 1;
    expect(await read(jean, message: {...received, 'box': base64Encode(box)}), isNull, reason: 'altéré');
    expect(await safetyCode(devices), await safetyCode(devices.reversed.toList()));
    expect(await safetyCode(devices), isNot(await safetyCode([devices.first, (userId: 'j', deviceId: intrus.deviceId, publicKey: intrus.publicKey)])));
  });

  test('montre les deux devises en Haïti, les dollars ailleurs', () {
    expect(money(50000, 350, 'HTG'), '500 HTG · 3,50 \$ US');
    expect(money(50000, null, 'HTG'), '500 HTG');
    expect(money(50000, 350, 'USD'), '3,50 \$ US');
    expect(money(null, null, 'USD'), '—');
  });

  test('retrouve la clé sur un nouveau téléphone avec le mot de passe de messagerie', () async {
    final mine = await DeviceIdentity.create();
    final backup = await sealBackup(mine, 'mon mot secret', iterations: 1000);
    expect(backup.box, isNot(contains(mine.deviceId)));
    final restored = await openBackup(backup, 'mon mot secret', iterations: 1000);
    expect((restored!.deviceId, restored.publicKey), (mine.deviceId, mine.publicKey));
    expect(await openBackup(backup, 'un autre', iterations: 1000), isNull);
  });

  test('chiffre le son avec une clé neuve', () async {
    final sealed = await sealAudio([1, 2, 3, 4]);
    expect(await openAudio(sealed.data, sealed.key), [1, 2, 3, 4]);
  });

  test('refuse les liens et laisse passer le texte ordinaire', () {
    for (final link in ['voici https://exemple.com/a', 'va sur www.site.ht', 'mon-site.com', 't.me/quelquun', 'wa.me/50912345678', 'bit.ly/abc', 'TIDOUS.COM']) {
      expect(containsLink(link), isTrue, reason: link);
    }
    for (final text in ['Salut, ça va ?', 'Rendez-vous à 20.30', 'Ok.Merci beaucoup', 'M. Jean arrive...', 'Mwen la']) {
      expect(containsLink(text), isFalse, reason: text);
    }
    expect(maskLinks('regarde mon-site.com vite'), 'regarde [lien masqué] vite');
  });

  test('lit les trois sortes de messages', () {
    expect(MessageContent.decode(const MessageContent.text('Salut').encode()).text, 'Salut');
    expect(MessageContent.decode(const MessageContent.sticker('mesi').encode()).preview, 'Sticker');
    expect(MessageContent.decode(const MessageContent.audio(audioId: 'a', audioKey: 'k', mime: 'audio/mp4', seconds: 4).encode()).preview, '🎤 Message vocal');
  });
}
