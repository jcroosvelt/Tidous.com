import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/brand.dart';
import '../../../core/widgets/ui.dart';
import '../../shell/presentation/nav_bar.dart';

const _shorts = [('StyleHaiti', 'Good Vibes Only ! ✨', '98 k'), ('SportLakay', 'Le geste du jour ⚽', '12 k'), ('MarieLove', 'Coulisses 🎶', '7,4 k')];

class ShortsPage extends StatelessWidget {
  const ShortsPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    bottomNavigationBar: const TidousNavBar(),
    body: PageView.builder(
      scrollDirection: Axis.vertical,
      itemCount: _shorts.length,
      itemBuilder: (context, i) {
        final (author, caption, likes) = _shorts[i];
        return DemoArt(
          i + 2,
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                children: [
                  Row(
                    children: [
                      const Brand(height: 26),
                      const SizedBox(width: 8),
                      const Text(
                        'Shorts',
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white),
                      ),
                      const SizedBox(width: 8),
                      const DemoBadge(),
                      const Spacer(),
                      IconButton(
                        tooltip: 'Rechercher',
                        icon: const Icon(Icons.search, color: Colors.white),
                        onPressed: () => context.go('/explorer'),
                      ),
                    ],
                  ),
                  const Spacer(),
                  Align(
                    alignment: Alignment.centerRight,
                    child: ActionRail(likes: likes, dislikes: '2,1 k', comments: '856'),
                  ),
                  AuthorLine(author),
                  const SizedBox(height: 8),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Text('$caption\n#Shorts #Tidous #Haïti', style: const TextStyle(color: Colors.white, height: 1.5)),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );
}
