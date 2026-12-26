import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../../core/network/api_client.dart';
import '../../auth/presentation/session_provider.dart';
import 'e2ee.dart';

/// La clé de cet appareil pour le compte connecté, créée et annoncée au serveur à la première ouverture.
/// Elle reste après la déconnexion, sinon les anciens messages deviendraient illisibles.
final deviceIdentityProvider = FutureProvider<DeviceIdentity?>((ref) async {
  final userId = ref.watch(sessionProvider.select((s) => s.value?.id));
  if (userId == null) return null;
  const storage = FlutterSecureStorage();
  final name = 'tidous.e2ee.$userId';
  final stored = await storage.read(key: name);
  final identity = stored == null ? await DeviceIdentity.create() : await DeviceIdentity.restore(stored);
  if (stored == null) await storage.write(key: name, value: await identity.serialize());
  await ref.read(apiClientProvider).dio.put<void>('/v1/devices/${identity.deviceId}', data: {'publicKey': identity.publicKey});
  return identity;
});
