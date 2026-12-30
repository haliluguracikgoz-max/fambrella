import 'package:collection/collection.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:flutter/foundation.dart';

/// How somebody was on one day.
@immutable
class Mood {
  const Mood({
    required this.memberId,
    required this.day,
    required this.level,
    this.note,
  });

  factory Mood.fromJson(Json json) => Mood(
    memberId: json.str('memberId'),
    day: json.day('day'),
    level: json.integer('level').clamp(1, 5),
    note: json.strOrNull('note'),
  );

  final String memberId;
  final DateTime day;

  /// From 1, very bad, to 5, very good.
  final int level;
  final String? note;
}

extension Moods on List<Mood> {
  Mood? of(String memberId, DateTime day) =>
      firstWhereOrNull((m) => m.memberId == memberId && m.day == day);

  /// There is one mood per person and day: a new one replaces the old one.
  List<Mood> withMood(Mood mood) => [
    for (final other in this)
      if (other.memberId != mood.memberId || other.day != mood.day) other,
    mood,
  ];
}

/// The daily question.
@immutable
class MoodReminder {
  const MoodReminder({
    required this.enabled,
    required this.hour,
    required this.minute,
  });

  factory MoodReminder.fromJson(Json json) {
    final [hour, minute] = json.str('at').split(':').map(int.parse).toList();
    return MoodReminder(
      enabled: json.flag('enabled'),
      hour: hour,
      minute: minute,
    );
  }

  final bool enabled;
  final int hour;
  final int minute;

  Json toJson() => {
    'enabled': enabled,
    'at':
        '${hour.toString().padLeft(2, '0')}:'
        '${minute.toString().padLeft(2, '0')}',
  };
}
