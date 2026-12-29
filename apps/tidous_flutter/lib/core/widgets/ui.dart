import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import 'pictures.dart';

/// Visuel abstrait qui remplace images et vidéos tant qu'il n'y en a pas de réelles.
class DemoArt extends StatelessWidget {
  const DemoArt(this.seed, {super.key, this.icon = Icons.play_circle_outline, this.child, this.radius = 0});
  final int seed;
  final IconData icon;
  final Widget? child;
  final double radius;

  static const _palettes = [
    [Color(0xFF3A0CA3), Color(0xFFF72585)],
    [Color(0xFF023E8A), Color(0xFF00B4D8)],
    [Color(0xFF5A189A), Color(0xFFFF9E00)],
    [Color(0xFF14213D), Color(0xFF2A9D8F)],
    [Color(0xFF240046), Color(0xFF7B2CBF)],
  ];

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: _palettes[seed % _palettes.length]),
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          Center(child: Icon(icon, size: 48, color: Colors.white38)),
          ?child,
        ],
      ),
    ),
  );
}

class Avatar extends StatelessWidget {
  const Avatar(this.name, {super.key, this.username, this.radius = 18});
  final String name;

  /// Compte dont on montre la photo ; sans elle, une couleur et une initiale.
  final String? username;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final initial = CircleAvatar(
      radius: radius,
      backgroundColor: Color.lerp(TidousColors.purple, TidousColors.pink, (name.hashCode % 10) / 10),
      child: Text(
        name.isEmpty ? '?' : name[0].toUpperCase(),
        style: TextStyle(color: Colors.white, fontSize: radius * .9, fontWeight: FontWeight.w700),
      ),
    );
    final username = this.username;
    if (username == null || username.isEmpty) return initial;
    return ClipOval(
      child: SizedBox.square(
        dimension: radius * 2,
        child: Picture(username, 'avatar', fallback: initial),
      ),
    );
  }
}

/// Retour à la page précédente ; à l'accueil quand la page a été ouverte directement (lien, rechargement).
class BackOrHome extends StatelessWidget {
  const BackOrHome({super.key});

  @override
  Widget build(BuildContext context) => BackButton(onPressed: () => context.canPop() ? context.pop() : context.go('/'));
}
