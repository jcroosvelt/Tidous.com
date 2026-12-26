import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/widgets/ui.dart';
import '../../shell/presentation/nav_bar.dart';

class ChatPage extends StatefulWidget {
  const ChatPage({super.key});

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _input = TextEditingController();
  // (envoyé par moi, texte, heure)
  final _messages = [(false, 'Salut ! 👋', '9:24'), (true, 'Ça va bien ?', '9:25'), (false, 'Oui, et toi ?', '9:26'), (true, 'Très bien ! 😊', '9:27'), (false, '▶  ılıılııllıııl  0:12', '9:28')];

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _send() {
    final text = _input.text.trim();
    if (text.isEmpty) return;
    final now = TimeOfDay.now();
    setState(() => _messages.add((true, text, '${now.hour}:${now.minute.toString().padLeft(2, '0')}')));
    _input.clear();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: 'Retour', icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      titleSpacing: 0,
      title: const Row(
        children: [
          Avatar('MarieLove'),
          SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('MarieLove', style: TextStyle(fontSize: 16)),
              Text('En ligne', style: TextStyle(fontSize: 11, color: Color(0xFF4ADE80))),
            ],
          ),
          SizedBox(width: 8),
          DemoBadge(),
        ],
      ),
      actions: [
        IconButton(tooltip: 'Appel audio', icon: const Icon(Icons.call), onPressed: () => notAvailable(context)),
        IconButton(tooltip: 'Appel vidéo', icon: const Icon(Icons.videocam), onPressed: () => notAvailable(context)),
      ],
    ),
    bottomNavigationBar: const TidousNavBar(),
    body: Column(
      children: [
        Expanded(
          child: ListView(
            reverse: true,
            padding: const EdgeInsets.all(14),
            children: [
              for (final (mine, text, time) in _messages.reversed)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Row(
                    mainAxisAlignment: mine ? MainAxisAlignment.end : MainAxisAlignment.start,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      if (!mine) ...[const Avatar('MarieLove', radius: 14), const SizedBox(width: 8)],
                      Flexible(
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          decoration: BoxDecoration(color: mine ? TidousColors.purple : TidousColors.surface, borderRadius: BorderRadius.circular(18)),
                          child: Text(text, style: const TextStyle(color: Colors.white)),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Text(time, style: const TextStyle(fontSize: 10, color: TidousColors.muted)),
                    ],
                  ),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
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
                onPressed: _send,
                icon: const Icon(Icons.send, color: Colors.white),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
