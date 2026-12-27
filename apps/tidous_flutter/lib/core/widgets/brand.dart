import 'package:material_ui/material_ui.dart';

/// Logo officiel Tidous, décliné pour fond sombre (voir scripts/generate_logos.py).
class Brand extends StatelessWidget {
  const Brand({super.key, this.height = 32});
  final double height;

  @override
  Widget build(BuildContext context) => Image.asset('assets/images/logo-horizontal-clair.webp', height: height, fit: BoxFit.contain, semanticLabel: 'Tidous');
}
