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
    final family = ref.watch(familyNowProvider);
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
                  : '${format.shortWeekday(day)}\u00A0${day.day}',
            ),
            isChosen: day == chosen,
            onTap: () => onChosen(day),
          ),
        if (family != null && _offersMore(family))
          FbTap(
            onTap: () => context.push(Links.plan),
            borderRadius: FbRadius.fieldAll,
            child: SizedBox(
              height: FbSize.touch,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Center(
                  child: Text(
                    context.l10n.historyPlus,
                    style: context.type.label.tinted(context.colors.inkSoft),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  /// Nobody of 13 to 17 is offered anything to buy.
  static bool _offersMore(FamilyState family) =>
      FbBuild.plus &&
      family.plan == FamilyPlan.free &&
      family.me.role != Role.child;
}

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
