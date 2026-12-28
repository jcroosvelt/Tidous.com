import '../../../core/i18n/i18n.dart';
import '../../../core/widgets/brand.dart';

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../data/platform.dart';
import '../data/shield.dart';

/// Protège l'écran de qui n'est pas abonné.
///
/// Android : captures et enregistrement réellement interdits. Web : aucun navigateur ne le permet ; sur
/// ordinateur on masque la page quand elle perd la main (outils de capture), pas sur téléphone où cela
/// arrive sans capture. Le message sur les captures n'apparaît qu'à la touche Impr. écran.
class ShieldGate extends ConsumerStatefulWidget {
  const ShieldGate({required this.child, super.key, this.web = kIsWeb});
  final Widget child;
  final bool web;

  @override
  ConsumerState<ShieldGate> createState() => _ShieldGateState();
}

class _ShieldGateState extends ConsumerState<ShieldGate> {
  bool get _phone => defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS;
  late final _lifecycle = AppLifecycleListener(onStateChange: (s) => setState(() => _away = s != AppLifecycleState.resumed && !(_phone && s == AppLifecycleState.inactive)));
  bool _away = false, _printScreen = false;
  bool? _secure;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _lifecycle;
    HardwareKeyboard.instance.addHandler(_key);
  }

  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(_key);
    _lifecycle.dispose();
    _timer?.cancel();
    super.dispose();
  }

  bool _key(KeyEvent event) {
    if (widget.web && event.logicalKey == LogicalKeyboardKey.printScreen && !ref.read(subscribedProvider)) {
      Clipboard.setData(const ClipboardData(text: '')).ignore();
      setState(() => _printScreen = true);
      _timer?.cancel();
      _timer = Timer(const Duration(seconds: 2), () => setState(() => _printScreen = false));
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final subscribed = ref.watch(subscribedProvider);
    if (_secure == subscribed || _secure == null) {
      _secure = !subscribed;
      setSecure(!subscribed);
      if (kIsWeb) subscribed ? BrowserContextMenu.enableContextMenu() : BrowserContextMenu.disableContextMenu();
    }
    final hidden = widget.web && !subscribed && (_away || _printScreen);
    return Stack(
      textDirection: TextDirection.ltr,
      children: [
        widget.child,
        if (hidden)
          Positioned.fill(
            child: ColoredBox(
              color: Colors.black,
              child: Center(
                child: _printScreen
                    ? Text(
                        tr('Contenu masqué.\nLes captures d’écran sont réservées aux abonnés.'),
                        textAlign: TextAlign.center,
                        textDirection: TextDirection.ltr,
                        style: TextStyle(color: Colors.white70, fontSize: 14, decoration: TextDecoration.none),
                      )
                    : const Brand(),
              ),
            ),
          ),
      ],
    );
  }
}
