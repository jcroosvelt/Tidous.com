import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../shell/presentation/nav_bar.dart';
import '../../social/data/social.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/suggestions.dart';
import '../../video/presentation/video_tile.dart';

class ExplorePage extends ConsumerStatefulWidget {
  const ExplorePage({super.key});

  @override
  ConsumerState<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends ConsumerState<ExplorePage> {
  String _query = '';
  Timer? _debounce;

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

  /// Les tendances, en grille, au-dessus des publications récentes.
  List<Widget> _trending(BuildContext context, List<Video> videos) {
    final columns = suggestionColumns(MediaQuery.sizeOf(context).width);
    Widget heading(String text) => Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 10),
      child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
    );
    return [
      heading(tr('Tendances')),
      for (var i = 0; i < videos.length; i += columns)
        Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 10,
            children: [for (var j = i; j < i + columns; j++) Expanded(child: j < videos.length ? VideoCard(videos[j]) : const SizedBox())],
          ),
        ),
      heading(tr('Récentes')),
    ];
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(tr('Explorer')), automaticallyImplyLeading: false),
    bottomNavigationBar: const TidousNavBar(current: '/explorer'),
    body: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        children: [
          TextField(
            maxLength: 60,
            decoration: InputDecoration(hintText: tr('Vidéo ou chaîne'), prefixIcon: Icon(Icons.search), counterText: ''),
            onChanged: _search,
          ),
          const SizedBox(height: 8),
          Expanded(
            child: ref
                .watch(searchProvider(_query))
                .when(
                  loading: () => const Center(child: Loading()),
                  error: (e, _) => Center(child: Text(errorMessage(e))),
                  data: (found) => found.creators.isEmpty && found.videos.isEmpty
                      ? Center(child: Text(tr('Aucun résultat.')))
                      : ListView(
                          children: [
                            // Les tendances ne se montrent que hors recherche.
                            if (_query.isEmpty)
                              if (ref.watch(trendingProvider).value case final top? when top.isNotEmpty) ..._trending(context, top),
                            for (final c in found.creators)
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                leading: Avatar(c.displayName, username: c.username),
                                title: Text(c.displayName),
                                subtitle: Text('@${c.username}', style: const TextStyle(color: TidousColors.muted)),
                                onTap: () => context.push('/c/${c.username}'),
                              ),
                            for (final v in found.videos) VideoTile(v),
                          ],
                        ),
                ),
          ),
        ],
      ),
    ),
  );
}
