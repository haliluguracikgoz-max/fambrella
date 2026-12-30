import 'package:collection/collection.dart';
import 'package:fambrella/features/calendar/data/family_event.dart';
import 'package:fambrella/features/calendar/data/rhythm.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart' show TimeOfDay;

/// What somebody is writing into the calendar. A new entry knows what is usual: an
/// appointment takes an hour and is remembered the day before and an hour before; a
/// birthday takes the whole day and comes back every year. What the person says counts
/// more.
class EventDraft {
  /// A new one on [day], at the next full hour. At night nobody plans the night.
  EventDraft.fresh({
    required DateTime now,
    required this.birthdays,
    DateTime? day,
  }) : event = null {
    final today = dayOf(now);
    final next = now.hour + 1;
    final isNight = next < 8 || next > 21;
    time = TimeOfDay(hour: isNight ? 9 : next, minute: 0);
    this.day = day != null && day != today
        ? day
        : isNight && now.hour >= 9
        ? addDays(today, 1)
        : today;
  }

  EventDraft.of(FamilyEvent this.event)
    : birthdays = null,
      title = event.title,
      place = event.place ?? '',
      notes = event.notes ?? '',
      day = event.firstDay,
      time = event.isAllDay
          ? const TimeOfDay(hour: 10, minute: 0)
          : TimeOfDay.fromDateTime(event.start),
      length = event.isAllDay
          ? const Duration(hours: 1)
          : event.end?.difference(event.start),
      days = daysBetween(event.firstDay, event.lastDay) + 1,
      tellClose = event.tellClose,
      until = event.until,
      _isAllDay = event.isAllDay,
      _every = event.every,
      _memberIds = event.memberIds.toSet(),
      _remindMin = event.remindMin.toSet();

  /// What it was before. Null for a new one.
  final FamilyEvent? event;

  /// Reads birthdays out of the title of a new one.
  final BirthdayWords? birthdays;

  String title = '';
  String place = '';
  String notes = '';
  late DateTime day;
  late TimeOfDay time;

  /// Null when nobody has said it.
  Duration? length = const Duration(hours: 1);

  /// How many days it takes when it is all day.
  int days = 1;
  bool tellClose = false;
  DateTime? until;

  // What the person has said, otherwise what is usual.
  bool? _isAllDay;
  Every? _every;
  Set<String>? _memberIds;
  Set<int>? _remindMin;

  EventKind get kind =>
      event?.kind ?? (_isBirthday ? EventKind.birthday : EventKind.appointment);
  bool get _isBirthday => birthdays?.isIn(title) ?? false;

  bool get isAllDay => _isAllDay ?? _isBirthday;
  set isAllDay(bool value) => _isAllDay = value;

  Every get every => _every ?? (_isBirthday ? Every.year : Every.none);
  set every(Every value) => _every = value;

  Set<String> get memberIds =>
      _memberIds ??
      switch (birthdays) {
        final birthdays? when _isBirthday => birthdays.whose(title),
        final birthdays? => {birthdays.family.myId},
        null => const {},
      };
  set memberIds(Set<String> value) => _memberIds = value;

  Set<int> get remindMin => _remindMin ?? (isAllDay ? {1440, 0} : {1440, 60});
  set remindMin(Set<int> value) => _remindMin = value;

  DateTime get start => isAllDay
      ? day
      : DateTime(day.year, day.month, day.day, time.hour, time.minute);

  DateTime? get end {
    if (isAllDay) return addDays(day, days - 1);
    return length == null ? null : start.add(length!);
  }

  bool isOver(DateTime now) =>
      (end ?? start).isBefore(isAllDay ? dayOf(now) : now);

  /// Everything, as in `docs/api/features.md`.
  Json get fields {
    String? words(String text) => text.trim().isEmpty ? null : text.trim();
    return {
      'title': title.trim(),
      'kind': kind.wire,
      ...timesToJson(start, end, isAllDay: isAllDay),
      'place': words(place),
      'notes': words(notes),
      'memberIds': memberIds.sorted((a, b) => a.compareTo(b)),
      'remindMin': remindMin.sorted((a, b) => b.compareTo(a)),
      'tellClose': tellClose,
      'repeat': {
        'every': every.wire,
        'until': until == null || every == Every.none
            ? null
            : dayToJson(until!),
      },
    };
  }

  /// Only what is different now, so that the words of others about the rest stay.
  Json get changes {
    final event = this.event;
    if (event == null) return fields;
    final before = EventDraft.of(event).fields;
    final now = fields;
    bool isNew(String key) =>
        !const DeepCollectionEquality().equals(now[key], before[key]);
    const times = ['allDay', 'startsAt', 'endsAt'];
    final hasMoved = times.any(isNew);
    return {
      for (final MapEntry(:key, :value) in now.entries)
        // The three belong together.
        if (times.contains(key) ? hasMoved : isNew(key)) key: value,
    };
  }

  /// Whether something would be lost by closing the page.
  bool get isTouched =>
      event == null ? title.trim().isNotEmpty : changes.isNotEmpty;

  bool get canBeSaved => isTouched && title.trim().isNotEmpty;
}

/// Finds birthdays in what people write: "Zeynep'in doğum günü".
class BirthdayWords {
  const BirthdayWords(this.family);

  final FamilyState family;

  /// In every language, because a family may write in another one than its app.
  static final _words = [
    for (final language in FbLanguage.values)
      ...FbFormat(language).l10n.calendarBirthdayWords.split('|'),
  ];

  bool isIn(String title) {
    final small = title.toLowerCase();
    return _words.any(small.contains);
  }

  /// The members of whom the title speaks.
  Set<String> whose(String title) {
    final words = title.toLowerCase().split(RegExp(r"[\s'’.,:]+"));
    return {
      for (final member in family.active)
        if (_endings.any(
          (ending) =>
              words.contains('${member.firstName.toLowerCase()}$ending'),
        ))
          member.id,
    };
  }

  /// "Zeyneps", "Zeynepin", "Ayşenin": many people write it without an apostrophe.
  static const _endings = [
    ...['', 's'],
    ...['ın', 'in', 'un', 'ün'],
    ...['nın', 'nin', 'nun', 'nün'],
  ];
}
