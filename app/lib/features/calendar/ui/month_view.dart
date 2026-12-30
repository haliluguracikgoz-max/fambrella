import 'dart:math' as math;

import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A month that breathes: numbers, and below them a small mark for everybody who has
/// something that day. The last week is always whole, because at the end of a month
/// one looks at the next days.
class MonthView extends StatelessWidget {
  const MonthView({
    required this.month,
    required this.today,
    required this.selected,
    required this.marksOf,
    required this.countOf,
    required this.onSelected,
    super.key,
  });

  /// Its first day.
  final DateTime month;
  final DateTime today;
  final DateTime? selected;

  /// The colours of a day, three at most.
  final List<Color> Function(DateTime day) marksOf;

  /// How many things happen that day, for screen readers.
  final int Function(DateTime day) countOf;
  final ValueChanged<DateTime> onSelected;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    final lead = (month.weekday - format.firstWeekday + 7) % 7;
    final days = DateTime(month.year, month.month + 1, 0).day;
    final weeks = ((lead + days) / 7).ceil();
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      child: Column(
        children: [
          ExcludeSemantics(
            child: Row(
              children: [
                for (var column = 0; column < 7; column++)
                  Expanded(child: _WeekdayName(addDays(month, column - lead))),
              ],
            ),
          ),
          for (var week = 0; week < weeks; week++)
            Row(
              children: [
                for (var column = 0; column < 7; column++)
                  Expanded(child: _day(week * 7 + column - lead)),
              ],
            ),
        ],
      ),
    );
  }

  Widget _day(int index) {
    if (index < 0) return const SizedBox();
    final day = addDays(month, index);
    return _Day(
      day: day,
      marks: marksOf(day),
      count: countOf(day),
      isToday: day == today,
      isSelected: day == selected,
      isOver: day.isBefore(today),
      onTap: () => onSelected(day),
    );
  }
}

class _WeekdayName extends StatelessWidget {
  const _WeekdayName(this.day);

  final DateTime day;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 8),
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(
        context.format.shortWeekday(day),
        style: context.type.caption.tinted(context.colors.inkSoft),
      ),
    ),
  );
}

class _Day extends StatelessWidget {
  const _Day({
    required this.day,
    required this.marks,
    required this.count,
    required this.isToday,
    required this.isSelected,
    required this.isOver,
    required this.onTap,
  });

  final DateTime day;
  final List<Color> marks;
  final int count;
  final bool isToday;
  final bool isSelected;
  final bool isOver;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // The circle grows with the text, as far as seven of them fit.
    final disc = math.min(48, 40 * context.textScale).toDouble();
    final isStrong = isSelected || isToday;
    final color = isSelected
        ? c.onSun
        : isOver
        ? c.inkSoft
        : c.ink;
    return Semantics(
      button: true,
      selected: isSelected,
      label: count == 0
          ? context.format.longDay(day)
          : context.l10n.calendarDayWith(
              day: context.format.longDay(day),
              n: count,
            ),
      child: InkResponse(
        onTap: onTap,
        radius: disc / 2 + 4,
        child: ExcludeSemantics(
          child: SizedBox(
            height: disc + 8,
            child: Center(
              child: AnimatedContainer(
                duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
                width: disc,
                height: disc,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: isSelected ? c.sun : c.sun.withValues(alpha: 0),
                  border: Border.all(
                    width: 1.5,
                    color: isToday && !isSelected
                        ? c.ink
                        : c.ink.withValues(alpha: 0),
                  ),
                ),
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    Padding(
                      // Alone in its circle, the number stands in the middle.
                      padding: EdgeInsets.only(
                        bottom: isStrong && marks.isEmpty ? 0 : 6,
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          context.format.number(day.day),
                          style: context.type.body.tabular
                              .tinted(color)
                              .copyWith(
                                fontWeight: isStrong ? FontWeight.w600 : null,
                              ),
                        ),
                      ),
                    ),
                    Positioned(
                      top: disc * 0.675 - 1.5,
                      child: Row(
                        spacing: 2,
                        children: [
                          for (final mark in marks)
                            DecoratedBox(
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: isSelected ? c.onSun : mark,
                              ),
                              child: const SizedBox.square(dimension: 6),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
