import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/meds/dose.dart';
import 'package:fambrella/domain/meds/hearers.dart';
import 'package:fambrella/domain/meds/med.dart';
import 'package:fambrella/domain/meds/person_meds.dart';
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
    if (meds.isOff) return _l10n.medsStopped;
    final PersonMeds(:lastTaken, :next, :today) = meds;
    if (lastTaken != null && next != null && next.day == today) {
      return _l10n.medsOtherTakenNextAt(
        time: _format.clock(lastTaken.onTheirClock),
        next: _format.clock(next.onTheirClock),
      );
    }
    return _ahead(meds) ?? _l10n.medsTitle;
  }

  /// "21:00 alınmadı", or null when nobody has to do anything.
  String? worry(PersonMeds meds) => switch (meds.missed) {
    final missed? => _l10n.medsRowMissed(
      time: _format.clock(missed.onTheirClock),
    ),
    null => null,
  };

  /// "Alınmazsa Ayşe haber alır"
  String hearers(Hearers hearers) => _l10n.medsHearers(
    who: hearers.who,
    names: _format.names(hearers.names(you: _l10n.medsYou)),
  );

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
    final names = [for (final dose in doses) own(dose.name)];
    return switch (doses) {
      [final one] => (names.single, amount(one.amount, one.note)),
      [final a, final b] => (
        _format.names(names),
        a.amount == b.amount
            ? _l10n.medsEach(amount: own(a.amount))
            : _l10n.medsAmountAndNote(
                amount: own(a.amount),
                note: own(b.amount),
              ),
      ),
      _ => (
        _l10n.medsSeveral(n: doses.length),
        _format.names(names, max: names.length),
      ),
    };
  }

  /// What somebody has typed keeps its own direction: "500 mg" also stands in an Arabic
  /// sentence from left to right.
  String own(String text) => _format.isolate(text);

  /// "1 kapsül, tok karnına"
  String amount(String amount, String? note) => note == null
      ? own(amount)
      : _l10n.medsAmountAndNote(amount: own(amount), note: own(note));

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
    final range = this.range(from, to);
    if (count.isEmpty) return _l10n.medsRangeEmpty(range: range);
    if (count.missed > 0) {
      return _l10n.medsRangeMissed(range: range, n: count.missed);
    }
    if (count.skipped > 0) {
      return _l10n.medsRangeSkipped(range: range, n: count.skipped);
    }
    return _l10n.medsRangeAllTaken(range: range);
  }

  /// How a dose went.
  String state(Dose dose) => switch (dose.state) {
    DoseState.taken => _l10n.medsTaken,
    DoseState.late => _l10n.medsLate,
    DoseState.skipped => _l10n.medsSkipped,
    DoseState.missed => _l10n.medsMissed,
    DoseState.due => _l10n.medsNow,
    DoseState.upcoming => _l10n.medsAhead,
  };

  /// "Salı 21:00, Tansiyon ilacı". With [taken] the time at which a late dose was
  /// really taken.
  String doseOf(Dose dose, {bool taken = false}) => _l10n.medsDoseOf(
    when: onWeekday(
      taken && dose.isTaken ? dose.theirClock(dose.at!) : dose.onTheirClock,
    ),
    name: own(dose.name),
  );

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

  /// "Son gün 3 Ocak", when somebody chose a first or a last day. A first day that is
  /// over is not worth a word.
  String? dates({
    required DateTime today,
    required DateTime? start,
    required DateTime? end,
  }) {
    final first = start != null && start.isAfter(today) ? start : null;
    return switch ((first, end)) {
      (null, null) => null,
      (final first?, null) => _l10n.medsFirstDayOn(date: date(first)),
      (null, final end?) => _l10n.medsLastDayOn(date: date(end)),
      (final first?, final end?) => range(first, end),
    };
  }

  static bool _is(Set<int> a, Set<int> b) =>
      a.length == b.length && a.containsAll(b);

  /// The days of the week in the order of the language, 1 is Monday.
  List<int> get weekdays => [
    for (var i = 0; i < 7; i++) (_format.firstWeekday - 1 + i) % 7 + 1,
  ];

  /// "Pzt". Arabic does not shorten its days, and nobody may guess on which of them a
  /// tablet is taken. The 1st of January 2024 was a Monday.
  String weekday(int day) {
    final date = DateTime(2024, 1, day);
    return _format.language == FbLanguage.ar
        ? longWeekday(date)
        : _format.shortWeekday(date);
  }

  /// The same where seven stand side by side. In Arabic it is one letter there.
  String narrowWeekday(DateTime day) => switch (_format.language) {
    FbLanguage.ar => DateFormat('ccccc', 'ar').format(day),
    _ => _format.shortWeekday(day),
  };

  String sentence(String text) => _format.sentence(text);

  /// "Salı"
  String longWeekday(DateTime day) =>
      _format.sentence(DateFormat.EEEE(_format.language.code).format(day));

  /// "Salı 21:00", for the days of one week.
  String onWeekday(DateTime time) =>
      _l10n.coreDayTime(day: longWeekday(time), time: _format.clock(time));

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
    return _format.written(format, day);
  }

  /// "16–22 Aralık" where the day stands first, otherwise "Dec 16 – Dec 22".
  String range(DateTime from, DateTime to) {
    final end = date(to);
    if (from.month == to.month && end.startsWith('${to.day} ')) {
      return '${from.day}\u2013$end';
    }
    return '${date(from)} \u2013 $end';
  }
}
