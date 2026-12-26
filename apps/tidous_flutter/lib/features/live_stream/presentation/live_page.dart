import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../shell/presentation/nav_bar.dart';

class LivePage extends StatefulWidget {
  const LivePage({super.key});

  @override
  State<LivePage> createState() => _LivePageState();
}

class _LivePageState extends State<LivePage> {
  final _input = TextEditingController();
  final _messages = [('MarieLove', 'Wow ! 🔥'), ('Kesnel', 'Bonsoir !'), ('Djenika', 'Excellent 👏'), ('Richelieu', '🔥🔥🔥'), ('Micheline', 'Trop bien !')];

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _send() {
    final text = _input.text.trim();
    if (text.isEmpty) return;
    setState(() => _messages.add(('Moi', text)));
    _input.clear();
  }

  Widget _pill(Widget child, Color color) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(10)),
    child: DefaultTextStyle.merge(
      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12),
      child: child,
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    bottomNavigationBar: const TidousNavBar(),
    body: DemoArt(
      4,
      icon: Icons.mic,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            children: [
              Row(
                spacing: 8,
                children: [
                  _pill(const Text('● EN DIRECT'), const Color(0xFFC1121F)),
                  _pill(
                    const Row(
                      children: [
                        Icon(Icons.visibility, size: 14, color: Colors.white),
                        SizedBox(width: 4),
                        Text('3,2 k'),
                      ],
                    ),
                    Colors.black54,
                  ),
                  const DemoBadge(),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Fermer',
                    icon: const Icon(Icons.close, color: Colors.white),
                    onPressed: () => context.canPop() ? context.pop() : context.go('/'),
                  ),
                ],
              ),
              Expanded(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: ListView(
                        reverse: true,
                        children: [
                          for (final (name, text) in _messages.reversed)
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                children: [
                                  Avatar(name, radius: 14),
                                  const SizedBox(width: 8),
                                  Flexible(
                                    child: Text.rich(
                                      TextSpan(
                                        children: [
                                          TextSpan(
                                            text: '$name  ',
                                            style: const TextStyle(fontWeight: FontWeight.w700),
                                          ),
                                          TextSpan(text: text),
                                        ],
                                      ),
                                      style: const TextStyle(color: Colors.white),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                    const Column(
                      mainAxisAlignment: MainAxisAlignment.end,
                      spacing: 8,
                      children: [
                        Icon(Icons.favorite, color: TidousColors.pink, size: 18),
                        Icon(Icons.favorite, color: TidousColors.pink, size: 26),
                        Icon(Icons.favorite, color: TidousColors.pink, size: 20),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Row(
                spacing: 8,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _input,
                      onSubmitted: (_) => _send(),
                      decoration: const InputDecoration(hintText: 'Écrire un message…', isDense: true),
                    ),
                  ),
                  IconButton.filled(
                    tooltip: 'Envoyer',
                    style: IconButton.styleFrom(backgroundColor: TidousColors.purple),
                    onPressed: _send,
                    icon: const Icon(Icons.send, color: Colors.white),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
