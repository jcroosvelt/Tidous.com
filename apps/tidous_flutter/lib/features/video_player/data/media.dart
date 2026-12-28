import 'package:flutter/foundation.dart';
import 'package:video_player/video_player.dart';

/// En-tête qui identifie le lecteur de l'application. Le navigateur, lui, s'identifie tout seul.
const Map<String, String> mediaHeaders = kIsWeb ? {} : {'x-tidous-player': '1'};

VideoPlayerController mediaController(String url) {
  final address = Uri.parse(url);
  // L'hébergeur vidéo diffuse par segments (HLS).
  return VideoPlayerController.networkUrl(address, httpHeaders: mediaHeaders, formatHint: address.path.endsWith('.m3u8') ? VideoFormat.hls : null);
}
