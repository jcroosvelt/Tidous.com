import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import 'pictures.dart';

/// Visuel abstrait qui remplace images et vidéos tant qu'il n'y en a pas de réelles.
/// Image ou vidéo pas encore là, ou illisible : un aplat et une icône.
class NoImage extends StatelessWidget {
  const NoImage({super.key, this.icon = Icons.play_circle_outline, this.radius = 0});

  final IconData icon;
  final double radius;

  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: ColoredBox(
      color: TidousColors.surface,
      child: Center(child: Icon(icon, size: 48, color: Colors.white38)),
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
