import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';

/// Les pages d'un PDF, dessinées par Android lui-même (voir MainActivity) ; nul s'il est illisible.
final pdfPagesProvider = Provider<Future<List<Uint8List>?> Function(Uint8List)>(
  (ref) => (bytes) async {
    try {
      final pages = await const MethodChannel('tidous/pdf').invokeListMethod<Uint8List>('pages', bytes);
      return pages == null || pages.isEmpty ? null : pages;
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  },
);

/// Lecture d'un PDF dans l'application : les pages à la suite, agrandies à deux doigts.
Future<void> showPdf(BuildContext context, String title, List<Uint8List> pages) => showDialog<void>(
  context: context,
  builder: (context) => Dialog.fullscreen(
    child: Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: tr('Fermer'), icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)),
        title: Text(title),
      ),
      body: LayoutBuilder(
        builder: (context, constraints) => InteractiveViewer(
          constrained: false,
          maxScale: 5,
          child: SizedBox(
            width: constraints.maxWidth,
            child: Column(spacing: 8, children: [for (final page in pages) Image.memory(page, width: constraints.maxWidth)]),
          ),
        ),
      ),
    ),
  ),
);
