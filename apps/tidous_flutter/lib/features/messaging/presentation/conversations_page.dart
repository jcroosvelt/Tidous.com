import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/reel_icon.dart';
import '../../../core/widgets/ui.dart';
import '../../notifications/data/notifications.dart';
import '../../shell/presentation/nav_bar.dart';
import '../data/messaging.dart';
import 'key_gate.dart';
import 'wave.dart';

const _shortcuts = <(String, ReelGlyph, String)>[
  ('follows', ReelGlyph.person, 'Abonnés'),
  ('likes', ReelGlyph.like, 'j’aime'),
  ('comments', ReelGlyph.comment, 'Commentaires'),
  ('others', ReelGlyph.bell, 'Autres'),
];

String _capital(String text) => text.isEmpty ? text : '${text[0].toUpperCase()}${text.substring(1)}';

/// « 14:20 » aujourd'hui, « Hier », le jour dans la semaine, sinon la date.
String _moment(BuildContext context, DateTime at) {
  final now = DateTime.now();
  final days = DateTime.utc(now.year, now.month, now.day).difference(DateTime.utc(at.year, at.month, at.day)).inDays;
  if (days <= 0) return '${at.hour}:${at.minute.toString().padLeft(2, '0')}';
  if (days == 1) return tr('Hier');
  if (days < 7) return _capital(MaterialLocalizations.of(context).formatMediumDate(at).split(' ').first.replaceAll(',', ''));
  return '${at.day.toString().padLeft(2, '0')}/${at.month.toString().padLeft(2, '0')}';
}

class ConversationsPage extends ConsumerStatefulWidget {
  const ConversationsPage({super.key});

  @override
  ConsumerState<ConversationsPage> createState() => _ConversationsPageState();
}

class _ConversationsPageState extends ConsumerState<ConversationsPage> {
  bool _searching = false, _unreadOnly = false;
  String _search = '';

  Widget _shortcut(String category, ReelGlyph glyph, String label, int badge) => Semantics(
    button: true,
    label: badge > 0 ? '$label : $badge' : label,
    excludeSemantics: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: () async {
        await context.push('/notifications?type=$category');
        ref.invalidate(inboxProvider);
      },
      child: SizedBox(
        width: 84,
        child: Column(
          spacing: 7,
          children: [
            Badge(
              isLabelVisible: badge > 0,
              label: Text('$badge'),
              backgroundColor: TidousColors.pink,
              child: Container(
                width: 58,
                height: 58,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(20)),
                child: ReelIcon(glyph, size: 27, shadow: false),
              ),
            ),
            FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: const TextStyle(fontSize: 12, color: Color(0xFFD8D4EA)))),
          ],
        ),
      ),
    ),
  );

  Widget _filter(String label, bool value) => Semantics(
    button: true,
    selected: _unreadOnly == value,
    child: GestureDetector(
      onTap: () => setState(() => _unreadOnly = value),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 7),
        decoration: BoxDecoration(color: _unreadOnly == value ? Colors.white : TidousColors.surface, borderRadius: BorderRadius.circular(20)),
        child: Text(
          label,
          style: TextStyle(fontSize: 13, color: _unreadOnly == value ? TidousColors.background : TidousColors.muted, fontWeight: _unreadOnly == value ? FontWeight.w700 : FontWeight.w400),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final kinds = ref.watch(inboxProvider).value?.kinds ?? const <String, int>{};
    return Scaffold(
      bottomNavigationBar: const TidousNavBar(current: '/messages'),
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 14, 10, 10),
              child: Row(
                children: [
                  Expanded(child: Text(tr('Messages'), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800))),
                  IconButton(
                    tooltip: tr('Rechercher'),
                    isSelected: _searching,
                    icon: const ReelIcon(ReelGlyph.search, size: 25, shadow: false),
                    onPressed: () => setState(() {
                      _searching = !_searching;
                      _search = '';
                    }),
                  ),
                ],
              ),
            ),
            if (_searching)
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                child: TextField(
                  autofocus: true,
                  maxLength: 60,
                  onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
                  decoration: InputDecoration(
                    hintText: tr('Rechercher une conversation'),
                    counterText: '',
                    isDense: true,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(22)),
                  ),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 0, 10, 14),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [for (final (category, glyph, label) in _shortcuts) _shortcut(category, glyph, _capital(tr(label)), kinds[category] ?? 0)],
              ),
            ),
            Expanded(
              child: KeyGate(child: _List(search: _search, unreadOnly: _unreadOnly, filters: [_filter(tr('Toutes'), false), _filter(tr('Non lues'), true)])),
            ),
          ],
        ),
      ),
    );
  }
}

class _List extends ConsumerStatefulWidget {
  const _List({required this.search, required this.unreadOnly, required this.filters});
  final String search;
  final bool unreadOnly;
  final List<Widget> filters;

  @override
  ConsumerState<_List> createState() => _ListState();
}

class _ListState extends ConsumerState<_List> {
  late final Timer _poll;

  @override
  void initState() {
    super.initState();
    // La connexion temps réel annonce les nouveaux messages ; ceci la remplace si elle manque.
    _poll = Timer.periodic(const Duration(seconds: 20), (_) => ref.invalidate(conversationsProvider));
  }

  @override
  void dispose() {
    _poll.cancel();
    super.dispose();
  }

  Widget _row(Conversation c) {
    final content = c.content;
    final unread = c.unread > 0;
    final muted = TextStyle(fontSize: 13, color: unread ? Colors.white : TidousColors.muted);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Material(
        color: unread ? TidousColors.surface : Colors.transparent,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: () async {
            await context.push('/messages/${c.id}');
            ref.invalidate(conversationsProvider);
          },
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(
              spacing: 12,
              children: [
                Avatar(c.displayName, username: c.username, radius: 26),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: 3,
                    children: [
                      Text('@${c.username}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                      if (content?.type == 'audio')
                        Row(
                          spacing: 6,
                          children: [
                            if (content!.wave case final wave?)
                              SizedBox(width: 56, child: Wave([for (var i = 0; i < wave.length; i += 2) wave[i]], height: 12, color: TidousColors.pink, played: 1)),
                            Text('${tr('Message vocal')} ${content.seconds ~/ 60}:${(content.seconds % 60).toString().padLeft(2, '0')}', style: muted),
                          ],
                        )
                      else
                        Text(c.mine && content?.type == 'text' ? tr('Vous : {0}', [c.last]) : c.last, maxLines: 1, overflow: TextOverflow.ellipsis, style: muted),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  spacing: 6,
                  children: [
                    Text(_moment(context, c.lastAt), style: const TextStyle(fontSize: 11.5, color: TidousColors.muted)),
                    if (unread) Badge(label: Text('${c.unread}'), backgroundColor: TidousColors.pink),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(18, 2, 18, 10),
        child: Row(spacing: 8, children: widget.filters),
      ),
      Expanded(
        child: ref
            .watch(conversationsProvider)
            .when(
              skipLoadingOnReload: true,
              loading: () => const Center(child: Loading()),
              error: (e, _) => Center(child: Text(errorMessage(e))),
              data: (all) {
                final items = [
                  for (final c in all)
                    if ((!widget.unreadOnly || c.unread > 0) && (widget.search.isEmpty || '${c.username} ${c.displayName}'.toLowerCase().contains(widget.search))) c,
                ];
                if (items.isEmpty) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(32),
                      child: Text(all.isEmpty ? tr('Aucun message.\nOuvrez la chaîne d’une personne pour lui écrire.') : tr('Aucun résultat.'), textAlign: TextAlign.center),
                    ),
                  );
                }
                return ListView(
                  children: [
                    for (final c in items) _row(c),
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        spacing: 6,
                        children: [
                          const ReelIcon(ReelGlyph.lock, size: 14, shadow: false, color: Color(0xFF8D87A8)),
                          Flexible(child: Text(tr('Messages chiffrés de bout en bout'), style: const TextStyle(fontSize: 12, color: Color(0xFF8D87A8)))),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
      ),
    ],
  );
}
