import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../demo/presentation/demo_data.dart';
import '../../home/presentation/home_page.dart';
import '../../shell/presentation/nav_bar.dart';

class ExplorePage extends StatefulWidget {
  const ExplorePage({super.key});

  @override
  State<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends State<ExplorePage> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final results = demoVideos.where((v) => '${v.title} ${v.author}'.toLowerCase().contains(_query.toLowerCase())).toList();
    return Scaffold(
      appBar: AppBar(title: const Row(children: [Text('Explorer'), SizedBox(width: 8), DemoBadge()]), automaticallyImplyLeading: false),
      bottomNavigationBar: const TidousNavBar(current: '/explorer'),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(
              decoration: const InputDecoration(hintText: 'Rechercher une vidéo ou une chaîne', prefixIcon: Icon(Icons.search)),
              onChanged: (v) => setState(() => _query = v),
            ),
            const SizedBox(height: 16),
            Expanded(
              child: results.isEmpty
                  ? const Center(child: Text('Aucun résultat.'))
                  : GridView.count(crossAxisCount: 2, mainAxisSpacing: 14, crossAxisSpacing: 12, childAspectRatio: 1.1, children: [for (final v in results) VideoCard(v)]),
            ),
          ],
        ),
      ),
    );
  }
}
