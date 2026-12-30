import '../../../core/i18n/i18n.dart';
import '../../../core/widgets/loading.dart';

import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:photo_manager/photo_manager.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../data/video_repository.dart';

const maxMedia = 10;
const _maxVideo = 500 * 1024 * 1024;
const _maxPhoto = 15 * 1024 * 1024;

/// Pourquoi ce fichier ne peut pas être publié, ou null.
String? mediaProblem(PickedFile file) {
  final mime = file.mime;
  if (mime == null || mime == 'application/pdf') return tr('{0} : formats acceptés JPG, PNG, MP4, MOV ou WebM.', [file.name]);
  final photo = mime.startsWith('image/');
  if (file.size > (photo ? _maxPhoto : _maxVideo)) return tr('{0} : {1} Mo au maximum.', [file.name, photo ? '15' : '500']);
  return null;
}

/// Première étape d'une publication : choisir ses photos et vidéos, puis « Continuer ».
/// Sur Android, la galerie du téléphone est affichée dans Tidous ; un navigateur n'y donne pas accès.
class MediaGallery extends ConsumerStatefulWidget {
  const MediaGallery({super.key, required this.initial, required this.onContinue, this.story = false});
  final bool story;
  final List<PickedFile> initial;
  final ValueChanged<List<PickedFile>> onContinue;

  @override
  ConsumerState<MediaGallery> createState() => _MediaGalleryState();
}

class _MediaGalleryState extends ConsumerState<MediaGallery> {
  late final _files = [...widget.initial];
  final _assets = <AssetEntity>[];

  /// Éléments choisis dans la galerie du téléphone, dans l'ordre.
  final _selected = <AssetEntity>[];
  AssetPathEntity? _album;
  int _page = 0;
  bool _denied = false, _busy = false, _ready = false;
  String? _error;

  bool get _native => ref.read(deviceGalleryProvider);

  @override
  void initState() {
    super.initState();
    if (_native) _open();
  }

  Future<void> _open() async {
    final permission = await PhotoManager.requestPermissionExtend();
    if (!permission.hasAccess) {
      if (mounted) setState(() => _denied = true);
      return;
    }
    final albums = await PhotoManager.getAssetPathList(onlyAll: true, type: RequestType.common);
    _album = albums.firstOrNull;
    await _more();
  }

  Future<void> _more() async {
    final next = await _album?.getAssetListPaged(page: _page, size: 60) ?? const <AssetEntity>[];
    _page++;
    if (mounted) {
      setState(() {
        _assets.addAll(next);
        _ready = true;
      });
    }
  }

  Future<void> _browse() async {
    try {
      final picked = await ref.read(mediaPickerProvider)();
      if (!mounted) return;
      setState(() {
        _error = null;
        for (final file in picked) {
          final problem = mediaProblem(file) ?? (_files.length >= maxMedia ? tr('{0} éléments au maximum.', [maxMedia]) : null);
          if (problem != null) {
            _error = problem;
          } else {
            _files.add(file);
          }
        }
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    }
  }

  Future<void> _continue() async {
    if (!_native) return widget.onContinue(_files);
    setState(() => _busy = true);
    final files = <PickedFile>[..._files];
    for (final asset in _selected) {
      final File? file = await asset.file;
      if (file == null) continue;
      final picked = PickedFile(
        file.uri.pathSegments.last,
        await file.length(),
        () => file.openRead().map(Uint8List.fromList),
        thumbnail: () => asset.thumbnailDataWithSize(const ThumbnailSize.square(240)),
        seconds: asset.type == AssetType.video ? asset.duration : null,
      );
      final tooLong = widget.story && asset.type == AssetType.video && asset.duration > 121;
      final problem = tooLong ? tr('Une story dure 2 minutes au maximum.') : mediaProblem(picked);
      if (problem != null) {
        if (mounted) {
          setState(() {
            _busy = false;
            _error = problem;
          });
        }
        return;
      }
      files.add(picked);
    }
    if (mounted) widget.onContinue(files);
  }

  Widget _badge(int? rank) => Positioned(
    top: 6,
    right: 6,
    child: CircleAvatar(
      radius: 12,
      backgroundColor: rank == null ? Colors.black45 : TidousColors.pink,
      child: Text(
        rank == null ? '' : '$rank',
        style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w800),
      ),
    ),
  );

  Widget _deviceTile(AssetEntity asset) {
    final rank = _selected.indexOf(asset);
    return Semantics(
      button: true,
      selected: rank >= 0,
      label: asset.type == AssetType.video ? tr('Vidéo') : tr('Photo'),
      child: InkWell(
        onTap: () => setState(() {
          if (rank >= 0) {
            _selected.removeAt(rank);
          } else if (_selected.length + _files.length < maxMedia) {
            _selected.add(asset);
          } else {
            _error = tr('{0} éléments au maximum.', [maxMedia]);
          }
        }),
        child: Stack(
          fit: StackFit.expand,
          children: [
            FutureBuilder(
              future: asset.thumbnailDataWithSize(const ThumbnailSize.square(240)),
              builder: (_, snapshot) => snapshot.data == null ? const ColoredBox(color: TidousColors.surface) : Image.memory(snapshot.data!, fit: BoxFit.cover),
            ),
            if (asset.type == AssetType.video)
              Positioned(
                left: 6,
                bottom: 6,
                child: Text(
                  '▶ ${asset.videoDuration.inMinutes}:${(asset.videoDuration.inSeconds % 60).toString().padLeft(2, '0')}',
                  style: const TextStyle(color: Colors.white, fontSize: 12, shadows: [Shadow(blurRadius: 4)]),
                ),
              ),
            _badge(rank < 0 ? null : rank + 1),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final native = ref.watch(deviceGalleryProvider);
    final count = _files.length + _selected.length;
    return Column(
      children: [
        Expanded(
          child: native
              ? _denied
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(tr('Tidous a besoin d’accéder à vos photos et vidéos.'), textAlign: TextAlign.center),
                            TextButton(onPressed: PhotoManager.openSetting, child: Text(tr('Ouvrir les réglages'))),
                          ],
                        ),
                      )
                    : !_ready
                    ? const Center(child: Loading())
                    : _assets.isEmpty
                    ? Center(child: Text(tr('Aucune photo ni vidéo sur ce téléphone.'), textAlign: TextAlign.center))
                    : NotificationListener<ScrollEndNotification>(
                        onNotification: (n) {
                          if (n.metrics.extentAfter < 400 && _assets.length == _page * 60) _more();
                          return false;
                        },
                        child: GridView.builder(
                          padding: const EdgeInsets.all(2),
                          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: 3, mainAxisSpacing: 2, crossAxisSpacing: 2),
                          itemCount: _assets.length,
                          itemBuilder: (_, i) => _deviceTile(_assets[i]),
                        ),
                      )
              : GridView.count(
                  crossAxisCount: 3,
                  mainAxisSpacing: 4,
                  crossAxisSpacing: 4,
                  padding: const EdgeInsets.all(4),
                  children: [
                    Semantics(
                      button: true,
                      label: tr('Ouvrir mes photos et vidéos'),
                      excludeSemantics: true,
                      onTap: _browse,
                      child: InkWell(
                        onTap: _browse,
                        child: ColoredBox(
                          color: TidousColors.surface,
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.add_photo_alternate_outlined, color: TidousColors.pink, size: 36),
                              SizedBox(height: 6),
                              Text(tr('Photos et vidéos'), style: TextStyle(fontSize: 11)),
                            ],
                          ),
                        ),
                      ),
                    ),
                    for (final (i, file) in _files.indexed)
                      Semantics(
                        button: true,
                        label: tr('Retirer {0}', [file.name]),
                        excludeSemantics: true,
                        onTap: () => setState(() => _files.removeAt(i)),
                        child: InkWell(
                          onTap: () => setState(() => _files.removeAt(i)),
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              MediaThumb(file, key: ObjectKey(file)),
                              _badge(i + 1),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.all(8),
            child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: SizedBox(
              width: double.infinity,
              child: FilledButton(onPressed: count == 0 || _busy ? null : _continue, child: Text(count == 0 ? tr('Continuer') : '${tr('Continuer')} ($count)')),
            ),
          ),
        ),
      ],
    );
  }
}

/// Aperçu d'un fichier choisi : la photo, ou un pictogramme pour une vidéo.
class MediaThumb extends StatefulWidget {
  const MediaThumb(this.file, {super.key});
  final PickedFile file;

  @override
  State<MediaThumb> createState() => _MediaThumbState();
}

class _MediaThumbState extends State<MediaThumb> {
  late final Future<Uint8List?>? _image = widget.file.thumbnail?.call();

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: _image,
    builder: (_, snapshot) => snapshot.data != null
        ? Image.memory(snapshot.data!, fit: BoxFit.cover)
        : ColoredBox(
            color: TidousColors.surface,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(widget.file.mime?.startsWith('video/') ?? false ? Icons.movie_outlined : Icons.photo_outlined, color: TidousColors.pink, size: 32),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Text(widget.file.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11)),
                ),
              ],
            ),
          ),
  );
}
