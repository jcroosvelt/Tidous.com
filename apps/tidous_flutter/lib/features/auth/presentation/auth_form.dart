import '../../../core/i18n/i18n.dart';

import 'package:material_ui/material_ui.dart';

import '../../../core/network/api_error.dart';
import '../../../core/widgets/brand.dart';

/// Cadre commun aux formulaires : logo, validation, envoi unique et message d'erreur.
class AuthForm extends StatefulWidget {
  const AuthForm({super.key, this.appBar, required this.title, required this.action, required this.onSubmit, required this.children, required this.footer, this.extra});

  final PreferredSizeWidget? appBar;

  final String title;
  final String action;
  final Future<void> Function() onSubmit;
  final List<Widget> children;
  final Widget footer;

  /// Autre façon d'entrer, sous le bouton principal.
  final Widget? extra;

  @override
  State<AuthForm> createState() => _AuthFormState();
}

class _AuthFormState extends State<AuthForm> {
  final _form = GlobalKey<FormState>();
  bool _busy = false;
  String? _error;

  Future<void> _submit() async {
    if (_busy || !_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSubmit();
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: widget.appBar,
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Form(
              key: _form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 14,
                children: [
                  const Center(child: Brand(height: 56)),
                  Text(widget.title, style: Theme.of(context).textTheme.headlineSmall, textAlign: TextAlign.center),
                  ...widget.children,
                  if (_error != null)
                    Semantics(
                      liveRegion: true,
                      child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    ),
                  FilledButton(onPressed: _busy ? null : _submit, child: Text(_busy ? tr('Patientez…') : widget.action)),
                  ?widget.extra,
                  widget.footer,
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
