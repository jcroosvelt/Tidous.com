import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/loading.dart';

class SplashPage extends StatelessWidget {
  const SplashPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Loading(size: 170),
          const SizedBox(height: 14),
          Image.asset('assets/images/nom-clair.webp', width: 250, semanticLabel: 'Tidous'),
        ],
      ),
    ),
  );
}
