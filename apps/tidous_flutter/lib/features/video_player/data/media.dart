import 'package:flutter/foundation.dart';
import 'package:video_player/video_player.dart';

/// En-tête qui identifie le lecteur de l'application. Le navigateur, lui, s'identifie tout seul.
const Map<String, String> mediaHeaders = kIsWeb ? {} : {'x-tidous-player': '1'};

VideoPlayerController mediaController(String url) => VideoPlayerController.networkUrl(Uri.parse(url), httpHeaders: mediaHeaders);
