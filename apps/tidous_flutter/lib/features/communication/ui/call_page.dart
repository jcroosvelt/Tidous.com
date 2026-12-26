import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../library/presentation/common.dart';
import '../data/communication.dart';
import '../services/room_session.dart';
import 'room_widgets.dart';

/// Appelle [username] puis ouvre l'écran d'appel ; un refus du serveur s'affiche en bas.
Future<void> startCall(BuildContext context, WidgetRef ref, String username) => run(context, () async {
  final access = await ref.read(communicationProvider).call(username);
  if (context.mounted) await context.push('/appel', extra: (access, true));
});

/// Appel vidéo à deux. L'état (sonnerie, refus, fin) est suivi auprès du serveur.
class CallPage extends ConsumerStatefulWidget {
  const CallPage({super.key, required this.access, required this.outgoing});
  final CallAccess access;
  final bool outgoing;

  @override
  ConsumerState<CallPage> createState() => _CallPageState();
}

class _CallPageState extends ConsumerState<CallPage> {
  final _session = RoomSession();
  late final _repository = ref.read(communicationProvider);
  late final Timer _timer;
  late String _status = widget.outgoing ? 'ringing' : 'active';
  DateTime? _since;
  DateTime? _until;

  @override
  void initState() {
    super.initState();
    if (!widget.outgoing) _since = DateTime.now();
    _session.connect(widget.access.room, publish: true);
    _timer = Timer.periodic(const Duration(seconds: 2), (_) => _follow());
  }

  Future<void> _follow() async {
    if (_status != 'ringing' && _status != 'active') return;
    try {
      final (:status, :secondsLeft) = await _repository.callStatus(widget.access.room.id);
      if (!mounted) return;
      setState(() {
        _status = status;
        if (secondsLeft != null) _until = DateTime.now().add(Duration(seconds: secondsLeft));
        if (status == 'active') _since ??= DateTime.now();
      });
    } catch (_) {
      // Réseau coupé : on réessaie au prochain tour.
    }
    if (mounted && _status != 'ringing' && _status != 'active') {
      Future.delayed(const Duration(seconds: 2), () {
        if (mounted) _leave();
      });
    }
  }

  void _leave() => context.canPop() ? context.pop() : context.go('/appels');

  @override
  void dispose() {
    _timer.cancel();
    // Quitter l'écran raccroche, quelle que soit la façon de sortir.
    if (_status == 'ringing' || _status == 'active') _repository.endCall(widget.access.room.id).ignore();
    _session.dispose();
    super.dispose();
  }

  String get _label {
    if (_status == 'declined') return tr('Appel refusé');
    if (_status == 'missed') return tr('Pas de réponse');
    if (_status == 'ended') return tr('Appel terminé');
    if (_status == 'ringing') return tr('Ça sonne…');
    String clock(int seconds) => '${seconds ~/ 60}:${'${seconds % 60}'.padLeft(2, '0')}';
    final elapsed = clock(DateTime.now().difference(_since!).inSeconds);
    if (_until == null) return elapsed;
    final left = _until!.difference(DateTime.now()).inSeconds;
    return tr('{0} · reste {1}', [elapsed, clock(left < 0 ? 0 : left)]);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Colors.black,
    body: ListenableBuilder(
      listenable: _session,
      builder: (context, _) => Stack(
        fit: StackFit.expand,
        children: [
          VideoView(_session.remoteVideo),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                children: [
                  Text(
                    '@${widget.access.with_}',
                    style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800, shadows: [Shadow(blurRadius: 6)]),
                  ),
                  Text(_label, style: const TextStyle(color: Colors.white, shadows: [Shadow(blurRadius: 6)])),
                  const SizedBox(height: 8),
                  RoomStatus(_session),
                  const Spacer(),
                  Align(
                    alignment: Alignment.centerRight,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(12),
                      child: SizedBox(width: 110, height: 150, child: VideoView(_session.localVideo, mirror: true)),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    spacing: 16,
                    children: [...mediaButtons(_session), RoundButton(tr('Raccrocher'), Icons.call_end, _leave, color: const Color(0xFFC1121F))],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
