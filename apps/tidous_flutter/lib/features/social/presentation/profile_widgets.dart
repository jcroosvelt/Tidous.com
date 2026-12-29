import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/widgets/pictures.dart';
import '../../../core/widgets/ui.dart';
import '../../stories/data/stories.dart';
import '../../video/data/video_repository.dart';
import '../../video/presentation/video_tile.dart';
import '../../video/presentation/watch_page.dart' show publicUrl;
import '../data/social.dart';

/// 1 234 → « 1,2 k » : les compteurs tiennent sur une ligne de téléphone.
String compact(int n) {
  if (n < 1000) return '$n';
  final (value, unit) = n < 1000000 ? (n / 1000, 'k') : (n / 1000000, 'M');
  final text = value < 100 ? value.toStringAsFixed(1).replaceFirst(RegExp(r'\.0$'), '') : '${value.floor()}';
  return '$text $unit';
}

String _since(BuildContext context, DateTime joined) => tr('Membre depuis {0}', [MaterialLocalizations.of(context).formatMonthYear(joined.toLocal())]);

/// Copie le lien du profil.
Future<void> shareProfile(BuildContext context, String username) async {
  var message = tr('Le partage sera possible dès que Tidous aura son adresse en ligne.');
  if (publicUrl.isNotEmpty || kIsWeb) {
    await Clipboard.setData(ClipboardData(text: '${publicUrl.isNotEmpty ? publicUrl : Uri.base.origin}/#/c/${Uri.encodeComponent(username)}'));
    message = tr('Lien copié.');
  }
  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

/// Boutons secondaires du profil : sombres, comme sur le site.
const _quiet = Color(0xFF2A2547);
final quietButton = FilledButton.styleFrom(backgroundColor: _quiet, padding: const EdgeInsets.symmetric(horizontal: 14));
final quietIconButton = IconButton.styleFrom(backgroundColor: _quiet, foregroundColor: Colors.white);

/// Bouton rond posé sur la couverture.
Widget coverButton(String tooltip, IconData icon, VoidCallback onPressed) => IconButton(
  tooltip: tooltip,
  style: IconButton.styleFrom(backgroundColor: const Color(0xAA000000)),
  icon: Icon(icon, color: Colors.white),
  onPressed: onPressed,
);

/// Couverture, photo, nom, compteurs et boutons : le haut d'un profil.
class ProfileTop extends ConsumerWidget {
  const ProfileTop({
    super.key,
    required this.username,
    required this.displayName,
    required this.bio,
    required this.channel,
    required this.left,
    required this.actions,
    this.right,
    this.coverPicker,
    this.avatarPicker,
  });
  final String username, displayName, bio;
  final Channel? channel;
  final Widget left;
  final Widget? right, coverPicker, avatarPicker;
  final List<Widget> actions;

  Widget _stat(int? value, String label) => Expanded(
    child: Column(
      children: [
        Text(value == null ? '–' : compact(value), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
        Text(
          label,
          textAlign: TextAlign.center,
          style: const TextStyle(color: TidousColors.muted, fontSize: 12),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final story = ref.watch(storiesProvider).value?[username] != null;
    final cover = (MediaQuery.sizeOf(context).width * .38).clamp(150.0, 260.0);
    final joined = channel?.joinedAt;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          height: cover + 54,
          child: Stack(
            children: [
              Positioned(
                left: 0,
                right: 0,
                top: 0,
                height: cover,
                child: DecoratedBox(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF240046), Color(0xFF7B2CBF), TidousColors.pink]),
                  ),
                  child: Picture(username, 'banner'),
                ),
              ),
              Positioned(left: 8, top: 8, child: SafeArea(child: left)),
              if (right != null) Positioned(right: 8, top: 8, child: SafeArea(child: right!)),
              if (coverPicker != null) Positioned(right: 8, bottom: 62, child: coverPicker!),
              Positioned(
                left: 16,
                bottom: 0,
                child: GestureDetector(
                  onTap: story ? () => context.push('/stories/$username') : null,
                  child: Container(
                    padding: const EdgeInsets.all(3),
                    decoration: BoxDecoration(shape: BoxShape.circle, gradient: story ? TidousColors.gradient : null, color: story ? null : TidousColors.background),
                    child: Avatar(displayName, username: username, radius: 46),
                  ),
                ),
              ),
              if (avatarPicker != null) Positioned(left: 86, bottom: 0, child: avatarPicker!),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Flexible(
                    child: Text(displayName, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                  ),
                  if (channel?.verified ?? false) ...[const SizedBox(width: 6), Icon(Icons.verified, size: 18, color: TidousColors.pink, semanticLabel: tr('Identité vérifiée'))],
                ],
              ),
              Text('@$username', style: const TextStyle(color: TidousColors.muted)),
              if (bio.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(bio)),
              if (joined != null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Row(
                    children: [
                      const Icon(Icons.calendar_today_outlined, size: 14, color: TidousColors.muted),
                      const SizedBox(width: 6),
                      Flexible(
                        child: Text(_since(context, joined), style: const TextStyle(color: TidousColors.muted, fontSize: 13)),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 12),
              const Divider(height: 1),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _stat(channel?.publications, tr('Publications')),
                    _stat(channel?.followers, tr('Fans')),
                    _stat(channel?.likes, tr('J’aime reçus')),
                    _stat(channel?.following, tr('Suivis')),
                  ],
                ),
              ),
              const Divider(height: 1),
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: actions),
            ],
          ),
        ),
      ],
    );
  }
}

typedef ProfileTab = ({String key, IconData icon, String label});

/// Onglets du profil, collés en haut pendant le défilement.
class ProfileTabs extends StatelessWidget {
  const ProfileTabs({super.key, required this.tabs, required this.current, required this.onSelect});
  final List<ProfileTab> tabs;
  final String current;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) => PinnedHeaderSliver(
    child: Material(
      color: TidousColors.background,
      child: Row(
        children: [
          for (final tab in tabs)
            Expanded(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  border: Border(bottom: BorderSide(width: 3, color: tab.key == current ? TidousColors.pink : Colors.transparent)),
                ),
                child: IconButton(
                  tooltip: tab.label,
                  isSelected: tab.key == current,
                  icon: Icon(tab.icon, color: tab.key == current ? TidousColors.pink : TidousColors.muted),
                  onPressed: () => onSelect(tab.key),
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

/// Vignettes serrées, comme sur un réseau social.
class ProfileGrid extends StatelessWidget {
  const ProfileGrid(this.videos, {super.key, this.mine = false, this.empty});
  final List<Video> videos;
  final bool mine;
  final Widget? empty;

  @override
  Widget build(BuildContext context) {
    if (videos.isEmpty) {
      return SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            spacing: 12,
            children: [
              const Icon(Icons.photo_camera_outlined, size: 40, color: TidousColors.muted),
              Text(tr('Aucune publication pour le moment.'), textAlign: TextAlign.center),
              ?empty,
            ],
          ),
        ),
      );
    }
    return SliverLayoutBuilder(
      builder: (context, constraints) => SliverGrid.builder(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: constraints.crossAxisExtent >= 900 ? 5 : (constraints.crossAxisExtent >= 600 ? 4 : 3),
          mainAxisSpacing: 2,
          crossAxisSpacing: 2,
          childAspectRatio: 4 / 5,
        ),
        itemCount: videos.length,
        itemBuilder: (context, i) => _Cell(videos[i], mine: mine),
      ),
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell(this.video, {required this.mine});
  final Video video;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final photo = video.kind == 'photo';
    const white = TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700);
    return Semantics(
      button: true,
      label: video.title,
      child: GestureDetector(
        onTap: () => context.push('/video/${video.id}'),
        child: Stack(
          fit: StackFit.expand,
          children: [
            VideoThumbnail(video, radius: 0),
            Positioned(
              right: 6,
              top: 6,
              child: Row(
                spacing: 4,
                children: [
                  if (video.groupCount > 1) const Icon(Icons.collections, size: 16, color: Colors.white),
                  if (video.locked) const Icon(Icons.lock_outline, size: 16, color: TidousColors.pink),
                ],
              ),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: DecoratedBox(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.transparent, Color(0xCC000000)]),
                ),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(6, 14, 6, 5),
                  child: Row(
                    spacing: 3,
                    children: [
                      Icon(photo ? Icons.visibility : Icons.play_arrow, size: 14, color: Colors.white),
                      Flexible(
                        child: Text(photo ? compact(video.views) : '${compact(video.views)} • ${video.durationLabel}', style: white, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            if (mine && video.status != 'published')
              Positioned(
                left: 4,
                top: 4,
                right: 4,
                child: Text(
                  video.statusLabel,
                  style: const TextStyle(color: Color(0xFFFFB74D), backgroundColor: Color(0xCC000000), fontSize: 10, fontWeight: FontWeight.w700),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// « À propos » : la présentation et les informations publiques.
class ProfileAbout extends StatelessWidget {
  const ProfileAbout({super.key, required this.bio, required this.channel, this.price});
  final String bio;
  final Channel? channel;
  final String? price;

  Widget _row(IconData icon, String text) => ListTile(
    leading: Icon(icon, color: TidousColors.pink),
    title: Text(text),
  );

  @override
  Widget build(BuildContext context) => SliverToBoxAdapter(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (bio.isNotEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(bio)),
        if (channel?.verified ?? false) _row(Icons.verified, tr('Identité vérifiée')),
        if (channel?.joinedAt case final joined?) _row(Icons.calendar_today_outlined, _since(context, joined)),
        if (channel case final c?) _row(Icons.visibility, tr(c.views > 1 ? '{0} vues' : '{0} vue', [c.views])),
        if (price case final price?) _row(Icons.sell_outlined, tr('Abonnement : {0} / mois', [price])),
      ],
    ),
  );
}
