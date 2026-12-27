// Écrit web/confidentialite.html à partir du texte de l'application : `dart run tool/privacy_page.dart`.
import 'dart:convert';
import 'dart:io';

import 'package:tidous_flutter/features/legal/privacy_text.dart';

String privacyPage() {
  const escape = HtmlEscape(HtmlEscapeMode.element);
  final blocks = StringBuffer();
  for (final MapEntry(key: code, value: sections) in privacySections.entries) {
    blocks.writeln('<section lang="$code" id="$code">');
    blocks.writeln('<h1>${escape.convert(privacyTitles[code]!)}</h1>\n<p class="date">${escape.convert(privacyDates[code]!)}</p>');
    for (final (title, paragraphs) in sections) {
      blocks.writeln('<h2>${escape.convert(title)}</h2>');
      for (final text in paragraphs) {
        blocks.writeln('<p>${escape.convert(text)}</p>');
      }
    }
    blocks.writeln('</section>');
  }
  return '''
<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Politique de confidentialité — Tidous</title>
<meta name="description" content="Quelles données Tidous garde, pourquoi, et comment les contrôler.">
<meta name="rating" content="adult">
<link rel="canonical" href="https://tidous-web.vercel.app/confidentialite">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="stylesheet" href="/page.css">
</head>
<body class="doc">
<header><a href="/"><img src="/assets/assets/images/logo-horizontal-clair.webp" alt="Tidous.com" width="180"></a>
<nav><button data-lang="fr">Français</button><button data-lang="en">English</button><button data-lang="es">Español</button><button data-lang="pt">Português</button></nav></header>
<main>
${blocks.toString().trimRight()}
</main>
<footer><a href="/">Tidous.com</a></footer>
<script>
(function () {
  function show(code) {
    document.querySelectorAll('section').forEach(function (s) { s.hidden = s.lang !== code; });
    document.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === code); });
    document.documentElement.lang = code;
  }
  var saved = null;
  try { saved = localStorage.getItem('tidous.lang'); } catch (e) {}
  var code = location.hash.slice(1) || saved || (navigator.language || 'fr').slice(0, 2);
  show(['fr', 'en', 'es', 'pt'].indexOf(code) < 0 ? 'fr' : code);
  document.querySelectorAll('button').forEach(function (b) { b.onclick = function () { show(b.dataset.lang); }; });
})();
</script>
</body>
</html>
''';
}

void main() => File('web/confidentialite.html').writeAsStringSync(privacyPage());
