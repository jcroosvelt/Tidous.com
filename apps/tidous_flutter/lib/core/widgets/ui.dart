import '../../core/i18n/i18n.dart';

import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';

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

/// Signale clairement un contenu fictif.
class DemoBadge extends StatelessWidget {
  const DemoBadge({super.key});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(color: const Color(0xFFFFC300), borderRadius: BorderRadius.circular(6)),
    child: const Text(
      'DÉMO',
      style: TextStyle(color: Colors.black, fontSize: 11, fontWeight: FontWeight.w800),
    ),
  );
}

class Avatar extends StatelessWidget {
  const Avatar(this.name, {super.key, this.radius = 18});
  final String name;
  final double radius;

  @override
  Widget build(BuildContext context) => CircleAvatar(
    radius: radius,
    backgroundColor: Color.lerp(TidousColors.purple, TidousColors.pink, (name.hashCode % 10) / 10),
    child: Text(
      name.isEmpty ? '?' : name[0].toUpperCase(),
      style: TextStyle(color: Colors.white, fontSize: radius * .9, fontWeight: FontWeight.w700),
    ),
  );
}

/// Colonne d'actions des lecteurs (j'aime, commentaires, partage…).
class ActionRail extends StatefulWidget {
  const ActionRail({super.key, required this.likes, required this.dislikes, required this.comments});
  final String likes;
  final String dislikes;
  final String comments;

  @override
  State<ActionRail> createState() => _ActionRailState();
}

class _ActionRailState extends State<ActionRail> {
  int _vote = 0;

  void _say(BuildContext context, String text) => ScaffoldMessenger.of(context)
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(text)));

  void _demo(BuildContext context) => _say(context, tr('Démonstration : disponible sur les vraies vidéos.'));

  Future<void> _share(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: Uri.base.toString()));
    if (context.mounted) _say(context, tr('Lien copié.'));
  }

  Widget _item(IconData icon, String label, String tooltip, VoidCallback onTap, {bool active = false}) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Column(
      children: [
        IconButton(tooltip: tooltip, onPressed: onTap, iconSize: 30, color: active ? TidousColors.pink : Colors.white, icon: Icon(icon)),
        Text(
          label,
          style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      _item(Icons.thumb_up, widget.likes, tr('J’aime'), () => setState(() => _vote = _vote == 1 ? 0 : 1), active: _vote == 1),
      _item(Icons.thumb_down, widget.dislikes, tr('Je n’aime pas'), () => setState(() => _vote = _vote == -1 ? 0 : -1), active: _vote == -1),
      _item(Icons.chat, widget.comments, tr('Commentaires'), () => _demo(context)),
      _item(Icons.reply, tr('Partager'), tr('Partager'), () => _share(context)),
      _item(Icons.flag_outlined, tr('Signaler'), tr('Signaler'), () => _demo(context)),
    ],
  );
}

/// Auteur d'une vidéo avec bouton d'abonnement.
class AuthorLine extends StatefulWidget {
  const AuthorLine(this.name, {super.key});
  final String name;

  @override
  State<AuthorLine> createState() => _AuthorLineState();
}

class _AuthorLineState extends State<AuthorLine> {
  bool _followed = false;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Avatar(widget.name),
      const SizedBox(width: 8),
      Flexible(
        child: Text(
          '@${widget.name}',
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700, color: Colors.white),
        ),
      ),
      const SizedBox(width: 4),
      const Icon(Icons.verified, size: 16, color: Color(0xFF2F9BFF)),
      const SizedBox(width: 10),
      FilledButton(
        style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: Colors.black, minimumSize: const Size(0, 34)),
        onPressed: () => setState(() => _followed = !_followed),
        child: Text(_followed ? tr('Abonné') : tr('S’abonner')),
      ),
    ],
  );
}

/// Retour à la page précédente ; à l'accueil quand la page a été ouverte directement (lien, rechargement).
class BackOrHome extends StatelessWidget {
  const BackOrHome({super.key});

  @override
  Widget build(BuildContext context) => BackButton(onPressed: () => context.canPop() ? context.pop() : context.go('/'));
}
