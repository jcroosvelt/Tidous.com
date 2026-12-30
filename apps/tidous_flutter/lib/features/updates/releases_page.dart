import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/color_tokens.dart';
import '../../core/i18n/i18n.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_error.dart';
import '../../core/widgets/loading.dart';
import '../video/data/video_repository.dart';
import 'app_update.dart';

final releasesProvider = FutureProvider.autoDispose((ref) async {
  final res = await ref.watch(apiClientProvider).dio.get<Map<String, dynamic>>('/v1/admin/releases');
  return [for (final r in res.data!['items'] as List) Release.fromJson(r as Map<String, dynamic>)];
});

/// Morceaux de taille fixe, sans garder tout le fichier en mémoire.
Stream<Uint8List> inParts(Stream<List<int>> source, int size) async* {
  var buffer = BytesBuilder(copy: false);
  await for (final chunk in source) {
    var rest = chunk;
    while (buffer.length + rest.length >= size) {
      final take = size - buffer.length;
      buffer.add(rest.sublist(0, take));
      yield buffer.takeBytes();
      rest = rest.sublist(take);
    }
    buffer.add(rest);
  }
  if (buffer.length > 0) yield buffer.takeBytes();
}

/// Administration : dépôt de chaque nouvelle version de l'application.
class ReleasesPage extends ConsumerStatefulWidget {
  const ReleasesPage({super.key});

  @override
  ConsumerState<ReleasesPage> createState() => _ReleasesPageState();
}

class _ReleasesPageState extends ConsumerState<ReleasesPage> {
  final _notes = TextEditingController();
  PickedFile? _file;
  double? _progress;

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  void _say(String text) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _publish() async {
    final file = _file!;
    final dio = ref.read(apiClientProvider).dio;
    setState(() => _progress = 0);
    try {
      final upload = (await dio.post<Map<String, dynamic>>('/v1/admin/releases', data: {'size': file.size, 'notes': _notes.text.trim()})).data!;
      final (id, count) = (upload['id'] as String, upload['parts'] as int);
      var n = 0;
      await for (final part in inParts(file.open(), upload['partSize'] as int)) {
        await dio.put<void>(
          '/v1/admin/releases/$id/parts/$n',
          data: Stream<List<int>>.value(part),
          options: Options(headers: {'content-type': 'application/octet-stream', 'content-length': part.length}, sendTimeout: const Duration(minutes: 5), receiveTimeout: const Duration(minutes: 5)),
        );
        n++;
        if (mounted) setState(() => _progress = n / count);
      }
      await dio.post<void>('/v1/admin/releases/$id/publish', options: Options(receiveTimeout: const Duration(minutes: 5)));
      _say(tr('Publication en cours. Elle prend environ 30 minutes.'));
      _file = null;
      _notes.clear();
      ref.invalidate(releasesProvider);
      ref.invalidate(updateProvider);
    } catch (e) {
      _say(errorMessage(e));
    }
    if (mounted) setState(() => _progress = null);
  }

  Future<void> _remove(Release release) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(tr('Retirer cette version ?')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Annuler'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(tr('Retirer'))),
        ],
      ),
    );
    if (yes != true) return;
    try {
      await ref.read(apiClientProvider).dio.delete<void>('/v1/admin/releases/${release.id}');
      ref.invalidate(releasesProvider);
      ref.invalidate(updateProvider);
    } catch (e) {
      _say(errorMessage(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final releases = ref.watch(releasesProvider);
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
        title: Text(tr('Versions de l’application')),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          OutlinedButton.icon(
            onPressed: _progress != null
                ? null
                : () async {
                    final picked = await ref.read(pickerProvider)(['apk']);
                    if (picked != null && mounted) setState(() => _file = picked);
                  },
            icon: const Icon(Icons.attach_file),
            label: Text(_file?.name ?? tr('Fichier APK signé')),
          ),
          const SizedBox(height: 12),
          TextField(controller: _notes, maxLength: 500, decoration: InputDecoration(labelText: tr('Nouveautés (facultatif)'))),
          FilledButton(onPressed: _file == null || _progress != null ? null : _publish, child: Text(_progress == null ? tr('Publier la version') : '${(_progress! * 100).round()} %')),
          const SizedBox(height: 16),
          ...releases.when(
            loading: () => [const Center(child: Loading())],
            error: (e, _) => [Center(child: Text(errorMessage(e)))],
            data: (items) => items.isEmpty
                ? [Center(child: Text(tr('Aucune version publiée.')))]
                : [
                    for (final r in items)
                      ListTile(
                        tileColor: TidousColors.surface,
                        title: Text('Tidous ${r.versionName}'),
                        subtitle: Text(r.pending ? '${r.megabytes} · ${tr('Publication en cours')}' : r.megabytes),
                        trailing: IconButton(tooltip: tr('Retirer'), icon: const Icon(Icons.delete_outline), onPressed: () => _remove(r)),
                      ),
                  ],
          ),
        ],
      ),
    );
  }
}
