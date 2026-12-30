import 'package:clock/clock.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_sheet.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Asks for a time of day. Null when the person closes the sheet.
Future<TimeOfDay?> showFbTimePicker(
  BuildContext context, {
  required TimeOfDay initial,
  String? title,
  int minuteStep = 5,
}) => showFbSheet<TimeOfDay>(
  context,
  builder: (_) => _TimeSheet(initial: initial, title: title, step: minuteStep),
);

/// Asks for a day. Null when the person closes the sheet.
Future<DateTime?> showFbDatePicker(
  BuildContext context, {
  required DateTime initial,
  DateTime? first,
  DateTime? last,
  String? title,
}) => showFbSheet<DateTime>(
  context,
  builder: (_) =>
      _DateSheet(initial: initial, first: first, last: last, title: title),
);

class _TimeSheet extends StatefulWidget {
  const _TimeSheet({
    required this.initial,
    required this.title,
    required this.step,
  });

  final TimeOfDay initial;
  final String? title;
  final int step;

  @override
  State<_TimeSheet> createState() => _TimeSheetState();
}

class _TimeSheetState extends State<_TimeSheet> {
  late int _hour = widget.initial.hour;
  late int _minute =
      (widget.initial.minute / widget.step).round() * widget.step % 60;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final use24h = context.format.use24h;
    String two(int value) => value.toString().padLeft(2, '0');
    return FbSheet(
      title: widget.title ?? l10n.coreChooseTime,
      actions: [
        FbButton(
          l10n.coreDone,
          onPressed: () => Navigator.of(
            context,
          ).pop(TimeOfDay(hour: _hour, minute: _minute)),
        ),
      ],
      children: [
        FbWheels(
          wheels: [
            if (use24h)
              FbWheel(
                label: l10n.coreHour,
                count: 24,
                initial: _hour,
                text: two,
                onChanged: (value) => _hour = value,
              )
            else
              FbWheel(
                label: l10n.coreHour,
                count: 12,
                initial: _hour % 12,
                text: (value) => '${value == 0 ? 12 : value}',
                onChanged: (value) => _hour = _hour ~/ 12 * 12 + value,
              ),
            FbWheel(
              label: l10n.coreMinute,
              count: 60 ~/ widget.step,
              initial: _minute ~/ widget.step,
              text: (value) => two(value * widget.step),
              onChanged: (value) => _minute = value * widget.step,
            ),
            if (!use24h)
              FbWheel(
                label: l10n.coreAmPm,
                count: 2,
                initial: _hour ~/ 12,
                loops: false,
                text: (value) => context.format.halvesOfTheDay[value],
                onChanged: (value) => _hour = _hour % 12 + value * 12,
              ),
          ],
        ),
      ],
    );
  }
}

/// Wheels next to each other with one calm band behind the chosen line. For times,
/// durations, small numbers and a date of birth.
class FbWheels extends StatelessWidget {
  const FbWheels({required this.wheels, super.key});

  final List<FbWheel> wheels;

  @override
  Widget build(BuildContext context) {
    final line = FbWheel._lineOf(context);
    return Padding(
      padding: FbSpace.page,
      child: SizedBox(
        height: line * 4.4,
        child: Stack(
          alignment: Alignment.center,
          children: [
            Container(
              height: line,
              decoration: BoxDecoration(
                color: context.colors.ground,
                borderRadius: FbRadius.fieldAll,
              ),
            ),
            // Hours stay in front of minutes in Arabic too.
            Directionality(
              textDirection: TextDirection.ltr,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [for (final wheel in wheels) Flexible(child: wheel)],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One turning column. Use it inside [FbWheels].
class FbWheel extends StatefulWidget {
  const FbWheel({
    required this.label,
    required this.count,
    required this.initial,
    required this.text,
    required this.onChanged,
    this.loops = true,
    super.key,
  });

  /// For screen readers: "Hour".
  final String label;
  final int count;
  final int initial;
  final String Function(int value) text;
  final ValueChanged<int> onChanged;

  /// Goes on from the end to the beginning.
  final bool loops;

  static double _lineOf(BuildContext context) =>
      44 * context.textScale.clamp(1.0, 1.6);

  @override
  State<FbWheel> createState() => _FbWheelState();
}

class _FbWheelState extends State<FbWheel> {
  late int _value = widget.initial;
  late final _scroll = FixedExtentScrollController(initialItem: widget.initial);

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _step(int by) => _scroll.animateToItem(
    _scroll.selectedItem + by,
    duration: FbMotion.fast,
    curve: FbMotion.ease,
  );

  int _wrap(int value) => (value % widget.count + widget.count) % widget.count;

  @override
  Widget build(BuildContext context) {
    final style = context.type.title.tabular;
    final items = [
      for (var i = 0; i < widget.count; i++)
        Center(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              widget.text(i),
              textScaler: TextScaler.linear(context.textScale.clamp(1.0, 1.6)),
              style: style,
            ),
          ),
        ),
    ];
    return Semantics(
      label: widget.label,
      value: widget.text(_value),
      increasedValue: widget.text(_wrap(_value + 1)),
      decreasedValue: widget.text(_wrap(_value - 1)),
      onIncrease: () => _step(1),
      onDecrease: () => _step(-1),
      excludeSemantics: true,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 96),
        child: ListWheelScrollView.useDelegate(
          controller: _scroll,
          itemExtent: FbWheel._lineOf(context),
          physics: const FixedExtentScrollPhysics(),
          diameterRatio: 1.7,
          perspective: 0.002,
          overAndUnderCenterOpacity: 0.32,
          onSelectedItemChanged: (index) {
            final value = _wrap(index);
            if (value == _value) return;
            setState(() => _value = value);
            HapticFeedback.selectionClick();
            widget.onChanged(value);
          },
          childDelegate: widget.loops
              ? ListWheelChildLoopingListDelegate(children: items)
              : ListWheelChildListDelegate(children: items),
        ),
      ),
    );
  }
}

class _DateSheet extends StatefulWidget {
  const _DateSheet({
    required this.initial,
    required this.first,
    required this.last,
    required this.title,
  });

  final DateTime initial;
  final DateTime? first;
  final DateTime? last;
  final String? title;

  @override
  State<_DateSheet> createState() => _DateSheetState();
}

class _DateSheetState extends State<_DateSheet> {
  late DateTime _day = DateUtils.dateOnly(widget.initial);
  late DateTime _month = DateTime(_day.year, _day.month);

  @override
  Widget build(BuildContext context) => FbSheet(
    title: widget.title ?? context.l10n.coreChooseDate,
    actions: [
      FbButton(
        context.l10n.coreDone,
        onPressed: () => Navigator.of(context).pop(_day),
      ),
    ],
    children: [
      Padding(
        padding: const EdgeInsetsDirectional.symmetric(horizontal: 12),
        child: FbMonth(
          month: _month,
          selected: _day,
          first: widget.first,
          last: widget.last,
          onMonth: (month) => setState(() => _month = month),
          onSelected: (day) => setState(() => _day = day),
        ),
      ),
    ],
  );
}

/// One month as a grid. The chosen day is the one yellow thing, today has a ring.
class FbMonth extends StatelessWidget {
  const FbMonth({
    required this.month,
    required this.selected,
    required this.onMonth,
    required this.onSelected,
    this.first,
    this.last,
    this.marks,
    super.key,
  });

  /// Any day of the month to show.
  final DateTime month;
  final DateTime? selected;
  final ValueChanged<DateTime> onMonth;
  final ValueChanged<DateTime> onSelected;
  final DateTime? first;
  final DateTime? last;

  /// Dots below a day, three at most: the colours of the people an event is for.
  final List<Color> Function(DateTime day)? marks;

  bool _isAllowed(DateTime day) =>
      (first == null || !day.isBefore(DateUtils.dateOnly(first!))) &&
      (last == null || !day.isAfter(DateUtils.dateOnly(last!)));

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final l10n = context.l10n;
    final format = context.format;
    final start = DateTime(month.year, month.month);
    final before = DateTime(month.year, month.month, 0);
    final after = DateTime(month.year, month.month + 1);
    final days = DateUtils.getDaysInMonth(month.year, month.month);
    final lead = (start.weekday - format.firstWeekday + 7) % 7;
    final weeks = ((lead + days) / 7).ceil();
    // The 1st of January 2024 was a Monday.
    String weekday(int column) => format.shortWeekday(
      DateTime(2024, 1, 1 + (format.firstWeekday - 1 + column) % 7),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          children: [
            FbIconButton(
              FbIcons.caretLeft,
              label: l10n.corePreviousMonth,
              onPressed: _isAllowed(before) ? () => onMonth(before) : null,
            ),
            Expanded(
              child: Text(
                format.sentence(format.month(start)),
                textAlign: TextAlign.center,
                style: t.label,
              ),
            ),
            FbIconButton(
              FbIcons.caretRight,
              label: l10n.coreNextMonth,
              onPressed: _isAllowed(after) ? () => onMonth(after) : null,
            ),
          ],
        ),
        ExcludeSemantics(
          child: Row(
            children: [
              for (var column = 0; column < 7; column++)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        weekday(column),
                        style: t.caption.tinted(c.inkSoft),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
        for (var week = 0; week < weeks; week++)
          Row(
            children: [
              for (var column = 0; column < 7; column++)
                Expanded(
                  child: _day(context, start, week * 7 + column - lead, days),
                ),
            ],
          ),
      ],
    );
  }

  Widget _day(BuildContext context, DateTime start, int index, int days) {
    if (index < 0 || index >= days) return const SizedBox(height: 48);
    final day = DateTime(start.year, start.month, index + 1);
    final allowed = _isAllowed(day);
    return _Day(
      day: day,
      isSelected: DateUtils.isSameDay(day, selected),
      isToday: DateUtils.isSameDay(day, clock.now()),
      marks: marks?.call(day) ?? const [],
      onTap: allowed ? () => onSelected(day) : null,
    );
  }
}

class _Day extends StatelessWidget {
  const _Day({
    required this.day,
    required this.isSelected,
    required this.isToday,
    required this.marks,
    required this.onTap,
  });

  final DateTime day;
  final bool isSelected;
  final bool isToday;
  final List<Color> marks;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = isSelected
        ? c.onSun
        : onTap == null
        ? c.inkSoft.withValues(alpha: 0.5)
        : c.ink;
    return Semantics(
      button: true,
      selected: isSelected,
      enabled: onTap != null,
      label: context.format.longDay(day),
      excludeSemantics: true,
      onTap: onTap,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: SizedBox(
          height: 48,
          child: Stack(
            alignment: Alignment.center,
            children: [
              AnimatedContainer(
                duration: FbMotion.fast,
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: isSelected ? c.sun : c.sun.withValues(alpha: 0),
                  border: isToday && !isSelected
                      ? Border.all(color: c.ink, width: 1.5)
                      : null,
                ),
              ),
              Text(
                '${day.day}',
                textScaler: TextScaler.linear(
                  context.textScale.clamp(1.0, 1.3),
                ),
                style: context.type.body
                    .copyWith(
                      color: color,
                      fontWeight: isSelected || isToday
                          ? FontWeight.w600
                          : FontWeight.w400,
                    )
                    .tabular,
              ),
              if (marks.isNotEmpty)
                Positioned(
                  bottom: 0,
                  child: Row(
                    spacing: 3,
                    children: [
                      for (final mark in marks.take(3))
                        Container(
                          width: 5,
                          height: 5,
                          decoration: BoxDecoration(
                            color: mark,
                            shape: BoxShape.circle,
                          ),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
