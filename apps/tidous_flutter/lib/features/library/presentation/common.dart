import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';

AppBar pageBar(BuildContext context, String title, {List<Widget>? actions}) => AppBar(
  leading: IconButton(tooltip: tr('Retour'), icon: const Icon(Icons.arrow_back), onPressed: () => context.canPop() ? context.pop() : context.go('/')),
  title: Text(title),
  actions: actions,
);

/// Lance [action] ; une erreur est affichée en bas de l'écran.
Future<bool> run(BuildContext context, Future<void> Function() action) async {
  try {
    await action();
    return true;
  } catch (e) {
    if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorMessage(e))));
    return false;
  }
}

/// Demande confirmation avant d'effacer.
Future<bool> confirm(BuildContext context, String question, {String? action}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(question),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('Annuler'))),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(action ?? tr('Effacer'))),
        ],
      ),
    ) ??
    false;
