import '../../../core/i18n/i18n.dart';

import 'dart:async';
import 'dart:math';

import 'package:material_ui/material_ui.dart';
import 'package:record/record.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/reel_icon.dart';
import '../data/content.dart';
import '../data/recording.dart';
import 'stickers.dart';

const _maxSeconds = 120;

/// Zone de saisie : texte, émoticônes, stickers et message vocal. Aucun média ni lien.
class Composer extends StatefulWidget {
  const Composer({super.key, required this.onSend, required this.onAudio});

  /// Rend vrai si le message est parti.
  final Future<bool> Function(MessageContent content) onSend;
  final Future<void> Function(List<int> bytes, String mime, int seconds, List<int>? wave) onAudio;

  @override
  State<Composer> createState() => _ComposerState();
}

class _ComposerState extends State<Composer> {
  final _input = TextEditingController();
  AudioRecorder? _recorder;
  Timer? _clock;
  StreamSubscription<Amplitude>? _level;
  final List<double> _levels = [];
  int _seconds = 0;
  bool _recording = false, _panel = false, _busy = false;
  String _mime = 'audio/mp4';

  @override
  void dispose() {
    _clock?.cancel();
    _level?.cancel();
    _recorder?.dispose();
    _input.dispose();
    super.dispose();
  }

  void _say(String message) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _sendText() async {
    final text = _input.text.trim();
    if (text.isEmpty || _busy) return;
    if (containsLink(text)) return _say(tr('Les liens ne sont pas autorisés dans la messagerie.'));
    _busy = true;
    if (await widget.onSend(MessageContent.text(text))) _input.clear();
    _busy = false;
    if (mounted) setState(() {});
  }

  Future<void> _record() async {
    try {
      final recorder = _recorder ??= AudioRecorder();
      if (!await recorder.hasPermission()) return _say(tr('Autorisez le micro pour envoyer un message vocal.'));
      final aac = await recorder.isEncoderSupported(AudioEncoder.aacLc);
      _mime = aac ? 'audio/mp4' : 'audio/webm';
      await recorder.start(RecordConfig(encoder: aac ? AudioEncoder.aacLc : AudioEncoder.opus, bitRate: 24000, numChannels: 1), path: await recordingPath());
      if (!mounted) return;
      // La forme dessinée vient du son réel : le niveau du micro, relevé vingt fois par seconde.
      _levels.clear();
      _level = recorder.onAmplitudeChanged(const Duration(milliseconds: 50)).listen((a) {
        if (a.current.isFinite) _levels.add(pow(10, a.current / 20).toDouble());
      }, onError: (Object _) {});
      setState(() {
        _recording = true;
        _panel = false;
        _seconds = 0;
      });
      _clock = Timer.periodic(const Duration(seconds: 1), (_) {
        setState(() => _seconds++);
        if (_seconds >= _maxSeconds) _stop(send: true);
      });
    } catch (_) {
      _say(tr('Impossible d’enregistrer sur cet appareil.'));
    }
  }

  Future<void> _stop({required bool send}) async {
    _clock?.cancel();
    unawaited(_level?.cancel());
    final path = await _recorder?.stop();
    final seconds = _seconds;
    if (mounted) setState(() => _recording = false);
    if (path == null) return;
    try {
      final bytes = await takeRecording(path);
      if (send) await widget.onAudio(bytes, _mime, seconds < 1 ? 1 : seconds, peaks(_levels));
    } catch (_) {
      _say(tr('Le message vocal n’est pas parti.'));
    }
  }

  Widget _picker() => SizedBox(
    height: 230,
    child: DefaultTabController(
      length: 2,
      child: Column(
        children: [
          TabBar(
            tabs: [
              Tab(text: tr('Émoticônes')),
              Tab(text: tr('Stickers')),
            ],
          ),
          Expanded(
            child: TabBarView(
              children: [
                GridView.extent(
                  maxCrossAxisExtent: 44,
                  children: [
                    for (final e in emoticons)
                      InkWell(
                        onTap: () {
                          _input.text += e;
                          setState(() {});
                        },
                        child: Center(child: Text(e, style: const TextStyle(fontSize: 24))),
                      ),
                  ],
                ),
                GridView.extent(
                  maxCrossAxisExtent: 90,
                  padding: const EdgeInsets.all(8),
                  mainAxisSpacing: 8,
                  crossAxisSpacing: 8,
                  children: [
                    for (final id in stickers.keys)
                      Semantics(
                        button: true,
                        label: tr('Sticker {0}', [stickers[id]!.word]),
                        excludeSemantics: true,
                        child: InkWell(
                          onTap: () async {
                            setState(() => _panel = false);
                            await widget.onSend(MessageContent.sticker(id));
                          },
                          child: FittedBox(child: Sticker(id)),
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => SafeArea(
    top: false,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.all(10),
          child: _recording
              ? Row(
                  children: [
                    IconButton(tooltip: tr('Annuler'), icon: const Icon(Icons.delete_outline), onPressed: () => _stop(send: false)),
                    const Icon(Icons.mic, color: TidousColors.pink),
                    const SizedBox(width: 8),
                    Expanded(child: Text(tr('Enregistrement {0}', ['${_seconds ~/ 60}:${(_seconds % 60).toString().padLeft(2, '0')}']))),
                    IconButton.filled(
                      tooltip: tr('Envoyer le message vocal'),
                      onPressed: () => _stop(send: true),
                      icon: const Icon(Icons.send, color: Colors.white),
                    ),
                  ],
                )
              : Row(
                  spacing: 9,
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _input,
                        maxLength: 1000,
                        onChanged: (_) => setState(() {}),
                        onSubmitted: (_) => _sendText(),
                        decoration: InputDecoration(
                          hintText: tr('Écrire un message'),
                          counterText: '',
                          filled: true,
                          fillColor: TidousColors.surface,
                          contentPadding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
                          prefixIcon: IconButton(
                            tooltip: tr('Émoticônes et stickers'),
                            icon: _panel ? const Icon(Icons.keyboard, color: TidousColors.muted) : const ReelIcon(ReelGlyph.smile, size: 25, shadow: false, color: TidousColors.muted),
                            onPressed: () => setState(() => _panel = !_panel),
                          ),
                          border: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide.none),
                          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide.none),
                          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: const BorderSide(color: TidousColors.pink)),
                        ),
                      ),
                    ),
                    _input.text.trim().isEmpty
                        ? IconButton.filled(
                            tooltip: tr('Message vocal'),
                            style: IconButton.styleFrom(backgroundColor: TidousColors.pink, fixedSize: const Size(52, 52)),
                            onPressed: _record,
                            icon: const ReelIcon(ReelGlyph.mic, size: 26, shadow: false, accent: Colors.white),
                          )
                        : IconButton.filled(
                            tooltip: tr('Envoyer'),
                            style: IconButton.styleFrom(backgroundColor: TidousColors.pink, fixedSize: const Size(52, 52)),
                            onPressed: _sendText,
                            icon: const Icon(Icons.send, color: Colors.white),
                          ),
                  ],
                ),
        ),
        if (_panel && !_recording) _picker(),
      ],
    ),
  );
}
