import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/color_tokens.dart';
import '../../../core/i18n/i18n.dart';
import '../../../core/network/api_error.dart';
import '../../../core/widgets/loading.dart';
import '../../library/data/library.dart';
import '../../library/presentation/common.dart';
import '../../video/presentation/video_tile.dart';

/// « 14/12 » à partir de « 2026-12-14 ».
String _short(String date) => '${date.substring(8)}/${date.substring(5, 7)}';

String _change(int difference) => difference > 0
    ? tr('+{0} sur la période d’avant', [difference])
    : difference < 0
    ? tr('−{0} sur la période d’avant', [-difference])
    : tr('Comme la période d’avant');

/// Une graduation ronde, dont la moitié est un nombre entier.
int chartCeiling(int value) {
  for (var unit = 1; ; unit *= 10) {
    for (final step in const [2, 4, 10]) {
      if (step * unit >= value) return step * unit;
    }
  }
}

/// Statistiques du créateur : la période choisie, comparée à celle d'avant.
class StatisticsPage extends ConsumerStatefulWidget {
  const StatisticsPage({super.key});

  @override
  ConsumerState<StatisticsPage> createState() => _StatisticsPageState();
}

class _StatisticsPageState extends ConsumerState<StatisticsPage> {
  int _days = 28;

  static const _heading = TextStyle(fontSize: 16, fontWeight: FontWeight.w800);
  static const _muted = TextStyle(color: TidousColors.muted, fontSize: 12);

  Widget _figure(String label, int value, int before) => Expanded(
    child: Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: _muted),
          Text('$value', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          Text(_change(value - before), style: _muted),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: pageBar(context, tr('Statistiques')),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Wrap(
          spacing: 8,
          children: [
            for (final n in const [7, 28, 90]) ChoiceChip(label: Text(tr('{0} jours', [n])), selected: _days == n, onSelected: (_) => setState(() => _days = n)),
          ],
        ),
        const SizedBox(height: 12),
        ref
            .watch(analyticsProvider(_days))
            .when(
              loading: () => const Padding(
                padding: EdgeInsets.only(top: 48),
                child: Center(child: Loading()),
              ),
              error: (e, _) => Center(child: Text(errorMessage(e))),
              data: (s) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: 8,
                      children: [
                        _figure(tr('Vues'), s.now.views, s.previous.views),
                        _figure(tr('Commentaires'), s.now.comments, s.previous.comments),
                        _figure(tr('Nouveaux abonnés'), s.now.followers, s.previous.followers),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(tr('Vues par jour'), style: _heading),
                  const SizedBox(height: 8),
                  ViewsChart(s.series, key: ValueKey(_days)),
                  const SizedBox(height: 8),
                  Text(tr('Une vue : un compte qui ouvre une publication pour la première fois.'), style: _muted),
                  ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    title: Text(tr('Voir les chiffres jour par jour')),
                    children: [
                      for (final day in s.series.reversed)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(_short(day.date)), Text('${day.views}')]),
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(tr('Les plus vues sur la période'), style: _heading),
                  if (s.top.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 24),
                      child: Center(child: Text(tr('Aucune vue sur cette période.'))),
                    ),
                  for (final item in s.top)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: SizedBox(width: 80, height: 50, child: VideoThumbnail(item.video, radius: 8)),
                      title: Text(item.video.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                      subtitle: Text(tr('Vues sur la période : {0}', [item.views]), style: _muted),
                      onTap: () => context.push('/video/${item.video.id}'),
                    ),
                ],
              ),
            ),
      ],
    ),
  );
}

/// Les vues jour par jour : une colonne par jour, la colonne touchée donne son chiffre.
class ViewsChart extends StatefulWidget {
  const ViewsChart(this.series, {super.key});
  final List<({String date, int views})> series;

  @override
  State<ViewsChart> createState() => _ViewsChartState();
}

class _ViewsChartState extends State<ViewsChart> {
  static const _height = 170.0;
  static const _axis = TextStyle(color: TidousColors.muted, fontSize: 11);
  int? _picked;

  @override
  Widget build(BuildContext context) {
    final series = widget.series;
    final top = chartCeiling(series.fold(1, (most, day) => math.max(most, day.views)));
    final at = math.min(_picked ?? series.length - 1, series.length - 1);
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: TidousColors.surface, borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(tr('{0} · vues : {1}', [_short(series[at].date), series[at].views]), style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 8,
            children: [
              SizedBox(
                height: _height,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text('$top', style: _axis),
                    Text('${top ~/ 2}', style: _axis),
                    const Text('0', style: _axis),
                  ],
                ),
              ),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) {
                    void pick(Offset point) => setState(() => _picked = (point.dx / box.maxWidth * series.length).floor().clamp(0, series.length - 1));
                    return Semantics(
                      label: tr('Vues par jour'),
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTapDown: (d) => pick(d.localPosition),
                        onHorizontalDragUpdate: (d) => pick(d.localPosition),
                        child: CustomPaint(size: Size(box.maxWidth, _height), painter: _Columns([for (final day in series) day.views], top, at)),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Padding(
            padding: const EdgeInsets.only(left: 24),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                for (final i in [0, (series.length - 1) ~/ 2, series.length - 1]) Text(_short(series[i].date), style: _axis),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Columns extends CustomPainter {
  _Columns(this.values, this.top, this.picked);
  final List<int> values;
  final int top, picked;

  @override
  void paint(Canvas canvas, Size size) {
    final line = Paint()..color = const Color(0xFF2A2440);
    for (final y in [0.0, size.height / 2]) {
      canvas.drawRect(Rect.fromLTWH(0, y, size.width, 1), line);
    }
    canvas.drawRect(Rect.fromLTWH(0, size.height - 1, size.width, 1), Paint()..color = TidousColors.muted);
    final gap = values.length > 40 ? 1.0 : 2.0;
    final slot = (size.width + gap) / values.length;
    final width = math.min(24.0, math.max(1.0, slot - gap));
    canvas.drawRect(Rect.fromLTWH(picked * slot, 0, slot - gap, size.height), Paint()..color = Colors.white.withValues(alpha: 0.08));
    final bar = Paint()..color = TidousColors.pink;
    for (var i = 0; i < values.length; i++) {
      if (values[i] == 0) continue;
      final height = math.max(2.0, values[i] / top * size.height);
      final left = i * slot + (slot - gap - width) / 2;
      canvas.drawRRect(RRect.fromRectAndCorners(Rect.fromLTWH(left, size.height - height, width, height), topLeft: const Radius.circular(4), topRight: const Radius.circular(4)), bar);
    }
  }

  @override
  bool shouldRepaint(_Columns old) => old.values != values || old.top != top || old.picked != picked;
}
