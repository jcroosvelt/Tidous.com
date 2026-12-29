import 'package:material_ui/material_ui.dart';

import '../../../core/i18n/i18n.dart';
import '../data/video_repository.dart';

/// La date est à venir et à moins de 90 jours.
bool validSchedule(DateTime at) {
  final delay = at.difference(DateTime.now());
  return delay > Duration.zero && delay <= const Duration(days: 90);
}

/// Choix d'une mise en ligne plus tard. [value] nulle : dès que possible.
class ScheduleField extends StatelessWidget {
  const ScheduleField({super.key, required this.value, required this.onChanged});
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;

  Future<void> _pick(BuildContext context) async {
    final now = DateTime.now(), from = value ?? now.add(const Duration(days: 1));
    final day = await showDatePicker(context: context, initialDate: from.isBefore(now) ? now : from, firstDate: now, lastDate: now.add(const Duration(days: 90)));
    if (day == null || !context.mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(from));
    if (time != null) onChanged(DateTime(day.year, day.month, day.day, time.hour, time.minute));
  }

  @override
  Widget build(BuildContext context) => Column(
    children: [
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(tr('Programmer la mise en ligne')),
        subtitle: Text(tr('La publication reste cachée jusqu’à l’heure choisie.')),
        value: value != null,
        onChanged: (on) => onChanged(on ? DateTime.now().add(const Duration(days: 1)) : null),
      ),
      if (value case final at?)
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.schedule),
          title: Text(tr('Date et heure')),
          subtitle: Text(momentLabel(at)),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => _pick(context),
        ),
    ],
  );
}
