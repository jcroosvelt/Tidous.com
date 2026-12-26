import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';

/// Chiffrement de bout en bout des messages.
///
/// Chaque appareil a sa paire de clés X25519 ; la clé privée ne le quitte jamais. Un message est chiffré
/// avec une clé neuve (AES-256-GCM), elle-même chiffrée pour chaque appareil des deux participants. Cette
/// enveloppe mêle une clé à usage unique et la clé de l'expéditeur : le destinataire sait de qui elle vient.
typedef DeviceKey = ({String userId, String deviceId, String publicKey});

final _exchange = X25519();
final _cipher = AesGcm.with256bits();
final _hkdf = Hkdf(hmac: Hmac.sha256(), outputLength: 32);

class DeviceIdentity {
  DeviceIdentity(this.deviceId, this.keys, this.publicKey);
  final String deviceId, publicKey;
  final SimpleKeyPair keys;

  static Future<DeviceIdentity> create() async {
    final random = Random.secure();
    final bytes = List.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    final id = '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
    return _from(id, await _exchange.newKeyPair());
  }

  static Future<DeviceIdentity> _from(String id, SimpleKeyPair keys) async => DeviceIdentity(id, keys, base64Encode((await keys.extractPublicKey()).bytes));

  static Future<DeviceIdentity> restore(String stored) async {
    final j = jsonDecode(stored) as Map<String, dynamic>;
    return _from(j['id'] as String, await _exchange.newKeyPairFromSeed(base64Decode(j['seed'] as String)));
  }

  Future<String> serialize() async => jsonEncode({'id': deviceId, 'seed': base64Encode(await keys.extractPrivateKeyBytes())});
}

SimplePublicKey _public(String base64) => SimplePublicKey(base64Decode(base64), type: KeyPairType.x25519);

/// Clé qui protège la clé du message pour un appareil.
Future<SecretKey> _wrapKey(SimpleKeyPair first, String firstPublic, SimpleKeyPair second, String secondPublic) async {
  final a = await (await _exchange.sharedSecretKey(keyPair: first, remotePublicKey: _public(firstPublic))).extractBytes();
  final b = await (await _exchange.sharedSecretKey(keyPair: second, remotePublicKey: _public(secondPublic))).extractBytes();
  return _hkdf.deriveKey(secretKey: SecretKey([...a, ...b]), info: utf8.encode('tidous-e2ee-v1'));
}

Future<String> _seal(List<int> clear, SecretKey key, String context) async => base64Encode((await _cipher.encrypt(clear, secretKey: key, aad: utf8.encode(context))).concatenation());

Future<List<int>> _open(String sealed, SecretKey key, String context) =>
    _cipher.decrypt(SecretBox.fromConcatenation(base64Decode(sealed), nonceLength: 12, macLength: 16), secretKey: key, aad: utf8.encode(context));

/// [context] lie le message à sa conversation et à son expéditeur : il ne peut pas être rejoué ailleurs.
Future<Map<String, dynamic>> encryptMessage(String text, {required DeviceIdentity me, required List<DeviceKey> devices, required String context}) async {
  final ephemeral = await _exchange.newKeyPair();
  final messageKey = await _cipher.newSecretKey();
  final raw = await messageKey.extractBytes();
  return {
    'v': 1,
    'from': me.deviceId,
    'eph': base64Encode((await ephemeral.extractPublicKey()).bytes),
    'box': await _seal(utf8.encode(text), messageKey, context),
    'keys': {for (final d in devices) d.deviceId: await _seal(raw, await _wrapKey(ephemeral, d.publicKey, me.keys, d.publicKey), '$context|${d.deviceId}')},
  };
}

/// Le texte, ou null si ce message n'est pas destiné à cet appareil ou a été altéré.
Future<String?> decryptMessage(Map<String, dynamic> envelope, {required DeviceIdentity me, required String? senderKey, required String context}) async {
  final wrapped = (envelope['keys'] as Map<String, dynamic>)[me.deviceId] as String?;
  if (wrapped == null || senderKey == null) return null;
  try {
    final kek = await _wrapKey(me.keys, envelope['eph'] as String, me.keys, senderKey);
    final messageKey = SecretKey(await _open(wrapped, kek, '$context|${me.deviceId}'));
    return utf8.decode(await _open(envelope['box'] as String, messageKey, context));
  } catch (_) {
    return null;
  }
}

/// Code identique chez les deux participants tant que personne n'a glissé une autre clé.
Future<String> safetyCode(List<DeviceKey> devices) async {
  final lines = [for (final d in devices) '${d.userId}:${d.publicKey}']..sort();
  final hash = await Sha256().hash(utf8.encode(lines.join('\n')));
  return [for (var i = 0; i < 12; i += 2) ((hash.bytes[i] << 8 | hash.bytes[i + 1]) % 100000).toString().padLeft(5, '0')].join(' ');
}

// Sauvegarde de la clé : chiffrée ici avec un mot de passe que le serveur ne reçoit jamais.
// Elle permet de retrouver ses conversations sur un autre téléphone.
const backupIterations = 310000;

List<int> _randomBytes(int length) {
  final random = Random.secure();
  return List.generate(length, (_) => random.nextInt(256));
}

Future<SecretKey> _passwordKey(String password, List<int> salt, int iterations) =>
    Pbkdf2(macAlgorithm: Hmac.sha256(), iterations: iterations, bits: 256).deriveKeyFromPassword(password: password, nonce: salt);

Future<({String salt, String box})> sealBackup(DeviceIdentity identity, String password, {int iterations = backupIterations}) async {
  final salt = _randomBytes(16);
  return (salt: base64Encode(salt), box: await _seal(utf8.encode(await identity.serialize()), await _passwordKey(password, salt, iterations), 'tidous-backup-v1'));
}

/// La clé retrouvée, ou null si le mot de passe n'est pas le bon.
Future<DeviceIdentity?> openBackup(({String salt, String box}) backup, String password, {int iterations = backupIterations}) async {
  try {
    final clear = await _open(backup.box, await _passwordKey(password, base64Decode(backup.salt), iterations), 'tidous-backup-v1');
    return await DeviceIdentity.restore(utf8.decode(clear));
  } on SecretBoxAuthenticationError {
    return null;
  }
}

/// Chiffre un son avec une clé neuve ; la clé voyage ensuite dans le message.
Future<({String data, String key})> sealAudio(List<int> bytes) async {
  final key = await _cipher.newSecretKey();
  return (data: await _seal(bytes, key, 'tidous-audio-v1'), key: base64Encode(await key.extractBytes()));
}

Future<List<int>> openAudio(String data, String key) => _open(data, SecretKey(base64Decode(key)), 'tidous-audio-v1');
