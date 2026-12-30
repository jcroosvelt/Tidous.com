import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:video_player/video_player.dart';

import '../../../app/theme/color_tokens.dart';
import '../data/media.dart';

String clock(Duration d) => '${d.inMinutes.toString().padLeft(2, '0')}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

/// Lecteur Tidous : commandes dessinées pour l'application, plein écran compris.
class TidousPlayer extends StatefulWidget {
  /// Format vertical des reels ; sinon le format 16:9 des vidéos.
  final bool reel;
  const TidousPlayer(this.url, {this.reel = false, this.start = Duration.zero, this.onPosition, super.key, this.viewer, this.author, this.onDownload});

  /// Où reprendre la lecture, et ce qui reçoit la position pour y revenir plus tard (en secondes).
  final Duration start;
  final ValueChanged<int>? onPosition;

  /// Pseudo du créateur, à afficher quand il n'est pas incrusté dans la vidéo.
  final String? author;
  final VoidCallback? onDownload;
  final String url;

  /// Nom du spectateur, affiché en transparence pour identifier l'auteur d'un enregistrement d'écran.
  final String? viewer;

  @override
  State<TidousPlayer> createState() => _TidousPlayerState();
}

class _TidousPlayerState extends State<TidousPlayer> {
  late final _controller = mediaController(widget.url);
  bool _failed = false, _played = false, _playing = false;
  int _sent = -1;

  /// La position part toutes les 10 s de lecture, à la pause et en quittant l'écran.
  void _follow() {
    final playing = _controller.value.isPlaying;
    if (playing) _played = true;
    if ((_playing && !playing) || (_controller.value.position.inSeconds - _sent).abs() >= 10) _send();
    _playing = playing;
  }

  void _send() {
    final seconds = _controller.value.position.inSeconds;
    // Rien tant que la lecture n'a pas commencé : la position connue ne doit pas être remise à zéro.
    if (!_played || seconds == _sent) return;
    _sent = seconds;
    widget.onPosition?.call(seconds);
  }

  @override
  void initState() {
    super.initState();
    _controller.initialize().then(
      (_) async {
        if (!mounted) return;
        if (widget.start > Duration.zero) {
          await _controller.seekTo(widget.start);
          if (!mounted) return;
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(tr('Reprise à {0}', [clock(widget.start)]))));
        }
        _controller.addListener(_follow);
        setState(() {});
      },
      onError: (Object _) {
        if (mounted) setState(() => _failed = true);
      },
    );
  }

  @override
  void dispose() {
    _send();
    _controller.dispose();
    super.dispose();
  }

  Future<void> _fullscreen() async {
    final landscape = _controller.value.aspectRatio > 1;
    if (landscape) await SystemChrome.setPreferredOrientations([DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
    await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    if (!mounted) return;
    await Navigator.of(context, rootNavigator: true).push(
      PageRouteBuilder<void>(
        pageBuilder: (context, _, _) => Scaffold(
          backgroundColor: Colors.black,
          body: _Surface(
            _controller,
            viewer: widget.viewer,
            author: widget.author,
            fullscreen: true,
            onFullscreen: () => Navigator.of(context).pop(),
            // On quitte le plein écran d'abord : la page d'abonnement s'ouvrirait sinon derrière.
            onDownload: widget.onDownload == null
                ? null
                : () {
                    Navigator.of(context).pop();
                    widget.onDownload!();
                  },
          ),
        ),
      ),
    );
    await SystemChrome.setPreferredOrientations([]);
    await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  }

  @override
  Widget build(BuildContext context) {
    if (_failed || !_controller.value.isInitialized) {
      return AspectRatio(
        aspectRatio: 16 / 9,
        child: ColoredBox(
          color: Colors.black,
          child: Center(child: _failed ? Text(tr('Lecture impossible sur cet appareil.')) : const Loading()),
        ),
      );
    }
    // Format 16:9 des vidéos, sur toute la largeur ; format vertical « reels » pour un Short.
    return LayoutBuilder(
      builder: (context, box) => SizedBox(
        height: playerHeight(context, box.maxWidth, reel: widget.reel),
        child: _Surface(_controller, viewer: widget.viewer, author: widget.author, fullscreen: false, onFullscreen: _fullscreen, onDownload: widget.onDownload),
      ),
    );
  }
}

/// Hauteur du cadre : 16:9 pour une vidéo, vertical pour un reel.
double playerHeight(BuildContext context, double width, {required bool reel}) =>
    reel ? math.min(width * 16 / 9, MediaQuery.sizeOf(context).height * .8) : math.min(width * 9 / 16, MediaQuery.sizeOf(context).height * .75);

class _Surface extends StatefulWidget {
  const _Surface(this.controller, {required this.fullscreen, required this.onFullscreen, this.viewer, this.author, this.onDownload});
  final String? author;
  final VoidCallback? onDownload;
  final VideoPlayerController controller;
  final String? viewer;
  final bool fullscreen;
  final VoidCallback onFullscreen;

  @override
  State<_Surface> createState() => _SurfaceState();
}

class _SurfaceState extends State<_Surface> {
  bool _visible = true;
  Timer? _hide;
  VideoPlayerController get _video => widget.controller;

  @override
  void dispose() {
    _hide?.cancel();
    super.dispose();
  }

  /// Les commandes s'effacent après 3 s de lecture.
  void _show() {
    _hide?.cancel();
    setState(() => _visible = true);
    _hide = Timer(const Duration(seconds: 3), () {
      if (mounted && _video.value.isPlaying) setState(() => _visible = false);
    });
  }

  void _toggle() {
    _video.value.isPlaying ? _video.pause() : _video.play();
    _show();
  }

  void _jump(int seconds) {
    final value = _video.value;
    final target = value.position + Duration(seconds: seconds);
    _video.seekTo(target < Duration.zero ? Duration.zero : (target > value.duration ? value.duration : target));
    _show();
  }

  Widget _button(IconData icon, String tooltip, VoidCallback onPressed, {double size = 24}) =>
      IconButton(tooltip: tooltip, iconSize: size, color: Colors.white, onPressed: onPressed, icon: Icon(icon));

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Colors.black,
    child: ValueListenableBuilder(
      valueListenable: _video,
      builder: (context, value, _) {
        final visible = _visible || !value.isPlaying;
        return MouseRegion(
          onHover: (_) => _show(),
          child: Stack(
            fit: StackFit.expand,
            children: [
              Center(
                child: AspectRatio(
                  aspectRatio: value.aspectRatio,
                  // Le logo et le pseudo restent sur l'image elle-même, pas sur les bandes noires autour.
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      VideoPlayer(_video),
                      if (widget.author case final author?) AuthorOverlay(author, raised: visible),
                    ],
                  ),
                ),
              ),
              // Le nom change de place toutes les 10 s pour ne pas pouvoir être rogné.
              if (widget.viewer case final viewer?)
                IgnorePointer(
                  child: Align(
                    alignment: const [Alignment(-.8, -.5), Alignment(.6, -.6), Alignment(-.5, .4), Alignment(.3, .5)][(value.position.inSeconds ~/ 10) % 4],
                    child: Text(
                      '@$viewer',
                      style: const TextStyle(color: Color(0x59FFFFFF), fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
              // Toucher : afficher ou masquer. Double toucher : reculer ou avancer de 10 s.
              Row(
                children: [
                  for (final step in const [-10, 10])
                    Expanded(
                      child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => visible && value.isPlaying ? setState(() => _visible = false) : _show(), onDoubleTap: () => _jump(step)),
                    ),
                ],
              ),
              if (value.isBuffering) const Center(child: Loading()),
              if (visible) ...[
                Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 18,
                    children: [
                      _button(Icons.replay_10, tr('Reculer de 10 secondes'), () => _jump(-10), size: 34),
                      DecoratedBox(
                        decoration: const BoxDecoration(color: TidousColors.pinkDeep, shape: BoxShape.circle),
                        child: _button(
                          value.isCompleted
                              ? Icons.replay
                              : value.isPlaying
                              ? Icons.pause
                              : Icons.play_arrow,
                          value.isPlaying ? tr('Pause') : tr('Lire'),
                          _toggle,
                          size: 38,
                        ),
                      ),
                      _button(Icons.forward_10, tr('Avancer de 10 secondes'), () => _jump(10), size: 34),
                    ],
                  ),
                ),
                Align(
                  alignment: Alignment.bottomCenter,
                  child: DecoratedBox(
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Color(0xE6000000)]),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _SeekBar(_video, value),
                        Row(
                          children: [
                            const SizedBox(width: 14),
                            Text('${clock(value.position)} / ${clock(value.duration)}', style: const TextStyle(color: Colors.white, fontSize: 12)),
                            const Spacer(),
                            _button(
                              value.volume == 0 ? Icons.volume_off : Icons.volume_up,
                              value.volume == 0 ? tr('Activer le son') : tr('Couper le son'),
                              () => _video.setVolume(value.volume == 0 ? 1 : 0),
                            ),
                            _button(value.isLooping ? Icons.repeat_on : Icons.repeat, tr('Lire en boucle'), () => _video.setLooping(!value.isLooping)),
                            PopupMenuButton<double>(
                              tooltip: tr('Vitesse'),
                              initialValue: value.playbackSpeed,
                              onSelected: _video.setPlaybackSpeed,
                              itemBuilder: (_) => [
                                for (final s in const [0.5, 1.0, 1.25, 1.5, 2.0]) PopupMenuItem(value: s, child: Text('×$s')),
                              ],
                              child: Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 8),
                                child: Text(
                                  '×${value.playbackSpeed}',
                                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                                ),
                              ),
                            ),
                            if (widget.onDownload case final download?) _button(Icons.download, tr('Télécharger la vidéo'), download),
                            _button(widget.fullscreen ? Icons.fullscreen_exit : Icons.fullscreen, widget.fullscreen ? tr('Quitter le plein écran') : tr('Plein écran'), widget.onFullscreen),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
        );
      },
    ),
  );
}

/// Barre de progression en dégradé Tidous, avec la partie déjà chargée.
class _SeekBar extends StatelessWidget {
  const _SeekBar(this.video, this.value);
  final VideoPlayerController video;
  final VideoPlayerValue value;

  @override
  Widget build(BuildContext context) {
    final total = value.duration.inMilliseconds;
    double ratio(Duration d) => total == 0 ? 0 : (d.inMilliseconds / total).clamp(0.0, 1.0);
    return LayoutBuilder(
      builder: (context, box) {
        void seek(double x) => video.seekTo(value.duration * (x / box.maxWidth).clamp(0.0, 1.0));
        return Semantics(
          slider: true,
          label: tr('Position'),
          value: clock(value.position),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapDown: (d) => seek(d.localPosition.dx),
            onHorizontalDragUpdate: (d) => seek(d.localPosition.dx),
            child: SizedBox(
              height: 24,
              width: double.infinity,
              child: CustomPaint(painter: _SeekPainter(ratio(value.position), value.buffered.isEmpty ? 0 : ratio(value.buffered.last.end))),
            ),
          ),
        );
      },
    );
  }
}

class _SeekPainter extends CustomPainter {
  _SeekPainter(this.played, this.buffered);
  final double played, buffered;

  @override
  void paint(Canvas canvas, Size size) {
    const margin = 14.0;
    final width = size.width - 2 * margin, y = size.height / 2;
    RRect bar(double ratio) => RRect.fromRectAndRadius(Rect.fromLTWH(margin, y - 2, width * ratio, 4), const Radius.circular(2));
    canvas.drawRRect(bar(1), Paint()..color = Colors.white24);
    canvas.drawRRect(bar(buffered), Paint()..color = Colors.white38);
    canvas.drawRRect(bar(played), Paint()..color = TidousColors.pink);
    final thumb = Offset(margin + width * played, y);
    canvas.drawCircle(thumb, 7, Paint()..color = Colors.white);
    canvas.drawCircle(thumb, 4, Paint()..color = TidousColors.pink);
  }

  @override
  bool shouldRepaint(_SeekPainter old) => old.played != played || old.buffered != buffered;
}

/// Logo en haut à droite, tout petit, et pseudo du créateur à droite au milieu de l'image.
class AuthorOverlay extends StatelessWidget {
  const AuthorOverlay(this.author, {super.key, this.raised = false, this.logo = true, this.height = 0});
  final String author;

  /// Hauteur du pseudo, de -1 (en haut) à 1 (en bas). Au milieu par défaut.
  final double height;

  /// Commandes affichées : le pseudo monte un peu pour ne pas passer sous les boutons.
  final bool raised;

  /// Faux dans les Shorts, dont l'en-tête montre déjà le logo en haut à droite.
  final bool logo;

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: LayoutBuilder(
      builder: (context, box) => Stack(
        children: [
          if (logo)
            Positioned(
              top: 8,
              right: 8,
              child: Opacity(opacity: .92, child: Image.asset('assets/images/logo-horizontal-clair.webp', width: (box.maxWidth * .14).clamp(40.0, 80.0))),
            ),
          Align(
            alignment: Alignment(1, raised ? -.24 : height),
            child: Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Text(
                '@$author',
                style: const TextStyle(
                  color: Color(0xE6FFFFFF),
                  fontSize: 8 * 4 / 3,
                  shadows: [Shadow(color: Color(0x99000000), offset: Offset(1, 1), blurRadius: 2)],
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
