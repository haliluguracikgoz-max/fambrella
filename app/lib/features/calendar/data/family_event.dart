import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

enum EventKind { appointment, birthday, other }

/// Something in the calendar of the family. Of something that repeats it is one time,
/// with its own hours, place and people if somebody has changed them.
@immutable
class FamilyEvent {
  const FamilyEvent({
    required this.id,
    required this.day,
    required this.title,
    required this.start,
    this.end,
    this.isAllDay = false,
    this.kind = EventKind.appointment,
    this.place,
    this.notes,
    this.memberIds = const [],
    this.remindMin = const [],
    this.tellClose = false,
    this.every = Every.none,
    this.until,
    this.createdBy,
    this.isNew = false,
  });

  /// An answer of the server, or what this phone has written itself.
  factory FamilyEvent.fromJson(Json json) {
    final isAllDay = json.flag('allDay');
    DateTime read(String text) {
      final time = DateTime.parse(text);
      return isAllDay ? time : time.toLocal();
    }

    final start = read(json.str('startsAt'));
    final end = json.strOrNull('endsAt');
    final repeat = json.object('repeat', (repeat) => repeat);
    return FamilyEvent(
      id: json.str('id'),
      day: json.dayOrNull('occurrence') ?? dayOf(start),
      title: json.str('title'),
      start: start,
      end: end == null ? null : read(end),
      isAllDay: isAllDay,
      kind: json.choice('kind', EventKind.values, or: EventKind.other),
      place: json.strOrNull('place'),
      notes: json.strOrNull('notes'),
      memberIds: json.strings('memberIds'),
      remindMin: [
        for (final minutes in json['remindMin'] as List<dynamic>)
          minutes as int,
      ],
      tellClose: json.flag('tellClose'),
      every: repeat.choice('every', Every.values, or: Every.none),
      until: repeat.dayOrNull('until'),
      createdBy: json.strOrNull('createdBy'),
      isNew: !json.containsKey('createdBy'),
    );
  }

  final String id;

  /// The day on which it normally begins. It is the name of this time among all, also
  /// after it was moved.
  final DateTime day;
  final String title;

  /// When it begins, on the clock of this phone. All day: the first day.
  final DateTime start;

  /// All day: the last day. Null when nobody has said how long it takes.
  final DateTime? end;
  final bool isAllDay;
  final EventKind kind;
  final String? place;
  final String? notes;

  /// Who takes part. Of a birthday, whose it is.
  final List<String> memberIds;

  /// How many minutes before it the phones ring. All day it counts from 09:00.
  final List<int> remindMin;

  /// The close contacts of an elder hear of this appointment, too.
  final bool tellClose;
  final Every every;

  /// The last day on which it may happen again.
  final DateTime? until;
  final String? createdBy;

  /// Made on this phone, and the server does not know it yet.
  final bool isNew;

  bool get repeats => every != Every.none;
  DateTime get firstDay => dayOf(start);

  /// What ends at midnight does not reach into the next day.
  DateTime get lastDay {
    final end = this.end;
    if (end == null || !end.isAfter(start)) return firstDay;
    return isAllDay
        ? end
        : dayOf(end.subtract(const Duration(microseconds: 1)));
  }

  bool isOn(DateTime day) => !day.isBefore(firstDay) && !day.isAfter(lastDay);

  bool isOver(DateTime now) =>
      isAllDay ? lastDay.isBefore(dayOf(now)) : !(end ?? start).isAfter(now);

  /// The same time on the clock on another day.
  FamilyEvent on(DateTime day) {
    final shift = daysBetween(firstDay, day);
    DateTime move(DateTime time) => DateTime(
      time.year,
      time.month,
      time.day + shift,
      time.hour,
      time.minute,
    );
    return FamilyEvent(
      id: id,
      day: day,
      title: title,
      start: move(start),
      end: end == null ? null : move(end!),
      isAllDay: isAllDay,
      kind: kind,
      place: place,
      notes: notes,
      memberIds: memberIds,
      remindMin: remindMin,
      tellClose: tellClose,
      every: every,
      until: until,
      createdBy: createdBy,
      isNew: isNew,
    );
  }

  /// As in `docs/api/features.md`.
  Json toJson() => {
    'id': id,
    'occurrence': dayToJson(day),
    'title': title,
    'kind': kind.wire,
    ...timesToJson(start, end, isAllDay: isAllDay),
    'place': place,
    'notes': notes,
    'memberIds': memberIds,
    'remindMin': remindMin,
    'tellClose': tellClose,
    'repeat': {
      'every': every.wire,
      'until': until == null ? null : dayToJson(until!),
    },
    if (!isNew) 'createdBy': createdBy,
  };
}

/// Moments, or days when it is all day.
Json timesToJson(DateTime start, DateTime? end, {required bool isAllDay}) {
  final write = isAllDay ? dayToJson : timeToJson;
  return {
    'allDay': isAllDay,
    'startsAt': write(start),
    'endsAt': end == null ? null : write(end),
  };
}
