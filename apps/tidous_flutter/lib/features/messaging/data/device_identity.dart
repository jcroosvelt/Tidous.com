import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../core/network/api_client.dart';
import '../../../core/web/site.dart';
import '../../auth/presentation/session_provider.dart';
import 'e2ee.dart';

/// ready : tout est en place. needsPassword : la clé n'est pas encore sauvegardée.
/// locked : des conversations existent, il faut le mot de passe de messagerie.
enum KeyStatus { ready, needsPassword, locked }

typedef Backup = ({String salt, String box});
typedef MessagingKey = ({KeyStatus status, DeviceIdentity? identity, Backup? backup});

const _storage = FlutterSecureStorage();
String _keyName(String userId) => 'tidous.e2ee.$userId';

/// Sel de la sauvegarde connue de cet appareil ; il change si la clé est refaite ailleurs.
String _markName(String userId) => 'tidous.e2ee.backup.$userId';

/// Compte supprimé : ses clés quittent aussi ce téléphone.
Future<void> forgetMessagingKey(String userId) async {
  await _storage.delete(key: _keyName(userId));
  await _storage.delete(key: _markName(userId));
}

/// La clé de messagerie du compte, la même sur tous ses téléphones.
/// Elle reste après la déconnexion, sinon les anciens messages deviendraient illisibles.
final messagingKeyProvider = FutureProvider<MessagingKey?>((ref) async {
  final userId = ref.watch(sessionProvider.select((s) => s.value?.id));
  // Dans l'espace d'un créateur, pas de clé : la messagerie s'ouvre à l'adresse principale.
  if (userId == null || mainSiteFor(Uri.base) != null) return null;
  final api = ref.read(apiClientProvider);
  final found = (await api.dio.get<Map<String, dynamic>>('/v1/key-backup')).data!['backup'] as Map<String, dynamic>?;
  final backup = found == null ? null : (salt: found['salt'] as String, box: found['box'] as String);
  final stored = await _storage.read(key: _keyName(userId));
  final mark = await _storage.read(key: _markName(userId));
  if (backup != null && mark != 'reset' && (stored == null || mark != backup.salt)) return (status: KeyStatus.locked, identity: null, backup: backup);
  final identity = stored == null ? await DeviceIdentity.create() : await DeviceIdentity.restore(stored);
  if (stored == null) await _storage.write(key: _keyName(userId), value: await identity.serialize());
  await api.dio.put<void>('/v1/devices/${identity.deviceId}', data: {'publicKey': identity.publicKey});
  final saved = backup != null && mark == backup.salt;
  return (status: saved ? KeyStatus.ready : KeyStatus.needsPassword, identity: identity, backup: backup);
});

final deviceIdentityProvider = FutureProvider<DeviceIdentity?>((ref) async => (await ref.watch(messagingKeyProvider.future))?.identity);

class KeyVault {
  KeyVault(this.ref);
  final Ref ref;

  String get _userId => ref.read(sessionProvider).value!.id;

  Future<void> save(DeviceIdentity identity, String password) async {
    final backup = await sealBackup(identity, password);
    await ref.read(apiClientProvider).dio.put<void>('/v1/key-backup', data: {'salt': backup.salt, 'box': backup.box});
    await _storage.write(key: _markName(_userId), value: backup.salt);
    ref.invalidate(messagingKeyProvider);
  }

  /// Faux si le mot de passe n'est pas le bon.
  Future<bool> restore(Backup backup, String password) async {
    final identity = await openBackup(backup, password);
    if (identity == null) return false;
    await _storage.write(key: _keyName(_userId), value: await identity.serialize());
    await _storage.write(key: _markName(_userId), value: backup.salt);
    ref.invalidate(messagingKeyProvider);
    return true;
  }

  /// Mot de passe oublié : une clé neuve. Les anciens messages ne seront plus lisibles.
  Future<void> reset() async {
    await _storage.write(key: _keyName(_userId), value: await (await DeviceIdentity.create()).serialize());
    await _storage.write(key: _markName(_userId), value: 'reset');
    ref.invalidate(messagingKeyProvider);
  }
}

final keyVaultProvider = Provider(KeyVault.new);
