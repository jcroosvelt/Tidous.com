import '../../../core/widgets/loading.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../library/presentation/common.dart';
import '../data/communication.dart';
import '../services/room_session.dart';
import 'room_widgets.dart';

const liveReasons = {
  'minor': 'Une personne semble mineure',
  'no_consent': 'Filmé sans consentement',
  'violence': 'Violence',
  'spam': 'Spam ou arnaque',
  'copyright': 'Droit d’auteur',
  'other': 'Autre raison',
};

/// La salle d'un direct : l'auteur diffuse, les spectateurs regardent et écrivent.
class LiveRoomPage extends ConsumerStatefulWidget {
  const LiveRoomPage({super.key, required this.id, this.access});
  final String id;

  /// Fourni à l'auteur qui vient de lancer le direct.
  final LiveAccess? access;

  @override
  ConsumerState<LiveRoomPage> createState() => _LiveRoomPageState();
}

class _LiveRoomPageState extends ConsumerState<LiveRoomPage> {
  final _session = RoomSession();
  final _input = TextEditingController();
  late final _repository = ref.read(communicationProvider);
  LiveAccess? _live;
  String? _error;
  var _ended = false;
  Timer? _watch;

  @override
  void initState() {
    super.initState();
    _enter();
  }

  Future<void> _enter() async {
    try {
      final live = widget.access ?? await _repository.joinLive(widget.id);
      if (!mounted) return;
      setState(() => _live = live);
      await _session.connect(live.room, publish: live.host);
      // L'auteur interroge son direct : le serveur applique alors les exclusions.
      if (mounted && live.host) _watch = Timer.periodic(const Duration(seconds: 5), (_) => _repository.watchLive(widget.id).ignore());
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    }
  }

  void _leave() => context.canPop() ? context.pop() : context.go('/direct');

  Future<void> _end() async {
    if (await run(context, () => _repository.endLive(widget.id)) && mounted) {
      _ended = true;
      _leave();
    }
  }

  @override
  void dispose() {
    // L'auteur qui quitte l'écran met fin au direct.
    if (!_ended && (_live?.host ?? false)) _repository.endLive(widget.id).ignore();
    _watch?.cancel();
    _session.dispose();
    _input.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty) return;
    _input.clear();
    await run(context, () => _repository.say(widget.id, text));
  }

  Future<void> _report() async {
    final reason = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [for (final entry in liveReasons.entries) ListTile(title: Text(tr(entry.value)), onTap: () => Navigator.pop(context, entry.key))],
        ),
      ),
    );
    if (reason == null || !mounted) return;
    if (await run(context, () => _repository.reportLive(widget.id, reason)) && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(tr('Merci, le signalement est envoyé.'))));
    }
  }

  Future<void> _viewers() => showModalBottomSheet<void>(
    context: context,
    builder: (context) => SafeArea(
      child: ListView(
        shrinkWrap: true,
        children: [
          if (_session.room.remoteParticipants.isEmpty) ListTile(title: Text(tr('Aucun spectateur.'))),
          for (final p in _session.room.remoteParticipants.values)
            ListTile(
              title: Text('@${p.identity}'),
              trailing: IconButton(
                tooltip: tr('Exclure'),
                icon: const Icon(Icons.person_remove_outlined),
                onPressed: () {
                  Navigator.pop(context);
                  run(this.context, () => _repository.removeViewer(widget.id, p.identity));
                },
              ),
            ),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final live = _live;
    return Scaffold(
      backgroundColor: Colors.black,
      body: live == null
          ? SafeArea(
              child: Stack(
                children: [
                  Center(child: _error == null ? const Loading() : Text(_error!, textAlign: TextAlign.center)),
                  IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: _leave),
                ],
              ),
            )
          : ListenableBuilder(
              listenable: _session,
              builder: (context, _) => Stack(
                fit: StackFit.expand,
                children: [
                  VideoView(live.host ? _session.localVideo : _session.remoteVideo, mirror: live.host),
                  SafeArea(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        children: [
                          Row(
                            spacing: 8,
                            children: [
                              _pill(Text(_session.closed ? tr('Ce direct est terminé.') : tr('● EN DIRECT')), const Color(0xFFC1121F)),
                              _pill(
                                Row(
                                  children: [
                                    const Icon(Icons.visibility, size: 14, color: Colors.white),
                                    const SizedBox(width: 4),
                                    Text('${_session.room.remoteParticipants.length}'),
                                  ],
                                ),
                                Colors.black54,
                              ),
                              const Spacer(),
                              if (!live.host && !_session.closed)
                                IconButton(
                                  tooltip: tr('Signaler'),
                                  icon: const Icon(Icons.flag_outlined, color: Colors.white),
                                  onPressed: _report,
                                ),
                              IconButton(
                                tooltip: tr('Fermer'),
                                icon: const Icon(Icons.close, color: Colors.white),
                                onPressed: _leave,
                              ),
                            ],
                          ),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Text(
                              '${live.title}\n@${live.author}',
                              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, shadows: [Shadow(blurRadius: 6)]),
                            ),
                          ),
                          const SizedBox(height: 8),
                          RoomStatus(_session),
                          Expanded(
                            child: Align(
                              alignment: Alignment.bottomLeft,
                              child: ListView(
                                shrinkWrap: true,
                                reverse: true,
                                children: [
                                  for (final m in _session.messages.reversed)
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 8),
                                      child: Row(
                                        children: [
                                          Avatar(m.from, username: m.from, radius: 14),
                                          const SizedBox(width: 8),
                                          Flexible(
                                            child: Text.rich(
                                              TextSpan(
                                                children: [
                                                  TextSpan(
                                                    text: '${m.from}  ',
                                                    style: const TextStyle(fontWeight: FontWeight.w700),
                                                  ),
                                                  TextSpan(text: m.body),
                                                ],
                                              ),
                                              style: const TextStyle(color: Colors.white, shadows: [Shadow(blurRadius: 6)]),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          if (live.host && !_session.closed) ...[
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              spacing: 12,
                              children: [
                                ...mediaButtons(_session),
                                RoundButton(tr('Spectateurs'), Icons.group, _viewers),
                                RoundButton(tr('Terminer le direct'), Icons.stop, _end, color: const Color(0xFFC1121F)),
                              ],
                            ),
                            const SizedBox(height: 8),
                          ],
                          if (!_session.closed)
                            Row(
                              spacing: 8,
                              children: [
                                Expanded(
                                  child: TextField(
                                    controller: _input,
                                    maxLength: 300,
                                    onSubmitted: (_) => _send(),
                                    decoration: InputDecoration(hintText: tr('Écrire un message…'), isDense: true, counterText: ''),
                                  ),
                                ),
                                IconButton.filled(
                                  tooltip: tr('Envoyer'),
                                  style: IconButton.styleFrom(backgroundColor: TidousColors.purple),
                                  onPressed: _send,
                                  icon: const Icon(Icons.send, color: Colors.white),
                                ),
                              ],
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

  Widget _pill(Widget child, Color color) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(10)),
    child: DefaultTextStyle.merge(
      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12),
      child: child,
    ),
  );
}
