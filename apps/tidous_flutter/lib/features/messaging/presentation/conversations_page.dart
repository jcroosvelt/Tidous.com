import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../shell/presentation/nav_bar.dart';
import '../data/messaging.dart';
import 'key_gate.dart';

class ConversationsPage extends ConsumerWidget {
  const ConversationsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(
      leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
      title: Text(tr('Messages')),
    ),
    bottomNavigationBar: const TidousNavBar(),
    body: KeyGate(
      child: ref
          .watch(conversationsProvider)
          .when(
            loading: () => const Center(child: Loading()),
            error: (e, _) => Center(child: Text(errorMessage(e))),
            data: (items) => items.isEmpty
                ? Center(
                    child: Padding(
                      padding: EdgeInsets.all(32),
                      child: Text(tr('Aucun message.\nOuvrez la chaîne d’une personne pour lui écrire.'), textAlign: TextAlign.center),
                    ),
                  )
                : ListView(
                    children: [
                      for (final c in items)
                        ListTile(
                          leading: Avatar(c.displayName, username: c.username, radius: 24),
                          title: Text(c.displayName, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            c.last,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: c.unread > 0 ? Colors.white : TidousColors.muted),
                          ),
                          trailing: c.unread > 0 ? Badge(label: Text('${c.unread}'), backgroundColor: TidousColors.pink) : null,
                          onTap: () async {
                            await context.push('/messages/${c.id}');
                            ref.invalidate(conversationsProvider);
                          },
                        ),
                    ],
                  ),
          ),
    ),
  );
}
