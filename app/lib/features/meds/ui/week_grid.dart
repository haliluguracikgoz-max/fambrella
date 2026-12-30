import 'package:collection/collection.dart';
import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/ui/dose_sign.dart';
import 'package:fambrella/features/meds/ui/meds_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Seven days side by side: a line for every time of every medicine, a sign for every
/// dose.
class WeekGrid extends StatelessWidget {
  const WeekGrid({
    required this.days,
    required this.today,
    required this.doses,
    required this.onTap,
    super.key,
  });

  final List<DateTime> days;
  final DateTime today;
  final List<Dose> doses;
  final ValueChanged<Dose> onTap;

  static const _line = 40.0;

  /// The signs are centred in their columns. The columns reach this far into the
  /// margin, so that the last sign ends on it.
  static const _over = 8.0;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    final c = context.colors;
    final words = MedsWords.of(context);
    return MediaQuery.withClampedTextScaling(
      // The names of the days have to fit side by side.
      maxScaleFactor: 1.3,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ExcludeSemantics(
            child: _Line(
              start: const SizedBox.shrink(),
              cells: [
                for (final day in days) _DayName(day, isToday: day == today),
              ],
            ),
          ),
          for (final med in _byMed()) ...[
            const SizedBox(height: 16),
            Padding(
              padding: FbSpace.page,
              child: Text(
                words.own(med.first.name),
                style: t.body.tinted(c.ink),
              ),
            ),
            for (final time in _times(med))
              _Line(
                height: _line,
                start: Text(
                  words.clock(time),
                  style: t.body.tabular.tinted(c.inkSoft),
                ),
                cells: [
                  for (final day in days)
                    switch (med.firstWhereOrNull(
                      (dose) => dose.day == day && dose.time == time,
                    )) {
                      final dose? => _Cell(dose, onTap: () => onTap(dose)),
                      null => const SizedBox.shrink(),
                    },
                ],
              ),
          ],
        ],
      ),
    );
  }

  /// What is taken first in the day stands first.
  List<List<Dose>> _byMed() =>
      groupBy(doses, (dose) => dose.medId).values.toList().sorted((a, b) {
        final byTime = _times(a).first.compareTo(_times(b).first);
        return byTime != 0 ? byTime : a.first.name.compareTo(b.first.name);
      });

  static List<TimeOfDay> _times(List<Dose> doses) =>
      {for (final dose in doses) dose.time}.toList()
        ..sort((a, b) => a.compareTo(b));
}

class _Line extends StatelessWidget {
  const _Line({required this.start, required this.cells, this.height});

  final Widget start;
  final List<Widget> cells;
  final double? height;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.only(
      start: FbSpace.margin,
      end: FbSpace.margin - WeekGrid._over,
    ),
    child: SizedBox(
      height: height,
      child: Row(
        children: [
          SizedBox(
            width: FbTimeRow.columnOf(context) + 12,
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              heightFactor: 1,
              child: FittedBox(fit: BoxFit.scaleDown, child: start),
            ),
          ),
          for (final cell in cells) Expanded(child: Center(child: cell)),
        ],
      ),
    ),
  );
}

class _DayName extends StatelessWidget {
  const _DayName(this.day, {required this.isToday});

  final DateTime day;
  final bool isToday;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final caption = context.type.caption.tabular;
    final style = isToday
        ? caption.tinted(c.ink).copyWith(fontWeight: FontWeight.w600)
        : caption.tinted(c.inkSoft);
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 15 / 13,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(MedsWords.of(context).narrowWeekday(day), style: style),
          ),
          Text('${day.day}', style: style),
        ],
      ),
    );
  }
}

class _Cell extends StatelessWidget {
  const _Cell(this.dose, {required this.onTap});

  final Dose dose;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final words = MedsWords.of(context);
    return Semantics(
      button: true,
      label: '${words.doseOf(dose)}: ${words.state(dose)}',
      child: FbTap(
        onTap: onTap,
        shape: const CircleBorder(),
        child: SizedBox(
          width: double.infinity,
          height: WeekGrid._line,
          child: Center(child: DoseSign(dose.state)),
        ),
      ),
    );
  }
}
