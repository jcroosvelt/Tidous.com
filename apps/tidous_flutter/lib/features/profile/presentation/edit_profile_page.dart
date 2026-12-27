import '../../../core/i18n/i18n.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/ui.dart';
import '../../../core/network/api_error.dart';
import '../../auth/presentation/session_provider.dart';
import '../data/profile_repository.dart';

class EditProfilePage extends ConsumerStatefulWidget {
  const EditProfilePage({super.key});

  @override
  ConsumerState<EditProfilePage> createState() => _EditProfilePageState();
}

class _EditProfilePageState extends ConsumerState<EditProfilePage> {
  final _form = GlobalKey<FormState>();
  late final _current = ref.read(sessionProvider).value!;
  late final _name = TextEditingController(text: _current.displayName);
  late final _bio = TextEditingController(text: _current.bio);
  late bool _private = _current.visibility == 'private';
  bool _busy = false;

  @override
  void dispose() {
    _name.dispose();
    _bio.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final profile = await ref.read(profileRepositoryProvider).update(displayName: _name.text.trim(), bio: _bio.text.trim(), private: _private);
      ref.read(sessionProvider.notifier).signedIn(profile);
      messenger.showSnackBar(SnackBar(content: Text(tr('Profil enregistré.'))));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorMessage(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Mon profil'))),
    body: Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          TextFormField(
            controller: _name,
            maxLength: 60,
            decoration: InputDecoration(labelText: tr('Pseudo affiché')),
            validator: (v) => v != null && v.trim().isNotEmpty ? null : tr('Entrez un nom.'),
          ),
          const SizedBox(height: 8),
          TextFormField(
            controller: _bio,
            maxLength: 500,
            maxLines: 4,
            decoration: InputDecoration(labelText: tr('Biographie')),
          ),
          SwitchListTile(
            value: _private,
            onChanged: (v) => setState(() => _private = v),
            title: Text(tr('Profil privé')),
            subtitle: Text(tr('Les autres ne pourront pas voir votre profil.')),
            contentPadding: EdgeInsets.zero,
          ),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? tr('Enregistrement…') : tr('Enregistrer'))),
        ],
      ),
    ),
  );
}
