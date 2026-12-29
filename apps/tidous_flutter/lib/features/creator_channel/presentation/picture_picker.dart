import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../../core/widgets/pictures.dart';
import '../../video/data/video_repository.dart';

/// Bouton « appareil photo » posé sur la bannière ou la photo de sa propre chaîne.
class PicturePicker extends ConsumerStatefulWidget {
  const PicturePicker(this.username, this.kind, {super.key, required this.onChanged});
  final String username, kind;
  final VoidCallback onChanged;

  @override
  ConsumerState<PicturePicker> createState() => _PicturePickerState();
}

class _PicturePickerState extends ConsumerState<PicturePicker> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action) async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      pictureChanged(widget.username);
      widget.onChanged();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _choose(bool remove) async {
    final repository = ref.read(videoRepositoryProvider);
    if (remove) return _run(() => repository.removePicture(widget.kind));
    final file = await ref.read(pickerProvider)(['jpg', 'jpeg', 'png']);
    if (file != null && mounted) await _run(() => repository.setPicture(widget.kind, file));
  }

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: const BoxDecoration(color: Color(0xAA000000), shape: BoxShape.circle),
    child: _busy
        ? const Padding(padding: EdgeInsets.all(8), child: Loading(size: 24))
        : PopupMenuButton<bool>(
            tooltip: widget.kind == 'avatar' ? tr('Photo de profil') : tr('Bannière'),
            icon: const Icon(Icons.photo_camera_outlined, color: Colors.white, size: 20),
            onSelected: _choose,
            itemBuilder: (_) => [PopupMenuItem(value: false, child: Text(tr('Choisir une photo'))), PopupMenuItem(value: true, child: Text(tr('Retirer la photo')))],
          ),
  );
}
