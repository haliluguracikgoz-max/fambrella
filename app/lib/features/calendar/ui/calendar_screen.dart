import 'dart:async';

import 'package:fambrella/features/calendar/data/calendar_providers.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/features/calendar/ui/agenda.dart';
import 'package:fambrella/features/calendar/ui/month_view.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The month, below it the chosen day and what comes after it.
class CalendarScreen extends ConsumerStatefulWidget {
  const CalendarScreen({this.day, super.key});

  /// The day to begin with, otherwise today.
  final DateTime? day;

  @override
  ConsumerState<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends ConsumerState<CalendarScreen> {
  late DateTime? _selected = widget.day ?? ref.read(dayProvider);
  late DateTime _month = monthOf(_selected!);

  void _show(DateTime day) => setState(() {
    _selected = day;
    _month = monthOf(day);
  });

  /// Another month begins without a chosen day, only this one with today.
  void _turn(int months) {
    final month = DateTime(_month.year, _month.month + months);
    final today = ref.read(dayProvider);
    setState(() {
      _month = month;
      _selected = month == monthOf(today) ? today : null;
    });
  }

  Future<void> _add() async {
    final today = ref.read(dayProvider);
    final day = _selected ?? (_month.isAfter(today) ? _month : today);
    final added = await context.push<DateTime>(
      '/calendar/new?day=${dayToJson(day)}',
    );
    if (added != null && mounted) _show(added);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final today = ref.watch(dayProvider);
    final events = ref.watch(eventsProvider(_month));
    final known = events.hasError ? null : events.valueOrNull?.value;
    return FbPage(
      onRefresh: () => ref.read(eventsProvider(_month).notifier).refresh(),
      actions: [
        if (_month != monthOf(today))
          FbButton.quiet(
            format.sentence(l10n.coreToday),
            dense: true,
            onPressed: () => _show(today),
          ),
        FbIconButton(FbIcons.plus, label: l10n.calendarNew, onPressed: _add),
      ],
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _MonthTitle(format.sentence(format.month(_month)), onTurn: _turn),
          GestureDetector(
            onHorizontalDragEnd: (drag) {
              final speed = drag.primaryVelocity ?? 0;
              if (speed.abs() < 200) return;
              final isForward =
                  (speed < 0) ==
                  (Directionality.of(context) == TextDirection.ltr);
              _turn(isForward ? 1 : -1);
            },
            child: AnimatedSize(
              duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
              curve: FbMotion.ease,
              alignment: Alignment.topCenter,
              child: AnimatedSwitcher(
                duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
                layoutBuilder: (now, before) => Stack(
                  children: [
                    for (final month in before)
                      Positioned(top: 0, left: 0, right: 0, child: month),
                    ?now,
                  ],
                ),
                child: MonthView(
                  key: ValueKey(_month),
                  month: _month,
                  today: today,
                  selected: _selected,
                  marksOf: (day) => _marksOf(eventsOn(known ?? const [], day)),
                  countOf: (day) => eventsOn(known ?? const [], day).length,
                  onSelected: (day) => setState(() => _selected = day),
                ),
              ),
            ),
          ),
          // The month is the title of this page, whatever is said below it.
          FbTitleAbove(
            isThere: true,
            child: FbData(
              value: events,
              onRetry: () => ref.invalidate(eventsProvider(_month)),
              skeleton: const Padding(
                padding: EdgeInsets.only(top: 20),
                child: FbSkeletonRows(count: 2, avatar: false),
              ),
              builder: (context, events) => Agenda(days: _daysOf(events)),
            ),
          ),
        ],
      ),
    );
  }

  /// The chosen day, also when it is free, and what comes in the 31 days after it. A
  /// month without a chosen day is told from its beginning to its end, and has no days
  /// at all when it is free.
  List<({DateTime day, List<FamilyEvent> events})> _daysOf(
    List<FamilyEvent> events,
  ) {
    final selected = _selected;
    final from = selected ?? addDays(_month, -1);
    final until = selected == null
        ? DateTime(_month.year, _month.month + 1, 0)
        : lastDayKnownTo(_month, selected);
    final after = eventsAfter(events, from, until: until);
    return [
      if (selected != null) (day: selected, events: eventsOn(events, selected)),
      for (final MapEntry(key: day, value: events) in after.entries)
        (day: day, events: events),
    ];
  }

  /// The colours of the people who have something. What is for everybody has one in ink.
  List<Color> _marksOf(List<FamilyEvent> events) {
    final colors = context.colors;
    final family = ref.watch(familyNowProvider);
    if (family == null) return const [];
    final everybody = family.active.map((member) => member.id).toSet();
    return {
      for (final event in events)
        if (event.memberIds.isEmpty ||
            everybody.length > 2 &&
                everybody.difference(event.memberIds.toSet()).isEmpty)
          colors.ink
        else
          for (final member in family.meLast)
            if (event.memberIds.contains(member.id))
              colors.tint(member.colorIndex),
    }.take(3).toList();
  }
}

/// The month stands where other pages have their title. The arrows on its line are
/// higher than the line itself, which nobody should see.
class _MonthTitle extends StatelessWidget {
  const _MonthTitle(this.month, {required this.onTurn});

  final String month;

  /// How many months further.
  final ValueChanged<int> onTurn;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final style = context.type.title;
    final line =
        MediaQuery.textScalerOf(context).scale(style.fontSize!) * style.height!;
    const above = 4.0;
    const end = 4.0;
    return Stack(
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(
            FbSpace.margin,
            above,
            end + 2 * FbSize.touch,
            6,
          ),
          child: Semantics(liveRegion: true, child: FbTitle(month)),
        ),
        PositionedDirectional(
          top: above + (line - FbSize.touch) / 2,
          end: end,
          child: Row(
            children: [
              FbIconButton(
                FbIcons.caretLeft,
                label: l10n.corePreviousMonth,
                onPressed: () => onTurn(-1),
              ),
              FbIconButton(
                FbIcons.caretRight,
                label: l10n.coreNextMonth,
                onPressed: () => onTurn(1),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
