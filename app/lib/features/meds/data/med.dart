import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// A medicine and its plan.
@immutable
class Med {
  const Med({
    required this.id,
    required this.memberId,
    required this.name,
    required this.dose,
    required this.times,
    required this.startDate,
    this.days = const EveryDay(),
    this.endDate,
    this.note,
    this.stock,
    this.isActive = true,
    this.isWaiting = false,
  });

  factory Med.fromJson(Json json) => Med(
    id: json.str('id'),
    memberId: json.str('memberId'),
    name: json.str('name'),
    dose: json.str('dose'),
    times: [for (final time in json.strings('times')) timeFromJson(time)],
    days: json.object('days', MedDays.fromJson),
    startDate: json.day('startDate'),
    endDate: json.dayOrNull('endDate'),
    note: json.strOrNull('note'),
    stock: json.objectOrNull('stock', MedStock.fromJson),
    isActive: json.flag('active', or: true),
    isWaiting: json.flag('waiting'),
  );

  final String id;
  final String memberId;
  final String name;

  /// "1 kapsül", as whoever entered it wrote it.
  final String dose;

  /// In the order of the day.
  final List<TimeOfDay> times;
  final MedDays days;
  final DateTime startDate;

  /// The last day on which it is taken.
  final DateTime? endDate;

  /// "tok karnına"
  final String? note;

  /// Null when nobody counts what is in the box.
  final MedStock? stock;
  final bool isActive;

  /// Entered for somebody who has not agreed yet that we keep health data. Only
  /// whoever entered it sees it, and nothing rings.
  final bool isWaiting;

  /// What one can write down about it. The server knows the rest.
  Json toJson() => {
    'name': name,
    'dose': dose,
    'times': [for (final time in times) timeOfDayToJson(time)],
    'days': days.toJson(),
    'startDate': dayToJson(startDate),
    'endDate': endDate == null ? null : dayToJson(endDate!),
    'note': note,
    'stock': stock?.toJson(),
  };

  /// Whether it is still taken on [today] or later.
  bool isCurrent(DateTime today) =>
      isActive && (endDate == null || !endDate!.isBefore(today));

  bool isTakenOn(DateTime day) =>
      !day.isBefore(startDate) &&
      (endDate == null || !day.isAfter(endDate!)) &&
      days.includes(day);
}

/// On which days a medicine is taken.
@immutable
sealed class MedDays {
  const MedDays();

  factory MedDays.fromJson(Json json) => switch (json.str('kind')) {
    'weekdays' => ChosenWeekdays({
      for (final day in json['list'] as List<dynamic>) day as int,
    }),
    'every' => EveryFewDays(json.integer('n'), from: json.day('from')),
    _ => const EveryDay(),
  };

  bool includes(DateTime day);
  Json toJson();
}

class EveryDay extends MedDays {
  const EveryDay();

  @override
  bool includes(DateTime day) => true;

  @override
  Json toJson() => {'kind': 'daily'};
}

class ChosenWeekdays extends MedDays {
  const ChosenWeekdays(this.list);

  /// 1 is Monday, 7 is Sunday.
  final Set<int> list;

  @override
  bool includes(DateTime day) => list.contains(day.weekday);

  @override
  Json toJson() => {'kind': 'weekdays', 'list': list.toList()..sort()};
}

/// Every second day, every third day, counted from [from].
class EveryFewDays extends MedDays {
  const EveryFewDays(this.n, {required this.from});

  final int n;
  final DateTime from;

  @override
  bool includes(DateTime day) {
    final apart = daysBetween(from, day);
    return apart >= 0 && apart % n == 0;
  }

  @override
  Json toJson() => {'kind': 'every', 'n': n, 'from': dayToJson(from)};
}

/// What is in the box, in whatever one counts: tablets, drops, puffs.
@immutable
class MedStock {
  const MedStock({
    required this.left,
    required this.perDose,
    this.warnDays = 5,
    this.box = 0,
  });

  factory MedStock.fromJson(Json json) => MedStock(
    left: json.number('left'),
    perDose: json.number('perDose'),
    warnDays: json.integer('warnDays'),
    box: json.number('box'),
  );

  final double left;
  final double perDose;

  /// From this many days on we say that it runs low.
  final int warnDays;

  /// What the last new box held.
  final double box;

  MedStock withLeft(double left) =>
      MedStock(left: left, perDose: perDose, warnDays: warnDays, box: box);
  MedStock withPerDose(double perDose) =>
      MedStock(left: left, perDose: perDose, warnDays: warnDays, box: box);

  Json toJson() => {'left': left, 'perDose': perDose, 'warnDays': warnDays};
}

/// For how many whole days the box is enough, counted from [now] on the clock of the
/// person to the first dose that would find it empty. Null when it lasts until the
/// medicine ends, or for more than a year. The server counts the same way for its
/// reminders, see `server/src/modules/meds/schedule.ts`.
int? daysCovered(Med med, MedStock stock, DateTime now) {
  // Halves and thirds of a tablet do not add up exactly.
  var left = stock.left + 1e-6;
  final clock = TimeOfDay.fromDateTime(now);
  for (var ahead = 0; ahead <= 366; ahead++) {
    final day = DateTime(now.year, now.month, now.day + ahead);
    if (med.endDate != null && day.isAfter(med.endDate!)) return null;
    if (!med.isTakenOn(day)) continue;
    for (final time in med.times) {
      if (ahead == 0 && !time.isAfter(clock)) continue;
      left -= stock.perDose;
      if (left < 0) return time.isBefore(clock) ? ahead - 1 : ahead;
    }
  }
  return null;
}

/// "08:00"
TimeOfDay timeFromJson(String text) {
  final [hour, minute] = text.split(':');
  return TimeOfDay(hour: int.parse(hour), minute: int.parse(minute));
}

String timeOfDayToJson(TimeOfDay time) =>
    '${time.hour.toString().padLeft(2, '0')}:'
    '${time.minute.toString().padLeft(2, '0')}';

/// Whole days on the calendar, also when the clocks change in between.
int daysBetween(DateTime from, DateTime to) => DateTime.utc(
  to.year,
  to.month,
  to.day,
).difference(DateTime.utc(from.year, from.month, from.day)).inDays;
