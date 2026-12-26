import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/app_router.dart';
import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/communication.dart';
import 'room_widgets.dart';

/// Guette les appels tant que l'application est ouverte et affiche celui qui sonne par-dessus l'écran.
/// Sans notification « push », une application fermée ne sonne pas : l'appel reste dans l'historique.
class IncomingCall extends ConsumerStatefulWidget {
  const IncomingCall({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<IncomingCall> createState() => _IncomingCallState();
}

class _IncomingCallState extends ConsumerState<IncomingCall> {
  Timer? _timer;
  ({String id, String from})? _call;

  void _watch(bool wanted) {
    if (wanted == (_timer != null)) return;
    _timer?.cancel();
    _timer = wanted ? Timer.periodic(const Duration(seconds: 4), (_) => _poll()) : null;
    if (!wanted) _call = null;
  }

  Future<void> _poll() async {
    try {
      final call = await ref.read(communicationProvider).incoming();
      if (mounted && call != _call) setState(() => _call = call);
    } catch (_) {}
  }

  Future<void> _answer(bool accept) async {
    final call = _call!;
    setState(() => _call = null);
    final repository = ref.read(communicationProvider);
    try {
      if (!accept) return await repository.endCall(call.id);
      final access = await repository.answer(call.id);
      await ref.read(routerProvider).push('/appel', extra: (access, false));
    } catch (_) {
      // L'appel a été abandonné entre-temps.
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _watch(ref.watch(sessionProvider).value != null && (ref.watch(modulesProvider).value?.video ?? false));
    final call = _call;
    return Stack(
      children: [
        widget.child,
        if (call != null)
          Positioned(
            left: 12,
            right: 12,
            top: MediaQuery.paddingOf(context).top + 12,
            child: Material(
              color: TidousColors.surface,
              elevation: 8,
              borderRadius: BorderRadius.circular(18),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  spacing: 10,
                  children: [
                    Expanded(
                      child: Text(tr('@{0} vous appelle en vidéo', [call.from]), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                    ),
                    RoundButton(tr('Refuser'), Icons.call_end, () => _answer(false), color: const Color(0xFFC1121F)),
                    RoundButton(tr('Décrocher'), Icons.videocam, () => _answer(true), color: const Color(0xFF2A9D4E)),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}
