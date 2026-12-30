import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import '../../core/i18n/i18n.dart';
import '../../core/network/api_error.dart';
import '../../core/widgets/loading.dart';
import 'app_update.dart';

/// Télécharge et installe la nouvelle version sans quitter Tidous.
class UpdatePage extends ConsumerStatefulWidget {
  const UpdatePage({super.key});

  @override
  ConsumerState<UpdatePage> createState() => _UpdatePageState();
}

class _UpdatePageState extends ConsumerState<UpdatePage> {
  double? _progress;
  String? _message;

  Future<void> _update(Release release) async {
    final installer = ref.read(installerProvider);
    try {
      // Demandé par Android une seule fois : le bouton reprend au retour.
      if (!await installer.allowed()) {
        setState(() => _message = tr('Autorisez Tidous à installer ses mises à jour, puis revenez et touchez à nouveau le bouton.'));
        return await installer.allow();
      }
      setState(() {
        _progress = 0;
        _message = null;
      });
      final path = await downloadRelease(release, (p) {
        if (mounted) setState(() => _progress = p);
      });
      await installer.install(path);
    } on PlatformException {
      _message = tr('L’installation n’a pas abouti.');
    } catch (e) {
      _message = errorMessage(e);
    }
    if (mounted) setState(() => _progress = null);
  }

  @override
  Widget build(BuildContext context) {
    final update = ref.watch(updateProvider);
    final release = update.value;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Mise à jour')),
      ),
      body: update.isLoading
          ? const Center(child: Loading())
          : release == null
          ? Center(child: Text(tr('L’application est à jour.')))
          : ListView(
              padding: const EdgeInsets.all(20),
              children: [
                Text('Tidous ${release.versionName} · ${release.megabytes}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                if (release.notes.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(release.notes, style: const TextStyle(color: TidousColors.muted))),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: _progress == null ? () => _update(release) : null,
                  icon: const Icon(Icons.download),
                  label: Text(_progress == null ? tr('Mettre à jour') : '${(_progress! * 100).round()} %'),
                ),
                if (_message case final message?) Padding(padding: const EdgeInsets.only(top: 12), child: Text(message)),
              ],
            ),
    );
  }
}

/// Bandeau de l'accueil quand une version plus récente est publiée.
class UpdateBanner extends ConsumerWidget {
  const UpdateBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(updateProvider).value == null) return const SizedBox.shrink();
    return Material(
      color: TidousColors.surface,
      borderRadius: BorderRadius.circular(14),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 4, 8, 4),
        child: Row(
          children: [
            const Icon(Icons.download),
            const SizedBox(width: 10),
            Expanded(child: Text(tr('Nouvelle version disponible'), style: const TextStyle(fontWeight: FontWeight.w700))),
            FilledButton(onPressed: () => context.push('/mise-a-jour'), child: Text(tr('Télécharger'))),
          ],
        ),
      ),
    );
  }
}
