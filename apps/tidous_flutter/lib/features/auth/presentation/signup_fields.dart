import '../../../core/i18n/i18n.dart';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../legal/legal_pages.dart';
import '../domain/profile.dart';

/// Ajoute les barres pendant la frappe : certains claviers à chiffres n'en ont pas.
String slashDate(String text) => text.replaceFirstMapped(RegExp(r'^(\d{2})(\d)'), (m) => '${m[1]}/${m[2]}').replaceFirstMapped(RegExp(r'^(\d{1,2}/\d{2})(\d)'), (m) => '${m[1]}/${m[2]}');

final dateInput = <TextInputFormatter>[
  TextInputFormatter.withFunction((_, value) {
    final text = slashDate(value.text);
    return text == value.text
        ? value
        : TextEditingValue(
            text: text,
            selection: TextSelection.collapsed(offset: text.length),
          );
  }),
  LengthLimitingTextInputFormatter(10),
];

/// Lit une date « JJ/MM/AAAA » (ou avec des points, des tirets, sans rien) ; null si elle n'existe pas.
DateTime? parseBirthDate(String text) {
  final value = text.trim();
  final m = RegExp(r'^(\d{1,2})[/.\- ,](\d{1,2})[/.\- ,](\d{4})$').firstMatch(value) ?? RegExp(r'^(\d{2})(\d{2})(\d{4})$').firstMatch(value);
  if (m == null) return null;
  final day = int.parse(m[1]!), month = int.parse(m[2]!), year = int.parse(m[3]!);
  final date = DateTime.utc(year, month, day);
  return year >= 1900 && date.day == day && date.month == month ? date : null;
}

/// Les champs que l'inscription par e-mail et la première visite avec Google demandent toutes les deux.
class UsernameField extends StatelessWidget {
  const UsernameField(this.controller, {super.key});
  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: tr('Pseudo'), helperText: tr('Visible par les autres : évitez votre vrai nom.'), helperMaxLines: 2),
    validator: (v) => RegExp(r'^[a-zA-Z0-9_]{3,30}$').hasMatch(v?.trim() ?? '') ? null : tr('3 à 30 lettres, chiffres ou _.'),
  );
}

class BirthDateField extends StatelessWidget {
  const BirthDateField(this.controller, {super.key});
  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(labelText: tr('Date de naissance'), helperText: tr('JJ/MM/AAAA')),
    keyboardType: TextInputType.datetime,
    inputFormatters: dateInput,
    validator: (v) {
      final date = parseBirthDate(v ?? '');
      if (date == null) return tr('Format : JJ/MM/AAAA.');
      return isAdult(date, DateTime.now().toUtc()) ? null : tr('Tidous est réservé aux 18 ans et plus.');
    },
  );
}

/// Les deux cases à cocher de l'inscription, avec les textes à lire.
class Consents extends StatelessWidget {
  const Consents({super.key});

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [_Accept(tr('J’accepte les conditions d’utilisation')), _Accept(tr('J’ai 18 ans ou plus et j’accepte de voir des contenus adultes')), const TermsLink(), const PrivacyLink()],
  );
}

class _Accept extends FormField<bool> {
  _Accept(String label)
    : super(
        initialValue: false,
        validator: (v) => v == true ? null : tr('Obligatoire.'),
        builder: (field) => CheckboxListTile(
          value: field.value,
          onChanged: (v) => field.didChange(v ?? false),
          title: Text(label),
          subtitle: field.hasError ? Text(field.errorText!, style: TextStyle(color: Theme.of(field.context).colorScheme.error)) : null,
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
        ),
      );
}
