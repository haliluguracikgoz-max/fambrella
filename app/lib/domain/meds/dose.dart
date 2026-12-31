import 'package:collection/collection.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/domain/meds/med.dart';
import 'package:flutter/material.dart';

enum DoseState { upcoming, due, taken, late, skipped, missed }

/// One time at which one medicine is taken.
@immutable
class Dose {
  const Dose({
    required this.id,
    required this.medId,
    required this.memberId,
    required this.name,
    required this.amount,
    required this.day,
    required this.time,
    required this.dueAt,
    this.note,
    this.state = DoseState.upcoming,
    this.at,
    this.by,
  });

  factory Dose.fromJson(Json json) => Dose(
    id: json.str('id'),
    medId: json.str('medId'),
    memberId: json.str('memberId'),
    name: json.str('name'),
    amount: json.str('dose'),
    note: json.strOrNull('note'),
    day: json.day('day'),
    time: timeFromJson(json.str('time')),
    dueAt: json.time('dueAt'),
    state: json.choice('state', DoseState.values, or: DoseState.upcoming),
    at: json.timeOrNull('at'),
    by: json.strOrNull('by'),
  );

  /// Taken later than this it was late, and without an answer it is missed.
  static const onTime = Duration(minutes: 30);

  final String id;
  final String medId;
  final String memberId;

  /// Of the medicine. It stays when the medicine is long gone.
  final String name;

  /// "1 kapsül"
  final String amount;
  final String? note;

  /// On the calendar and the clock of the person. [dueAt] is the moment.
  final DateTime day;
  final TimeOfDay time;
  final DateTime dueAt;
  final DoseState state;

  /// When it was taken or skipped.
  final DateTime? at;

  /// Who said so.
  final String? by;

  /// The tag of the reminder on the phone of the person, see `docs/api/features.md`. All
  /// doses of one time share it.
  String get reminderTag => 'dose:$memberId:${dueAt.millisecondsSinceEpoch}';

  bool get isTaken => state == DoseState.taken || state == DoseState.late;
  bool get isAnswered => isTaken || state == DoseState.skipped;
  bool get isMissed => state == DoseState.missed;

  /// Nobody skipped it. After a journey it would have come too soon after the one before,
  /// and so the server does not ask for it.
  bool get fellAway => state == DoseState.skipped && at == null;

  /// [day] and [time] in one, for `context.format`.
  DateTime get onTheirClock =>
      DateTime(day.year, day.month, day.day, time.hour, time.minute);

  /// [moment] on the same clock.
  DateTime theirClock(DateTime moment) {
    final there = DateTime.utc(
      day.year,
      day.month,
      day.day,
      time.hour,
      time.minute,
    ).add(moment.difference(dueAt));
    return DateTime(
      there.year,
      there.month,
      there.day,
      there.hour,
      there.minute,
    );
  }

  /// The moment at which it was [time] after the dose was due, and never later than
  /// [now]: due at 21:00 and taken at 00:30 is the day after.
  DateTime momentOf(TimeOfDay time, {required DateTime now}) {
    final apart =
        (time.hour - this.time.hour) * 60 + time.minute - this.time.minute;
    final moment = dueAt.add(Duration(minutes: apart % (24 * 60)));
    return moment.isAfter(now) ? now : moment;
  }

  /// The server takes an answer from three hours before until eight days after.
  bool canBeAnswered(DateTime now) =>
      now.isAfter(dueAt.subtract(const Duration(hours: 3))) &&
      now.isBefore(dueAt.add(const Duration(days: 8)));

  /// How it stands at [now]. The server only knew how it stood when it answered, and
  /// time goes on without internet too.
  Dose asOf(DateTime now) {
    if (isAnswered || isMissed) return this;
    return _with(
      now.isBefore(dueAt)
          ? DoseState.upcoming
          : now.isBefore(dueAt.add(onTime))
          ? DoseState.due
          : DoseState.missed,
    );
  }

  /// With an answer that is still on its way to the server.
  Dose withAnswer(Json answer) {
    final at = answer.time('at');
    return switch (answer.str('state')) {
      'taken' => _with(
        at.isAfter(dueAt.add(onTime)) ? DoseState.late : DoseState.taken,
        at: at,
      ),
      'skipped' => _with(DoseState.skipped, at: at),
      _ => _with(DoseState.upcoming),
    };
  }

  Dose _with(DoseState state, {DateTime? at}) => Dose(
    id: id,
    medId: medId,
    memberId: memberId,
    name: name,
    amount: amount,
    note: note,
    day: day,
    time: time,
    dueAt: dueAt,
    state: state,
    at: at,
  );
}

/// What one person takes at one time: one line, one reminder, one "Aldım".
@immutable
class DoseSlot {
  const DoseSlot(this.doses);

  /// Never empty.
  final List<Dose> doses;

  Dose get _first => doses.first;
  String get memberId => _first.memberId;
  DateTime get day => _first.day;
  DateTime get dueAt => _first.dueAt;
  DateTime get onTheirClock => _first.onTheirClock;

  /// The ones that still wait for an answer.
  List<Dose> get open => [
    for (final dose in doses)
      if (!dose.isAnswered) dose,
  ];

  bool get isOpen => doses.any((dose) => !dose.isAnswered);

  /// All that are open stand alike, because they have the same time.
  bool get isDue => doses.any((dose) => dose.state == DoseState.due);
  bool get isMissed => doses.any((dose) => dose.isMissed);

  String get reminderTag => _first.reminderTag;
}

/// Medicines of the same person and time belong together. Oldest first.
List<DoseSlot> slotsOf(Iterable<Dose> doses) => [
  for (final slot in groupBy(
    doses,
    (dose) => (dose.memberId, dose.dueAt),
  ).values.sortedBy((slot) => slot.first.dueAt))
    DoseSlot(slot),
];
