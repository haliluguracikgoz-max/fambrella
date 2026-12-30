import 'package:collection/collection.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/domain/meds/dose.dart';
import 'package:fambrella/domain/meds/med.dart';
import 'package:flutter/material.dart';

/// The medicines and doses of one person as they stand at one moment. Everything the
/// pages say is worked out here, so that all of them say the same.
class PersonMeds {
  factory PersonMeds({
    required String memberId,
    required Iterable<Med> meds,
    required Iterable<Dose> doses,
    required DateTime now,
    bool isOff = false,
  }) {
    final own = [
      for (final dose in doses)
        if (dose.memberId == memberId) dose.asOf(now),
    ].sortedBy((dose) => dose.dueAt);
    final clock = _theirClock(own, now);
    final today = DateUtils.dateOnly(clock);
    final next = {
      for (final dose in own.reversed)
        if (!dose.isAnswered && !_isOver(dose, own, now)) dose.medId: dose,
    };
    // What comes next stands first; what has no next dose stands last.
    final current = [
      for (final med in meds)
        if (med.memberId == memberId && med.isCurrent(today)) med,
    ];
    mergeSort(
      current,
      compare: (a, b) => switch ((next[a.id]?.dueAt, next[b.id]?.dueAt)) {
        (final a?, final b?) => a.compareTo(b),
        (_?, null) => -1,
        (null, _?) => 1,
        _ => 0,
      },
    );
    return PersonMeds._(
      memberId: memberId,
      now: now,
      clock: clock,
      today: today,
      meds: current,
      doses: own,
      isOff: isOff,
    );
  }

  PersonMeds._({
    required this.memberId,
    required this.now,
    required this.clock,
    required this.today,
    required this.meds,
    required this.doses,
    required this.isOff,
  });

  /// A dose nobody answered is asked for until the next one of the same medicine, and
  /// for twelve hours at most. After that it is history. The phone rings as long.
  static const _asksFor = Duration(hours: 12);

  final String memberId;
  final DateTime now;

  /// [now] on the clock of the person, who may be abroad.
  final DateTime clock;

  /// The day it is where the person is.
  final DateTime today;

  /// What is taken today or later. The next one comes first.
  final List<Med> meds;

  /// Of the last seven days and the next seven, oldest first.
  final List<Dose> doses;

  /// Fambrella is off on their phone. Nothing reminds them, so nobody can say that they
  /// forgot something.
  final bool isOff;

  /// What there is to take today, and what still waits from yesterday.
  List<DoseSlot> get todaysSlots => slotsOf([
    for (final slot in waiting)
      if (slot.day.isBefore(today)) ...slot.doses,
    ...on(today),
  ]);

  /// Waits for an answer: due now, or missed and not history yet. Oldest first.
  late final List<DoseSlot> waiting = slotsOf(
    doses.where(
      (dose) =>
          !dose.isAnswered &&
          !dose.dueAt.isAfter(now) &&
          !_isOver(dose, doses, now),
    ),
  );

  /// The one that is due now. If there are two, the earlier one, as in "Bugün".
  DoseSlot? get due => waiting.firstWhereOrNull((slot) => slot.isDue);

  /// The last one that was missed and is still open. Never while the app [isOff].
  DoseSlot? get missed =>
      isOff ? null : waiting.lastWhereOrNull((slot) => slot.isMissed);

  /// The next one that is due or still to come.
  Dose? get next => doses.firstWhereOrNull(
    (dose) => dose.state == DoseState.upcoming || dose.state == DoseState.due,
  );

  /// The last one that was taken today.
  Dose? get lastTaken => on(
    today,
  ).where((dose) => dose.isTaken).sortedBy((d) => d.dueAt).lastOrNull;

  List<Dose> on(DateTime day) => [
    for (final dose in doses)
      if (dose.day == day) dose,
  ];

  /// How the last seven days went. What is still ahead or due does not count.
  DoseCount get lastWeek {
    final first = daysUntil(today, count: 7).first;
    return DoseCount.of(doses.where((dose) => !dose.day.isBefore(first)));
  }

  /// The next day on which [med] is taken, when that is not today.
  DateTime? nextDay(Med med) {
    // Entered at noon for the morning, it begins tomorrow. While it waits for a yes no
    // dose exists, and the plan is all we know.
    final from = med.isWaiting ? 0 : 1;
    for (var ahead = from; ahead <= 366; ahead++) {
      final day = DateTime(today.year, today.month, today.day + ahead);
      if (med.isTakenOn(day)) return day;
    }
    return null;
  }

  /// Null when nobody counts the box, or when it lasts until the medicine ends.
  int? daysLeft(Med med) => switch (med.stock) {
    final stock? => daysCovered(med, stock, clock),
    _ => null,
  };

  static bool _isOver(Dose dose, List<Dose> doses, DateTime now) {
    if (now.isAfter(dose.dueAt.add(_asksFor))) return true;
    return doses.any(
      (other) =>
          other.medId == dose.medId &&
          !other.fellAway &&
          other.dueAt.isAfter(dose.dueAt) &&
          !other.dueAt.isAfter(now),
    );
  }

  /// Every dose knows its time on the clock of the person and its moment. The next one
  /// says how far the two are apart.
  static DateTime _theirClock(List<Dose> doses, DateTime now) {
    final known =
        doses.firstWhereOrNull((dose) => dose.dueAt.isAfter(now)) ??
        doses.lastOrNull;
    return known?.theirClock(now) ?? now.toLocal();
  }
}

/// How some days went, for one line of words.
@immutable
class DoseCount {
  const DoseCount._(this.taken, this.skipped, this.missed);

  factory DoseCount.of(Iterable<Dose> doses) => DoseCount._(
    doses.where((dose) => dose.isTaken).length,
    doses.where((dose) => dose.state == DoseState.skipped).length,
    doses.where((dose) => dose.isMissed).length,
  );

  final int taken;
  final int skipped;
  final int missed;

  bool get isEmpty => taken + skipped + missed == 0;
}
