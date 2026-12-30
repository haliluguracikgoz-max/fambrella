import 'dart:math' as math;

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The names above a month: "Pzt", or all seven as one letter as soon as two of them
/// would run into each other in the text size of the phone. The days say theirs
/// themselves.
class WeekdayNames extends StatelessWidget {
  const WeekdayNames(this.days, {super.key});

  /// Seven days, in the order of the columns.
  final List<DateTime> days;

  static const _gap = 6.0;

  @override
  Widget build(BuildContext context) {
    final style = context.type.caption.tinted(context.colors.inkSoft);
    final names = days.map(context.format.shortWeekday).toList();
    final letters = MaterialLocalizations.of(context).narrowWeekdays;
    return ExcludeSemantics(
      child: LayoutBuilder(
        builder: (context, space) {
          final column = space.maxWidth / days.length;
          final fits = _roomFor(context, names, style) <= column;
          return Row(
            children: [
              for (final (i, day) in days.indexed)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(
                      fits ? names[i] : letters[day.weekday % 7],
                      style: style,
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }

  /// How wide a column has to be, so that there is a gap between any two neighbours.
  static double _roomFor(
    BuildContext context,
    List<String> names,
    TextStyle style,
  ) {
    final painter = TextPainter(
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    );
    var room = 0.0;
    double? before;
    for (final name in names) {
      painter
        ..text = TextSpan(text: name, style: style)
        ..layout();
      final width = painter.width;
      room = math.max(room, ((before ?? 0) + width) / 2 + _gap);
      before = width;
    }
    painter.dispose();
    return room;
  }
}
