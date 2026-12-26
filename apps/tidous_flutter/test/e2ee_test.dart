import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:tidous_flutter/features/billing/data/billing.dart';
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
}
