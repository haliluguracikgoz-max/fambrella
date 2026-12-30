import 'package:fambrella/features/meds/data/dose.dart';
import 'package:fambrella/features/meds/data/med.dart';
import 'package:fambrella/features/meds/data/person_meds.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// What the pages say about medicines. Titles and lines are the first sentence that is
/// true, and every page takes them from here.
class MedsWords {
  MedsWords(this._l10n, this._format);

  factory MedsWords.of(BuildContext context) =>
      MedsWords(context.l10n, context.format);

  final L10n _l10n;
  final FbFormat _format;

  /// The title of one's own page.
  String mine(PersonMeds meds) {
    if (meds.due != null) return _l10n.medsDue;
    if (meds.missed case final missed?) {
      final time = _format.clock(missed.onTheirClock);
      return missed.day == meds.today
          ? _l10n.medsWaits(time: time)
          : _l10n.medsWaitsYesterday(time: time);
    }
    return _ahead(meds) ?? _l10n.medsTitle;
  }

  /// One line about somebody else.
  String theirs(PersonMeds meds) {
    if (meds.missed case final missed?) {
      final time = _format.clock(missed.onTheirClock);
      return missed.day == meds.today
          ? _l10n.medsOtherMissed(time: time)
          : _l10n.medsOtherMissedYesterday(time: time);
    }
    if (meds.due case final due?) {
      return _l10n.medsOtherDue(time: _format.clock(due.onTheirClock));
    }
    if (meds.meds.isEmpty) return _l10n.medsNone;
    if (meds.meds.every((med) => med.isWaiting)) return _l10n.medsWaitingForYes;
    final PersonMeds(:lastTaken, :next, :today) = meds;
    if (lastTaken != null && next != null && next.day == today) {
      return _l10n.medsOtherTakenNextAt(
        time: _format.clock(lastTaken.onTheirClock),
        next: _format.clock(next.onTheirClock),
      );
    }
    return _ahead(meds) ?? _l10n.medsTitle;
  }

  String? _ahead(PersonMeds meds) {
    final PersonMeds(:next, :today) = meds;
    if (next != null && next.day == today) {
      return _l10n.medsNextAt(time: _format.clock(next.onTheirClock));
    }
    if (meds.on(today).isNotEmpty) return _l10n.medsDoneToday;
    if (next == null) return null;
    return _l10n.medsNextOn(when: when(next.onTheirClock, today));
  }

  /// What is taken at one time: the title of its entry, and the line below.
  (String, String) entry(List<Dose> doses) {
    final names = [for (final dose in doses) dose.name];
    return switch (doses) {
      [final one] => (one.name, amount(one.amount, one.note)),
      [final a, final b] => (
        _format.names(names),
        a.amount == b.amount
            ? _l10n.medsEach(amount: a.amount)
            : '${a.amount}, ${b.amount}',
      ),
      _ => (
        _l10n.medsSeveral(n: doses.length),
        _format.names(names, max: names.length),
      ),
    };
  }

  /// "1 kapsül, tok karnına"
  String amount(String amount, String? note) => note == null
      ? amount
      : _l10n.medsAmountAndNote(amount: amount, note: note);

  /// How long a medicine lasts, and whether it is time for a new box. Null when nobody
  /// counts the box and there is no last day.
  (String, {bool isLow})? lasts(PersonMeds meds, Med med) {
    final days = meds.daysLeft(med);
    if (days == null) {
      final end = med.endDate;
      if (end == null) return null;
      return (_l10n.medsLastDayOn(date: date(end)), isLow: false);
    }
    final text = days > 0
        ? _l10n.medsLasts(n: days)
        : med.stock!.left > 0
        ? _l10n.medsRunsOutToday
        : _l10n.medsBoxEmpty;
    return (text, isLow: days <= med.stock!.warnDays);
  }

  /// How the last seven days went, or null when there was nothing to take.
  String? week(DoseCount count) {
    if (count.isEmpty) return null;
    if (count.missed > 0) return _l10n.medsWeekMissed(n: count.missed);
    if (count.skipped > 0) return _l10n.medsWeekSkipped(n: count.skipped);
    return _l10n.medsWeekAllTaken;
  }

  /// The same for an earlier week: "16–22 Aralık: hepsi alındı".
  String earlierWeek(DoseCount count, DateTime from, DateTime to) {
    final range = _range(from, to);
    if (count.isEmpty) return _l10n.medsRangeEmpty(range: range);
    if (count.missed > 0) {
      return _l10n.medsRangeMissed(range: range, n: count.missed);
    }
    if (count.skipped > 0) {
      return _l10n.medsRangeSkipped(range: range, n: count.skipped);
    }
    return _l10n.medsRangeAllTaken(range: range);
  }

  /// "Her gün", "Pzt, Çar", "Gün aşırı"
  String days(MedDays days) => switch (days) {
    EveryDay() => _l10n.medsEveryDay,
    ChosenWeekdays(:final list) when _is(list, const {1, 2, 3, 4, 5}) =>
      _l10n.medsWeekdays,
    ChosenWeekdays(:final list) when _is(list, const {6, 7}) =>
      _l10n.medsWeekends,
    ChosenWeekdays(:final list) => _format.names([
      for (final day in weekdays)
        if (list.contains(day)) weekday(day),
    ], max: 7),
    EveryFewDays(:final n) => _l10n.medsEveryNDays(n: n),
  };

  static bool _is(Set<int> a, Set<int> b) =>
      a.length == b.length && a.containsAll(b);

  /// The days of the week in the order of the language, 1 is Monday.
  List<int> get weekdays => [
    for (var i = 0; i < 7; i++) (_format.firstWeekday - 1 + i) % 7 + 1,
  ];

  /// "Pzt". The 1st of January 2024 was a Monday.
  String weekday(int day) => _format.shortWeekday(DateTime(2024, 1, day));

  String clock(TimeOfDay time) =>
      _format.clock(DateTime(2024, 1, 1, time.hour, time.minute));

  /// "yarın 09:00", "3 Ocak 09:00". [today] is the day it is where the person is.
  String when(DateTime time, DateTime today) {
    final clock = _format.clock(time);
    final day = switch (daysBetween(today, time)) {
      0 => null,
      -1 => _l10n.coreYesterday,
      1 => _l10n.coreTomorrow,
      _ => date(time),
    };
    return day == null ? clock : _l10n.coreDayTime(day: day, time: clock);
  }

  /// "3 Ocak", "Jan 3". With the year only when it is not the next or the last one.
  String date(DateTime day) {
    final apart = daysBetween(_format.now, day);
    final isTurkish = _format.language == FbLanguage.tr;
    final locale = _format.language.code;
    final format = apart.abs() < 300
        ? (isTurkish ? DateFormat.MMMMd(locale) : DateFormat.MMMd(locale))
        : (isTurkish ? DateFormat.yMMMMd(locale) : DateFormat.yMMMd(locale));
    return format.format(day);
  }

  /// "16–22 Aralık" where the day stands first, otherwise "Dec 16 – Dec 22".
  String _range(DateTime from, DateTime to) {
    final end = date(to);
    if (from.month == to.month && end.startsWith('${to.day} ')) {
      return '${from.day}\u2013$end';
    }
    return '${date(from)} \u2013 $end';
  }
}
