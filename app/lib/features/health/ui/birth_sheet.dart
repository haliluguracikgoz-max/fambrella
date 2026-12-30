import 'dart:math' as math;

import 'package:fambrella/domain/health/health.dart';
import 'package:fambrella/features/health/ui/card_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The date of birth on three wheels: a calendar would need forty years of swiping.
class BirthSheet extends StatefulWidget {
  const BirthSheet(this.person, this.card, {super.key});

  final Member person;
  final HealthCard card;

  @override
  State<BirthSheet> createState() => _BirthSheetState();
}

class _BirthSheetState extends State<BirthSheet> {
  /// Nobody here is younger, see docs/PLAY.md 6.16.
  static const _youngest = 13;
  static const _oldest = 120;

  late final DateTime _today = context.format.now;
  late final int _firstYear = _today.year - _oldest;

  /// Near the age of most people of this role, so that nobody has to turn far.
  late final DateTime _start =
      widget.card.birthDate ??
      DateTime(
        _today.year -
            switch (widget.person.role) {
              Role.elder => 72,
              Role.child => 15,
              _ => 42,
            },
      );
  late int _year = _start.year;
  late int _month = _start.month;
  late int _day = _start.day;

  /// The wheels have to stand somewhere. That is no date yet.
  late bool _isChosen = widget.card.birthDate != null;

  /// June 31 is June 30, and what is too late is the last day that is not.
  DateTime get _born {
    final born = _dayOf(_year, _month, _day);
    final latest = _dayOf(_today.year - _youngest, _today.month, _today.day);
    return born.isAfter(latest) ? latest : born;
  }

  static DateTime _dayOf(int year, int month, int day) => DateTime(
    year,
    month,
    math.min(day, DateUtils.getDaysInMonth(year, month)),
  );

  void _turn(VoidCallback change) => setState(() {
    change();
    _isChosen = true;
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final born = _born;
    final day = FbWheel(
      label: l10n.healthDay,
      count: 31,
      initial: _start.day - 1,
      text: (value) => '${value + 1}',
      onChanged: (value) => _turn(() => _day = value + 1),
    );
    final month = FbWheel(
      label: l10n.healthMonth,
      count: 12,
      initial: _start.month - 1,
      text: (value) => format.shortMonth(DateTime(2024, value + 1)),
      onChanged: (value) => _turn(() => _month = value + 1),
    );
    final year = FbWheel(
      label: l10n.healthYear,
      count: _oldest - _youngest + 1,
      initial: _start.year - _firstYear,
      loops: false,
      text: (value) => '${_firstYear + value}',
      onChanged: (value) => _turn(() => _year = _firstYear + value),
    );
    final inOrder = [
      if (format.hasMonthFirst) ...[month, day] else ...[day, month],
      year,
    ];
    return CardSheet(
      memberId: widget.person.id,
      title: l10n.healthBirth,
      save: _isChosen ? (card) => card.change(birthDate: () => born) : null,
      remove: widget.card.birthDate == null
          ? null
          : (card) => card.change(birthDate: () => null),
      children: [
        FbWheels(
          // They always stand from left to right.
          wheels: Directionality.of(context) == TextDirection.rtl
              ? inOrder.reversed.toList()
              : inOrder,
        ),
        const SizedBox(height: 12),
        Padding(
          padding: FbSpace.page,
          child: Semantics(
            liveRegion: true,
            child: Text(
              _isChosen
                  ? l10n.healthBorn(
                      date: format.fullDate(born),
                      age: l10n.healthYears(n: ageOn(_today, born: born)),
                    )
                  : ' ',
              textAlign: TextAlign.center,
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
        ),
      ],
    );
  }
}
