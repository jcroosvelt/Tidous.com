import 'package:material_ui/material_ui.dart';

/// Deux montants : gourdes pour Haïti, dollars pour les autres pays.
class PriceFields extends StatelessWidget {
  const PriceFields({super.key, required this.htg, required this.usd});
  final TextEditingController htg, usd;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 10,
    children: [
      Expanded(
        child: TextField(
          controller: htg,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(labelText: 'Prix en gourdes', hintText: 'Selon le taux', helperText: 'Vide = au taux'),
        ),
      ),
      Expanded(
        child: TextField(
          controller: usd,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(labelText: 'Prix en dollars US'),
        ),
      ),
    ],
  );
}
