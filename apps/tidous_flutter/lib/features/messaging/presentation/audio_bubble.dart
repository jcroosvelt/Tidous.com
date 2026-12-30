import '../../../core/i18n/i18n.dart';

import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/content.dart';
import '../data/messaging.dart';
import 'wave.dart';

/// Message vocal : déchiffré sur l'appareil au moment de l'écouter.
class AudioBubble extends ConsumerStatefulWidget {
  const AudioBubble(this.conversationId, this.content, {super.key, this.mine = false});
  final bool mine;
  final String conversationId;
  final MessageContent content;

  @override
  ConsumerState<AudioBubble> createState() => _AudioBubbleState();
}

class _AudioBubbleState extends ConsumerState<AudioBubble> {
  AudioPlayer? _player;
  StreamSubscription<void>? _end;
  StreamSubscription<Duration>? _position;
  bool _playing = false;
  double _played = 0;

  @override
  void dispose() {
    _end?.cancel();
    _position?.cancel();
    _player?.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    try {
      if (_playing) {
        await _player?.stop();
        _played = 0;
      } else {
        final bytes = await ref.read(messagingRepositoryProvider).audio(widget.conversationId, widget.content);
        if (!mounted) return;
        final player = _player ??= AudioPlayer();
        _end ??= player.onPlayerComplete.listen(
          (_) => setState(() {
            _playing = false;
            _played = 0;
          }),
        );
        // La durée du message sert de repère : un enregistrement ne l'annonce pas toujours.
        _position ??= player.onPositionChanged.listen((at) {
          final total = widget.content.seconds * 1000;
          if (mounted && total > 0) setState(() => _played = (at.inMilliseconds / total).clamp(0, 1));
        });
        await player.play(BytesSource(bytes, mimeType: widget.content.mime));
      }
      if (mounted) setState(() => _playing = !_playing);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.content.seconds;
    return Row(
      children: [
        IconButton(
          tooltip: _playing ? tr('Arrêter') : tr('Écouter le message vocal'),
          onPressed: _toggle,
          visualDensity: VisualDensity.compact,
          icon: Icon(_playing ? Icons.stop_rounded : Icons.play_arrow_rounded, color: Colors.white, size: 28),
        ),
        Expanded(child: Wave(widget.content.wave, played: _played, playedColor: widget.mine ? Colors.white : TidousColors.pink)),
        const SizedBox(width: 8),
        Text('${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}', style: const TextStyle(color: Colors.white, fontSize: 12)),
      ],
    );
  }
}
