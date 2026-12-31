import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:flutter/material.dart';

/// The names above a month: "Pzt", or all seven as one letter as soon as one of them does
/// not fit in the text size of the phone. The days say theirs themselves.
class WeekdayNames extends StatelessWidget {
  const WeekdayNames(this.days, {super.key});

  /// Seven days, in the order of the columns.
  final List<DateTime> days;

  static const _gap = 6.0;

  @override
  Widget build(BuildContext context) {
    final style = context.type.caption.tinted(context.colors.inkSoft);
    final names = days.map(context.format.columnWeekday).toList();
    final letters = MaterialLocalizations.of(context).narrowWeekdays;
    final widest = _widestOf(context, names, style);
    return ExcludeSemantics(
      child: LayoutBuilder(
        builder: (context, space) {
          final fits = widest + _gap <= space.maxWidth / days.length;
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

  static double _widestOf(
    BuildContext context,
    List<String> names,
    TextStyle style,
  ) {
    final painter = TextPainter(
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
      // The widest line of a text with one name in each is the widest name.
      text: TextSpan(text: names.join('\n'), style: style),
    )..layout();
    final width = painter.width;
    painter.dispose();
    return width;
  }
}
