import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:livekit_client/livekit_client.dart';

import '../data/communication.dart';

/// Une connexion à une salle LiveKit : caméra, micro, réseau, messages. Seul fichier qui pilote le SDK.
class RoomSession extends ChangeNotifier {
  final room = Room(roomOptions: const RoomOptions(adaptiveStream: true, dynacast: true));
  late final EventsListener<RoomEvent> _events = room.createListener();
  final messages = <({String from, String body})>[];

  /// null tant que la connexion n'a pas échoué ; « media » si la caméra ou le micro sont refusés.
  String? failure;
  bool closed = false;
  bool microphone = true;
  bool camera = true;
  bool _front = true;
  bool _disposed = false;

  Future<void> connect(RoomAccess access, {required bool publish}) async {
    room.addListener(_changed);
    _events
      ..on<DataReceivedEvent>((event) {
        // Seul le serveur écrit dans la salle : un message venant d'un participant est ignoré.
        if (event.participant != null) return;
        final data = jsonDecode(utf8.decode(event.data)) as Map<String, dynamic>;
        messages.add((from: data['from'] as String, body: data['body'] as String));
        if (messages.length > 100) messages.removeAt(0);
        _changed();
      })
      ..on<RoomDisconnectedEvent>((_) {
        closed = true;
        _changed();
      });
    try {
      await room.connect(access.url, access.token);
    } catch (_) {
      failure = 'network';
      return _changed();
    }
    if (_disposed) return room.disconnect();
    if (publish) {
      try {
        await room.localParticipant?.setMicrophoneEnabled(true);
        await room.localParticipant?.setCameraEnabled(true);
      } catch (_) {
        failure = 'media';
      }
    }
    _changed();
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  bool get connecting => room.connectionState == ConnectionState.connecting || room.connectionState == ConnectionState.reconnecting;
  bool get weakNetwork => room.localParticipant?.connectionQuality == ConnectionQuality.poor;

  VideoTrack? get localVideo => room.localParticipant?.videoTrackPublications.where((p) => !p.muted).firstOrNull?.track as VideoTrack?;

  /// La première image reçue : celle de l'autre personne, ou du créateur en direct.
  VideoTrack? get remoteVideo {
    for (final participant in room.remoteParticipants.values) {
      for (final publication in participant.videoTrackPublications) {
        if (publication.subscribed && !publication.muted && publication.track != null) return publication.track as VideoTrack;
      }
    }
    return null;
  }

  Future<void> toggleMicrophone() async {
    microphone = !microphone;
    await room.localParticipant?.setMicrophoneEnabled(microphone);
    _changed();
  }

  Future<void> toggleCamera() async {
    camera = !camera;
    await room.localParticipant?.setCameraEnabled(camera);
    _changed();
  }

  Future<void> flipCamera() async {
    final track = room.localParticipant?.videoTrackPublications.firstOrNull?.track;
    if (track == null) return;
    _front = !_front;
    await track.setCameraPosition(_front ? CameraPosition.front : CameraPosition.back);
    _changed();
  }

  @override
  void dispose() {
    _disposed = true;
    room.removeListener(_changed);
    _events.dispose();
    room.disconnect().whenComplete(room.dispose);
    super.dispose();
  }
}
