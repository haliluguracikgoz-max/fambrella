import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The days that are kept of somebody, today first.
class DayChips extends ConsumerWidget {
  const DayChips({
    required this.memberId,
    required this.chosen,
    required this.onChosen,
    super.key,
  });

  final String memberId;
  final DateTime chosen;
  final ValueChanged<DateTime> onChosen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final today = ref.watch(dayProvider);
    final read = ref.watch(historyProvider((memberId: memberId, day: today)));
    final first = read.valueOrNull?.value.availableFrom ?? today;
    final days = [
      for (
        var day = today;
        !day.isBefore(first);
        day = DateTime(day.year, day.month, day.day - 1)
      )
        day,
    ];
    final format = context.format;
    return FbChipRow(
      chosen: days.indexOf(chosen),
      children: [
        for (final (i, day) in days.indexed)
          _Day(
            day,
            label: format.sentence(
              i < 2
                  ? format.day(day)
                  : '${_weekday(format, day)}\u00A0${day.day}',
            ),
            isChosen: day == chosen,
            onTap: () => onChosen(day),
          ),
      ],
    );
  }
}

/// One letter, as above an Arabic calendar, says nothing beside a number: "ث 23".
String _weekday(FbFormat format, DateTime day) =>
    format.language == FbLanguage.ar
    ? format.weekday(day)
    : format.shortWeekday(day);

class _Day extends StatelessWidget {
  const _Day(
    this.day, {
    required this.label,
    required this.isChosen,
    required this.onTap,
  });

  final DateTime day;
  final String label;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: isChosen,
    label: context.format.day(day),
    excludeSemantics: true,
    onTap: onTap,
    child: FbChip(label: label, selected: isChosen, onTap: onTap),
  );
}
