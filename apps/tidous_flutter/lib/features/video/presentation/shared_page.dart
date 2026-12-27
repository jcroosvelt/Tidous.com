import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';

/// Arrivée par un lien partagé : valable une heure, puis refusé.
class SharedPage extends ConsumerStatefulWidget {
  const SharedPage(this.token, {super.key});
  final String token;

  @override
  ConsumerState<SharedPage> createState() => _SharedPageState();
}

class _SharedPageState extends ConsumerState<SharedPage> {
  String? _error;

  @override
  void initState() {
    super.initState();
    ref
        .read(videoRepositoryProvider)
        .shared(widget.token)
        .then(
          (id) {
            if (mounted) context.go('/video/$id');
          },
          onError: (Object e) {
            if (mounted) setState(() => _error = errorMessage(e));
          },
        );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Center(
      child: _error == null
          ? const Loading()
          : Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 12,
              children: [
                Text(_error!, textAlign: TextAlign.center),
                FilledButton(
                  style: FilledButton.styleFrom(minimumSize: const Size(160, 46)),
                  onPressed: () => context.go('/'),
                  child: Text(tr('Accueil')),
                ),
              ],
            ),
    ),
  );
}
