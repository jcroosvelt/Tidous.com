import '../../../core/widgets/loading.dart';
import '../../../core/i18n/i18n.dart';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/ui.dart';
import '../../library/presentation/common.dart';
import '../../social/presentation/profile_widgets.dart';
import '../data/addresses.dart';

/// « pseudo.tidous.com » et le nom de domaine du créateur.
class AddressPage extends ConsumerWidget {
  const AddressPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(leading: const BackOrHome(), title: Text(tr('Mon adresse'))),
    body: ref
        .watch(addressProvider)
        .when(
          skipLoadingOnReload: true,
          loading: () => const Center(child: Loading()),
          error: (e, _) => Center(child: Text(errorMessage(e))),
          data: (address) => Center(
            child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 560), child: _Form(address)),
          ),
        ),
  );
}

class _Form extends ConsumerStatefulWidget {
  const _Form(this.address);
  final Address address;

  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  late final _handle = TextEditingController(text: widget.address.handle);
  late final _domain = TextEditingController(text: widget.address.domain);

  @override
  void dispose() {
    _handle.dispose();
    _domain.dispose();
    super.dispose();
  }

  Future<void> _do(Future<void> Function() action, [String? done]) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorMessage(e))));
    }
    if (mounted) ref.invalidate(addressProvider);
  }

  Widget _title(String text) => Padding(
    padding: const EdgeInsets.only(top: 20, bottom: 8),
    child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
  );

  Widget _copy(String label, String value) => ListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(label, style: const TextStyle(color: TidousColors.muted, fontSize: 13)),
    subtitle: SelectableText(value),
    trailing: IconButton(
      tooltip: tr('Copier'),
      icon: const Icon(Icons.copy),
      onPressed: () => Clipboard.setData(ClipboardData(text: value)),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final address = widget.address;
    final repository = ref.read(addressRepositoryProvider);
    // Une adresse obtenue reste modifiable à l'écran ; le serveur revérifie à chaque changement.
    final open = address.eligible || address.handle != null;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(tr('Les créateurs vérifiés suivis par au moins {0} abonnés ont leur propre adresse.', [address.required])),
        if (!address.live)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(tr('Ces adresses répondront dès que {0} sera en service.', [address.baseDomain]), style: const TextStyle(color: Color(0xFFFFC300))),
          ),
        if (!address.verified) ...[
          const SizedBox(height: 16),
          Text(tr('Faites d’abord vérifier votre identité.')),
          const SizedBox(height: 8),
          FilledButton(onPressed: () => context.push('/publier'), child: Text(tr('Devenir créateur'))),
        ] else if (!open) ...[
          const SizedBox(height: 16),
          Text(tr('Abonnés : {0} sur {1}.', [address.followers, address.required])),
          const SizedBox(height: 8),
          LinearProgressIndicator(value: address.followers / address.required, color: TidousColors.pink, minHeight: 8, borderRadius: BorderRadius.circular(8)),
        ] else ...[
          _title(tr('Mon adresse Tidous')),
          TextField(
            controller: _handle,
            maxLength: 30,
            autocorrect: false,
            decoration: InputDecoration(
              hintText: 'maria',
              // Toujours visible, champ vide compris.
              suffixIcon: Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Text('.${address.baseDomain}')),
              suffixIconConstraints: const BoxConstraints(),
              helperText: tr('Lettres, chiffres et tirets.'),
              counterText: '',
            ),
          ),
          const SizedBox(height: 8),
          FilledButton(onPressed: () => _do(() => repository.setHandle(_handle.text.trim()), tr('Adresse enregistrée.')), child: Text(tr('Enregistrer'))),
          if (address.handle case final handle?) _copy(tr('Mon lien'), 'https://$handle.${address.baseDomain}'),
          _title(tr('Mon nom de domaine')),
          TextField(
            controller: _domain,
            autocorrect: false,
            keyboardType: TextInputType.url,
            decoration: InputDecoration(hintText: 'exemple.com', helperText: tr('Un nom que vous avez acheté.')),
          ),
          const SizedBox(height: 8),
          FilledButton.tonal(style: quietButton, onPressed: () => _do(() => repository.setDomain(_domain.text.trim()), tr('Domaine enregistré.')), child: Text(tr('Relier ce domaine'))),
          if (address.record case final record?) ...[
            const SizedBox(height: 16),
            Text(tr('Prouvez que ce domaine est à vous : chez votre vendeur de domaine, ajoutez un enregistrement DNS de type TXT, puis appuyez sur Vérifier.')),
            _copy(tr('Nom'), record.name),
            _copy(tr('Valeur'), record.value),
            OutlinedButton(
              onPressed: () => _do(() async {
                final messenger = ScaffoldMessenger.of(context);
                if (await repository.checkDomain() == 'pending') messenger.showSnackBar(SnackBar(content: Text(tr('Preuve pas encore trouvée. Le DNS peut prendre quelques heures.'))));
              }),
              child: Text(tr('Vérifier')),
            ),
          ],
          if (address.domainStatus == 'verified') Padding(padding: const EdgeInsets.only(top: 16), child: Text(tr('Preuve reçue. L’équipe Tidous va relier le domaine.'))),
          if (address.domainStatus == 'active') Padding(padding: const EdgeInsets.only(top: 16), child: Text(tr('Votre domaine est relié.'))),
          if (address.domain != null)
            TextButton(
              onPressed: () async {
                if (!await confirm(context, tr('Retirer ce nom de domaine ?'), action: tr('Retirer'))) return;
                _domain.clear();
                await _do(repository.removeDomain);
              },
              child: Text(tr('Retirer le domaine')),
            ),
        ],
      ],
    );
  }
}
