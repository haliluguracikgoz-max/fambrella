import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/meds/ui/count_field.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// On which days, from when and until when.
@immutable
class MedDates {
  const MedDates(this.days, {this.start, this.end});

  final MedDays days;

  /// Null: from today on.
  final DateTime? start;

  /// Null: for good.
  final DateTime? end;
}

Future<MedDates?> showDaysSheet(
  BuildContext context, {
  required MedDates dates,
  required DateTime today,
}) => showFbSheet<MedDates>(
  context,
  builder: (_) => _DaysSheet(dates, today: today),
);

enum _Kind { everyDay, weekdays, everyFew }

class _DaysSheet extends StatefulWidget {
  const _DaysSheet(this.dates, {required this.today});

  final MedDates dates;
  final DateTime today;

  @override
  State<_DaysSheet> createState() => _DaysSheetState();
}

class _DaysSheetState extends State<_DaysSheet> {
  late _Kind _kind = switch (widget.dates.days) {
    EveryDay() => _Kind.everyDay,
    ChosenWeekdays() => _Kind.weekdays,
    EveryFewDays() => _Kind.everyFew,
  };
  late Set<int> _weekdays = switch (widget.dates.days) {
    ChosenWeekdays(:final list) => list,
    _ => {widget.today.weekday},
  };
  late double? _n = switch (widget.dates.days) {
    EveryFewDays(:final n) => n.toDouble(),
    _ => 2,
  };
  late DateTime? _start = widget.dates.start;
  late DateTime? _end = widget.dates.end;

  DateTime get _first => _start ?? widget.today;

  MedDates? get _dates {
    final days = switch (_kind) {
      _Kind.everyDay => const EveryDay(),
      _Kind.weekdays => _weekdays.isEmpty ? null : ChosenWeekdays(_weekdays),
      _Kind.everyFew =>
        _n == null
            ? null
            : EveryFewDays(
                _n!.toInt(),
                // What was counted before goes on as it was.
                from: switch (widget.dates.days) {
                  EveryFewDays(:final from) when _start == widget.dates.start =>
                    from,
                  _ => _first,
                },
              ),
    };
    return days == null ? null : MedDates(days, start: _start, end: _end);
  }

  Future<void> _chooseStart() async {
    final day = await showFbDatePicker(
      context,
      title: context.l10n.medsFirstDay,
      initial: _first,
      first: _first.isBefore(widget.today) ? _first : widget.today,
    );
    if (day == null) return;
    setState(() {
      _start = day;
      if (_end?.isBefore(day) ?? false) _end = null;
    });
  }

  Future<void> _chooseEnd() async {
    final day = await showFbDatePicker(
      context,
      title: context.l10n.medsLastDay,
      initial: _end ?? _first.add(const Duration(days: 6)),
      first: _first,
    );
    if (day != null) setState(() => _end = day);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final words = MedsWords.of(context);
    final dates = _dates;
    final end = _end;
    Widget choice(_Kind kind, String title) => FbChoiceRow(
      title: title,
      selected: kind == _kind,
      onTap: () => setState(() => _kind = kind),
    );
    return FbSheet(
      title: l10n.medsWhichDays,
      actions: [
        FbButton(
          l10n.coreDone,
          onPressed: dates == null
              ? null
              : () => Navigator.of(context).pop(dates),
        ),
      ],
      children: [
        choice(_Kind.everyDay, l10n.medsEveryDay),
        choice(_Kind.weekdays, l10n.medsCertainDays),
        if (_kind == _Kind.weekdays)
          Padding(
            padding: FbSpace.page.copyWith(top: 4, bottom: 4),
            child: _Weekdays(
              chosen: _weekdays,
              onChanged: (days) => setState(() => _weekdays = days),
            ),
          ),
        choice(
          _Kind.everyFew,
          _kind == _Kind.everyFew && _n != null
              ? l10n.medsEveryNDays(n: _n!.toInt())
              : l10n.medsEveryFewDays,
        ),
        if (_kind == _Kind.everyFew)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: CountField(
              label: l10n.medsEveryFewDays,
              value: _n,
              min: 2,
              max: 90,
              onChanged: (n) => setState(() => _n = n),
            ),
          ),
        const SizedBox(height: 16),
        FbRow(
          title: l10n.medsFirstDay,
          value: _first == widget.today
              ? context.format.sentence(l10n.coreToday)
              : words.date(_first),
          onTap: () => unawaited(_chooseStart()),
        ),
        const FbHairline(indent: FbSpace.margin),
        FbRow(
          title: l10n.medsLastDay,
          value: end == null ? l10n.medsNoEnd : words.date(end),
          onTap: () => unawaited(_chooseEnd()),
          trailing: end == null
              ? null
              : FbIconButton(
                  FbIcons.x,
                  label: l10n.medsNoEnd,
                  onPressed: () => setState(() => _end = null),
                ),
        ),
      ],
    );
  }
}

/// The seven days as one week, from margin to margin. With large letters four and three.
class _Weekdays extends StatelessWidget {
  const _Weekdays({required this.chosen, required this.onChanged});

  final Set<int> chosen;
  final ValueChanged<Set<int>> onChanged;

  static const _large = 64.0;

  @override
  Widget build(BuildContext context) {
    final isLarge = context.textScale > 1.15;
    final size = isLarge ? _large : 40.0;
    final days = [
      for (final day in MedsWords.of(context).weekdays)
        _Weekday(
          day,
          size: size,
          isChosen: chosen.contains(day),
          onTap: () => onChanged(
            chosen.contains(day)
                ? ({...chosen}..remove(day))
                : {...chosen, day},
          ),
        ),
    ];
    Widget row(List<Widget> children) => Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: children,
    );
    if (!isLarge) return row(days);
    return Column(
      spacing: 4,
      children: [
        row(days.sublist(0, 4)),
        // The three stand below the first three.
        row([...days.sublist(4), const SizedBox.square(dimension: _large)]),
      ],
    );
  }
}

class _Weekday extends StatelessWidget {
  const _Weekday(
    this.day, {
    required this.size,
    required this.isChosen,
    required this.onTap,
  });

  /// 1 is Monday.
  final int day;
  final double size;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final words = MedsWords.of(context);
    // The 1st of January 2024 was a Monday.
    final date = DateTime(2024, 1, day);
    return Semantics(
      button: true,
      selected: isChosen,
      label: words.longWeekday(date),
      excludeSemantics: true,
      onTap: onTap,
      // 40 to look at is 48 to hit.
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: FbTap(
            onTap: onTap,
            shape: CircleBorder(
              side: isChosen ? BorderSide.none : BorderSide(color: c.line),
            ),
            color: isChosen ? c.action : c.card,
            child: SizedBox.square(
              dimension: size,
              child: Center(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Text(
                      words.narrowWeekday(date),
                      style: context.type.caption
                          .tinted(isChosen ? c.onAction : c.ink)
                          .copyWith(fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
