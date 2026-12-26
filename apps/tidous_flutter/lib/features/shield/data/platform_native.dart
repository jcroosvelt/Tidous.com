import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

const _channel = MethodChannel('tidous/shield');
bool get _android => defaultTargetPlatform == TargetPlatform.android;

/// [secure] : interdit les captures et l'enregistrement d'écran.
Future<void> setSecure(bool secure) async {
  if (_android) await _channel.invokeMethod<void>('secure', secure);
}

Future<String> currentIcon() async => _android ? await _channel.invokeMethod<String>('icon') ?? 'tidous' : 'tidous';

Future<void> applyIcon(String name) async {
  if (!_android) throw UnsupportedError('icon');
  await _channel.invokeMethod<void>('setIcon', name);
}
