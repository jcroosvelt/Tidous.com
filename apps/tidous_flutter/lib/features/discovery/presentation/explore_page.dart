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
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../social/presentation/profile_widgets.dart';
import '../../video/data/video_repository.dart';

class ExplorePage extends ConsumerStatefulWidget {
  const ExplorePage({super.key});

  @override
  ConsumerState<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends ConsumerState<ExplorePage> {
  String _query = '';
  bool _new = false;
  Timer? _debounce;
  // Les pages suivantes, rattachées à la première : une nouvelle recherche les oublie.
  Object? _of;
  List<Video> _older = [];
  String? _next;
  bool _loading = false;

  Future<void> _more(Reels first, String before) async {
    setState(() => _loading = true);
    try {
      final page = await ref.read(socialRepositoryProvider).posts(q: _query, before: before);
      if (mounted) {
        setState(() {
          _older = [if (identical(_of, first)) ..._older, ...page.items];
          _next = page.next;
          _of = first;
        });
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  /// On attend la fin de la frappe avant d'interroger le serveur.
  void _search(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => setState(() => _query = value.trim()));
  }

  Widget _pill(String label, bool selected, VoidCallback onTap) => Semantics(
    button: true,
    selected: selected,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 6),
        decoration: BoxDecoration(
          border: Border(bottom: BorderSide(width: 3, color: selected ? TidousColors.pink : Colors.transparent)),
        ),
        child: Text(
          label,
          style: TextStyle(color: selected ? Colors.white : TidousColors.muted, fontWeight: selected ? FontWeight.w700 : FontWeight.w500),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final trending = ref.watch(trendingProvider);
    // Sans vue depuis une semaine, il n'y a pas de tendance : les nouveautés prennent la place.
    final recent = _new || (trending.value?.isEmpty ?? false);
    final searching = _query.isNotEmpty;
    final people = searching ? ref.watch(searchProvider(_query)).value ?? const <CreatorHit>[] : const <CreatorHit>[];
    final paged = searching || recent ? ref.watch(explorePostsProvider(_query)) : null;
    final first = paged?.value;
    final more = first != null && identical(_of, first);
    final next = more ? _next : first?.next;
    final AsyncValue<List<Video>> videos = paged == null ? trending : paged.whenData((p) => [...p.items, if (more) ..._older]);

    return Scaffold(
      bottomNavigationBar: const TidousNavBar(current: '/explorer'),
      body: SafeArea(
        bottom: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: CustomScrollView(
              slivers: [
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
                    child: TextField(
                      maxLength: 60,
                      onChanged: _search,
                      decoration: InputDecoration(
                        hintText: tr('Rechercher une vidéo ou un créateur'),
                        counterText: '',
                        isDense: true,
                        filled: true,
                        fillColor: TidousColors.surface,
                        prefixIcon: const Padding(
                          padding: EdgeInsets.fromLTRB(14, 10, 8, 10),
                          child: ReelIcon(ReelGlyph.search, size: 22, shadow: false, color: TidousColors.muted),
                        ),
                        prefixIconConstraints: const BoxConstraints(),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide.none),
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide.none),
                        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: const BorderSide(color: TidousColors.pink)),
                      ),
                    ),
                  ),
                ),
                SliverToBoxAdapter(
                  child: searching
                      ? const SizedBox(height: 10)
                      : Padding(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                          child: Row(
                            spacing: 22,
                            children: [
                              _pill(tr('Tendances'), !recent, () => setState(() => _new = false)),
                              _pill(tr('Nouveautés'), recent, () => setState(() => _new = true)),
                              _pill(tr('En direct'), false, () => context.push('/direct')),
                            ],
                          ),
                        ),
                ),
                SliverList.list(
                  children: [
                    for (final c in people)
                      ListTile(
                        leading: Avatar(c.displayName, username: c.username),
                        title: Text(c.displayName),
                        subtitle: Text('@${c.username}', style: const TextStyle(color: TidousColors.muted)),
                        onTap: () => context.push('/c/${c.username}'),
                      ),
                  ],
                ),
                videos.when(
                  loading: () => const SliverToBoxAdapter(
                    child: Padding(padding: EdgeInsets.all(48), child: Center(child: Loading())),
                  ),
                  error: (e, _) => SliverToBoxAdapter(
                    child: Padding(padding: const EdgeInsets.all(48), child: Text(errorMessage(e), textAlign: TextAlign.center)),
                  ),
                  data: (list) => list.isNotEmpty
                      ? ProfileGrid(list)
                      : SliverToBoxAdapter(
                          child: people.isNotEmpty
                              ? null
                              : Padding(
                                  padding: const EdgeInsets.all(32),
                                  child: Text(searching ? tr('Aucun résultat.') : tr('Aucune publication pour le moment.'), textAlign: TextAlign.center),
                                ),
                        ),
                ),
                if (first != null && next != null)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Center(
                        child: _loading ? const Loading() : TextButton(onPressed: () => _more(first, next), child: Text(tr('Voir plus'))),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
