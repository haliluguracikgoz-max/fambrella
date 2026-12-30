import 'package:collection/collection.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// How the calendar speaks about times.
extension EventWords on BuildContext {
  /// "1 gün önce ve 1 saat önce", "1 gün önce ve başladığında": each with its own word,
  /// because "1 gün ve 1 saat önce" is a single time. Null when nothing rings.
  String? reminders(Set<int> minutes, {required bool isAllDay}) {
    final parts = [
      for (final before in minutes.sorted((a, b) => b.compareTo(a)))
        if (before > 0)
          l10n.calendarBefore(
            time: format.spokenDuration(Duration(minutes: before)),
          )
        else
          isAllDay ? l10n.calendarSameDay : l10n.calendarAtStart,
    ];
    return parts.isEmpty
        ? null
        : format.sentence(format.names(parts, max: parts.length));
  }

  String rhythm(Every every) => switch (every) {
    Every.none => l10n.calendarOnce,
    Every.day => l10n.calendarDaily,
    Every.week => l10n.calendarWeekly,
    Every.month => l10n.calendarMonthly,
    Every.year => l10n.calendarYearly,
  };

  /// "Her hafta, son gün 30 Haziran". Null for what happens once.
  String? repetition(Every every, DateTime? until) => switch (until) {
    _ when every == Every.none => null,
    null => rhythm(every),
    final until => l10n.calendarUntil(
      repeat: rhythm(every),
      day: format.shortDate(until),
    ),
  };

  /// How long it takes: "1 saat", "Bütün gün", "3 gün".
  String? length(Duration? length, {required bool isAllDay, int days = 1}) {
    if (!isAllDay) return length == null ? null : format.spokenDuration(length);
    return days == 1 ? l10n.calendarAllDay : l10n.coreDays(n: days);
  }

  /// The line below an entry: from when until when if it takes several days, what one
  /// has to know, where. A long note is only told where there is room for it.
  String? details(FamilyEvent event) {
    final end = event.end;
    final say = event.isAllDay ? format.shortDate : format.moment;
    final note = event.notes?.trim().split('\n').first;
    final parts = [
      if (end != null && event.firstDay != event.lastDay)
        format.sentence('${say(event.start)} \u2013 ${say(end)}'),
      if (note != null && note.isNotEmpty && note.length <= 40) note,
      ?event.place,
    ];
    return parts.isEmpty ? null : parts.join(format.comma);
  }
}

/// Who takes part, without the person who holds the phone, unless nobody else does.
List<Member> peopleOf(FamilyEvent event, FamilyState? family) {
  if (family == null) return const [];
  final all = [
    for (final member in family.meLast)
      if (event.memberIds.contains(member.id)) member,
  ];
  final others = [...all.where((member) => !family.isMe(member))];
  return others.isEmpty ? all : others;
}

/// Whose birthday it is, also one's own. The face then stands where others have their
/// time. Null for everything else and for a birthday that two share.
Member? birthdayOf(FamilyEvent event, FamilyState? family) =>
    event.kind == EventKind.birthday && event.isAllDay
    ? switch (event.memberIds) {
        [final only] => family?.member(only),
        _ => null,
      }
    : null;
