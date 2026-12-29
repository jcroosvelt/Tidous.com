import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import '../../core/i18n/i18n.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_error.dart';
import '../../core/widgets/loading.dart';
import '../../core/widgets/ui.dart';
import '../auth/presentation/session_provider.dart';

/// Mêmes sujets que sur le site et sur le serveur.
const supportSubjects = {'account': 'Mon compte', 'payment': 'Paiement ou remboursement', 'content': 'Une publication ou une personne', 'privacy': 'Mes données', 'other': 'Autre'};

class SupportMessage {
  SupportMessage.fromJson(Map<String, dynamic> j)
    : id = j['id'] as String,
      subject = j['subject'] as String,
      body = j['body'] as String,
      reply = j['reply'] as String?,
      email = j['email'] as String?,
      username = j['username'] as String?,
      closed = j['closedAt'] != null,
      at = DateTime.parse(j['createdAt'] as String).toLocal();
  final String id, subject, body;
  final String? reply, email, username;
  final bool closed;
  final DateTime at;

  String get topic => tr(supportSubjects[subject] ?? 'Autre');
  String get day => '${at.day.toString().padLeft(2, '0')}/${at.month.toString().padLeft(2, '0')}/${at.year}';
  String get sender => username == null ? email ?? '' : '@$username';
}

List<SupportMessage> _messages(Object? list) => [for (final item in list as List) SupportMessage.fromJson(item as Map<String, dynamic>)];

final myMessagesProvider = FutureProvider.autoDispose<List<SupportMessage>>((ref) async {
  if (ref.watch(sessionProvider).value == null) return const [];
  return _messages((await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/support/mine')).data!['items']);
});

final supportInboxProvider = FutureProvider.autoDispose<({List<SupportMessage> open, List<SupportMessage> closed})>((ref) async {
  final data = (await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/admin/support')).data!;
  return (open: _messages(data['open']), closed: _messages(data['closed']));
});

const _muted = TextStyle(color: TidousColors.muted, fontSize: 12);

Widget _width(List<Widget> children) => ListView(
  padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
  children: [
    Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
      ),
    ),
  ],
);

Widget _card(List<Widget> children) => Card(
  margin: const EdgeInsets.only(top: 10),
  color: TidousColors.surface,
  child: Padding(
    padding: const EdgeInsets.all(14),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: children),
  ),
);

Widget _answer(String reply) => Container(
  padding: const EdgeInsets.only(left: 12),
  decoration: const BoxDecoration(
    border: Border(left: BorderSide(color: TidousColors.pink, width: 2)),
  ),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    spacing: 4,
    children: [
      Text(tr('Réponse de l’équipe'), style: const TextStyle(fontWeight: FontWeight.w700)),
      Text(reply),
    ],
  ),
);

/// Écrire à l'équipe, avec ou sans compte.
class ContactPage extends ConsumerStatefulWidget {
  const ContactPage({super.key, this.subject});
  final String? subject;

  @override
  ConsumerState<ContactPage> createState() => _ContactPageState();
}

class _ContactPageState extends ConsumerState<ContactPage> {
  final _email = TextEditingController();
  final _body = TextEditingController();
  late String _subject = supportSubjects.containsKey(widget.subject) ? widget.subject! : 'account';
  String? _error;
  bool _busy = false, _done = false;

  @override
  void dispose() {
    _email.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _send(bool signedIn) async {
    final body = _body.text.trim();
    if (body.length < 10) return setState(() => _error = tr('Écrivez au moins 10 caractères.'));
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiClientProvider).dio.post<void>('/v1/support', data: {'subject': _subject, 'body': body, if (!signedIn) 'email': _email.text.trim()});
      _body.clear();
      _done = true;
      ref.invalidate(myMessagesProvider);
    } catch (error) {
      _error = errorMessage(error);
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).value != null;
    final mine = ref.watch(myMessagesProvider).value ?? const [];
    return Scaffold(
      appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Nous contacter'))),
      body: _width([
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [for (final entry in supportSubjects.entries) ChoiceChip(label: Text(tr(entry.value)), selected: _subject == entry.key, onSelected: (_) => setState(() => _subject = entry.key))],
        ),
        const SizedBox(height: 14),
        if (!signedIn) ...[
          TextField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            autofillHints: const [AutofillHints.email],
            maxLength: 254,
            decoration: InputDecoration(labelText: tr('Votre adresse e-mail'), counterText: ''),
          ),
          const SizedBox(height: 10),
        ],
        TextField(
          controller: _body,
          minLines: 5,
          maxLines: 12,
          maxLength: 2000,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) {
            if (_done) setState(() => _done = false);
          },
          decoration: InputDecoration(labelText: tr('Votre message'), alignLabelWithHint: true, errorText: _error, errorMaxLines: 3),
        ),
        Text(tr('N’indiquez jamais un mot de passe ni un numéro de carte.'), style: _muted),
        if (_done)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(signedIn ? tr('Message envoyé. La réponse arrivera ici et dans vos notifications.') : tr('Message envoyé. L’équipe vous répondra à cette adresse.')),
          ),
        const SizedBox(height: 14),
        FilledButton(onPressed: _busy ? null : () => _send(signedIn), child: Text(_busy ? tr('Patientez…') : tr('Envoyer'))),
        if (mine.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 24),
            child: Text(tr('Mes messages'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          ),
          for (final message in mine)
            _card([
              Text('${message.topic} · ${message.day}', style: _muted),
              Text(message.body),
              if (message.reply != null) _answer(message.reply!) else Text(message.closed ? tr('Classé sans réponse écrite') : tr('En attente de réponse'), style: _muted),
            ]),
        ],
      ]),
    );
  }
}

/// Réservé à l'administrateur : le serveur vérifie le rôle à chaque appel.
class SupportInboxPage extends ConsumerWidget {
  const SupportInboxPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Messages reçus'))),
    body: ref
        .watch(supportInboxProvider)
        .when(
          loading: () => const Center(child: Loading()),
          error: (error, _) => Center(child: Text(errorMessage(error))),
          data: (inbox) => _width([
            if (inbox.open.isEmpty) Text(tr('Aucun message en attente.')),
            for (final message in inbox.open) _Received(message, key: ValueKey(message.id)),
            if (inbox.closed.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 24),
                child: Text(tr('Classés'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              ),
            for (final message in inbox.closed)
              _card([Text('${message.topic} · ${message.sender} · ${message.day}', style: _muted), Text(message.body), if (message.reply != null) _answer(message.reply!)]),
          ]),
        ),
  );
}

class _Received extends ConsumerStatefulWidget {
  const _Received(this.message, {super.key});
  final SupportMessage message;

  @override
  ConsumerState<_Received> createState() => _ReceivedState();
}

class _ReceivedState extends ConsumerState<_Received> {
  final _reply = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _handle([String? reply]) async {
    try {
      await ref.read(apiClientProvider).dio.post<void>('/v1/admin/support/${widget.message.id}', data: {'reply': ?reply});
      ref.invalidate(supportInboxProvider);
    } catch (error) {
      if (mounted) setState(() => _error = errorMessage(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final message = widget.message;
    final member = message.username != null;
    return _card([
      Text(message.topic, style: const TextStyle(fontWeight: FontWeight.w700)),
      // Une adresse se copie : l'application n'ouvre rien d'autre.
      SelectableText('${message.sender} · ${message.day}', style: _muted),
      SelectableText(message.body),
      if (member) ...[
        TextField(
          controller: _reply,
          minLines: 2,
          maxLines: 8,
          maxLength: 2000,
          textCapitalization: TextCapitalization.sentences,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(labelText: tr('Votre réponse'), errorText: _error, errorMaxLines: 3),
        ),
      ] else
        Text(_error ?? tr('Sans compte : répondez par e-mail, puis classez.'), style: _muted),
      Row(
        mainAxisAlignment: MainAxisAlignment.end,
        spacing: 8,
        children: [
          TextButton(onPressed: _handle, child: Text(tr('Classer'))),
          if (member) FilledButton(onPressed: _reply.text.trim().isEmpty ? null : () => _handle(_reply.text.trim()), child: Text(tr('Répondre'))),
        ],
      ),
    ]);
  }
}
