import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';

class DeviceSession {
  const DeviceSession({required this.id, required this.device, required this.createdAt, required this.current});

  factory DeviceSession.fromJson(Map<String, dynamic> json) =>
      DeviceSession(id: json['id'] as String, device: json['device_label'] as String?, createdAt: DateTime.parse(json['created_at'] as String).toLocal(), current: json['current'] as bool);

  final String id;
  final String? device;
  final DateTime createdAt;
  final bool current;

  /// Résumé lisible de l'agent utilisateur envoyé par l'appareil.
  String get label {
    final d = device ?? '';
    if (d.contains('Android')) return 'Téléphone Android';
    if (d.startsWith('Dart/')) return 'Application Tidous';
    if (d.contains('iPhone') || d.contains('iPad')) return 'iPhone ou iPad';
    if (d.contains('Windows')) return 'Ordinateur Windows';
    if (d.contains('Mac OS')) return 'Ordinateur Mac';
    if (d.contains('Linux')) return 'Ordinateur Linux';
    return 'Appareil inconnu';
  }
}

final sessionsProvider = FutureProvider.autoDispose<List<DeviceSession>>((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/auth/sessions');
  return (res.data!['items'] as List).map((e) => DeviceSession.fromJson(e as Map<String, dynamic>)).toList();
});
