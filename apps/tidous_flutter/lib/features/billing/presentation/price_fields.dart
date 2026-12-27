import '../../../core/i18n/i18n.dart';

import 'package:material_ui/material_ui.dart';

/// Deux montants : gourdes pour Haïti, dollars pour les autres pays.
class PriceFields extends StatelessWidget {
  const PriceFields({super.key, required this.htg, required this.usd});
  final TextEditingController htg, usd;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final fields = [
        TextField(
          controller: htg,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: tr('Prix en gourdes'), hintText: tr('Selon le taux'), helperText: tr('Vide = au taux')),
        ),
        TextField(
          controller: usd,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: tr('Prix en dollars US')),
        ),
      ];
      // Sur un petit téléphone, l'un sous l'autre : côte à côte, les libellés seraient coupés.
      return constraints.maxWidth < 360 ? Column(spacing: 10, children: fields) : Row(spacing: 10, children: [for (final field in fields) Expanded(child: field)]);
    },
  );
}
