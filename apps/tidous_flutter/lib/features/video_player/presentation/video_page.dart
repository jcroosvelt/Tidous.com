import '../../../core/i18n/i18n.dart';

import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../demo/presentation/demo_data.dart';

class VideoPage extends StatefulWidget {
  const VideoPage({super.key, required this.video});
  final DemoVideo video;

  @override
  State<VideoPage> createState() => _VideoPageState();
}

class _VideoPageState extends State<VideoPage> {
  double _position = .23;

  @override
  Widget build(BuildContext context) {
    final video = widget.video;
    return Scaffold(
      body: DemoArt(
        video.id,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              children: [
                Row(
                  children: [
                    IconButton(
                      tooltip: tr('Retour'),
                      icon: const Icon(Icons.arrow_back, color: Colors.white),
                      onPressed: () => context.canPop() ? context.pop() : context.go('/'),
                    ),
                    const DemoBadge(),
                    const Spacer(),
                    IconButton(
                      tooltip: tr('Plus'),
                      icon: const Icon(Icons.more_vert, color: Colors.white),
                      onPressed: () => notAvailable(context),
                    ),
                  ],
                ),
                const Spacer(),
                const Align(
                  alignment: Alignment.centerRight,
                  child: ActionRail(likes: '125 k', dislikes: '5,2 k', comments: '1,8 k', gift: true),
                ),
                AuthorLine(video.author),
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text('${video.title}\n#BonneVibe #Tidous', style: const TextStyle(color: Colors.white, height: 1.5)),
                ),
                Slider(value: _position, activeColor: TidousColors.pink, onChanged: (v) => setState(() => _position = v)),
                Text('00:42 / ${video.duration}', style: const TextStyle(color: Colors.white, fontSize: 12)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
