import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:material_ui/material_ui.dart';

import '../web/entry.dart';
import 'translations.dart';

/// Langues proposées, chacune nommée dans sa propre langue.
const languages = {'fr': 'Français', 'en': 'English', 'es': 'Español', 'pt': 'Português'};

var _language = 'fr';

/// Le texte dans la langue choisie. La phrase française sert de clé ; `{0}`, `{1}`… sont remplacés par [args].
String tr(String french, [List<Object?> args = const []]) {
  final index = const ['en', 'es', 'pt'].indexOf(_language);
  var text = index < 0 ? french : translations[french]?[index] ?? french;
  // Espaces insécables : un guillemet ne passe jamais seul à la ligne.
  text = text.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»');
  for (var i = 0; i < args.length; i++) {
    text = text.replaceAll('{$i}', '${args[i]}');
  }
  return text;
}

/// La langue de l'appareil au premier lancement (français sinon), puis celle que la personne choisit.
class Language extends Notifier<String> {
  static const _key = 'tidous.language';

  @override
  String build() {
    final device = WidgetsBinding.instance.platformDispatcher.locale.languageCode;
    // La langue choisie sur la page d'accueil du site l'emporte.
    final chosen = entryLanguage ?? (languages.containsKey(sharedLanguage) ? sharedLanguage : null);
    _language = chosen ?? (languages.containsKey(device) ? device : 'fr');
    if (chosen == null) {
      _restore();
    } else {
      rememberLanguage(chosen);
      choose(chosen);
    }
    return _language;
  }

  Future<void> _restore() async {
    try {
      final saved = await const FlutterSecureStorage().read(key: _key);
      if (saved != null && languages.containsKey(saved) && ref.mounted) _apply(saved);
    } catch (_) {
      // Stockage indisponible (tests) : on garde la langue de l'appareil.
    }
  }

  void _apply(String code) {
    rememberLanguage(code);
    _language = code;
    state = code;
  }

  Future<void> choose(String code) async {
    // Depuis build(), l'état n'existe pas encore.
    if (ref.mounted && _language != code) _apply(code);
    try {
      await const FlutterSecureStorage().write(key: _key, value: code);
    } catch (_) {}
  }
}

final languageProvider = NotifierProvider<Language, String>(Language.new);

/// Redessine tous les écrans ouverts après un changement de langue, sans perdre la navigation.
void rebuildAll(BuildContext context) {
  void visit(Element element) {
    element.markNeedsBuild();
    element.visitChildren(visit);
  }

  (context as Element).visitChildren(visit);
}

/// Choix de la langue.
class LanguagePicker extends ConsumerWidget {
  const LanguagePicker({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final current = ref.watch(languageProvider);
    return Wrap(
      alignment: WrapAlignment.center,
      spacing: 6,
      runSpacing: 6,
      children: [for (final MapEntry(:key, :value) in languages.entries) ChoiceChip(label: Text(value), selected: key == current, onSelected: (_) => ref.read(languageProvider.notifier).choose(key))],
    );
  }
}

/// Langue passée au serveur et au système.
Locale get currentLocale => Locale(_language);
