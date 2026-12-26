import 'package:livekit_client/livekit_client.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../services/room_session.dart';

/// Bouton rond, sans texte.
class RoundButton extends StatelessWidget {
  const RoundButton(this.label, this.icon, this.onPressed, {super.key, this.color});
  final String label;
  final IconData icon;
  final VoidCallback onPressed;
  final Color? color;

  @override
  Widget build(BuildContext context) => IconButton.filled(
    tooltip: label,
    style: IconButton.styleFrom(backgroundColor: color ?? Colors.black54, minimumSize: const Size(52, 52)),
    onPressed: onPressed,
    icon: Icon(icon, color: Colors.white),
  );
}

/// Micro, caméra et bascule avant/arrière.
List<Widget> mediaButtons(RoomSession session) => [
  RoundButton(session.microphone ? tr('Couper le micro') : tr('Activer le micro'), session.microphone ? Icons.mic : Icons.mic_off, session.toggleMicrophone),
  RoundButton(session.camera ? tr('Couper la caméra') : tr('Activer la caméra'), session.camera ? Icons.videocam : Icons.videocam_off, session.toggleCamera),
  RoundButton(tr('Changer de caméra'), Icons.cameraswitch, session.flipCamera),
];

/// Une image vidéo, ou une icône quand la caméra est coupée.
class VideoView extends StatelessWidget {
  const VideoView(this.track, {super.key, this.mirror = false});
  final VideoTrack? track;
  final bool mirror;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: const Color(0xFF14101F),
    child: track == null
        ? const Center(child: Icon(Icons.videocam_off, color: Colors.white38, size: 40))
        : VideoTrackRenderer(track!, fit: VideoViewFit.cover, mirrorMode: mirror ? VideoViewMirrorMode.mirror : VideoViewMirrorMode.off),
  );
}

/// Ce qui ne va pas : connexion, réseau faible, permissions, son bloqué par le navigateur.
class RoomStatus extends StatelessWidget {
  const RoomStatus(this.session, {super.key});
  final RoomSession session;

  @override
  Widget build(BuildContext context) {
    final text = switch (session.failure) {
      'network' => tr('Connexion impossible. Vérifiez votre réseau et réessayez.'),
      'media' => tr('Autorisez la caméra et le micro pour être vu et entendu.'),
      _ when session.connecting => tr('Connexion…'),
      _ when session.weakNetwork => tr('Réseau faible'),
      _ => null,
    };
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (text != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(10)),
            child: Text(text, style: const TextStyle(color: Colors.white)),
          ),
        if (!session.connecting && !session.room.canPlaybackAudio)
          FilledButton.icon(onPressed: session.room.startAudio, icon: const Icon(Icons.volume_up), label: Text(tr('Activer le son'))),
      ],
    );
  }
}
