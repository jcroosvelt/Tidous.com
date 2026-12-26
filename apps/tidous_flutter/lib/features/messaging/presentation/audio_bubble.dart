import '../../../core/i18n/i18n.dart';

import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/content.dart';
import '../data/messaging.dart';

/// Message vocal : déchiffré sur l'appareil au moment de l'écouter.
class AudioBubble extends ConsumerStatefulWidget {
  const AudioBubble(this.conversationId, this.content, {super.key});
  final String conversationId;
  final MessageContent content;

  @override
  ConsumerState<AudioBubble> createState() => _AudioBubbleState();
}

class _AudioBubbleState extends ConsumerState<AudioBubble> {
  AudioPlayer? _player;
  StreamSubscription<void>? _end;
  bool _playing = false;

  @override
  void dispose() {
    _end?.cancel();
    _player?.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    try {
      if (_playing) {
        await _player?.stop();
      } else {
        final bytes = await ref.read(messagingRepositoryProvider).audio(widget.conversationId, widget.content);
        if (!mounted) return;
        final player = _player ??= AudioPlayer();
        _end ??= player.onPlayerComplete.listen((_) => setState(() => _playing = false));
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
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: _playing ? tr('Arrêter') : tr('Écouter le message vocal'),
          onPressed: _toggle,
          icon: Icon(_playing ? Icons.stop_circle : Icons.play_circle, color: Colors.white, size: 30),
        ),
        const Icon(Icons.graphic_eq, color: Colors.white70),
        const SizedBox(width: 8),
        Text('${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}', style: const TextStyle(color: Colors.white)),
      ],
    );
  }
}
